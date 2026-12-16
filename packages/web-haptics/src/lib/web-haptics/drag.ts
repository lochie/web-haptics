/**
 * Drag haptics: ticks while the pointer is dragged across an element.
 * The only haptic macOS Safari plays (Force Touch trackpads), and also works
 * on iOS Safari after a short hold.
 *
 * WebKit plays the switch haptic whenever a *trusted* pointer move during a
 * drag that started on an `<input switch>` puts the pointer on the other side
 * of the switch's midpoint ("pointer tracking"). There is no user-gesture
 * check, and the page may move the switch between moves. So: cover the
 * element with an invisible switch, and at each detent move the switch so the
 * pointer sits on the far side of its midpoint. The next real move flips it
 * and ticks.
 *
 * Limits (WebKit):
 * - Only horizontal movement counts.
 * - iOS starts tracking after the touch is held ~200 ms on the switch
 *   (`switchHeldDelay`, not skippable); a quick swipe instead toggles it on
 *   release (one tick). Tracking then starts from where the touch *began*
 *   (a snapshot), and each switch keeps its *first* touch for good (the hold
 *   timer is created once), so a fresh switch is used for every touch.
 * - At most one tick per move event, and only on a move (never while still).
 * - The element stops scrolling the page on iOS (the switch claims the touch).
 */

/**
 * iOS starts tracking 200 ms into a touch (`switchHeldDelay` in
 * `CheckboxSwitch::handleTouchEvent`). Until slightly after that, keep the
 * switch under the finger on its current side and don't flip. Otherwise a fast
 * swipe can cross the midpoint on the first tracked move: WebKit flips (and
 * ticks) without us knowing, and our `on` falls out of step with it.
 * Suggested from a physical-device test on iOS 27.2.1 (PR #43).
 */
const HOLD_MS = 205;

export interface DragOptions {
  /** Tick every `step` px of horizontal movement. Omit to only tick via `tick()`. */
  step?: number;
  /** Called on each automatic detent with its index (`Math.round(x / step)`). */
  onDetent?: (detent: number) => void;
}

export interface DragHaptics {
  /** Make the next pointer move of the current drag tick. */
  tick(): void;
  /** Remove the switch and listeners. */
  destroy(): void;
}

export function createDragHaptics(
  el: HTMLElement,
  options: DragOptions,
  onTick: () => void,
): DragHaptics {
  // Clipping layer, so the moved switch never catches taps outside `el`.
  const clip = document.createElement("div");
  clip.setAttribute("aria-hidden", "true");
  clip.dataset.webHaptics = "drag";
  Object.assign(clip.style, {
    position: "absolute",
    inset: "0",
    overflow: "hidden",
    pointerEvents: "none",
    borderRadius: "inherit",
    zIndex: "2147483647",
  });

  // The switch's own click/change/input are ours: keep them out of the app.
  const swallow = (event: Event) => event.stopPropagation();
  const makeSwitch = () => {
    const sw = document.createElement("input");
    sw.type = "checkbox";
    sw.setAttribute("switch", "");
    sw.tabIndex = -1;
    // Size with width/height, never transform: scaled switches don't track on
    // WebKit before mid-2026. Nearly (not fully) transparent, as tested.
    Object.assign(sw.style, {
      position: "absolute",
      top: "0",
      left: "0",
      width: "100%",
      height: "100%",
      margin: "0",
      opacity: "0.01",
      pointerEvents: "auto",
      cursor: "inherit",
      // Suggested in PR #43 against a touchcancel from vertical drift during
      // the 200 ms hold. Likely redundant (the switch's touchstart is already
      // default-handled, so the page shouldn't scroll) but harmless.
      touchAction: "none",
    });
    sw.style.setProperty("-webkit-tap-highlight-color", "transparent");
    for (const type of ["click", "change", "input"])
      sw.addEventListener(type, swallow);
    return sw;
  };
  let sw = makeSwitch();
  clip.appendChild(sw);

  const computed = getComputedStyle(el);
  const madeRelative = computed.position === "static";
  if (madeRelative) el.style.position = "relative";
  const madeIsolated = computed.isolation !== "isolate";
  if (madeIsolated) el.style.isolation = "isolate";
  el.appendChild(clip);

  let on = false; // the switch's state as WebKit will see it
  let x = 0; // last pointer x, relative to el
  let detent: number | null = null;
  let dragging = false;
  let touchStartedAt: number | null = null; // null for mouse drags: no hold
  const holding = () =>
    touchStartedAt !== null && performance.now() - touchStartedAt < HOLD_MS;

  const width = () => clip.clientWidth;
  // Pointer at 15% / 85% of the switch: on its "off" / "on" side.
  const place = (side: boolean) => {
    sw.style.left = `${x - (side ? 0.85 : 0.15) * width()}px`;
  };
  const pointerX = (event: MouseEvent | TouchEvent) => {
    const p = "touches" in event ? event.touches[0] : event;
    return p ? p.clientX - clip.getBoundingClientRect().left : x;
  };

  const tick = () => {
    if (!dragging || holding()) return; // iOS isn't tracking yet
    on = !on;
    place(on); // pointer now on the new side: the next move flips the switch
    onTick();
  };

  const start = (event: MouseEvent | TouchEvent) => {
    if (event.target !== sw) return;
    dragging = true;
    touchStartedAt = "touches" in event ? performance.now() : null;
    x = pointerX(event);
    on = sw.checked;
    detent = options.step ? Math.round(x / options.step) : null;
    place(on); // pointer on the switch's current side: no tick on the first move
  };
  const move = (event: MouseEvent | TouchEvent) => {
    if (!dragging) return;
    x = pointerX(event);
    if (holding()) place(on); // stay under the finger until tracking starts
    if (!options.step || detent === null) return;
    const d = Math.round(x / options.step);
    if (d !== detent) {
      detent = d;
      options.onDetent?.(d);
      tick();
    }
  };
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (touchStartedAt !== null) {
      // WebKit's hold timer keeps the first touch a switch ever saw, and
      // starts tracking from that point on every later touch. Swap in a fresh
      // switch (same state) so the next touch is its first. Next turn: this
      // runs before WebKit's own touchend handling, which plays a quick
      // swipe's release tick on the old switch.
      const old = sw;
      setTimeout(() => {
        if (dragging || !old.isConnected) return;
        const next = makeSwitch();
        next.checked = old.checked;
        old.replaceWith(next);
        sw = next;
      });
    }
    // Cover the whole element again for the next touch.
    sw.style.left = "0";
  };

  const opts = { passive: true } as const;
  el.addEventListener("touchstart", start, opts);
  el.addEventListener("touchmove", move, opts);
  el.addEventListener("touchend", end, opts);
  el.addEventListener("touchcancel", end, opts);
  el.addEventListener("mousedown", start, opts);
  // MouseEvent.buttons follows the system's button state, so track "down"
  // ourselves (via `dragging`) instead of checking it.
  window.addEventListener("mousemove", move, opts);
  window.addEventListener("mouseup", end, opts);
  return {
    tick,
    destroy() {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("mousedown", start);
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", end);
      clip.remove();
      if (madeRelative) el.style.position = "";
      if (madeIsolated) el.style.isolation = "";
    },
  };
}
