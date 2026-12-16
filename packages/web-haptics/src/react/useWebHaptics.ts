"use client";

import { useRef, useEffect, useCallback } from "react";
import type { CSSProperties, MouseEvent } from "react";
import { WebHaptics } from "../lib/web-haptics";
import type { DragHaptics, DragOptions } from "../lib/web-haptics/drag";
import type {
  HapticInput,
  TriggerOptions,
  WebHapticsOptions,
} from "../lib/web-haptics/types";

export function useWebHaptics(options?: WebHapticsOptions) {
  const instanceRef = useRef<WebHaptics | null>(null);

  useEffect(() => {
    instanceRef.current = new WebHaptics(options);
    return () => {
      instanceRef.current?.destroy();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    instanceRef.current?.setDebug(options?.debug ?? false);
  }, [options?.debug]);

  useEffect(() => {
    instanceRef.current?.setIosPatterns(options?.iosPatterns ?? false);
  }, [options?.iosPatterns]);

  useEffect(() => {
    instanceRef.current?.setTrackpad(options?.trackpad ?? false);
  }, [options?.trackpad]);

  useEffect(() => {
    instanceRef.current?.setShowSwitch(options?.showSwitch ?? false);
  }, [options?.showSwitch]);

  const trigger = useCallback(
    (input?: HapticInput, options?: TriggerOptions) =>
      instanceRef.current?.trigger(input, options),
    [],
  );

  const cancel = useCallback(() => instanceRef.current?.cancel(), []);

  /** Experimental (iosPatterns): the pattern taps on `el` will play. */
  const setTapPattern = useCallback(
    (el: Element, input: HapticInput | null) =>
      instanceRef.current?.setTapPattern(el, input),
    [],
  );

  /**
   * Props for a `<label>` that ticks on every tap (iOS native switch haptic;
   * `trigger(input)` elsewhere). Wrap tappable content in it:
   *
   * `<label {...labelProps("success")}><div role="button">…</div></label>`
   *
   * Don't put `<button>`s or links inside: taps on those don't activate the label.
   */
  const labelProps = useCallback(
    (input?: HapticInput, options?: TriggerOptions) => ({
      htmlFor: WebHaptics.switchId,
      style: { WebkitTapHighlightColor: "transparent" } as CSSProperties,
      onClick: (event: MouseEvent<HTMLLabelElement>) => {
        if (event.nativeEvent.isTrusted)
          instanceRef.current?.trigger(input, options);
      },
    }),
    [],
  );

  /**
   * Drag haptics on an element (see WebHaptics.attachDrag). Call from an effect:
   * `useEffect(() => attachDrag(ref.current!, { step: 24 }).destroy, [])`
   */
  const attachDrag = useCallback(
    (el: HTMLElement, dragOptions?: DragOptions): DragHaptics =>
      instanceRef.current?.attachDrag(el, dragOptions) ?? {
        tick: () => {},
        destroy: () => {},
      },
    [],
  );

  const isSupported = WebHaptics.isSupported;

  return {
    trigger,
    cancel,
    labelProps,
    attachDrag,
    setTapPattern,
    isSupported,
  };
}
