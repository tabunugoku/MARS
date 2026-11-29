// Deterministic procedural 3D dot-rendered Mars planet with fBM terrain, craters,
// polar ice caps, tilted dotted orbital ring, and orbiting blue moon (#4da3ff).
// Drawn synchronously per Remotion frame onto a high-DPI canvas for zero flicker.
import { useLayoutEffect, useRef, type CSSProperties, type FC } from "react";

type PlanetPoint = {
  x: number;
  y: number;
  z: number;
  col: string;
  dl: number;
  sx: number;
  sy: number;
  br: number;
};

function hash(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const xf = x - xi,
    yf = y - yi,
    zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(
      l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u),
      l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u),
      v,
    ),
    l(
      l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u),
      l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u),
      v,
    ),
    w,
  );
}

function fbm(x: number, y: number, z: number): number {
  return (
    vnoise(x, y, z) * 0.5 +
    vnoise(x * 2.1, y * 2.1, z * 2.1) * 0.27 +
    vnoise(x * 4.3, y * 4.3, z * 4.3) * 0.15 +
    vnoise(x * 8.7, y * 8.7, z * 8.7) * 0.08
  );
}

function mix3(a: readonly [number, number, number], b: readonly [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function rnd(s: number): number {
  return Math.abs((Math.sin(s * 127.1) * 43758.5453) % 1);
}

const C_DARK = [70, 26, 17] as const;
const C_MID = [184, 68, 40] as const;
const C_LIGHT = [235, 126, 78] as const;
const C_DUST = [242, 172, 126] as const;
const C_CAP = [246, 222, 210] as const;

const CACHE = new Map<number, PlanetPoint[]>();

function getPoints(count: number): PlanetPoint[] {
  const existing = CACHE.get(count);
  if (existing) return existing;

  const golden = Math.PI * (3 - Math.sqrt(5));
  const craters: [number, number, number, number][] = [];
  for (let k = 0; k < 18; k++) {
    const th = Math.acos(1 - 2 * rnd(k + 1));
    const ph = rnd(k + 40) * Math.PI * 2;
    craters.push([Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph), 0.055 + rnd(k + 90) * 0.1]);
  }

  const pts: PlanetPoint[] = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const p = i * golden;
    const x = Math.cos(p) * r;
    const z = Math.sin(p) * r;

    const a = fbm(x * 2.2 + 3, y * 2.2 + 7, z * 2.2 + 1);
    const big = fbm(x * 1.1 + 9, y * 1.1, z * 1.1 + 4);
    const t = Math.min(1, Math.max(0, (a - 0.3) * 2.2));
    let c: [number, number, number] = t < 0.5 ? mix3(C_DARK, C_MID, t * 2) : mix3(C_MID, C_LIGHT, (t - 0.5) * 2);
    if (big > 0.56) c = mix3(c, C_DARK, Math.min(0.72, (big - 0.56) * 4));
    if (big < 0.38) c = mix3(c, C_DUST, Math.min(0.55, (0.38 - big) * 3));

    for (let k = 0; k < craters.length; k++) {
      const cr = craters[k];
      const d = Math.acos(Math.min(1, Math.max(-1, x * cr[0] + y * cr[1] + z * cr[2])));
      if (Math.abs(d - cr[3]) < 0.018) c = mix3(c, C_DUST, 0.58);
      else if (d < cr[3] - 0.018) c = mix3(c, C_DARK, 0.32);
    }

    if (Math.abs(y) > 0.925) {
      c = mix3(c, C_CAP, Math.min(1, (Math.abs(y) - 0.925) * 16));
    }

    const ang = rnd(i + 11) * Math.PI * 2;
    // Constrain scatter radius so (1 + dist) * 0.345 <= 0.49, preventing canvas-edge clipping.
    const dist = 0.14 + rnd(i + 17) * 0.28;
    pts.push({
      x,
      y,
      z,
      col: `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`,
      dl: rnd(i + 5),
      sx: Math.cos(ang) * dist,
      sy: Math.sin(ang) * dist,
      br: 0.82 + rnd(i + 23) * 0.22,
    });
  }

  CACHE.set(count, pts);
  return pts;
}

export type DotPlanetProps = {
  size: number;
  /** 0 -> 1 dot assembly progress (driven by a Feel spring). */
  assemble?: number;
  /** Planet axial rotation in radians. */
  spin: number;
  /** Blue moon orbital angle in radians. */
  moonAngle: number;
  /** Number of Fibonacci dots (default 3400 for hero, 1400 for hub). */
  density?: number;
  /** Show the tilted dotted orbital ring and orbiting blue moon. */
  showRing?: boolean;
  /** Subtle warm atmospheric glow behind the sphere. */
  glow?: number;
  style?: CSSProperties;
};

