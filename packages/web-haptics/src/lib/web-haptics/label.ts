/**
 * Label-tap haptics (iOS / iPadOS Safari).
 *
 * WebKit plays its switch haptic when an `<input type="checkbox" switch>` is
 * toggled by a *trusted* click during a user gesture. Script clicks
 * (`el.click()`, `label.click()`, `dispatchEvent`) are untrusted and no longer
 * tick (closed in WebKit 313638@main, shipped in Safari 26.x).
 *
 * A real tap on a `<label>` linked to a switch does tick: the label forwards
 * the tap's trust to the switch. So any content wrapped in such a label gets
 * one native haptic per tap. The page keeps scrolling, and the wrapped
 * content still receives its own (trusted) click.
 *
 * One hidden switch is shared by the whole page. Labels point at it with
 * `for="web-haptics-switch"`.
 */

export const HAPTIC_SWITCH_ID = "web-haptics-switch";

let switchRefs = 0;
let labelTap: Event | null = null;

function onClickCapture(event: Event): void {
  if (!event.isTrusted) return;
  const target = event.target as Element | null;
  const label = target?.closest?.("label");
  if (!label || label.htmlFor !== HAPTIC_SWITCH_ID) return;
  labelTap = event;
  // A macrotask, not a microtask: microtasks run between listeners of one
  // dispatch, and the app's own click handler runs later in this dispatch.
  setTimeout(() => {
    if (labelTap === event) labelTap = null;
  }, 0);
}

/** Creates the shared hidden switch (ref-counted). Safe to call during SSR. */
export function retainSwitch(): boolean {
  if (typeof document === "undefined") return false;
  switchRefs++;
  if (switchRefs > 1 && document.getElementById(HAPTIC_SWITCH_ID)) return true;

  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  input.id = HAPTIC_SWITCH_ID;
  input.tabIndex = -1;
  input.setAttribute("aria-hidden", "true");
  // display:none still ticks, and keeps it out of layout, focus and a11y.
  input.style.display = "none";
  if (document.body) document.body.appendChild(input);
  else
    document.addEventListener(
      "DOMContentLoaded",
      () => switchRefs > 0 && document.body.appendChild(input),
      { once: true },
    );
  document.addEventListener("click", onClickCapture, true);
  return true;
}

export function releaseSwitch(): void {
  if (typeof document === "undefined" || switchRefs === 0) return;
  switchRefs--;
  if (switchRefs > 0) return;
  document.getElementById(HAPTIC_SWITCH_ID)?.remove();
  document.removeEventListener("click", onClickCapture, true);
  labelTap = null;
}

/** True while a real tap on a haptic label is being dispatched. */
export function isLabelTap(): boolean {
  return labelTap !== null;
}

/**
 * A tap that lands on a haptic label inside a submit/reset `<button>`: the
 * button's own submit/reset may not run (the label's activation can replace
 * it). Call during the click; if no submit/reset happened by the end of the
 * click task, do it ourselves. Skipped if `cancelled()` (the app prevented the
 * click) or the button is disabled.
 */
export function ensureButtonAction(
  button: HTMLButtonElement | null | undefined,
  cancelled: () => boolean,
): void {
  const form = button?.form;
  if (!button || !form) return;
  const { type } = button;
  if (type !== "submit" && type !== "reset") return;
  let happened = false;
  const mark = () => (happened = true);
  form.addEventListener(type, mark, true);
  setTimeout(() => {
    form.removeEventListener(type, mark, true);
    if (happened || cancelled() || button.disabled) return;
    if (type === "reset") form.reset();
    else form.requestSubmit(button);
  }, 0);
}

// HTML "interactive content": a label does nothing when the tap lands on one
// of these, so the switch never toggles and there is no haptic.
const INTERACTIVE =
  "button, a[href], input, select, textarea, details, iframe, label, audio[controls], video[controls], embed";

/**
 * Puts an invisible `<label for=switch>` over the inside of a `<button>`.
 * The tap lands on the label (so the switch ticks) and still bubbles to the
 * button's own click handlers. Returns the label and a cleanup function.
 */
export function addButtonOverlay(button: HTMLButtonElement): {
  label: HTMLLabelElement;
  remove: () => void;
} {
  const label = document.createElement("label");
  label.htmlFor = HAPTIC_SWITCH_ID;
  label.setAttribute("aria-hidden", "true");
  label.dataset.webHaptics = "";
  Object.assign(label.style, {
    position: "absolute",
    inset: "0",
    borderRadius: "inherit",
    cursor: "inherit",
    // Above the button's own (possibly z-indexed) content...
    zIndex: "2147483647",
  });
  label.style.setProperty("-webkit-tap-highlight-color", "transparent");

  const computed = getComputedStyle(button);
  const madeRelative = computed.position === "static";
  if (madeRelative) button.style.position = "relative";
  // ...but contained in the button, never above other page content.
  const madeIsolated = computed.isolation !== "isolate";
  if (madeIsolated) button.style.isolation = "isolate";
  button.appendChild(label);

  // The label's activation may replace the button's submit/reset.
  const onClick = (event: MouseEvent) =>
    ensureButtonAction(button, () => event.defaultPrevented);
  label.addEventListener("click", onClick);

  return {
    label,
    remove: () => {
      label.removeEventListener("click", onClick);
      label.remove();
      if (madeRelative) button.style.position = "";
      if (madeIsolated) button.style.isolation = "";
    },
  };
}

export function warnIfInteractive(el: Element): void {
  const self = el.tagName !== "LABEL" && el.matches(INTERACTIVE);
  if (self || el.querySelector(INTERACTIVE)) {
    console.warn(
      "[web-haptics] attach(): this element is or contains a link, form control or button. " +
        "Taps on those don't activate the label, so they won't produce a haptic on iOS. " +
        "attach() a <button> directly (it gets an inner label), or use a non-interactive element.",
      el,
    );
  }
}
