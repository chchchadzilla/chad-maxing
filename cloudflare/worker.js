// The only server code in the project. Cloudflare's static asset hosting answers a Range request with the whole file,
// which stops the film from seeking and stops iOS from playing it at all. This Worker runs for /assets/video/* only
// (see run_worker_first in wrangler.jsonc) and answers Range requests properly. Everything else is served as plain files.
export default {
  async fetch(request, env) {
    const range = request.headers.get('Range');
    const headers = new Headers(request.headers); headers.delete('Range');
    const res = await env.ASSETS.fetch(new Request(request.url, { method: request.method, headers }));
    if (res.status !== 200) return res;
    const out = new Headers(res.headers); out.set('Accept-Ranges', 'bytes');
    const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || request.method !== 'GET' || (m[1] === '' && m[2] === '')) return new Response(res.body, { status: 200, headers: out });
    const buf = await res.arrayBuffer(), size = buf.byteLength;
    let start, end;
    if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }          // bytes=-500: the last 500
    else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
    if (start >= size || start > end) { out.set('Content-Range', `bytes */${size}`); return new Response(null, { status: 416, headers: out }); }
    out.set('Content-Range', `bytes ${start}-${end}/${size}`); out.set('Content-Length', String(end - start + 1));
    return new Response(buf.slice(start, end + 1), { status: 206, headers: out });
  },
};
