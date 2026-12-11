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
  /**
   * Experimental, iOS Safari: play multi-tick patterns (up to 4 ticks, at
   * the pattern's step timing) instead of one tick per tap. Default `false`.
   *
   * The pattern must be known when the finger touches down, before your click
   * handler runs: it comes from `attach(el, input)`, or from what the same
   * control's handler passed to `trigger()` on its previous tap. So a control
   * plays its pattern from its second tap on.
   *
   * Costs: the page freezes for the pattern's length (up to ~250 ms). The
   * first taps after load "arm" hidden switches: the very first plays
   * nothing, and those taps' clicks are re-sent with `click()` (untrusted,
   * no focus change). Intensity and duration are ignored. Relies on WebKit
   * behavior that may change.
   */
  iosPatterns?: boolean;
}
