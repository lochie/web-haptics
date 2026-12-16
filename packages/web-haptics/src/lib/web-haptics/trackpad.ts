/**
 * Experimental, opt-in (`trackpad: true`): `trigger()` plays on Force Touch
 * trackpads in Mac Safari, at any time (no click needed), once armed.
 *
 * How (WebKit, Dec 2026; research/BEYOND-THE-TAP.md on the research branch):
 * - A real mousedown on an `<input switch>` starts "pointer tracking". While
 *   tracking, a trusted mousemove across its midpoint flips it and plays the
 *   trackpad haptic, with no user-gesture check. A click that reaches the
 *   switch ends tracking.
 * - Arming: when the pointer rests on a quiet spot (nothing clickable), an
 *   invisible switch, inside an iframe, is slid under it. If the user clicks
 *   there, the switch gets the mousedown and starts tracking; the iframe is
 *   hidden at once, so the release and click go to the page instead (WebKit
 *   can't route into a frame with no renderer) and tracking never ends. The
 *   click itself is lost, so it is re-sent with `click()` (untrusted).
 * - Ticking: the iframe is moved under the (resting) pointer with the
 *   pointer past the switch's midpoint, and a tiny scroll box under it is
 *   scrolled by 1px. About 100 ms later WebKit sends a trusted "fake"
 *   mousemove at the pointer (Mac only), which crosses the midpoint: a tick.
 * - Otherwise the iframe is parked far off, on the side its thumb is on, so
 *   real mouse moves (which WebKit also hands to it) never cross.
 *
 * Limits: ticks come ~100 ms late; the pointer must be over the page and the
 * window active; the user must be touching the trackpad to feel it (mouse
 * users feel nothing); a click in the ~200 ms the switch is under the pointer
 * goes to it (and is re-sent). Relies on WebKit behavior that may change.
 */
import { switchSupported } from "./auto";
import { isQuietSpot } from "./fanout";

const FAKE_MOVE_MS = 100; // WebKit's delay for the fake mousemove
const PARK_AFTER = FAKE_MOVE_MS + 120;
const REST_MS = 120; // pointer still this long on a quiet spot: offer arming
// Small, so it covers as little of the page as possible when it is under the
// pointer. Any width works: a flip only needs the pointer past the midpoint.
const W = 64;
const H = 32;
const SW_LEFT = 4;
const SW_WIDTH = 56;

/** Mac Safari (WebKit switch, no touch). Not iPadOS (it has touch). */
export const trackpadSupported =
  switchSupported &&
  typeof navigator !== "undefined" &&
  navigator.maxTouchPoints === 0;

let refs = 0;
let box: HTMLDivElement | null = null;
let frame: HTMLIFrameElement | null = null;
let sw: HTMLInputElement | null = null;
let armed = false;
let on = false;
/** Under the pointer, waiting for an arming click. */
let offered = false;
let pointer: { x: number; y: number } | null = null;
let restTimer: ReturnType<typeof setTimeout> | undefined;
let parkTimer: ReturnType<typeof setTimeout> | undefined;
let tickTimers: ReturnType<typeof setTimeout>[] = [];
let lastTickAt = 0;
/** A mouse button is down (a click or drag of the page's own): keep out. */
let pressed = false;

function park(): void {
  if (!box) return;
  offered = false;
  box.style.display = "block";
  box.style.left = `${on ? -100000 : 100000}px`;
  box.style.top = "0px";
}

/** Put the pointer at `fx` (0–1) along the switch. */
function placeUnderPointer(fx: number): void {
  if (!box || !pointer) return;
  box.style.display = "block";
  box.style.left = `${pointer.x - (SW_LEFT + fx * SW_WIDTH)}px`;
  box.style.top = `${pointer.y - H / 2}px`;
}

function offerArming(): void {
  if (armed || pressed || !pointer || !box) return;
  // The whole area the switch would cover must be quiet, not just the point.
  const fx = on ? 0.85 : 0.15;
  const left = pointer.x - (SW_LEFT + fx * SW_WIDTH);
  const top = pointer.y - H / 2;
  for (const [x, y] of [
    [pointer.x, pointer.y],
    [left, top],
    [left + W, top],
    [left, top + H],
    [left + W, top + H],
  ])
    if (!isQuietSpot(document.elementFromPoint(x!, y!))) return;
  // Press on the thumb's own side, or WebKit wants the first flip past the
  // end of the switch (CheckboxSwitch.cpp, changeOffset).
  placeUnderPointer(on ? 0.85 : 0.15);
  offered = true;
}

function onPress(): void {
  pressed = true;
  clearTimeout(restTimer);
}
function onRelease(): void {
  pressed = false;
}

function onPageMove(e: MouseEvent): void {
  pointer = { x: e.clientX, y: e.clientY };
  if (armed) return;
  clearTimeout(restTimer);
  restTimer = setTimeout(offerArming, REST_MS);
}

