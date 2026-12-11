/**
 * Experimental, opt-in (`iosPatterns: true`): multi-tick patterns on iOS
 * Safari, up to 4 ticks per tap at the pattern's own timing.
 *
 * How (WebKit, Dec 2026; research/BEYOND-THE-TAP.md on the research branch):
 * - A tap makes one trusted `mousemove` before its click. WebKit hands each
 *   mousemove first to the iframe that got the previous one, then to the
 *   iframe under the finger, and each iframe does the same with its children
 *   (`EventHandler::handleMouseMoveEvent`). So with iframes nested two deep,
 *   one mousemove reaches 4 leaf iframes, one after another.
 * - Each leaf holds an `<input switch>` left "tracking". A tracking switch
 *   flips, and plays its haptic, when a trusted move crosses its midpoint.
 *   At touchstart the leaves are lined up under the finger so the move
 *   crosses; leaves the pattern doesn't need are lined up so it doesn't.
 * - A leaf's mousemove listener runs before WebKit flips its switch. Blocking
 *   there until the step's start time spaces the ticks out. **The page is
 *   frozen for the length of the pattern** (240 ms for "error").
 * - Arming: a tap's synthetic `mousedown` on a switch starts tracking. The
 *   switch's iframe is hidden during that mousedown so the mouseup and click
 *   can't reach it (they would stop tracking). That tap's own click is lost,
 *   so it is re-dispatched with `click()` (untrusted: no focus change, and
 *   `isTrusted` is false). The first tap that arms plays nothing; later taps
 *   play as many steps as switches are armed (all 4 after 4 arming taps).
 * - The pattern has to be known at touchstart, before the click handler runs.
 *   It comes from `attach(el, input)`, or else from whatever `trigger()` the
 *   same control's click handler played on its previous tap.
 *
 * Only taps on controls with a known multi-tick pattern are touched. Steps
 * become single ticks at their start times; intensity and duration have no
 * effect (the switch haptic is fixed).
 */
import { CONTROL, switchSupported } from "./auto";
import { HAPTIC_SWITCH_ID } from "./label";
import type { Vibration } from "./types";

const DEPTH = 2;
/** Most ticks one tap can play. */
export const MAX_TICKS = 2 ** DEPTH;
const AX = 160; // where the tap point sits inside a container iframe
const AY = 40;
const Z_PARKED = "2147483645";
const Z_OLD = "2147483646"; // gets WebKit's hand-over
const Z_NEW = "2147483647"; // gets the hit

interface Frame {
  parent: Frame | null;
  idx: number;
  el: HTMLIFrameElement | null; // null for the page itself
  doc: Document;
  children: Frame[];
  /** Mirrors WebKit's m_lastMouseMoveEventSubframe: child index or null. */
  last: number | null;
  plan: { old: number | null; nw: number } | null;
  leaf: boolean;
  sw: HTMLInputElement | null;
  armed: boolean;
  /** Where the switch's thumb is (as WebKit sees it while tracking). */
  on: boolean;
}

interface Tap {
  host: Element;
  target: Element;
  x: number;
  y: number;
  order: Frame[];
  slots: Map<Frame, number>;
  times: number[];
  next: number;
  t0: number | null;
  armTarget: Frame | null;
  timer: ReturnType<typeof setTimeout>;
}

let refs = 0;
let root: Frame | null = null;
let leaves: Frame[] = [];
let pending: Tap | null = null;
/** The control touched by the current tap, for learning its pattern. */
let tapHost: Element | null = null;
let tapHostTimer: ReturnType<typeof setTimeout> | undefined;
/** The current tap played its pattern through the switches. */
let played = false;
let armTarget: Frame | null = null;
let armTapTarget: Element | null = null;
const patterns = new WeakMap<Element, number[]>();
const attached = new WeakMap<Element, number[]>();

const BUZZ_GAP = 60; // ms between ticks inside one long step

/**
 * Tick times (ms from the first) for a pattern: one per audible step, at its
 * start, and every `BUZZ_GAP` ms through long steps (e.g. "buzz").
 */
