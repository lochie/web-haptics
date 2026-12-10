export interface Vibration {
  duration: number;
  intensity?: number;
  delay?: number;
}

export type HapticPattern = number[] | Vibration[];

export interface HapticPreset {
  pattern: Vibration[];
}

export type HapticInput = number | string | HapticPattern | HapticPreset;

export interface TriggerOptions {
  intensity?: number;
}

export interface WebHapticsOptions {
  debug?: boolean;
  showSwitch?: boolean;
  /**
   * iOS: make `trigger()` in a tap's click handler play the native haptic, by
   * putting an invisible label under each touch. Default `true`.
   */
  autoTap?: boolean;
}
