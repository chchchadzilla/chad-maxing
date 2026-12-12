import Lenis from "lenis";
// core/IO.ts
var IO = class {
	constructor({ scrollElements, rootMargin = "-1px -1px -1px -1px", root = null, IORaf }) {
		this.scrollElements = scrollElements;
		this.rootMargin = rootMargin;
		this.root = root;
		this.IORaf = IORaf;
		this._init();
	}
	/**
	* Lifecyle - Initialize Intersection Observer.
	*
	* @private
	*/
	_init() {
		const observerOptions = {
			root: this.root,
			rootMargin: this.rootMargin
		};
		const onIntersect = (entries) => {
			entries.forEach((entry) => {
				const $targetItem = this.scrollElements.find((item) => item.$el === entry.target);
				if (entry.isIntersecting) {
					if ($targetItem) $targetItem.isAlreadyIntersected = true;
					this._setInview(entry);
				} else if ($targetItem && $targetItem.isAlreadyIntersected) this._setOutOfView(entry);
			});
		};
		this.observer = new IntersectionObserver(onIntersect, observerOptions);
		for (const scrollElement of this.scrollElements) {
			const $scrollElement = scrollElement.$el;
			this.observe($scrollElement);
		}
	}
	/**
	* Lifecyle - Destroy Intersection Observer.
	*/
	destroy() {
		this.observer.disconnect();
	}
	/**
	* Subscribe element to the Intersection Observer.
	*
	* @param {HTMLElement} $scrollElement - DOM Element to observe.
	*/
	observe($scrollElement) {
		if (!$scrollElement) return;
		this.observer.observe($scrollElement);
	}
	/**
	* Unsubscribe element to the Intersection Observer.
	*
	* @param {HTMLElement} $scrollElement - DOM Element to unobserve.
	*/
	unobserve($scrollElement) {
		if (!$scrollElement) return;
		this.observer.unobserve($scrollElement);
		this.scrollElements = this.scrollElements.filter((scrollElement) => scrollElement.$el !== $scrollElement);
	}
	/**
	* Find ScrollElementReference instance and trigger inview callbacks.
	*
	* @private
	*
	* @param {IntersectionObserverEntry} entry - DOM Element to observe.
	*/
	_setInview(entry) {
		const scrollElement = this.scrollElements.find((scrollElement) => scrollElement.$el === entry.target);
		this.IORaf && scrollElement?.setInteractivityOn();
		!this.IORaf && scrollElement?.setInview();
	}
	/**
	* Find ScrollElementReference instance and trigger out of view callbacks.
	*
	* @private
	*
	* @param {IntersectionObserverEntry} entry - DOM Element to observe.
	*/
	_setOutOfView(entry) {
		const scrollElement = this.scrollElements.find((scrollElement) => scrollElement.$el === entry.target);
		this.IORaf && scrollElement?.setInteractivityOff();
		!this.IORaf && scrollElement?.setOutOfView();
		if (!scrollElement?.attributes.scrollRepeat && !this.IORaf) this.unobserve(entry.target);
	}
};
// utils/maths.ts
/**
* Clamp a value to fit within a specific range (ex: clamp(0, 100, -12) --> 0).
*
* @param {number} min   - Minimum value expected.
* @param {number} max   - Maximum value expected.
* @param {number} value - Current value.
*
* @returns {number} - Clamped value.
*/
function clamp(min, max, value) {
	return value < min ? min : value > max ? max : value;
}
/**
* Map one range to another (ex: mapRange(-10, 10, 0, 100, 5) --> 75).
*
* @param {number} inMin  - Current minimum value.
* @param {number} inMax  - Current maximum value.
* @param {number} outMin - Maximum value expected.
* @param {number} outMax - Maximum value expected.
* @param {number} value  - Current value.
*
* @returns {number} - New value that should be between minimum value expected and maximum value.
*/
function mapRange(inMin, inMax, outMin, outMax, value) {
	const inRange = inMax - inMin;
	const outRange = outMax - outMin;
	return outMin + ((value - inMin) / inRange * outRange || 0);
}
/**
* Map a number within a range to a progress between 0 to 1 (ex: normalize(100, 200, 150) --> 0.5).
*
* @param {number} min   - Current minimum value.
* @param {number} max   - Current maximum value.
* @param {number} value - Current value.
*
* @returns {number} - New value that should be between 0 and 1.
*/
function normalize(min, max, value) {
	return mapRange(min, max, 0, 1, value);
}
/**
* Get closest number from an array.
*
* @param {number[]} array  - Numbers array.
* @param {number}   target - Reference value.
*
* @returns {number} - Closest number.
*/
function closestNumber(array, target) {
	return array.reduce((prev, curr) => {
		return Math.abs(curr - target) < Math.abs(prev - target) ? curr : prev;
	});
}
/**
* Frame rate independent lerp (ex: damp(0, 100, 0.1, 1 / 60) --> 10).
*
* @param {number} current   - Current value.
* @param {number} target    - Target value.
* @param {number} factor    - Lerp factor applied per frame at 60 fps.
* @param {number} deltaTime - Time elapsed since the last frame, in seconds.
*
* @returns {number} - Value moved toward the target.
*/
function damp(current, target, factor, deltaTime) {
	return current + (target - current) * (1 - (1 - factor) ** (deltaTime * 60));
}
// core/ScrollElement.ts
/** Constants */
const INVIEW_CLASS = "is-inview";
const PROGRESS_CSS_VAR = "--progress";
/** Distance in px under which a delayed element snaps to its target */
const DELAY_SETTLE_EPSILON = .01;
/** Minimum share of the element's screen motion that trails, so a delay works without data-scroll-speed */
const DELAY_TRAIL_FLOOR = .25;
/** Soft limit of the trail, as a fraction of the viewport */
const DELAY_TRAIL_LIMIT = .25;
/**
* Parse `data-scroll-delay` as a lerp factor.
*
* @param {string} [value] - Attribute value.
*
* @returns {?number} - Factor between 0 and 1 excluded, null otherwise.
*/
function parseScrollDelay(value) {
	const delay = parseFloat(value ?? "");
	return delay > 0 && delay < 1 ? delay : null;
}
var ScrollElement = class {
	constructor({ $el, id, subscribeElementUpdateFn, unsubscribeElementUpdateFn, needRaf, scrollOrientation, lenisInstance, enableTouchSpeed, legacyTriggers }) {
		this.startPositionHandlers = {
			start: (offsetStart, wSize, viewport) => offsetStart - wSize + viewport,
			middle: (offsetStart, wSize, viewport, size) => offsetStart - wSize + viewport + size * .5,
			end: (offsetStart, wSize, viewport, size) => offsetStart - wSize + viewport + size,
			fold: () => 0
		};
		this.endPositionHandlers = {
			start: (offsetStart, viewport) => offsetStart - viewport,
			middle: (offsetStart, viewport, size) => offsetStart - viewport + size * .5,
			end: (offsetStart, viewport, size) => offsetStart - viewport + size
		};
		this.$el = $el;
		this.id = id;
		this.needRaf = needRaf;
		this.scrollOrientation = scrollOrientation;
		this.lenisInstance = lenisInstance;
		this.legacyTriggers = legacyTriggers;
		this.subscribeElementUpdateFn = subscribeElementUpdateFn;
		this.unsubscribeElementUpdateFn = unsubscribeElementUpdateFn;
		this.attributes = {
			scrollClass: this.$el.dataset["scrollClass"] ?? INVIEW_CLASS,
			scrollOffset: this.$el.dataset["scrollOffset"] ?? "0,0",
			scrollPosition: this.$el.dataset["scrollPosition"] ?? "start,end",
			scrollCssProgress: this.$el.dataset["scrollCssProgress"] !== void 0,
			scrollEventProgress: this.$el.dataset["scrollEventProgress"] ?? null,
			scrollSpeed: this.$el.dataset["scrollSpeed"] !== void 0 ? parseFloat(this.$el.dataset["scrollSpeed"]) : null,
			scrollRepeat: this.$el.dataset["scrollRepeat"] !== void 0,
			scrollCall: this.$el.dataset["scrollCall"] ?? null,
			scrollIgnoreFold: this.$el.dataset["scrollIgnoreFold"] !== void 0,
			scrollEnableTouchSpeed: enableTouchSpeed || this.$el.dataset["scrollEnableTouchSpeed"] !== void 0,
			scrollDelay: parseScrollDelay(this.$el.dataset["scrollDelay"])
		};
		this.intersection = {
			start: 0,
			end: 0
		};
		this.triggerIntersection = {
			start: 0,
			end: 0
		};
		this.metrics = {
			offsetStart: 0,
			offsetEnd: 0,
			bcr: {}
		};
		this.currentScroll = this.lenisInstance.scroll;
		this.translateValue = 0;
		this.targetTranslateValue = 0;
		this.lastProgress = null;
		this.isInview = false;
		this.isInteractive = false;
		this.isAlreadyIntersected = false;
		this.isInFold = false;
		this.isFirstResize = true;
		this.isFirstRender = true;
		this.isSettling = false;
		this.delayedScroll = this.currentScroll;
		this.isReturning = false;
		this.returnOffset = 0;
		this.isTranslated = false;
		this.getWindowSize = this.scrollOrientation === "vertical" ? () => this.lenisInstance.dimensions.height : () => this.lenisInstance.dimensions.width;
		this.getMetricsStart = this.scrollOrientation === "vertical" ? (bcr) => bcr.top : (bcr) => bcr.left;
		this.getMetricsSize = this.scrollOrientation === "vertical" ? (bcr) => bcr.height : (bcr) => bcr.width;
		this._init();
	}
	/**
	* Lifecyle - Initialize progress tracking.
	*
	* @private
	*/
	_init() {
		if (!this.needRaf) return;
		this._resize();
	}
	/**
	* Callback - Resize callback
	*/
	onResize({ currentScroll }) {
		this.currentScroll = currentScroll;
		this._resize();
	}
	/**
	* Callback - RAF callback
	*/
	onRender({ currentScroll, smooth, reducedMotion, deltaTime }) {
		const wSize = this.getWindowSize();
		this.currentScroll = currentScroll;
		this.isTranslated = !reducedMotion && (this.attributes.scrollEnableTouchSpeed || smooth);
		this._computeProgress();
		if (!this._getParallaxSpeed() && !this.attributes.scrollDelay) return;
		if (!this.isTranslated) {
			if (this.translateValue) this.$el.style.transform = `translate3d(0, 0, 0)`;
			this.translateValue = 0;
			this.targetTranslateValue = 0;
			this.isFirstRender = true;
			this.isReturning = false;
			this.returnOffset = 0;
			this._stopSettling();
			return;
		}
		this.targetTranslateValue = this._getParallaxTranslate(this._getParallaxProgress(this.currentScroll), wSize);
		if (this.attributes.scrollDelay) this._applyDelay(this.attributes.scrollDelay, wSize, deltaTime);
		else this.translateValue = this.targetTranslateValue;
		this.$el.style.transform = this.scrollOrientation === "vertical" ? `translate3d(0, ${this.translateValue}px, 0)` : `translate3d(${this.translateValue}px, 0, 0)`;
	}
	/**
	* Inview callback
	*/
	setInview() {
		if (this.isInview) return;
		this.isInview = true;
		this.$el.classList.add(this.attributes.scrollClass);
		const way = "enter";
		const from = this._getScrollCallFrom();
		this.attributes.scrollCall && this._dispatchCall(way, from);
	}
	/**
	* Out of view callback
	*/
	setOutOfView() {
		if (!(this.isInview && this.attributes.scrollRepeat)) return;
		this.isInview = false;
		this.$el.classList.remove(this.attributes.scrollClass);
		const way = "leave";
		const from = this._getScrollCallFrom();
		this.attributes.scrollCall && this._dispatchCall(way, from);
	}
	/**
	* Switch interactivity on to subscribe the instance to the RAF
	* and start calculations.
	*/
	setInteractivityOn() {
		if (this.isInteractive) return;
		this.isInteractive = true;
		if (this.isSettling) {
			this.isSettling = false;
			return;
		}
		this.isReturning = this.attributes.scrollDelay !== null && !this.isFirstRender;
		this.subscribeElementUpdateFn(this);
	}
	/**
	* Switch interactivity on when the element lies within a viewport of the
	* screen at this scroll, like the default RAF root margin, without waiting
	* for the IntersectionObserver.
	*
	* @param {number} scroll - Scroll value of the frame about to render.
	*/
	syncInteractivity(scroll) {
		const wSize = this.getWindowSize();
		if (this.metrics.offsetEnd > scroll - wSize && this.metrics.offsetStart < scroll + 2 * wSize) this.setInteractivityOn();
	}
	/**
	* Switch interactivity off to unsubscribe the instance to the RAF
	* and stop calculations.
	*/
	setInteractivityOff() {
		if (!this.isInteractive) return;
		this.isInteractive = false;
		if (this.attributes.scrollDelay && Math.abs(this.targetTranslateValue - this.translateValue) > DELAY_SETTLE_EPSILON) this.isSettling = true;
		else this.unsubscribeElementUpdateFn(this);
		this.lastProgress !== null && this._computeProgress(closestNumber([0, 1], this.lastProgress));
	}
	/**
	* Move translateValue toward targetTranslateValue by following a delayed scroll.
	*
	* The parallax is computed on the delayed scroll. When it trails less than
	* DELAY_TRAIL_FLOOR of the screen motion, a share of the page scroll trails too.
	*
	* @private
	*
	* @param {number} factor    - Lerp factor from data-scroll-delay.
	* @param {number} wSize     - Viewport size on the scroll axis.
	* @param {number} deltaTime - Time elapsed since the last frame, in seconds.
	*/
	_applyDelay(factor, wSize, deltaTime) {
		if (this.isFirstRender) {
			this.isFirstRender = false;
			this.delayedScroll = this.currentScroll;
		} else this.delayedScroll = damp(this.delayedScroll, this.currentScroll, factor, deltaTime);
		const trailShare = Math.max(0, DELAY_TRAIL_FLOOR - this._getParallaxShare(wSize));
		const trailLimit = DELAY_TRAIL_LIMIT * wSize;
		if (trailShare && trailLimit) {
			const lagLimit = 1.5 * trailLimit / trailShare;
			this.delayedScroll = this.currentScroll - clamp(-lagLimit, lagLimit, this.currentScroll - this.delayedScroll);
		}
		if (Math.abs(this.currentScroll - this.delayedScroll) <= DELAY_SETTLE_EPSILON && !this.isReturning && !this.returnOffset) {
			this.delayedScroll = this.currentScroll;
			this.translateValue = this.targetTranslateValue;
			this._stopSettling();
			return;
		}
		const trail = trailShare * (this.currentScroll - this.delayedScroll);
		const delayedTranslateValue = (trailLimit ? trailLimit * Math.tanh(trail / trailLimit) : trail) + this._getParallaxTranslate(this._getParallaxProgress(this.delayedScroll), wSize);
		if (this.isReturning) {
			this.isReturning = false;
			this.returnOffset = trailShare && !this._canJumpUnseen(wSize, this.translateValue, delayedTranslateValue) ? this.translateValue - delayedTranslateValue : 0;
		}
		this.translateValue = delayedTranslateValue + this.returnOffset;
		this.returnOffset = damp(this.returnOffset, 0, factor, deltaTime);
		if (Math.abs(this.returnOffset) <= DELAY_SETTLE_EPSILON) this.returnOffset = 0;
		if (this.isSettling && this._canJumpUnseen(wSize, this.translateValue, this.targetTranslateValue)) {
			this.delayedScroll = this.currentScroll;
			this.translateValue = this.targetTranslateValue;
			this.returnOffset = 0;
			this._stopSettling();
		}
	}
	/**
	* Whether the element can jump between two translations without being seen.
	*
	* Checks the displayed position rather than the RAF margin, which can be
	* smaller than the trail. Both translations must put the element out of the
	* viewport, on the same side, so the jump never crosses it.
	*
	* @private
	*
	* @param {number} wSize - Viewport size on the scroll axis.
	* @param {number} from  - Translation the element jumps from.
	* @param {number} to    - Translation the element jumps to.
	*/
	_canJumpUnseen(wSize, from, to) {
		const start = this.metrics.offsetStart - this.currentScroll;
		const end = start + this.getMetricsSize(this.metrics.bcr);
		return start + Math.min(from, to) >= wSize || end + Math.max(from, to) <= 0;
	}
	/**
	* Parallax speed from data-scroll-speed, null when it sets no parallax.
	*
	* @private
	*/
	_getParallaxSpeed() {
		const { scrollSpeed } = this.attributes;
		return scrollSpeed && !Number.isNaN(scrollSpeed) ? scrollSpeed : null;
	}
	/**
	* Parallax progress for a scroll, on the element's natural position.
	*
	* @private
	*
	* @param {number} scroll - Scroll value.
	*/
	_getParallaxProgress(scroll) {
		return clamp(0, 1, normalize(this.intersection.start, this.intersection.end, scroll));
	}
	/**
	* Parallax translation for a progress, 0 without data-scroll-speed.
	*
	* @private
	*
	* @param {number} progress - Element progress.
	* @param {number} wSize    - Viewport size on the scroll axis.
	*/
	_getParallaxTranslate(progress, wSize) {
		const scrollSpeed = this._getParallaxSpeed();
		if (!scrollSpeed) return 0;
		if (this.isInFold) return Math.max(0, progress) * wSize * scrollSpeed * -1;
		return mapRange(0, 1, -1, 1, progress) * wSize * scrollSpeed * -1;
	}
	/**
	* Parallax px per scroll px, negative when the element moves slower than the page.
	*
	* @private
	*
	* @param {number} wSize - Viewport size on the scroll axis.
	*/
	_getParallaxShare(wSize) {
		const scrollSpeed = this._getParallaxSpeed();
		if (!scrollSpeed) return 0;
		const range = this.intersection.end - this.intersection.start;
		return (this.isInFold ? 1 : 2) * wSize * scrollSpeed / range;
	}
	/**
	* Unsubscribe a settling element from the RAF.
	*
	* @private
	*/
	_stopSettling() {
		if (!this.isSettling) return;
		this.isSettling = false;
		this.unsubscribeElementUpdateFn(this);
	}
	/**
	* Resize method that compute the element's values.
	*
	* @private
	*/
	_resize() {
		this.metrics.bcr = this.$el.getBoundingClientRect();
		this._computeMetrics();
		this._computeIntersection();
		if (this.isFirstResize) {
			this.isFirstResize = false;
			if (this.isInFold) this.setInview();
		}
	}
	/**
	* Compute element's offsets and determine if the element is in fold.
	*
	* @private
	*/
	_computeMetrics() {
		const wSize = this.getWindowSize();
		const metricsStart = this.getMetricsStart(this.metrics.bcr);
		const metricsSize = this.getMetricsSize(this.metrics.bcr);
		this.metrics.offsetStart = this.currentScroll + metricsStart - this.translateValue;
		this.metrics.offsetEnd = this.metrics.offsetStart + metricsSize;
		if (this.metrics.offsetStart < wSize && !this.attributes.scrollIgnoreFold) this.isInFold = true;
		else this.isInFold = false;
	}
	/**
	* Compute intersection values depending on the context.
	* Uses handler-based approach for cleaner, more maintainable code.
	*
	* @private
	*/
	_computeIntersection() {
		const wSize = this.getWindowSize();
		const metricsSize = this.getMetricsSize(this.metrics.bcr);
		const offset = this.attributes.scrollOffset.split(",");
		const offsetStart = offset[0]?.trim() ?? "0";
		const offsetEnd = offset[1]?.trim() ?? "0";
		const scrollPosition = this.attributes.scrollPosition.split(",");
		let scrollPositionStart = scrollPosition[0]?.trim() ?? "start";
		const scrollPositionEnd = scrollPosition[1]?.trim() ?? "end";
		const viewportStart = offsetStart.includes("%") ? wSize * parseInt(offsetStart.replace("%", "").trim()) * .01 : parseInt(offsetStart);
		const viewportEnd = offsetEnd.includes("%") ? wSize * parseInt(offsetEnd.replace("%", "").trim()) * .01 : parseInt(offsetEnd);
		if (this.isInFold) scrollPositionStart = "fold";
		const startHandler = this.startPositionHandlers[scrollPositionStart];
		this.intersection.start = startHandler ? startHandler(this.metrics.offsetStart, wSize, viewportStart, metricsSize) : this.metrics.offsetStart - wSize + viewportStart;
		const endHandler = this.endPositionHandlers[scrollPositionEnd];
		this.intersection.end = endHandler ? endHandler(this.metrics.offsetStart, viewportEnd, metricsSize) : this.metrics.offsetStart - viewportEnd + metricsSize;
		if (this.intersection.end <= this.intersection.start) switch (scrollPositionEnd) {
			case "start":
				this.intersection.end = this.intersection.start + 1;
				break;
			case "middle":
				this.intersection.end = this.intersection.start + metricsSize * .5;
				break;
			case "end":
				this.intersection.end = this.intersection.start + metricsSize;
				break;
			default: this.intersection.end = this.intersection.start + 1;
		}
		this._computeTriggerIntersection(wSize);
	}
	/**
	* Compute the scroll values where the displayed element meets the intersection.
	*
	* @private
	*
	* @param {number} wSize - Viewport size on the scroll axis.
	*/
	_computeTriggerIntersection(wSize) {
		if (this.legacyTriggers || !this._getParallaxSpeed()) {
			this.triggerIntersection.start = this.intersection.start;
			this.triggerIntersection.end = this.intersection.end;
			return;
		}
		this.triggerIntersection.start = this._getDisplayedTriggerScroll(this.intersection.start, wSize, true);
		this.triggerIntersection.end = this._getDisplayedTriggerScroll(this.intersection.end, wSize, false);
	}
	/**
	* Scroll where the displayed element reaches a natural trigger scroll.
	*
	* Solves scroll - translate(scroll) = naturalScroll. The parallax is linear
	* inside the intersection and constant outside, so each piece solves directly.
	* When the element stops or moves backward on screen, several scrolls match:
	* an entry keeps the first one, an exit the last one.
	*
	* @private
	*
	* @param {number}  naturalScroll - Trigger scroll on the natural position.
	* @param {number}  wSize         - Viewport size on the scroll axis.
	* @param {boolean} isEntry       - Whether the trigger starts the intersection.
	*/
	_getDisplayedTriggerScroll(naturalScroll, wSize, isEntry) {
		const { start, end } = this.intersection;
		const startTranslate = this._getParallaxTranslate(0, wSize);
		const endTranslate = this._getParallaxTranslate(1, wSize);
		const insideSlope = 1 - (endTranslate - startTranslate) / (end - start);
		const beforeScroll = naturalScroll + startTranslate;
		const insideScroll = start + (naturalScroll - start + startTranslate) / insideSlope;
		const afterScroll = naturalScroll + endTranslate;
		const isBefore = beforeScroll <= start;
		const isInside = insideScroll >= start && insideScroll <= end;
		const isAfter = afterScroll >= end;
		if (isEntry) {
			if (isBefore) return beforeScroll;
			return isInside ? insideScroll : afterScroll;
		}
		if (isAfter) return afterScroll;
		return isInside ? insideScroll : beforeScroll;
	}
	/**
	* Intersection that drives the progress and triggers, on the displayed position.
	*
	* @private
	*/
	_getTriggerIntersection() {
		return this.isTranslated ? this.triggerIntersection : this.intersection;
	}
	/**
	* Compute the scroll progress of the element depending
	* on its intersection values.
	*
	* @private
	*
	* @param {number} [forcedProgress] - Value to force progress.
	*/
	_computeProgress(forcedProgress) {
		const { start, end } = this._getTriggerIntersection();
		const progress = forcedProgress ?? clamp(0, 1, normalize(start, end, this.currentScroll));
		if (progress !== this.lastProgress) {
			this.lastProgress = progress;
			this.attributes.scrollCssProgress && this._setCssProgress(progress);
			this.attributes.scrollEventProgress && this._setCustomEventProgress(progress);
			progress > 0 && progress < 1 && this.setInview();
			progress === 0 && !this.isInFold && this.setOutOfView();
			progress === 1 && this.setOutOfView();
		}
	}
	/**
	* Set the element's progress to a specific css variable.
	*
	* @private
	*
	* @param {number} [currentProgress] - Progress value.
	*/
	_setCssProgress(currentProgress = 0) {
		this.$el.style.setProperty(PROGRESS_CSS_VAR, currentProgress.toString());
	}
	/**
	* Set the element's progress to the custom event listeners.
	*
	* @private
	*
	* @param {number} [currentProgress] - Progress value.
	*/
	_setCustomEventProgress(currentProgress = 0) {
		const customEventName = this.attributes.scrollEventProgress;
		if (!customEventName) return;
		const customEvent = new CustomEvent(customEventName, { detail: {
			target: this.$el,
			progress: currentProgress
		} });
		window.dispatchEvent(customEvent);
	}
	/**
	* Function to get scroll call from.
	*
	* @private
	*/
	_getScrollCallFrom() {
		const { start, end } = this._getTriggerIntersection();
		return start === closestNumber([start, end], this.currentScroll) ? "start" : "end";
	}
	/**
	* Lifecyle - Destroy and cleanup the scroll element.
	*
	* Removes all CSS modifications and clears references to prevent memory leaks.
	*/
	destroy() {
		if (this.attributes.scrollCssProgress) this.$el.style.removeProperty(PROGRESS_CSS_VAR);
		if (this.attributes.scrollSpeed) this.$el.style.removeProperty("transform");
		if (this.isInview && this.attributes.scrollClass) this.$el.classList.remove(this.attributes.scrollClass);
	}
	/**
	* Function to dispatch a custom event.
	*
	* @private
	*
	* @param {string} way - Enter or leave.
	* @param {string} from - Start or end.
	*/
	_dispatchCall(way, from) {
		const customEventName = this.attributes.scrollCall;
		if (!customEventName) return;
		const customEvent = new CustomEvent(customEventName, { detail: {
			target: this.$el,
			way,
			from
		} });
		window.dispatchEvent(customEvent);
	}
};
// core/Core.ts
/** Defined attributes that need a requestAnimationFrame */
const ATTRIBUTES_THAT_NEED_RAF = [
	"scrollOffset",
	"scrollPosition",
	"scrollCssProgress",
	"scrollEventProgress",
	"scrollSpeed",
	"scrollDelay"
];
/** Default root margins */
const TRIGGER_ROOT_MARGIN = "-1px -1px -1px -1px";
const RAF_ROOT_MARGIN = "100% 100% 100% 100%";
/** Default scroll attribute values */
const DEFAULT_SCROLL_OFFSET = "0,0";
const DEFAULT_SCROLL_POSITION = "start,end";
var Core = class {
	constructor({ $el, triggerRootMargin, rafRootMargin, scrollOrientation, lenisInstance, enableTouchSpeed, legacyTriggers }) {
		if (!$el) {
			console.error("Please provide a DOM Element as scrollContainer");
			return;
		}
		this.$scrollContainer = $el;
		this.lenisInstance = lenisInstance;
		this.scrollOrientation = scrollOrientation;
		this.enableTouchSpeed = enableTouchSpeed;
		this.legacyTriggers = legacyTriggers;
		this.triggerRootMargin = triggerRootMargin ?? TRIGGER_ROOT_MARGIN;
		this.rafRootMargin = rafRootMargin ?? RAF_ROOT_MARGIN;
		this.scrollElements = [];
		this.triggeredScrollElements = [];
		this.RAFScrollElements = [];
		this.scrollElementsToUpdate = [];
		this.lastScroll = null;
		this._init();
	}
	/**
	* Lifecyle - Initialize the core.
	*
	* @private
	*/
	_init() {
		const $scrollElements = this.$scrollContainer.querySelectorAll("[data-scroll]");
		const $scrollElementsArr = this.toElementArray($scrollElements);
		this._subscribeScrollElements($scrollElementsArr);
		const ioRoot = this.lenisInstance.options.wrapper === window ? null : this.lenisInstance.options.wrapper;
		this.IOTriggerInstance = new IO({
			scrollElements: [...this.triggeredScrollElements],
			root: ioRoot,
			rootMargin: this.triggerRootMargin,
			IORaf: false
		});
		this.IORafInstance = new IO({
			scrollElements: [...this.RAFScrollElements],
			root: ioRoot,
			rootMargin: this.rafRootMargin,
			IORaf: true
		});
	}
	/**
	* Lifecyle - Destroy core.
	*/
	destroy() {
		this.IOTriggerInstance.destroy();
		this.IORafInstance.destroy();
		this._unsubscribeAllScrollElements();
	}
	/**
	* Callback - Resize callback.
	*/
	onResize(values) {
		for (const scrollElement of this.RAFScrollElements) scrollElement.onResize(values);
	}
	/**
	* Callback - RAF callback.
	*/
	onRender(values) {
		const { currentScroll } = values;
		const wSize = this.scrollOrientation === "vertical" ? this.lenisInstance.dimensions.height : this.lenisInstance.dimensions.width;
		if (this.lastScroll !== null && Math.abs(currentScroll - this.lastScroll) > wSize) for (const scrollElement of this.RAFScrollElements) scrollElement.syncInteractivity(currentScroll);
		this.lastScroll = currentScroll;
		for (const scrollElement of this.scrollElementsToUpdate) scrollElement.onRender(values);
	}
	/**
	* Remove items from lists of scroll elements and compute all new values.
	*
	* @param {HTMLElement} $oldContainer - HTMLElement that contains data-scroll elements to unsubscribe
	*/
	removeScrollElements($oldContainer) {
		const $scrollElementsToRemove = $oldContainer.querySelectorAll("[data-scroll]");
		if (!$scrollElementsToRemove.length) return;
		const $scrollElementsToRemoveSet = new Set(Array.from($scrollElementsToRemove));
		this.triggeredScrollElements = this.triggeredScrollElements.filter((scrollElement) => {
			if (!$scrollElementsToRemoveSet.has(scrollElement.$el)) return true;
			this.IOTriggerInstance.unobserve(scrollElement.$el);
			return false;
		});
		this.RAFScrollElements = this.RAFScrollElements.filter((scrollElement) => {
			if (!$scrollElementsToRemoveSet.has(scrollElement.$el)) return true;
			this.IORafInstance.unobserve(scrollElement.$el);
			return false;
		});
		$scrollElementsToRemove.forEach(($scrollElement) => {
			const targetScrollElementToUpdate = this.scrollElementsToUpdate.find((scrollElement) => scrollElement.$el === $scrollElement);
			const targetScrollElement = this.scrollElements.find((scrollElement) => scrollElement.$el === $scrollElement);
			if (targetScrollElementToUpdate) this._unsubscribeElementUpdate(targetScrollElementToUpdate);
			if (targetScrollElement) this.scrollElements = this.scrollElements.filter((scrollElementItem) => scrollElementItem.id !== targetScrollElement.id);
		});
	}
	/**
	* Add items to lists of scroll elements and compute all new values.
	*
	* @param {HTMLElement} $newContainer - HTMLElement that contains data-scroll elements to subscribe
	*/
	addScrollElements($newContainer) {
		const $scrollElements = $newContainer.querySelectorAll("[data-scroll]");
		const ids = [];
		this.scrollElements.forEach((scrollElement) => {
			ids.push(scrollElement.id);
		});
		const fromIndex = Math.max(...ids, 0) + 1;
		const $scrollElementsArr = this.toElementArray($scrollElements);
		this._subscribeScrollElements($scrollElementsArr, fromIndex, true);
	}
	/**
	* Create a ScrollElement instance for each elements with
	* `data-scroll` attribute.
	*
	* @private
	*
	* @param {HTMLElement[]} $scrollElements - List of elements that need
	*     to be regarded.
	*/
	_subscribeScrollElements($scrollElements, fromIndex = 0, toObserve = false) {
		for (let index = 0; index < $scrollElements.length; index++) {
			const $scrollElement = $scrollElements[index];
			const needRaf = this._checkRafNeeded($scrollElement);
			const scrollElementInstance = new ScrollElement({
				$el: $scrollElement,
				id: fromIndex + index,
				scrollOrientation: this.scrollOrientation,
				lenisInstance: this.lenisInstance,
				enableTouchSpeed: this.enableTouchSpeed,
				legacyTriggers: this.legacyTriggers,
				subscribeElementUpdateFn: this._subscribeElementUpdate.bind(this),
				unsubscribeElementUpdateFn: this._unsubscribeElementUpdate.bind(this),
				needRaf
			});
			this.scrollElements.push(scrollElementInstance);
			if (needRaf) {
				this.RAFScrollElements.push(scrollElementInstance);
				if (toObserve) {
					this.IORafInstance.scrollElements.push(scrollElementInstance);
					this.IORafInstance.observe(scrollElementInstance.$el);
				}
			} else {
				this.triggeredScrollElements.push(scrollElementInstance);
				if (toObserve) {
					this.IOTriggerInstance.scrollElements.push(scrollElementInstance);
					this.IOTriggerInstance.observe(scrollElementInstance.$el);
				}
			}
		}
	}
	/**
	* Clear all ScrollElement arrays.
	*
	* @private
	*/
	_unsubscribeAllScrollElements() {
		for (const scrollElement of this.scrollElements) scrollElement.destroy();
		this.scrollElements = [];
		this.RAFScrollElements = [];
		this.triggeredScrollElements = [];
		this.scrollElementsToUpdate = [];
	}
	/**
	* Subscribe ScrollElement instance that needs to be updated.
	*
	* @private
	*
	* @param {ScrollElement} scrollElement - ScrollElement instance inview
	*     that needs to be updated.
	*/
	_subscribeElementUpdate(scrollElement) {
		this.scrollElementsToUpdate.push(scrollElement);
	}
	/**
	* Unscribe ScrollElement instance that doesn't need to be updated.
	*
	* @private
	*
	* @param {ScrollElement} scrollElement - The updated ScrollElement instance
	*     out of view now.
	*/
	_unsubscribeElementUpdate(scrollElement) {
		this.scrollElementsToUpdate = this.scrollElementsToUpdate.filter((scrollElementToUpdate) => scrollElementToUpdate.id !== scrollElement.id);
	}
	/**
	* Convert NodeListOf<Element> to HTMLElement array.
	*
	* @private
	*
	* @param {NodeListOf<Element>} elements - The NodeList to convert.
	*
	* @returns {HTMLElement[]}
	*/
	toElementArray(elements) {
		return Array.from(elements);
	}
	/**
	* Check if a DOM Element need a requestAnimationFrame to be used.
	*
	* @private
	*
	* @param {HTMLElement} $scrollElement - The element that needs to be checked.
	*
	* @returns {boolean}
	*/
	_checkRafNeeded($scrollElement) {
		let attributesThatNeedRaf = [...ATTRIBUTES_THAT_NEED_RAF];
		const removeAttribute = (attributeToRemove) => {
			attributesThatNeedRaf = attributesThatNeedRaf.filter((attribute) => attribute !== attributeToRemove);
		};
		if ($scrollElement.dataset.scrollOffset) {
			if ($scrollElement.dataset.scrollOffset.split(",").map((test) => test.replace("%", "").trim()).join(",") !== DEFAULT_SCROLL_OFFSET) return true;
			else removeAttribute("scrollOffset");
		} else removeAttribute("scrollOffset");
		if ($scrollElement.dataset.scrollPosition) {
			if ($scrollElement.dataset.scrollPosition.split(",").map((position) => position.trim()).join(",") !== DEFAULT_SCROLL_POSITION) return true;
			else removeAttribute("scrollPosition");
		} else removeAttribute("scrollPosition");
		if ($scrollElement.dataset.scrollSpeed && !isNaN(parseFloat($scrollElement.dataset.scrollSpeed))) return true;
		else removeAttribute("scrollSpeed");
		for (const attribute of attributesThatNeedRaf) if (attribute in $scrollElement.dataset) return true;
		return false;
	}
};
// package.json
var version = "5.1.2";
// index.ts
/** Longest frame step in seconds, so a frame after a hidden tab doesn't jump */
const MAX_DELTA_TIME = .1;
/**
* Locomotive Scroll
*
* Detection of elements in viewport & smooth scrolling with parallax.
*
* Inspired by
* {@link https://github.com/locomotivemtl/locomotive-scroll locomotive-scroll.js}
* and built around
* {@link https://github.com/darkroomengineering/lenis lenis.js}.
*/
var LocomotiveScroll = class {
	constructor({ lenisOptions = {}, triggerRootMargin, rafRootMargin, autoStart = true, enableTouchSpeed = false, legacyTriggers = false, scrollCallback = () => {}, initCustomTicker, destroyCustomTicker } = {}) {
		this.lenisInstance = null;
		this.coreInstance = null;
		this.lastRenderTime = null;
		window.locomotiveScrollVersion = version;
		Object.assign(this, {
			lenisOptions,
			triggerRootMargin,
			rafRootMargin,
			autoStart,
			enableTouchSpeed,
			legacyTriggers,
			scrollCallback,
			initCustomTicker,
			destroyCustomTicker
		});
		this._onRenderBind = this._onRender.bind(this);
		this._onScrollToBind = this._onScrollTo.bind(this);
		this._onResizeBind = this._onResize.bind(this);
		this._onPointerChangeBind = this._onPointerChange.bind(this);
		this.rafPlaying = false;
		this.coarsePointerQuery = window.matchMedia("(pointer: coarse)");
		this.coarsePointerQuery.addEventListener("change", this._onPointerChangeBind);
		this.callbacksValues = {
			currentScroll: 0,
			smooth: !this.coarsePointerQuery.matches,
			reducedMotion: false,
			deltaTime: 0
		};
		this._init();
	}
	/**
	* Lifecyle - Initialize instance.
	*
	* @private
	*/
	_init() {
		this.lenisInstance = new Lenis({ ...this.lenisOptions });
		if (this.scrollCallback) this.lenisInstance.on("scroll", this.scrollCallback);
		document.documentElement.setAttribute("data-scroll-orientation", this.lenisInstance.options.orientation);
		requestAnimationFrame(() => {
			this.coreInstance = new Core({
				$el: this.lenisInstance.rootElement,
				triggerRootMargin: this.triggerRootMargin,
				rafRootMargin: this.rafRootMargin,
				scrollOrientation: this.lenisInstance.options.orientation,
				lenisInstance: this.lenisInstance,
				enableTouchSpeed: this.enableTouchSpeed,
				legacyTriggers: this.legacyTriggers
			});
			this._bindEvents();
			if (this.initCustomTicker && !this.destroyCustomTicker) console.warn("initCustomTicker callback is declared, but destroyCustomTicker is not. Please pay attention. It could cause trouble.");
			else if (!this.initCustomTicker && this.destroyCustomTicker) console.warn("destroyCustomTicker callback is declared, but initCustomTicker is not. Please pay attention. It could cause trouble.");
			this.autoStart && this.start();
		});
	}
	/**
	* Lifecyle - Destroy instance.
	*/
	destroy() {
		this.stop();
		this._unbindEvents();
		this.coarsePointerQuery.removeEventListener("change", this._onPointerChangeBind);
		this.lenisInstance?.destroy();
		requestAnimationFrame(() => {
			this.coreInstance?.destroy();
		});
	}
	/**
	* Events - Subscribe events to listen.
	*/
	_bindEvents() {
		this._bindScrollToEvents();
		if (this.lenisInstance) {
			this._originalOnContentResize = this.lenisInstance.dimensions.onContentResize.bind(this.lenisInstance.dimensions);
			this.lenisInstance.dimensions.onContentResize = () => {
				this._originalOnContentResize?.();
				this._onResizeBind();
			};
		}
	}
	/**
	* Events - Unsubscribe listened events.
	*/
	_unbindEvents() {
		this._unbindScrollToEvents();
		if (this.lenisInstance) {
			if (this._originalOnContentResize) this.lenisInstance.dimensions.onContentResize = this._originalOnContentResize;
		}
	}
	/**
	* Events - Subscribe scrollTo events to listen.
	*/
	_bindScrollToEvents($container) {
		const $scrollToElements = ($container ? $container : this.lenisInstance?.rootElement)?.querySelectorAll("[data-scroll-to]");
		$scrollToElements?.length && $scrollToElements.forEach(($el) => {
			$el.addEventListener("click", this._onScrollToBind, false);
		});
	}
	/**
	* Events - Unsubscribe scrollTo listened events.
	*/
	_unbindScrollToEvents($container) {
		const $scrollToElements = ($container ? $container : this.lenisInstance?.rootElement)?.querySelectorAll("[data-scroll-to]");
		$scrollToElements?.length && $scrollToElements.forEach(($el) => {
			$el.removeEventListener("click", this._onScrollToBind, false);
		});
	}
	/**
	* Callback - Resize callback.
	*
	* Called synchronously after Lenis updates its dimensions via onContentResize.
	* All dimension values are already up-to-date when this executes.
	*/
	_onResize() {
		this._updateCallbacksValues();
		this.coreInstance?.onResize(this.callbacksValues);
	}
	/**
	* Callback - Primary pointer change, such as a tablet attached to a keyboard.
	*/
	_onPointerChange() {
		this.callbacksValues.smooth = !this.coarsePointerQuery.matches;
	}
	/**
	* Callback - Render callback.
	*/
	_onRender() {
		const now = performance.now();
		this.lenisInstance?.raf(now);
		this.callbacksValues.deltaTime = this.lastRenderTime === null ? 0 : Math.min((now - this.lastRenderTime) / 1e3, MAX_DELTA_TIME);
		this.lastRenderTime = now;
		this._updateCallbacksValues();
		this.coreInstance?.onRender(this.callbacksValues);
	}
	/**
	* Sync the values shared with scroll elements from Lenis.
	*
	* @private
	*/
	_updateCallbacksValues() {
		this.callbacksValues.currentScroll = this.lenisInstance?.scroll ?? 0;
		this.callbacksValues.reducedMotion = this.lenisInstance?.prefersReducedMotion ?? false;
	}
	/**
	* Callback - Scroll To callback.
	*/
	_onScrollTo(event) {
		event.preventDefault();
		const $target = event.currentTarget ?? null;
		if (!$target) return;
		const target = $target.getAttribute("data-scroll-to-href") || $target.getAttribute("href");
		const offset = $target.getAttribute("data-scroll-to-offset") || 0;
		const duration = $target.getAttribute("data-scroll-to-duration") || this.lenisInstance?.options.duration;
		target && this.scrollTo(target, {
			offset: typeof offset === "string" ? parseInt(offset) : offset,
			duration: typeof duration === "string" ? parseFloat(duration) : duration
		});
	}
	/**
	* Start RequestAnimationFrame that active Lenis smooth and scroll progress.
	*/
	start() {
		if (this.rafPlaying) return;
		this.lenisInstance?.start();
		this.rafPlaying = true;
		this.lastRenderTime = null;
		this.initCustomTicker ? this.initCustomTicker(this._onRenderBind) : this._raf();
	}
	/**
	* Stop RequestAnimationFrame that active Lenis smooth and scroll progress.
	*/
	stop() {
		if (!this.rafPlaying) return;
		this.lenisInstance?.stop();
		this.rafPlaying = false;
		this.destroyCustomTicker ? this.destroyCustomTicker(this._onRenderBind) : this.rafInstance && cancelAnimationFrame(this.rafInstance);
	}
	/**
	* Remove old scroll elements items and rebuild ScrollElements instances.
	*/
	removeScrollElements($oldContainer) {
		if (!$oldContainer) {
			console.error("Please provide a DOM Element as $oldContainer");
			return;
		}
		this._unbindScrollToEvents($oldContainer);
		this.coreInstance?.removeScrollElements($oldContainer);
	}
	/**
	* Add new scroll elements items and rebuild ScrollElements instances.
	*/
	addScrollElements($newContainer) {
		if (!$newContainer) {
			console.error("Please provide a DOM Element as $newContainer");
			return;
		}
		this.coreInstance?.addScrollElements($newContainer);
		requestAnimationFrame(() => {
			this._bindScrollToEvents($newContainer);
		});
	}
	/**
	* Trigger resize callback.
	*/
	resize() {
		this._onResizeBind();
	}
	/**
	* Trigger scroll to callback.
	*/
	scrollTo(target, options) {
		this.lenisInstance?.scrollTo(target, options);
	}
	/**
	* RequestAnimationFrame that active Lenis smooth and scroll progress.
	*
	* @private
	*
	*/
	_raf() {
		this._onRenderBind();
		this.rafInstance = requestAnimationFrame(() => this._raf());
	}
};
export { LocomotiveScroll as default };


//# sourceMappingURL=locomotive-scroll.mjs.map