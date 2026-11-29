// Physical motion models derived from the Feel skill vocabulary (mass, stiffness, damping).
// No hand-picked durations or easing curves: how long each motion takes follows from physics.
import { spring } from "remotion";

export const FPS = 30;

export const FEEL = {
  // "massive": Mars planetary coalescence and horizon rise. 1.1 Hz, ζ 0.80, settles ~0.54 s.
  massive: { mass: 4.5, stiffness: 215, damping: 49.76 },
  // "heavy, smooth": hero app windows and phones. 1.56 Hz, ζ 0.87, settles ~0.45 s.
  window: { mass: 3, stiffness: 287.8, damping: 51.13 },
  // "solid": satellite cards and floating badges. 2.2 Hz, ζ 0.88, settles ~0.33 s.
  solid: { mass: 2, stiffness: 382.2, damping: 48.66 },
  // "light, snappy": paper manga page turns. 3.19 Hz, ζ 0.72, 3.8% overshoot, settles ~0.30 s.
  page: { mass: 0.45, stiffness: 181.2, damping: 13 },
  // "crisp": keycaps, cursor clicks, segmented pills, dot ignitions. 3.8 Hz, ζ 0.92, ~0.21 s.
  crisp: { mass: 1, stiffness: 570.1, damping: 43.93 },
  // "soft": editorial captions, headlines, cursor glides. 1.4 Hz, ζ 1.0, ~0.66 s.
  soft: { mass: 1, stiffness: 77.4, damping: 17.59 },
  // "calm": slow cinematic camera pushes. 1.1 Hz, ζ 1.1, ~1.0 s.
  calm: { mass: 1, stiffness: 47.8, damping: 15.21 },
} as const;

export type Feel = keyof typeof FEEL;

/** 0 -> 1 along the physical spring, starting at `delay` frames. */
export function sp(frame: number, feel: Feel, delay = 0): number {
  if (frame < delay) return 0;
  return spring({ frame: frame - delay, fps: FPS, config: FEEL[feel] });
}

/** Finite-difference spring velocity (units/frame) for velocity-coupled tilt or glow. */
export function spVel(frame: number, feel: Feel, delay = 0): number {
  return sp(frame, feel, delay) - sp(frame - 1, feel, delay);
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
