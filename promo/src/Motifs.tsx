// Signature MARS visual motifs & Stageshow frames:
// CosmicBackdrop, AppMark, DotTrack, DotGlyph (5x7), MartianHorizon,
// StageshowWindow, StageshowPhone, MeasuredCursor, CaptionBand.
import type { CSSProperties, FC, ReactNode } from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame } from "remotion";
import type { Lang } from "./captions";
import { lerp, sp } from "./motion";
import { C, MONO, SANS, SHADOW } from "./tokens";

// ---------- Deterministic Starfield ----------
const STARS = Array.from({ length: 120 }, (_, i) => {
  const r = (s: number) => Math.abs((Math.sin(s * 91.7 + 13.3) * 43758.5453) % 1);
  return {
    x: r(i * 3 + 1) * 1920,
    y: r(i * 3 + 2) * 1080,
    rad: 0.75 + r(i * 3 + 3) * 1.45,
    red: r(i * 7 + 5) > 0.84,
    alpha: 0.16 + r(i * 5 + 4) * 0.48,
    depth: 0.3 + r(i * 11 + 2) * 0.7,
    phase: r(i * 13 + 7) * Math.PI * 2,
  };
});

/** Living cosmic night chart with subtle parallax starfield, screentone dot grid, and warm Martian bloom. */
export const CosmicBackdrop: FC<{ frame: number; totalFrames: number }> = ({ frame, totalFrames }) => {
  const progress = frame / totalFrames;
  // Subtle warm atmospheric drift across the film
  const glowX = 68 - Math.sin(progress * Math.PI * 1.5) * 18;
  const glowY = 44 + Math.cos(progress * Math.PI * 2) * 10;
  return (
    <AbsoluteFill style={{ background: C.bgDeep, overflow: "hidden" }}>
      {/* Warm Martian radial atmosphere */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(64% 62% at ${glowX}% ${glowY}%, rgba(201, 52, 26, 0.15) 0%, rgba(28, 20, 18, 0.35) 52%, rgba(11, 7, 6, 0) 100%)`,
        }}
      />
      {/* Subtle cool lunar counterbalance */}
      <AbsoluteFill
        style={{
          background: `radial-gradient(40% 45% at ${100 - glowX * 0.85}% ${82 - glowY * 0.3}%, rgba(77, 163, 255, 0.055) 0%, transparent 100%)`,
        }}
      />
      {/* Signature MARS screentone dot matrix */}
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${C.dot} 1.4px, transparent 1.9px)`,
          backgroundSize: "22px 22px",
          backgroundPosition: `${-frame * 0.12}px ${-frame * 0.06}px`,
        }}
      />
      {/* Parallax starfield */}
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>
        {STARS.map((s, i) => {
          const x = (s.x - frame * 0.22 * s.depth + 1920) % 1920;
          const twinkle = 0.72 + 0.28 * Math.sin(frame * 0.045 + s.phase);
          return (
            <circle
              key={i}
              cx={x}
              cy={s.y}
              r={s.rad}
              fill={s.red ? C.brand : C.dust}
              fillOpacity={s.alpha * twinkle}
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

// ---------- MARS App Mark (exact geometry from web/src/components/brand/app-mark.tsx) ----------
export const AppMark: FC<{ size: number; style?: CSSProperties }> = ({ size, style }) => {
  const RX = 13,
    RY = 5,
    ROT = (-20 * Math.PI) / 180,
    N = 40,
    PR = 7;
  const on = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    const x = RX * Math.cos(t),
      y = RY * Math.sin(t);
    return {
      x: 16 + x * Math.cos(ROT) - y * Math.sin(ROT),
      y: 16 + x * Math.sin(ROT) + y * Math.cos(ROT),
      front: Math.sin(t) > 0,
    };
  };
  const near = on(40),
    far = on(200);
  const dots = Array.from({ length: N }, (_, i) => on((360 * i) / N)).filter(
    (d) =>
      !(!d.front && Math.hypot(d.x - 16, d.y - 16) < PR + 0.9) &&
      ![near, far].some((m) => Math.hypot(d.x - m.x, d.y - m.y) < 2.6),
  );
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" style={{ display: "block", ...style }}>
      <rect width="32" height="32" rx="8" fill="#1f1210" stroke="rgba(255,255,255,0.14)" strokeWidth="0.6" />
      {dots
        .filter((d) => !d.front)
        .map((d, i) => (
          <circle key={`b${i}`} cx={d.x} cy={d.y} r={0.5} fill="#f3c9bd" fillOpacity={0.5} />
        ))}
      <circle cx="16" cy="16" r={PR} fill="#e8542f" />
      {dots
        .filter((d) => d.front)
        .map((d, i) => (
          <circle key={`f${i}`} cx={d.x} cy={d.y} r={0.5} fill="#f3c9bd" fillOpacity={0.85} />
        ))}
      <circle cx={far.x} cy={far.y} r="1.2" fill="#f3c9bd" />
      <circle cx={near.x} cy={near.y} r="2.1" fill="#5db2f7" />
    </svg>
  );
};

// ---------- MARS DotTrack (oxide red read dots + glowing blue moon current dot) ----------
export const DotTrack: FC<{
  count: number;
  progress: number;
  dotSize?: number;
  gap?: number;
  rtl?: boolean;
  style?: CSSProperties;
}> = ({ count, progress, dotSize = 8, gap = 7, rtl = false, style }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const activeIdx = Math.min(count - 1, Math.floor(clamped * count));
  return (
    <div style={{ display: "flex", flexDirection: rtl ? "row-reverse" : "row", alignItems: "center", gap, ...style }}>
      {Array.from({ length: count }, (_, i) => {
        const isHere = i === activeIdx;
        const isDone = i < activeIdx;
        return (
          <div
            key={i}
            style={{
              width: dotSize,
              height: dotSize,
              borderRadius: "50%",
              background: isHere ? C.hereBright : isDone ? C.brand : "rgba(243, 201, 189, 0.16)",
              boxShadow: isHere
                ? `0 0 0 ${Math.round(dotSize * 0.45)}px rgba(77, 163, 255, 0.25), 0 0 12px rgba(77, 163, 255, 0.65)`
                : "none",
              transform: isHere ? "scale(1.18)" : "scale(1)",
            }}
          />
        );
      })}
    </div>
  );
};

// ---------- 5x7 Dot-Matrix Display Glyphs (MIT, 7, 2) ----------
const GLYPHS: Record<string, string[]> = {
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
};

export const DotGlyph: FC<{ text: string; reveal: number; height?: number }> = ({ text, reveal, height = 56 }) => {
  const chars = text.split("");
  const step = 12;
  const gap = 16;
  const charW = 5 * step;
  const totalW = chars.length * charW + (chars.length - 1) * gap;
  const totalH = 7 * step;
  const width = (height * totalW) / totalH;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${totalW} ${totalH}`} style={{ display: "block" }}>
      {chars.map((ch, ci) => {
        const rows = GLYPHS[ch] ?? GLYPHS["I"];
        const ox = ci * (charW + gap);
        return rows.map((row, ri) =>
          row.split("").map((bit, ki) => {
            const on = bit === "1";
            const order = (ci * 5 + ki + ri * 0.6) / (chars.length * 5 + 4.2);
            const lit = Math.max(0, Math.min(1, (reveal - order * 0.55) / 0.45));
            return (
              <circle
                key={`${ci}-${ri}-${ki}`}
                cx={ox + ki * step + 6}
                cy={ri * step + 6}
                r={on ? 3.8 * (0.4 + 0.6 * lit) : 3.4}
                fill={on ? C.brand : "rgba(255, 240, 232, 0.13)"}
                fillOpacity={on ? lit : 0.75 * Math.min(1, reveal * 1.8)}
              />
            );
          }),
        );
      })}
    </svg>
  );
};

// ---------- Martian Dot Horizon (cinematic finale landscape) ----------
export const MartianHorizon: FC<{ rise: number; frame: number }> = ({ rise, frame }) => {
  const cols = 74;
  const rows = 9;
  const dx = 1920 / cols;
  const dy = 20;
  const moonX = 1360;
  const moonY = 188 - rise * 36;

  return (
    <svg
      width={1920}
      height={380}
      viewBox="0 0 1920 380"
      style={{
        position: "absolute",
        left: 0,
        bottom: 0,
        opacity: rise,
        transform: `translateY(${lerp(56, 0, rise)}px)`,
      }}
    >
      {/* Blue orbital lunar halo rising over the horizon */}
      {[1, 2, 3, 4, 5].map((ring) => {
        const rad = 42 + ring * 26;
        const n = 16 + ring * 8;
        return Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2 + frame * 0.002 * (ring % 2 ? 1 : -1);
          const x = moonX + Math.cos(a) * rad;
          const y = moonY + Math.sin(a) * rad * 0.72;
          if (y > 235) return null;
          return (
            <circle
              key={`h-${ring}-${k}`}
              cx={x}
              cy={y}
              r={2.1}
              fill={C.here}
              fillOpacity={0.44 - ring * 0.075}
            />
          );
        });
      })}
      {/* Moon core dots */}
      {[0, 1, 2].map((rIdx) => {
        const rad = rIdx * 9;
        const n = rIdx === 0 ? 1 : rIdx * 8;
        return Array.from({ length: n }, (_, k) => {
          const a = (k / n) * Math.PI * 2;
          return (
            <circle
              key={`mc-${rIdx}-${k}`}
              cx={moonX + Math.cos(a) * rad}
              cy={moonY + Math.sin(a) * rad}
              r={2.9}
              fill={C.dust}
              fillOpacity={0.92}
            />
          );
        });
      })}
      {/* Martian terrain dot ridges */}
      {Array.from({ length: cols }, (_, ci) => {
        const x = ci * dx + dx * 0.5;
        const ridge =
          235 +
          Math.sin(ci * 0.14 + 0.6) * 18 +
          Math.cos(ci * 0.065) * 14 +
          Math.sin(ci * 0.28 + frame * 0.006) * 2.5;
        return Array.from({ length: rows }, (_, ri) => {
          const y = ridge + ri * dy;
          const isCrest = ri === 0;
          const distMoon = Math.hypot(x - moonX, y - moonY);
          const warm = distMoon < 340 ? 1 - distMoon / 340 : 0;
          return (
            <circle
              key={`t-${ci}-${ri}`}
              cx={x}
              cy={y}
              r={isCrest ? 3.1 + warm * 1.0 : 2.1 + ri * 0.16}
              fill={isCrest ? C.brandBright : ri < 3 ? "#a63d24" : "#562317"}
              fillOpacity={isCrest ? 0.85 + warm * 0.15 : 0.82 - ri * 0.055}
            />
          );
        });
      })}
    </svg>
  );
};

// ---------- Stageshow Browser Window (dark app chrome) ----------
export const StageshowWindow: FC<{
  w: number;
  h?: number;
  url?: string;
  shadow?: string;
  style?: CSSProperties;
  children: ReactNode;
}> = ({ w, h, url = "localhost:25600", shadow = SHADOW.hero, style, children }) => {
  const bodyH = h ?? Math.round((w * 900) / 1440);
  return (
    <div
      style={{
        position: "absolute",
        width: w,
        borderRadius: 18,
        overflow: "hidden",
        background: C.bg,
        boxShadow: shadow,
        ...style,
      }}
    >
      <div
        style={{
          height: 44,
          display: "flex",
          alignItems: "center",
          padding: "0 18px",
          background: C.surface,
          borderBottom: `1px solid ${C.line}`,
          position: "relative",
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ width: 11, height: 11, borderRadius: 6, background: C.tint }} />
          ))}
        </div>
        <div
          style={{
            position: "absolute",
            left: "50%",
            transform: "translateX(-50%)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "4px 16px",
            borderRadius: 8,
            background: C.bg,
            border: `1px solid ${C.line}`,
            fontFamily: MONO,
            fontSize: 15,
            color: C.muted,
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: 3, background: C.brand }} />
          {url}
        </div>
      </div>
      <div style={{ position: "relative", width: w, height: bodyH, overflow: "hidden" }}>{children}</div>
    </div>
  );
};

// ---------- Stageshow Phone Frame (true iOS proportion, Dynamic Island, home indicator) ----------
export const StageshowPhone: FC<{
  src: string;
  h: number;
  style?: CSSProperties;
}> = ({ src, h, style }) => {
  const w = Math.round((h * 1170) / 2532);
  return (
    <div
      style={{
        position: "absolute",
        padding: 11,
        borderRadius: 52,
        background: "#1c1513",
        boxShadow: SHADOW.phone,
        ...style,
      }}
    >
      <div style={{ position: "relative", width: w, height: h, borderRadius: 42, overflow: "hidden", background: C.bg }}>
        <Img src={staticFile(`shots/${src}`)} style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
        {/* Dynamic Island */}
        <div
          style={{
            position: "absolute",
            top: 10,
            left: "50%",
            transform: "translateX(-50%)",
            width: Math.round(w * 0.27),
            height: 20,
            borderRadius: 12,
            background: "#050403",
          }}
        />
        {/* Home indicator */}
        <div
          style={{
            position: "absolute",
            bottom: 8,
            left: "50%",
            transform: "translateX(-50%)",
            width: Math.round(w * 0.34),
            height: 4,
            borderRadius: 2,
            background: "rgba(255,255,255,0.35)",
          }}
        />
      </div>
    </div>
  );
};

export const Shot: FC<{ src: string; style?: CSSProperties }> = ({ src, style }) => (
  <Img src={staticFile(`shots/${src}`)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style }} />
);

// ---------- Stageshow Cursor with Physical Click Ripple ----------
export const MeasuredCursor: FC<{ x: number; y: number; press: number; ripple: number; opacity: number }> = ({
  x,
  y,
  press,
  ripple,
  opacity,
}) => (
  <div style={{ position: "absolute", left: x, top: y, pointerEvents: "none", opacity }}>
    {ripple > 0.01 && ripple < 0.99 && (
      <div
        style={{
          position: "absolute",
          left: -26,
          top: -26,
          width: 52,
          height: 52,
          borderRadius: "50%",
          border: `2.5px solid ${C.brandBright}`,
          transform: `scale(${lerp(0.25, 1.35, ripple)})`,
          opacity: 1 - ripple,
        }}
      />
    )}
    <svg
      width={34}
      height={40}
      viewBox="0 0 17 20"
      style={{
        transform: `scale(${1 - press * 0.14})`,
        transformOrigin: "2px 2px",
        filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.65))",
      }}
    >
      <path
        d="M1.5 1.5 L1.5 15.5 L5.2 12 L7.8 18 L10.2 17 L7.7 11.1 L12.8 11.1 Z"
        fill="#fff"
        stroke="#111"
        strokeWidth={1.15}
        strokeLinejoin="round"
      />
    </svg>
  </div>
);

// ---------- Editorial Caption Band with Soft Vignette Scrim ----------
export const CaptionBand: FC<{ kicker?: string; text: string; lang: Lang }> = ({ kicker, text, lang }) => {
  const f = useCurrentFrame();
  const p = sp(f, "soft", 8);
  const k = sp(f, "crisp", 4);
  return (
    <>
      {/* Bottom cinematic vignette so captions read crisply over bottom-bleed windows */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 240,
          background: "linear-gradient(to top, rgba(11, 7, 6, 0.94) 0%, rgba(11, 7, 6, 0.68) 54%, rgba(11, 7, 6, 0) 100%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: 96,
          right: 96,
          bottom: 52,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 10,
          pointerEvents: "none",
        }}
      >
        {kicker && (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "4px 14px",
              borderRadius: 999,
              background: "rgba(229, 87, 58, 0.14)",
              border: "1px solid rgba(229, 87, 58, 0.36)",
              fontFamily: MONO,
              fontSize: 16,
              fontWeight: 500,
              letterSpacing: "0.06em",
              color: C.dust,
              opacity: k,
              transform: `translateY(${lerp(8, 0, k)}px)`,
            }}
          >
            <span style={{ width: 6, height: 6, borderRadius: 3, background: C.brand }} />
            {kicker}
          </div>
        )}
        <div
          lang={lang}
          style={{
            fontFamily: SANS(lang),
            fontSize: lang === "ja" ? 44 : 46,
            lineHeight: "58px",
            fontWeight: 600,
            letterSpacing: lang === "ja" ? "0.01em" : "-0.02em",
            color: C.fg,
            opacity: p,
            transform: `translateY(${lerp(16, 0, p)}px)`,
            textShadow: "0 4px 24px rgba(0,0,0,0.75)",
          }}
        >
          {text}
        </div>
      </div>
    </>
  );
};

// ---------- Vector Icons (clean 2px Keyline-compatible geometry) ----------
export const Icon: FC<{ d: string; size?: number; color?: string }> = ({ d, size = 24, color = "currentColor" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

export const ICONS = {
  folder:
    "M3 7C3 5.3431 4.3431 4 6 4L8.6716 4C9.202 4 9.7107 4.2107 10.0858 4.5858L11.4142 5.9142C11.7893 6.2893 12.298 6.5 12.8284 6.5L18 6.5C19.6569 6.5 21 7.8431 21 9.5L21 17C21 18.6569 19.6569 20 18 20L6 20C4.3431 20 3 18.6569 3 17Z",
  file: "M14 2H8C5.79086 2 4 3.79086 4 6V18C4 20.2091 5.79086 22 8 22H16C18.2091 22 20 20.2091 20 18V8L14 2ZM14 2V5C14 6.65685 15.3431 8 17 8H20",
  fileText:
    "M14 2H8C5.79086 2 4 3.79086 4 6V18C4 20.2091 5.79086 22 8 22H16C18.2091 22 20 20.2091 20 18V8L14 2ZM14 2V5C14 6.65685 15.3431 8 17 8H20M8 13H12M8 17H16",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z",
  down: "M6 9L12 15L18 9",
  right: "M9 6L15 12L9 18",
  arrowLeft:
    "M19 12H5.94129M11.8771 5L5.17385 11.5875C4.94205 11.8153 4.94205 12.1847 5.17385 12.4125L11.8771 19",
  arrowRight:
    "M5 12H18.0587M12.1229 5L18.8261 11.5875C19.058 11.8153 19.058 12.1847 18.8261 12.4125L12.1229 19",
  check: "M5 13l4 4L19 7",
  globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z",
  smartphone: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM12 18h.01",
  book: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z",
  terminal: "M4 17l6-6-6-6M12 19h8",
} as const;
