import { useCallback } from "react";
import { useWebHaptics } from "web-haptics/react";
import type { HapticInput, TriggerOptions } from "web-haptics";
import { useApp } from "../context/app";
import { shakeFavicon } from "../utils/faviconShake";

// Experimental iOS multi-tick patterns and Mac trackpad ticks: add ?patterns
// to the URL.
const experimental =
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).has("patterns");

// abstraction so we can do some extra stuff
export const useHaptics = () => {
  const { debug } = useApp();
  const { trigger, attachDrag, setTapPattern } = useWebHaptics({
    debug,
    iosPatterns: experimental,
    trackpad: experimental,
  });

  const triggerWithShake = useCallback(
    (input?: HapticInput, options?: TriggerOptions) => {
      shakeFavicon();
      return trigger(input, options);
    },
    [trigger]
  );

  return {
    trigger: triggerWithShake,
    attachDrag,
    setTapPattern,
  };
};
