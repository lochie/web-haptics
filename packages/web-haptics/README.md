# WebHaptics

Haptic feedback for the mobile web. Supports React, Vue, and Svelte.

## Install

```sh
npm i web-haptics
```

## React

```tsx
import { useWebHaptics } from "web-haptics/react";

function App() {
  const { trigger } = useWebHaptics();

  return <button onClick={() => trigger("success")}>Tap me</button>;
}
```

## Vue

```vue
<script setup>
import { useWebHaptics } from "web-haptics/vue";

const { trigger } = useWebHaptics();
</script>

<template>
  <button @click="trigger('success')">Tap me</button>
</template>
```

## Svelte

```svelte
<script>
import { createWebHaptics } from "web-haptics/svelte";
import { onDestroy } from "svelte";

const { trigger, destroy } = createWebHaptics();
onDestroy(destroy);
</script>

<button on:click={() => trigger("success")}>Tap me</button>
```

## Vanilla

```ts
import { WebHaptics } from "web-haptics";

const haptics = new WebHaptics();
button.addEventListener("click", () => haptics.trigger("success"));
```

## Built-in Presets

| Name      | Pattern                                                          | Description                    |
| --------- | ---------------------------------------------------------------- | ------------------------------ |
| `success` | `[{ duration: 50 }, { delay: 50, duration: 50 }]`               | Two taps indicating success    |
| `nudge`   | `[{ duration: 80, intensity: 0.8 }, { delay: 80, duration: 50, intensity: 0.3 }]` | Strong tap followed by a soft tap |
| `error`   | `[{ duration: 50, intensity: 0.75 }, ...]` ×3                   | Three sharp taps for errors    |
| `buzz`    | `[{ duration: 1000, intensity: 1 }]`                            | A long vibration               |

You can also pass custom patterns directly:

```ts
trigger([100, 50, 100]); // number[] shorthand (alternating on/off durations)
trigger(200); // single vibration (ms)
trigger([{ duration: 80, intensity: 0.8 }, { delay: 50, duration: 100 }]); // Vibration[]
trigger({
  pattern: [{ duration: 50 }, { delay: 50, duration: 50 }],
  description: "custom",
}); // full HapticPreset
```

## API

### `new WebHaptics(options?)`

Create a new instance.

- `options.debug` — enable audio feedback for testing on desktop (default `false`)
- `options.showSwitch` — show the haptic feedback toggle switch (default `false`)
- `options.autoTap` — make `trigger()` tick on iOS when called from a tap's click handler (default `true`, see below)

### `trigger(input?, options?): Promise<void>`

Trigger haptic feedback.

- `input` — preset name (`"success"`), duration in ms, `number[]`, `Vibration[]`, or `HapticPreset`
- `options.intensity` — override default intensity (0–1, default `0.5`)

**iOS Safari:** the only haptic it allows is one light tick, and only from a real tap. Call `trigger()` synchronously in the tap's click handler and it plays (Android still gets the full pattern). This is automatic (`autoTap`): on each touch an invisible `<label>` is put under the finger, inside the touched element, and lets the tap toggle a hidden switch only if a handler called `trigger()`. Things to know:

- The click's `event.target` is that label (a child of the touched element), so `e.target === e.currentTarget` checks need to accept it: `(e.target as HTMLElement).dataset.webHaptics === "auto"`.
- Taps on links, form controls and labels are left alone (no tick). Opt an element out with `data-haptics="off"`.
- `trigger()` after an `await`, a timer, or outside a tap does not tick on iOS.
- A handler that calls `stopPropagation()` on the click makes the tap tick whether or not it called `trigger()`.

### `attach(element, input?, options?): () => void`

Haptic on every tap of `element`, without calling `trigger()` yourself. Mostly useful with `autoTap: false`.

On iOS the element is linked through a `<label>` to a hidden `<input switch>`, so a real tap plays the native switch haptic: one light tick per tap (patterns and intensity don't apply there). Elsewhere it calls `trigger(input, options)` on click (`navigator.vibrate` on Android). Scrolling still works, and the element's own click handlers still run.

- `<label>`: linked in place.
- `<button>`: gets an invisible label inside it (made `position: relative; isolation: isolate`). Its click handlers still run, and submit/reset still work.
- Anything else: wrapped in a `<label style="display:contents">`.
- Links and form controls can't tick, and neither can taps on them inside a wrapped element.
- The label must still be in the document when the click finishes. If a click unmounts it (a tab that hides its own haptic, a menu that closes), there's no tick: disable it rather than removing it.
- In React, Vue or Svelte, use the helpers below rather than letting `attach` move framework-rendered nodes.
- Returns a function that undoes the attach.

```tsx
// React: inside a button
import { HapticOverlay, useWebHaptics } from "web-haptics/react";
const { trigger } = useWebHaptics();
<button onClick={() => trigger("success")}>
  Save
  <HapticOverlay /> {/* or <HapticOverlay disabled={isActive} /> */}
</button>

// React: around non-interactive content
const { labelProps } = useWebHaptics();
<label {...labelProps("success")}>
  <div role="button" tabIndex={0}>Save</div>
</label>
```

```svelte
<!-- Svelte -->
<label use:haptic={"success"}><div role="button" tabindex="0">Save</div></label>
```

Vue: `attach(labelRef.value, "success")` in `onMounted`. Plain markup can also use `<label for="web-haptics-switch">` (`WebHaptics.switchId`).

### `attachDrag(element, options?): { tick(), destroy() }`

Ticks while the pointer is dragged horizontally across `element`. **This is the only haptic macOS Safari can play** (Force Touch trackpads), and it also works on iOS Safari. Android gets a short vibration per tick.

- `options.step`: tick every `step` px of horizontal movement.
- `options.onDetent(index)`: called at each automatic tick.
- `tick()`: make the next pointer move tick, for slider logic that decides detents itself (by value rather than by pixels).

```ts
const drag = haptics.attachDrag(sliderTrack, { step: 24 });
// later: drag.destroy();
```

How it works and its limits: an invisible `<input switch>` covers `element` and is moved at each detent so the next real pointer move flips it. So:

- Only horizontal movement counts, and ticks only happen on pointer moves, never while the pointer is still.
- iOS only starts after the touch is held about 200 ms; a quick swipe gives one tick on release. The element also stops the page from scrolling on iOS.
- Pointer events on `element` now target the hidden switch (they still bubble to `element`). Its own click/change events are swallowed.
- Mac: the tick happens whatever the pointing device, but only a Force Touch trackpad can actually vibrate.

React: `const { attachDrag } = useWebHaptics(); useEffect(() => attachDrag(ref.current!, { step: 24 }).destroy, [attachDrag]);` Svelte: `<div use:dragHaptic={{ step: 24 }}>`. Vue: `attachDrag(el, …)` in `onMounted`.

### `cancel()`

Stop the current pattern and cancel any ongoing vibration.

### `destroy()`

Clean up DOM elements and audio resources. Call when the instance is no longer needed.

### `setDebug(debug: boolean)`

Enable or disable debug audio feedback.

### `setShowSwitch(show: boolean)`

Show or hide the haptic feedback toggle switch.

### `WebHaptics.isSupported`

Static boolean — `true` if the device supports the Vibration API.

## License

MIT

## Found this useful?

Follow me on [Twitter](https://twitter.com/lochieaxon).

## Other projects

You might also like:

- [Torph](https://torph.lochie.me) - Dependency-free animated text component.
- [easing.dev](https://easing.dev) - Easily create custom easing graphs.

# Acknowledgements

- Special thanks to [Alex](https://x.com/alexvanderzon) for assistance with the site design.