export function tickTimes(vibrations: Vibration[]): number[] {
  const times: number[] = [];
  let t = 0;
  let first: number | null = null;
  for (const v of vibrations) {
    t += v.delay ?? 0;
    if ((v.intensity ?? 1) > 0 && v.duration > 0) {
      first ??= t;
      for (
        let at = 0;
        at === 0 || at < v.duration - BUZZ_GAP / 2;
        at += BUZZ_GAP
      )
        times.push(t + at - first);
    }
    t += v.duration;
  }
  return times.slice(0, MAX_TICKS);
}

// ---- the iframe tree ----

function frameDoc(el: HTMLIFrameElement): Document {
  const doc = el.contentDocument!;
  const css =
    "margin:0;padding:0;overflow:hidden;background:transparent;" +
    "-webkit-user-select:none;user-select:none";
  doc.documentElement.style.cssText = css;
  doc.body.style.cssText = css + ";width:100%;height:100%";
  return doc;
}

function build(parent: Frame, level: number): void {
  for (let i = 0; i < 2; i++) {
    const el = parent.doc.createElement("iframe");
    el.setAttribute("aria-hidden", "true");
    el.tabIndex = -1;
    el.dataset.webHaptics = "pattern";
    Object.assign(el.style, {
      position: parent === root ? "fixed" : "absolute",
      border: "0",
      margin: "0",
      padding: "0",
      background: "transparent",
      // Opacity 0 counts as hidden to iOS's content-change observer, and is
      // still hit-tested.
      opacity: parent === root ? "0" : "1",
      colorScheme: "normal",
    });
    parent.doc.body.appendChild(el);
    const frame: Frame = {
      parent,
      idx: i,
      el,
      doc: frameDoc(el),
      children: [],
      last: null,
      plan: null,
      leaf: level === DEPTH,
      sw: null,
      armed: false,
      on: false,
    };
    parent.children.push(frame);
    if (frame.leaf) {
      const sw = frame.doc.createElement("input");
      sw.type = "checkbox";
      sw.setAttribute("switch", "");
      sw.tabIndex = -1;
      sw.setAttribute("aria-hidden", "true");
      Object.assign(sw.style, {
        position: "absolute",
        left: "10px",
        top: "4px",
        width: "300px",
        height: "56px",
        margin: "0",
        touchAction: "none",
      });
      sw.addEventListener("mousemove", (e) => onMove(frame, e));
      sw.addEventListener("mousedown", (e) => onDown(frame, e));
      frame.doc.body.appendChild(sw);
      frame.sw = sw;
      leaves.push(frame);
    } else {
      build(frame, level + 1);
    }
  }
}

/**
 * Parked frames sit far off on the side their switch's thumb is already on,
 * so a stray hand-over (from a tap anywhere else) never crosses a midpoint.
 */
function park(f: Frame): void {
  const s = f.el!.style;
  s.zIndex = Z_PARKED;
  if (f.leaf) {
    s.width = "320px";
    s.height = "64px";
    s.left = `${f.on ? -100000 : 100000}px`;
    s.top = "0px";
  } else {
    s.width = "320px";
    s.height = "80px";
    s.left = "0px";
    s.top = "-10000px";
    f.children.forEach(park);
  }
}
function parkAll(): void {
  root?.children.forEach(park);
}

// ---- planning a tap ----

function yieldOf(f: Frame): number {
  if (f.leaf) return f.armed ? 1 : 0;
  const old = f.last;
  const nw = old !== null ? 1 - old : bestNew(f);
  return (
    (old !== null ? yieldOf(f.children[old]!) : 0) + yieldOf(f.children[nw]!)
  );
}
function bestNew(f: Frame): number {
  return yieldOf(f.children[1]!) > yieldOf(f.children[0]!) ? 1 : 0;
}
function plan(f: Frame, out: Frame[]): Frame[] {
  if (f.leaf) {
    out.push(f);
    return out;
  }
  const old = f.last;
  const nw = old !== null ? 1 - old : bestNew(f);
  f.plan = { old, nw };
  if (old !== null) plan(f.children[old]!, out); // WebKit hands over first
  plan(f.children[nw]!, out);
  return out;
}
function clearPlans(f: Frame): void {
  if (f.leaf) return;
  f.plan = null;
  f.children.forEach(clearPlans);
}
/** A tap elsewhere: WebKit hands the old chain a (harmless) move and forgets it. */
function resetChain(f: Frame | null): void {
  if (!f || f.leaf || f.last === null) return;
  const c = f.children[f.last]!;
  f.last = null;
  resetChain(c);
}