function onFrameMove(e: MouseEvent): void {
  if (!e.isTrusted || !sw || !box) return;
  if (armed) {
    const r = sw.getBoundingClientRect();
    on = e.clientX >= r.left + r.width / 2;
    return;
  }
  // The pointer moved while the switch sat under it: get out of the way.
  if (offered) {
    const b = box.getBoundingClientRect();
    pointer = { x: b.left + e.clientX, y: b.top + e.clientY };
    park();
    clearTimeout(restTimer);
    restTimer = setTimeout(offerArming, REST_MS);
  }
}

function onFrameDown(e: MouseEvent): void {
  if (!e.isTrusted || !box) return;
  // Tracking has (re)started. Hide the frame before the button comes up, so
  // the mouseup and click can't reach the switch and end it.
  box.style.display = "none";
  const at = pointer;
  const up = () => {
    window.removeEventListener("mouseup", up, true);
    armed = true;
    park();
    // This click was lost with the mousedown: give the page one.
    const target = at && document.elementFromPoint(at.x, at.y);
    if (target instanceof HTMLElement) target.click();
  };
  window.addEventListener("mouseup", up, true);
}

function build(): void {
  box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.dataset.webHaptics = "trackpad";
  Object.assign(box.style, {
    position: "fixed",
    width: `${W}px`,
    height: `${H}px`,
    overflow: "auto",
    scrollbarWidth: "none",
    opacity: "0",
    zIndex: "2147483647",
    margin: "0",
    padding: "0",
    border: "0",
  });
  // Something to scroll: scrolling a box under the pointer makes WebKit send
  // a fake mousemove there. The frame is sticky, so it doesn't move.
  const spacer = document.createElement("div");
  spacer.style.cssText = `height:${H + 2}px;width:1px;position:absolute;top:0;left:0`;
  frame = document.createElement("iframe");
  frame.tabIndex = -1;
  frame.style.cssText = `position:sticky;top:0;display:block;border:0;margin:0;padding:0;width:${W}px;height:${H}px;background:transparent;color-scheme:normal`;
  box.append(spacer, frame);
  document.body.appendChild(box);
  const doc = frame.contentDocument!;
  const css =
    "margin:0;padding:0;overflow:hidden;background:transparent;-webkit-user-select:none;user-select:none";
  doc.documentElement.style.cssText = css;
  doc.body.style.cssText = css;
  sw = doc.createElement("input");
  sw.type = "checkbox";
  sw.setAttribute("switch", "");
  sw.tabIndex = -1;
  sw.style.cssText = `position:absolute;left:${SW_LEFT}px;top:4px;width:${SW_WIDTH}px;height:${H - 8}px;margin:0`;
  sw.addEventListener("mousemove", onFrameMove);
  sw.addEventListener("mousedown", onFrameDown);
  for (const type of ["click", "change", "input"])
    sw.addEventListener(type, (e) => e.stopPropagation());
  doc.body.appendChild(sw);
  park();
}

function tickNow(): void {
  // Mid-click or mid-drag the switch would take the page's pointer events.
  if (!box || !armed || !pointer || pressed) return;
  clearTimeout(parkTimer);
  // Pointer on the far side of the thumb, so the fake move crosses.
  placeUnderPointer(on ? 0.15 : 0.85);
  box.scrollTop = box.scrollTop > 0 ? 0 : 1;
  lastTickAt = performance.now();
  parkTimer = setTimeout(park, PARK_AFTER);
}

/** Ticks at `times` (ms). False if not armed yet (use another fallback). */
export function playTrackpad(times: number[]): boolean {
  if (refs === 0 || !armed || !pointer || times.length === 0) return false;
  if (pressed) return true; // skip: no tick while the button is down
  tickTimers.forEach(clearTimeout);
  // WebKit sends one fake move per ~100 ms: space ticks at least that far.
  let at = Math.max(0, lastTickAt + FAKE_MOVE_MS + 10 - performance.now());
  tickTimers = times.map((t, i) => {
    at = i === 0 ? Math.max(t, at) : Math.max(t, at + FAKE_MOVE_MS + 10);
    return setTimeout(tickNow, at);
  });
  return true;
}

export function isTrackpadArmed(): boolean {
  return armed;
}

export function enableTrackpad(): void {
  if (typeof document === "undefined" || !trackpadSupported) return;
  if (refs++ > 0) return;
  if (document.body) build();
  else document.addEventListener("DOMContentLoaded", build, { once: true });
  const opts = { capture: true, passive: true } as const;
  document.addEventListener("mousemove", onPageMove, opts);
  window.addEventListener("mousedown", onPress, opts);
  window.addEventListener("mouseup", onRelease, opts);
}

export function disableTrackpad(): void {
  if (typeof document === "undefined" || refs === 0) return;
  if (--refs > 0) return;
  document.removeEventListener("mousemove", onPageMove, true);
  window.removeEventListener("mousedown", onPress, true);
  window.removeEventListener("mouseup", onRelease, true);
  clearTimeout(restTimer);
  clearTimeout(parkTimer);
  tickTimers.forEach(clearTimeout);
  tickTimers = [];
  box?.remove();
  box = frame = sw = null;
  armed = on = offered = pressed = false;
  pointer = null;
}
