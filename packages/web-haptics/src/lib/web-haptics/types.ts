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
   * Experimental, iOS Safari: play multi-tick patterns (up to 5 ticks, at
   * the pattern's step timing) instead of one tick per tap. Default `false`.
   *
   * The pattern must be known when the finger touches down, before your click
   * handler runs: from `attach(el, input)`, `setTapPattern(el, input)`, or
   * what the same control's handler passed to `trigger()` on its last tap.
   *
   * Extra ticks need hidden switches "armed" first, one per tap on a quiet
   * spot (no control, link or field under the finger). That tap's click is
   * re-sent with `click()` (untrusted). Until then taps play fewer ticks, at
   * least the usual one.
   *
   * Costs: the page freezes for the pattern's length (up to 500 ms; later
   * steps are dropped). Intensity and duration are ignored. Relies on WebKit
   * behavior that may change.
   */
  iosPatterns?: boolean;
  /**
   * Experimental, Mac Safari: `trigger()` plays on Force Touch trackpads, any
   * time, about 100 ms late. Default `true`; pass `false` to turn it off.
   *
   * Arms after one click on a quiet spot of the page (that click is re-sent
   * with `click()`). The user must be touching the trackpad to feel it, with
   * the pointer over the page. Ticks are at least ~110 ms apart.
   */
  trackpad?: boolean;
}
