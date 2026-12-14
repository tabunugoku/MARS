// Pure page-turn decision helpers for mobile tap zones and hardware volume keys.

export type TapAction = "chrome" | 1 | -1;

/** Resolves a tap at normalized position `t` (0..1 along the strip axis) to
 *  either a menu toggle ("chrome") or a page delta (+1 / -1).
 *  Zones stay 30% / 40% (menu) / 30%. On mobile, horizontal tap direction is
 *  controlled by `tapTurn` ("right" default, "left" reversed, "off" menu-only).
 *  On desktop, tap zones follow the reading direction (`forward`). */
export function resolveTapAction(opts: {
  t: number;
  axis: "x" | "y";
  forward: 1 | -1;
  isMobile: boolean;
  tapTurn: "right" | "left" | "off";
}): TapAction {
  const { t, axis, forward, isMobile, tapTurn } = opts;
  if (isMobile && tapTurn === "off") return "chrome";
  if (t > 0.3 && t < 0.7) return "chrome";
  const towardStart = t <= 0.3;
  if (axis === "y") return towardStart ? -1 : 1;
  if (isMobile) {
    return tapTurn === "left" ? (towardStart ? 1 : -1) : towardStart ? -1 : 1;
  }
  return forward === -1 ? (towardStart ? 1 : -1) : towardStart ? -1 : 1;
}

/** Resolves a keyboard event key from hardware volume buttons on mobile.
 *  Returns +1 (next), -1 (prev), or 0 (not handled). */
export function resolveVolumeKey(key: string, isMobile: boolean, volumeTurn: "off" | "down" | "up"): 0 | 1 | -1 {
  if (!isMobile || volumeTurn === "off") return 0;
  const isDown = key === "AudioVolumeDown" || key === "VolumeDown";
  const isUp = key === "AudioVolumeUp" || key === "VolumeUp";
  if (!isDown && !isUp) return 0;
  if (volumeTurn === "down") return isDown ? 1 : -1;
  return isUp ? 1 : -1;
}