function aimLeaf(f: Frame, px: number, py: number, z: string, cross: boolean) {
  const r = f.sw!.getBoundingClientRect();
  // Finger at 15% / 85% of the switch. To flip, on the far side of the thumb.
  const farRight = cross ? !f.on : f.on;
  const fx = farRight ? 0.85 : 0.15;
  const s = f.el!.style;
  s.left = `${px - (r.left + fx * r.width)}px`;
  s.top = `${py - (r.top + r.height / 2)}px`;
  s.zIndex = z;
}
function aim(f: Frame, px: number, py: number, slots: Map<Frame, number>) {
  const place = (c: Frame, z: string) => {
    if (c.leaf) return aimLeaf(c, px, py, z, c.armed && slots.has(c));
    const s = c.el!.style;
    s.left = `${px - AX}px`;
    s.top = `${py - AY}px`;
    s.zIndex = z;
    aim(c, AX, AY, slots);
  };
  if (f.plan!.old !== null) place(f.children[f.plan!.old]!, Z_OLD);
  place(f.children[f.plan!.nw]!, Z_NEW);
}
/** Line a leaf (and its container) up under the point, for the mousedown. */
function placeForArming(f: Frame, x: number, y: number): void {
  const container = f.parent!;
  const cs = container.el!.style;
  cs.left = `${x - AX}px`;
  cs.top = `${y - AY}px`;
  cs.zIndex = Z_NEW;
  // Press on the thumb's own side: a press on the far side makes WebKit want
  // the first flip past the press point (CheckboxSwitch.cpp, changeOffset),
  // which is off the end of the switch.
  aimLeaf(f, AX, AY, Z_NEW, false);
}

function finish(tap: Tap, complete: boolean): void {
  if (pending !== tap) return;
  pending = null;
  clearTimeout(tap.timer);
  if (root) clearPlans(root);
  // Not sure where WebKit's chain stands now: start it over next time.
  if (!complete) resetChain(root);
  parkAll();
  if (complete && tap.armTarget && !tap.armTarget.armed) {
    armTarget = tap.armTarget;
    armTapTarget = tap.target;
    placeForArming(tap.armTarget, tap.x, tap.y);
    // If no mousedown comes (the tap was cancelled), park it again.
    setTimeout(() => {
      if (armTarget === tap.armTarget) {
        armTarget = null;
        parkAll();
      }
    }, 1000);
  }
}

// ---- events ----

function onMove(f: Frame, e: MouseEvent): void {
  if (!e.isTrusted) return;
  const r = f.sw!.getBoundingClientRect();
  if (f.armed) f.on = e.clientX >= r.left + r.width / 2;
  const tap = pending;
  if (!tap) return; // a stray hand-over: parked on the thumb's side, no flip
  const k = tap.order.indexOf(f);
  if (k < 0) return;
  tap.next = k + 1;
  // WebKit now remembers this path for the next mousemove.
  for (let c: Frame = f; c.parent; c = c.parent)
    if (c.parent.plan?.nw === c.idx) c.parent.last = c.idx;
  tap.t0 ??= performance.now();
  const slot = tap.slots.get(f);
  if (slot !== undefined) {
    const until = tap.t0 + tap.times[slot]!;
    while (performance.now() < until) {
      // Hold the page so this flip (and its haptic) comes at its time.
    }
    played = true;
  }
  if (k === tap.order.length - 1) finish(tap, true);
}

function onDown(f: Frame, e: MouseEvent): void {
  if (!e.isTrusted || f !== armTarget) return;
  armTarget = null;
  // Tracking has started. Hide the iframe so the mouseup and click can't
  // reach the switch: no renderer, so EventHandler won't route into it.
  f.el!.style.display = "none";
  const target = armTapTarget;
  armTapTarget = null;
  setTimeout(() => {
    f.el!.style.display = "block";
    f.armed = true;
    parkAll();
    // This tap's click was lost with the mousedown: give the app one.
    if (target?.isConnected) (target as HTMLElement).click?.();
  }, 0);
}

function findPattern(target: Element): number[] | undefined {
  for (let n: Element | null = target; n; n = n.parentElement) {
    const p = attached.get(n) ?? patterns.get(n);
    if (p) return p;
  }
  return undefined;
}

