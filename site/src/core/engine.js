// Renderer, scene, camera, light rig, and the post stack that gives the storyboard look:
//   RenderPass -> InkPass (hand-drawn outlines + paper grain) -> OutlinePass (gold hover highlight) -> Bloom -> Output
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { PAL, LAYER_FX } from './toon.js';
import { bus, state } from './bus.js';

class InkPass extends Pass {
  constructor(scene, camera, w, h) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.normalMat = new THREE.MeshNormalMaterial();
    this.target = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.target.depthTexture = new THREE.DepthTexture(w, h);
    this.target.depthTexture.type = THREE.UnsignedIntType;
    this.uniforms = {
      tDiffuse: { value: null }, tNormal: { value: this.target.texture }, tDepth: { value: this.target.depthTexture },
      resolution: { value: new THREE.Vector2(w, h) }, near: { value: camera.near }, far: { value: camera.far },
      inkColor: { value: new THREE.Color(PAL.ink) }, thickness: { value: 1.35 }, strength: { value: 0.92 },
      wobble: { value: 1.0 }, paper: { value: 1.0 }, vignette: { value: 0.55 }, time: { value: 0 },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse, tNormal, tDepth;
        uniform vec2 resolution; uniform float near, far, thickness, strength, wobble, paper, vignette, time;
        uniform vec3 inkColor;
        varying vec2 vUv;
        float linZ(vec2 uv){ float ndc = texture2D(tDepth, uv).x * 2.0 - 1.0; return (2.0 * near * far) / (far + near - ndc * (far - near)); }
        vec3 nrm(vec2 uv){ return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main(){
          vec2 px = 1.0 / resolution;
          float boil = floor(time * 6.0);                       // "line boil": lines re-jitter ~6x a second
          vec2 q = vUv * resolution / 14.0;
          vec2 wob = (vec2(vnoise(q + boil * 17.3), vnoise(q + 31.7 + boil * 11.1)) - 0.5) * 1.3 * px * wobble;
          vec2 uv = vUv + wob;
          float zc = linZ(uv);
          // line weight varies a little along the stroke, and thins with distance
          float wt = thickness * (0.8 + 0.5 * vnoise(vUv * resolution / 37.0)) * mix(1.0, 0.62, smoothstep(5.0, 16.0, zc));
          vec2 o = px * wt;
          float z1 = linZ(uv + vec2(o.x, 0.0)), z2 = linZ(uv - vec2(o.x, 0.0));
          float z3 = linZ(uv + vec2(0.0, o.y)), z4 = linZ(uv - vec2(0.0, o.y));
          float lap = (abs(z1 + z2 - 2.0 * zc) + abs(z3 + z4 - 2.0 * zc)) / zc;
          float depthEdge = smoothstep(0.012, 0.045, lap);
          vec3 nc = nrm(uv);
          float dn = (1.0 - dot(nc, nrm(uv + vec2(o.x, 0.0)))) + (1.0 - dot(nc, nrm(uv - vec2(o.x, 0.0))))
                   + (1.0 - dot(nc, nrm(uv + vec2(0.0, o.y)))) + (1.0 - dot(nc, nrm(uv - vec2(0.0, o.y))));
          float normalEdge = smoothstep(0.30, 0.85, dn);
          float edge = clamp(max(depthEdge, normalEdge), 0.0, 1.0);
          vec4 col = texture2D(tDiffuse, vUv);
          // watercolor paper: gentle granulation, strongest in mid-tones
          float g = vnoise(vUv * resolution / 2.2) * 0.55 + vnoise(vUv * resolution / 13.0) * 0.45;
          col.rgb *= 1.0 + paper * (g - 0.5) * 0.07;
          col.rgb = mix(col.rgb, inkColor, edge * strength);
          float v = smoothstep(1.05, 0.25, length((vUv - 0.5) * vec2(1.0, 0.9)));
          col.rgb *= mix(1.0, v, vignette * 0.5);
          gl_FragColor = col;
        }`,
    }));
  }
  setSize(w, h) { this.target.setSize(w, h); this.uniforms.resolution.value.set(w, h); }
  render(renderer, writeBuffer, readBuffer, dt) {
    const { scene, camera } = this;
    const oldOverride = scene.overrideMaterial, oldBg = scene.background, oldMask = camera.layers.mask;
    const oldAuto = renderer.shadowMap.autoUpdate, oldTarget = renderer.getRenderTarget();
    const oldClear = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha();
    scene.overrideMaterial = this.normalMat; scene.background = null; camera.layers.set(0);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target); renderer.setClearColor(0x8080ff, 1); renderer.clear(); renderer.render(scene, camera);
    scene.overrideMaterial = oldOverride; scene.background = oldBg; camera.layers.mask = oldMask;
    renderer.shadowMap.autoUpdate = oldAuto; renderer.setClearColor(oldClear, oldAlpha);
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.uniforms.near.value = camera.near; this.uniforms.far.value = camera.far;
    this.uniforms.time.value += dt || 0.016;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    renderer.setRenderTarget(oldTarget);
  }
  dispose() { this.target.dispose(); this.quad.dispose(); this.normalMat.dispose(); }
}

const updaters = new Set();
let shadowForce = true;
let shadowBusyUntil = 6; // engine time until which shadows refresh at the fast cadence

export const engine = {
  THREE,
  renderer: null, scene: null, camera: null, composer: null, lights: {}, passes: {},
  perf: { update: 0, render: 0, frame: 16.7, calls: 0, tris: 0 },
  size: { w: 1, h: 1 }, time: 0, dt: 0.016, running: false,

  init(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false; // reset once per frame in start() so perf.calls covers every pass
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1a1410');
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 80);
    camera.layers.enable(LAYER_FX);
    camera.rotation.order = 'YXZ';
    scene.add(camera); // so things parented to the camera (first-person arm) render
    this.camera = camera;

    // --- light rig -----------------------------------------------------------
    const hemi = new THREE.HemisphereLight('#fff6e4', '#d9b98a', 2.0);
    const sun = new THREE.DirectionalLight('#fff0d0', 2.1);
    sun.position.set(-4, 7, -10);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 26 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
    const fill = new THREE.DirectionalLight('#ffecd0', 0.9); // soft, shadowless, from the door side
    fill.position.set(2, 4, 6);
    for (const l of [hemi, sun, sun.target, fill]) { l.layers.enable(LAYER_FX); scene.add(l); }
    this.lights = { hemi, sun, fill };

    // --- post ----------------------------------------------------------------
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    const renderPass = new RenderPass(scene, camera);
    const ink = new InkPass(scene, camera, 1, 1);
    const hover = new OutlinePass(new THREE.Vector2(1, 1), scene, camera);
    hover.edgeStrength = 5; hover.edgeGlow = 0.6; hover.edgeThickness = 2.2; hover.pulsePeriod = 1.6;
    hover.visibleEdgeColor.set('#ffd257'); hover.hiddenEdgeColor.set('#7a5a14');
    hover.enabled = false;
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.7, 0.9);
    const output = new OutputPass();
    composer.addPass(renderPass); composer.addPass(ink); composer.addPass(hover); composer.addPass(bloom); composer.addPass(output);
    this.composer = composer;
    this.passes = { renderPass, ink, hover, bloom, output };

    addEventListener('resize', () => this.resize());
    this.resize();
    return this;
  },

  resize() {
    const w = innerWidth, h = innerHeight;
    const cap = state.quality === 'low' ? 1 : 1.75;
    const pr = Math.min(devicePixelRatio || 1, cap);
    this.size = { w, h, pr };
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    bus.emit('resize', this.size);
  },

  setQuality(q) {
    if (state.quality === q) return;
    state.quality = q;
    this.passes.bloom.enabled = q !== 'low';
    this.lights.sun.shadow.mapSize.set(q === 'low' ? 1024 : 2048, q === 'low' ? 1024 : 2048);
    this.lights.sun.shadow.map?.dispose(); this.lights.sun.shadow.map = null;
    shadowForce = true;
    this.resize();
    bus.emit('quality', q);
  },

  /** Ask for a shadow-map refresh on the very next frame (shadows otherwise refresh every third frame). */
  shadowsDirty() { shadowForce = true; shadowBusyUntil = this.time + 4; },

  /** fn(dt, t) every frame. Returns an unsubscribe function. */
  onUpdate(fn) { updaters.add(fn); return () => updaters.delete(fn); },

  /** Gold highlight outline around these objects (hover feedback). Pass [] to clear. */
  setHover(objects) {
    this.passes.hover.selectedObjects = objects || [];
    this.passes.hover.enabled = !!(objects && objects.length);
  },

  start() {
    if (this.running) return;
    this.running = true;
    const timer = new THREE.Timer();
    let slow = 0, frames = 0, shadowTick = 99;
    this.renderer.shadowMap.autoUpdate = false;
    const wake = () => { shadowBusyUntil = this.time + 4; };
    bus.on('p', wake); bus.on('interact', wake); bus.on('timeofday', wake); bus.on('lights:main', wake);
    this.renderer.setAnimationLoop((ts) => {
      timer.update(ts);
      const dt = Math.min(timer.getDelta(), 0.1);
      this.dt = dt; this.time += dt;
      const t0 = performance.now();
      for (const fn of updaters) { try { fn(dt, this.time); } catch (e) { console.error('[engine] updater threw', e); updaters.delete(fn); } }
      const t1 = performance.now();
      // The shadow pass re-draws every caster in the room; the room is mostly static, so refresh it at a
      // third of the frame rate (a fifth on 'low') while the visitor scrolls or touches things, and a ninth otherwise.
      // engine.shadowsDirty() forces a refresh on the next frame.
      const sm = this.renderer.shadowMap;
      // When nothing has been scrolled or touched for a few seconds only idle sway is left, and that reads fine at ink-boil rate.
      const busy = this.time < shadowBusyUntil, low = state.quality === 'low';
      if (++shadowTick >= (busy ? (low ? 5 : 3) : (low ? 14 : 9)) || shadowForce) { shadowTick = 0; shadowForce = false; sm.needsUpdate = true; }
      this.renderer.info.reset();
      this.composer.render(dt);
      this.perf.calls = this.renderer.info.render.calls; this.perf.tris = this.renderer.info.render.triangles;
      // rolling frame cost (ms): perf.update = all onUpdate callbacks, perf.render = CPU side of the composer, perf.frame = wall clock
      const pf = this.perf, k = 0.05;
      pf.update += (t1 - t0 - pf.update) * k; pf.render += (performance.now() - t1 - pf.render) * k; pf.frame += (dt * 1000 - pf.frame) * k;
      // adaptive quality: if the first few seconds are consistently slow, drop to 'low'
      if (state.quality === 'high' && this.time > 2 && this.time < 12) {
        frames++; if (dt > 0.034) slow++;
        if (frames > 90 && slow / frames > 0.6) this.setQuality('low');
      }
    });
  },
  stop() { this.running = false; this.renderer.setAnimationLoop(null); },
};
