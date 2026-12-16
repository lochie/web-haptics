import { WebHaptics } from "../lib/web-haptics";
import type { DragOptions } from "../lib/web-haptics/drag";
import type {
  HapticInput,
  TriggerOptions,
  WebHapticsOptions,
} from "../lib/web-haptics/types";

export function createWebHaptics(options?: WebHapticsOptions) {
  const instance = new WebHaptics(options);

  const trigger = (input?: HapticInput, options?: TriggerOptions) =>
    instance.trigger(input, options);
  const cancel = () => instance.cancel();
  const destroy = () => instance.destroy();
  const setDebug = (debug: boolean) => instance.setDebug(debug);
  /**
   * Svelte action: haptic on every tap of the element.
   * `<label use:haptic={"success"}><div role="button">…</div></label>`
   * Use it on a `<label>` so Svelte keeps owning the DOM.
   */
  const haptic = (el: HTMLElement, input?: HapticInput) => {
    let detach = instance.attach(el, input);
    return {
      update(next?: HapticInput) {
        detach();
        detach = instance.attach(el, next);
      },
      destroy: () => detach(),
    };
  };
  /**
   * Svelte action: drag haptics (see WebHaptics.attachDrag).
   * `<div use:dragHaptic={{ step: 24 }}>…</div>`
   */
  const dragHaptic = (el: HTMLElement, dragOptions?: DragOptions) => {
    let drag = instance.attachDrag(el, dragOptions);
    return {
      update(next?: DragOptions) {
        drag.destroy();
        drag = instance.attachDrag(el, next);
      },
      destroy: () => drag.destroy(),
    };
  };
  const switchId = WebHaptics.switchId;
  const isSupported = WebHaptics.isSupported;

  return {
    trigger,
    cancel,
    destroy,
    setDebug,
    haptic,
    dragHaptic,
    switchId,
    isSupported,
  };
}