function onTouchStart(event: TouchEvent): void {
  if (pending) finish(pending, false);
  played = false;
  const touch = event.touches[0];
  const target = event.target as Element | null;
  if (event.touches.length !== 1 || !touch || !target?.closest || !root) {
    tapHost = null;
    resetChain(root);
    return;
  }
  clearTimeout(tapHostTimer);
  tapHost = target.closest(CONTROL) ?? target;
  const times = findPattern(target);
  const unarmed = leaves.find((l) => !l.armed) ?? null;
  if (!times || times.length < 2) {
    resetChain(root);
    return;
  }

  const order = plan(root, []);
  const slots = new Map<Frame, number>();
  for (const f of order)
    if (f.armed && slots.size < times.length) slots.set(f, slots.size);
  aim(root, touch.clientX, touch.clientY, slots);
  const tap: Tap = {
    host: tapHost,
    target,
    x: touch.clientX,
    y: touch.clientY,
    order,
    slots,
    times,
    next: 0,
    t0: null,
    armTarget: unarmed,
    timer: setTimeout(() => finish(tap, false), 1500),
  };
  pending = tap;
}

function onTouchMove(event: TouchEvent): void {
  // A drag or scroll: there will be no mousemove. Don't leave the iframes
  // under the finger.
  const tap = pending;
  const touch = event.touches[0];
  if (!tap || !touch) return;
  if (Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > 20)
    finish(tap, false);
}

function onTouchCancel(): void {
  if (pending) finish(pending, false);
}

function onTouchEnd(): void {
  clearTimeout(tapHostTimer);
  tapHostTimer = setTimeout(() => (tapHost = null), 1000);
}

function onClickDone(): void {
  // After the click's handlers (and trigger()) have run.
  setTimeout(() => {
    played = false;
  }, 0);
}

// ---- API used by WebHaptics ----

/** Pattern for taps on `el` (from `attach`). Returns an undo function. */
export function setAttachedPattern(el: Element, vibrations: Vibration[]) {
  attached.set(el, tickTimes(vibrations));
  return () => attached.delete(el);
}

/**
 * Called by trigger(). Remembers the pattern for the control this tap touched
 * (used from its next tap), and says whether this tap already played it.
 */
export function notePatternForTap(vibrations: Vibration[]): boolean {
  if (refs === 0) return false;
  if (tapHost) patterns.set(tapHost, tickTimes(vibrations));
  return played;
}

/**
 * The pattern already played: keep the label (attach/auto-tap) from adding
 * its own tick. A disabled switch ignores the label's activation.
 */
export function suppressLabelTick(): void {
  const sw = document.getElementById(HAPTIC_SWITCH_ID) as HTMLInputElement;
  if (!sw || sw.disabled) return;
  sw.disabled = true;
  setTimeout(() => (sw.disabled = false), 0);
}

export function enablePatterns(): void {
  if (typeof document === "undefined" || !switchSupported) return;
  if (refs++ > 0) return;
  const start = () => {
    if (refs === 0 || root) return;
    root = {
      parent: null,
      idx: 0,
      el: null,
      doc: document,
      children: [],
      last: null,
      plan: null,
      leaf: false,
      sw: null,
      armed: false,
      on: false,
    };
    leaves = [];
    build(root, 1);
    parkAll();
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
  const opts = { passive: true, capture: true } as const;
  document.addEventListener("touchstart", onTouchStart, opts);
  document.addEventListener("touchmove", onTouchMove, opts);
  document.addEventListener("touchend", onTouchEnd, opts);
  document.addEventListener("touchcancel", onTouchCancel, opts);
  window.addEventListener("click", onClickDone, true);
}

export function disablePatterns(): void {
  if (typeof document === "undefined" || refs === 0) return;
  if (--refs > 0) return;
  document.removeEventListener("touchstart", onTouchStart, true);
  document.removeEventListener("touchmove", onTouchMove, true);
  document.removeEventListener("touchend", onTouchEnd, true);
  document.removeEventListener("touchcancel", onTouchCancel, true);
  window.removeEventListener("click", onClickDone, true);
  if (pending) clearTimeout(pending.timer);
  pending = null;
  root?.children.forEach((f) => f.el?.remove());
  root = null;
  leaves = [];
  armTarget = null;
  armTapTarget = null;
  tapHost = null;
  played = false;
}