export const DotPlanet: FC<DotPlanetProps> = ({
  size,
  assemble = 1,
  spin,
  moonAngle,
  density = 3400,
  showRing = true,
  glow = 1,
  style,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;

    const dpr = 2;
    const W = size;
    const H = size;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H / 2;
    const R = W * 0.345;
    const P = Math.max(0, Math.min(1, assemble));

    // Warm atmospheric limb glow
    if (glow > 0 && P > 0.05) {
      const g = ctx.createRadialGradient(cx - R * 0.24, cy - R * 0.22, R * 0.15, cx, cy, R * 1.42);
      g.addColorStop(0, `rgba(235, 108, 62, ${(0.24 * glow * P).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(201, 52, 26, ${(0.11 * glow * P).toFixed(3)})`);
      g.addColorStop(1, "rgba(201, 52, 26, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.42, 0, Math.PI * 2);
      ctx.fill();
    }

    const ringPt = (u: number): [number, number, number] => {
      const a = R * 1.38;
      const b = R * 0.31;
      const rot = -0.32;
      const x = a * Math.cos(u);
      const y = b * Math.sin(u);
      return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot), Math.sin(u)];
    };

    const dot = (x: number, y: number, r: number, fill: string, al: number) => {
      if (r <= 0.15 || al <= 0.01) return;
      ctx.globalAlpha = al;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawRing = (front: boolean) => {
      if (!showRing) return;
      const M = 128;
      const ringAlpha = Math.min(1, P * 1.4);
      for (let m = 0; m < M; m++) {
        const q = ringPt((m / M) * Math.PI * 2);
        const isFront = q[2] > 0;
        if (isFront !== front) continue;
        if (!front) {
          const dx = q[0] - cx;
          const dy = q[1] - cy;
          if (dx * dx + dy * dy < R * R * 1.03) continue;
        }
        dot(q[0], q[1], Math.max(1.2, R * 0.0085), "#f3c9bd", (front ? 0.85 : 0.45) * ringAlpha);
      }
    };

    const drawMoon = (front: boolean) => {
      if (!showRing) return;
      const q = ringPt(moonAngle);
      const isFront = q[2] > 0;
      if (isFront !== front) return;
      if (!front) {
        const dx = q[0] - cx;
        const dy = q[1] - cy;
        if (dx * dx + dy * dy < R * R) return;
      }
      const s = Math.min(1, P * 1.4);
      dot(q[0], q[1], R * 0.085 + 4, "#4da3ff", 0.14 * s);
      dot(q[0], q[1], R * 0.05 + 2.5, "#4da3ff", 0.32 * s);
      dot(q[0], q[1], R * 0.028 + 1.8, "#6bb5ff", s);
    };

    drawRing(false);
    drawMoon(false);

    const pts = getPoints(density);
    const Lx = -0.55,
      Ly = 0.45,
      Lz = 0.7;
    const tilt = 0.4;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const ca = Math.cos(spin);
    const sa = Math.sin(spin);
    const base = R * (density > 2000 ? 0.0255 : 0.036);

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const x1 = pt.x * ca + pt.z * sa;
      const z1 = -pt.x * sa + pt.z * ca;
      const y2 = pt.y * ct - z1 * st;
      const z2 = pt.y * st + z1 * ct;
      if (z2 < 0.02) continue;

      let p = Math.min(1, Math.max(0, (P - pt.dl * 0.48) / 0.52));
      if (p <= 0) continue;
      p = p * p * (3 - 2 * p);

      const lit = x1 * Lx + y2 * Ly + z2 * Lz;
      const lv = lit > 0 ? lit : 0;
      const rr = lv < 0.03 ? base * 0.32 : base * (0.35 + 0.78 * Math.pow(lv, 0.62)) * (0.72 + 0.28 * z2);
      const al = lv < 0.03 ? 0.34 : 1;

      dot(
        cx + x1 * R + (1 - p) * pt.sx * R,
        cy - y2 * R + (1 - p) * pt.sy * R,
        rr * p * pt.br,
        pt.col,
        al * p,
      );
    }

    drawRing(true);
    drawMoon(true);
    ctx.globalAlpha = 1;
  }, [size, assemble, spin, moonAngle, density, showRing, glow]);

  return (
    <canvas
      ref={ref}
      width={Math.round(size * 2)}
      height={Math.round(size * 2)}
      style={{
        width: size,
        height: size,
        display: "block",
        ...style,
      }}
    />
  );
};
