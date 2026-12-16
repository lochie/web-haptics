"use client";

import { createElement, useCallback } from "react";
import type { MouseEvent } from "react";
import { WebHaptics } from "../lib/web-haptics";

const style = {
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
  cursor: "inherit",
  // Above the parent's own (possibly z-indexed) content, but contained in it
  // (the parent is made `isolation: isolate`).
  zIndex: 2147483647,
  WebkitTapHighlightColor: "transparent",
} as const;

/**
 * Put inside a `<button>` (or any element) to make real taps on it play the
 * native iOS switch haptic. The button's own onClick still runs, so call
 * `trigger()` there as usual for Android/desktop debug.
 *
 * `<button onClick={() => trigger()}>Save<HapticOverlay /></button>`
 *
 * The parent is made `position: relative` (if static) and `isolation: isolate`.
 *
 * Keep it mounted through the click: the label must still be in the document
 * when the tap finishes, or there is no haptic. To stop an element ticking
 * (e.g. an already-active tab), pass `disabled` instead of unmounting it.
 */
// Same as ensureButtonAction in lib/web-haptics/label.ts (this entry can only
// import the core package's public exports). Submits/resets the button's form
// if the label's activation replaced the button's and nothing else did.
function ensureButtonAction(
  button: HTMLButtonElement | null,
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

export function HapticOverlay({ disabled = false }: { disabled?: boolean }) {
  const ref = useCallback((label: HTMLLabelElement | null) => {
    const parent = label?.parentElement;
    if (!parent) return;
    const computed = getComputedStyle(parent);
    if (computed.position === "static") parent.style.position = "relative";
    if (computed.isolation !== "isolate") parent.style.isolation = "isolate";
  }, []);

  // The label's activation replaces a submit/reset button's, so do it here
  // unless a handler cancelled the click.
  const onClick = useCallback((event: MouseEvent<HTMLLabelElement>) => {
    const { nativeEvent } = event;
    ensureButtonAction(
      event.currentTarget.closest("button"),
      () => nativeEvent.defaultPrevented,
    );
  }, []);

  return createElement("label", {
    ref,
    htmlFor: WebHaptics.switchId,
    "aria-hidden": true,
    "data-web-haptics": "",
    style: disabled ? { ...style, pointerEvents: "none" as const } : style,
    onClick,
  });
}
