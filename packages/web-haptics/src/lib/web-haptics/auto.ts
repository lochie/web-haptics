/**
 * Automatic tap haptics (iOS Safari): makes a plain `trigger()` in a click
 * handler tick, with no `attach()` or overlay.
 *
 * On touchstart, an invisible `<label for=switch>` is put under the finger,
 * inside the touched element. iOS hit-tests the click when the tap ends, so
 * the click lands on the label and still bubbles through the touched element
 * and its ancestors (their click handlers run as normal). The label's own
 * activation runs after that dispatch and toggles the switch: a native tick.
 * If no handler called `trigger()` during the click, the activation is
 * cancelled (preventDefault), so taps that don't ask for a haptic stay silent.
 *
 * Caveats:
 * - The click's `event.target` is the label (a child of the touched element),
 *   so `e.target === e.currentTarget` checks fail for taps.
 * - Links, form controls and labels are skipped (the label would replace their
 *   own activation). Submit/reset buttons still submit/reset.
 * - If a click handler re-renders the label away (e.g. sets the touched
 *   element's `textContent`), it is put straight back so the tick still plays.
 * - A handler that stops propagation keeps us from seeing the click: the tap
 *   then ticks whether or not `trigger()` was called.
 * - `trigger()` must run synchronously in the click handler.
 */
import { HAPTIC_SWITCH_ID, ensureButtonAction, isLabelTap } from "./label";

const SKIP =
  "a[href], input, select, textarea, label, summary, iframe, audio, video, embed, object, " +
  '[contenteditable]:not([contenteditable="false"]), [data-web-haptics], [data-haptics="off"]';
const VOID =
  /^(AREA|BASE|BR|COL|EMBED|HR|IMG|INPUT|LINK|META|SOURCE|TRACK|WBR|CANVAS)$/;
// Put the label in the nearest control, not the deepest element touched:
// components often own their inner DOM (e.g. text animated per-letter) and
// break, or drop the label, when a foreign child appears in it.
export const CONTROL =
  'button, [role="button"], [role="tab"], [role="menuitem"], [role="option"], ' +
  '[role="switch"], [role="checkbox"], [role="radio"], [role="link"], [tabindex]:not([tabindex="-1"])';
const SIZE = 64; // a little more than iOS's tap slop either side of the finger

let refs = 0;
let label: HTMLLabelElement | null = null;
let removeTimer: ReturnType<typeof setTimeout> | undefined;
let claimed = false;
// The touched element and its ancestors, to put the label back if a click
// handler re-renders it away (e.g. `button.textContent = "Copied!"`).
let path: Element[] = [];
let observer: MutationObserver | null = null;

function restore(): void {
  if (!label || label.isConnected || path.length === 0) return;
  // Mutation callbacks run between click listeners, so this lands before the
  // label's activation (which needs it in the document).
  path.find((el) => el.isConnected)?.appendChild(label);
}

/** WebKit's `<input switch>` (Safari 17.4+); nowhere else plays the haptic. */
export const switchSupported =
  typeof HTMLInputElement !== "undefined" &&
  "switch" in HTMLInputElement.prototype;

/** Called by trigger(): the current tap asked for a haptic. */
export function claimAutoTap(): void {
  if (isLabelTap()) claimed = true;
}

function getLabel(): HTMLLabelElement {
  if (label) return label;
  label = document.createElement("label");
  label.htmlFor = HAPTIC_SWITCH_ID;
  label.setAttribute("aria-hidden", "true");
  label.dataset.webHaptics = "auto";
  Object.assign(label.style, {
    position: "fixed",
    width: `${SIZE}px`,
    height: `${SIZE}px`,
    margin: "0",
    padding: "0",
    border: "0",
    background: "transparent",
    // iOS's content-change observer turns a tap into a "hover" if visible,
    // clickable content appears during touchstart. Opacity 0 counts as hidden
    // to it, and the label is still hit-tested.
    opacity: "0",
    zIndex: "2147483647",
    cursor: "inherit",
  });
  label.style.setProperty("-webkit-tap-highlight-color", "transparent");
  return label;
}

function remove(): void {
  clearTimeout(removeTimer);
  path = [];
  observer?.disconnect();
  label?.remove();
}

function onTouchStart(event: TouchEvent): void {
  const touch = event.touches[0];
  if (event.touches.length !== 1 || !touch) return remove();
  const target = event.target as Element | null;
  if (!target?.closest || target.closest(SKIP)) return remove();
  let host: Element | null = target.closest(CONTROL) ?? target;
  // Needs an HTML element that can hold children (not SVG, img, input…).
  while (host && (!(host instanceof HTMLElement) || VOID.test(host.tagName)))
    host = host.parentElement;
  if (!host || host === document.body || host === document.documentElement)
    return remove();

  clearTimeout(removeTimer);
  const el = getLabel();
  const x = touch.clientX - SIZE / 2;
  const y = touch.clientY - SIZE / 2;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  host.appendChild(el);
  path = [];
  for (
    let n: Element | null = host;
    n && n !== document.body;
    n = n.parentElement
  )
    path.push(n);
  observer ??= new MutationObserver(restore);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  // `position: fixed` is relative to a transformed/filtered ancestor, if any.
  const r = el.getBoundingClientRect();
  if (r.left !== x || r.top !== y) {
    el.style.left = `${2 * x - r.left}px`;
    el.style.top = `${2 * y - r.top}px`;
  }
}

function onTouchEnd(): void {
  // The click follows the touchend (up to ~350 ms later on pages without a
  // mobile viewport). Clean up if it never comes (scroll, long press).
  clearTimeout(removeTimer);
  removeTimer = setTimeout(remove, 1000);
}

function onClickCapture(event: MouseEvent): void {
  if (event.target === label) claimed = false;
}

function onClick(event: MouseEvent): void {
  const el = label;
  if (!el || event.target !== el) return;
  const appPrevented = event.defaultPrevented;
  if (!claimed) event.preventDefault(); // no trigger(): no tick
  claimed = false;

  // The label's activation may replace the button's submit/reset.
  ensureButtonAction(path[0]?.closest("button"), () => appPrevented);

  // After the activation (which needs the label still in the document).
  setTimeout(remove, 0);
}

export function enableAutoTap(): void {
  if (typeof document === "undefined" || !switchSupported) return;
  if (refs++ > 0) return;
  const passive = { passive: true, capture: true } as const;
  document.addEventListener("touchstart", onTouchStart, passive);
  document.addEventListener("touchend", onTouchEnd, passive);
  document.addEventListener("touchcancel", onTouchEnd, passive);
  window.addEventListener("click", onClickCapture, true);
  // Bubble phase on window: after the app's own handlers (React's root too).
  window.addEventListener("click", onClick);
}

export function disableAutoTap(): void {
  if (typeof document === "undefined" || !switchSupported || refs === 0) return;
  if (--refs > 0) return;
  document.removeEventListener("touchstart", onTouchStart, true);
  document.removeEventListener("touchend", onTouchEnd, true);
  document.removeEventListener("touchcancel", onTouchEnd, true);
  window.removeEventListener("click", onClickCapture, true);
  window.removeEventListener("click", onClick);
  remove();
  label = null;
  observer = null;
}
