import styles from "./slider.module.scss";

import { useEffect, useRef, useState } from "react";
import { useHaptics } from "../../hooks/useHaptics";

const STEPS = 10;

/** A notched slider that ticks at each notch while dragged (iOS + Mac trackpads). */
export const Slider = () => {
  const { trigger, attachDrag } = useHaptics();
  const trackRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(5);
  const valueRef = useRef(value);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // Registered before our own listeners, so it has seen each move first.
    const drag = attachDrag(track);

    let down = false;
    const set = (clientX: number, haptic: boolean) => {
      const r = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      const next = Math.round(ratio * STEPS);
      if (next === valueRef.current) return;
      valueRef.current = next;
      setValue(next);
      if (haptic) drag.tick();
    };

    const onMouseDown = (e: MouseEvent) => {
      down = true;
      set(e.clientX, false);
    };
    const onMouseMove = (e: MouseEvent) => down && set(e.clientX, true);
    const onMouseUp = () => (down = false);
    const onTouchStart = (e: TouchEvent) => set(e.touches[0]!.clientX, false);
    const onTouchMove = (e: TouchEvent) => set(e.touches[0]!.clientX, true);

    track.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    track.addEventListener("touchstart", onTouchStart, { passive: true });
    track.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      track.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      track.removeEventListener("touchstart", onTouchStart);
      track.removeEventListener("touchmove", onTouchMove);
      drag.destroy();
    };
  }, [attachDrag]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -1
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = Math.max(0, Math.min(STEPS, valueRef.current + delta));
    if (next === valueRef.current) return;
    valueRef.current = next;
    setValue(next);
    trigger("selection");
  };

  return (
    <div
      ref={trackRef}
      className={styles.slider}
      role="slider"
      tabIndex={0}
      aria-label="Haptic slider"
      aria-valuemin={0}
      aria-valuemax={STEPS}
      aria-valuenow={value}
      onKeyDown={onKeyDown}
      style={{ "--value": value / STEPS } as React.CSSProperties}
    >
      <div className={styles.fill} />
      <div className={styles.notches}>
        {Array.from({ length: STEPS - 1 }, (_, i) => (
          <span key={i} data-filled={i + 1 <= value} />
        ))}
      </div>
      <span className={styles.label}>Slide</span>
      <span className={styles.value}>{value}</span>
    </div>
  );
};
