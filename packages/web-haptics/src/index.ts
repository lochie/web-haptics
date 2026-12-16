export { version } from "./../package.json";

export { WebHaptics } from "./lib/web-haptics";
export { defaultPatterns } from "./lib/web-haptics/patterns";
export type {
  Vibration,
  HapticPattern,
  HapticPreset,
  HapticInput,
  TriggerOptions,
  WebHapticsOptions,
} from "./lib/web-haptics/types";
export type { DragHaptics, DragOptions } from "./lib/web-haptics/drag";
