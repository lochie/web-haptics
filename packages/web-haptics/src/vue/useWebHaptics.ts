import { onMounted, onUnmounted, watch } from "vue";
import { WebHaptics } from "../lib/web-haptics";
import type { DragOptions } from "../lib/web-haptics/drag";
import type {
  HapticInput,
  TriggerOptions,
  WebHapticsOptions,
} from "../lib/web-haptics/types";

export function useWebHaptics(options?: WebHapticsOptions) {
  let instance: WebHaptics | null = null;

  onMounted(() => {
    instance = new WebHaptics(options);
  });

  onUnmounted(() => {
    instance?.destroy();
    instance = null;
  });

  watch(
    () => options?.debug,
    (val) => {
      instance?.setDebug(val ?? false);
    },
  );

  const trigger = (input?: HapticInput, options?: TriggerOptions) =>
    instance?.trigger(input, options);
  const cancel = () => instance?.cancel();
  /** Haptic on every tap of `el` (call in onMounted with a template ref). See WebHaptics.attach. */
  const attach = (
    el: HTMLElement,
    input?: HapticInput,
    options?: TriggerOptions,
  ) => instance?.attach(el, input, options) ?? (() => {});
  /** `for` value for a `<label>` that ticks on tap. */
  const switchId = WebHaptics.switchId;
  const isSupported = WebHaptics.isSupported;

  /** Drag haptics on an element (see WebHaptics.attachDrag). Call in onMounted. */
  const attachDrag = (el: HTMLElement, dragOptions?: DragOptions) =>
    instance?.attachDrag(el, dragOptions) ?? {
      tick: () => {},
      destroy: () => {},
    };

  return { trigger, cancel, attach, attachDrag, switchId, isSupported };
}
