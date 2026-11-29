// Nine richly choreographed scenes for the MARS v1.0 launch film.
// Built with physical Feel springs, Stageshow framing (crops + straddling satellites),
// procedural 3D dot-rendered Mars, and picture-synced ElevenLabs SFX cues.
import type { FC, ReactNode } from "react";
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { COMMAND, FORMATS, REPO, TAGLINE_LINES, type Captions, type Lang } from "./captions";
import { DotPlanet } from "./DotPlanet";
import {
  AppMark,
  CaptionBand,
  DotGlyph,
  DotTrack,
  ICONS,
  Icon,
  MartianHorizon,
  MeasuredCursor,
  Shot,
  StageshowPhone,
  StageshowWindow,
} from "./Motifs";
import { clamp, lerp, sp, spVel } from "./motion";
import { C, MONO, SANS, SHADOW } from "./tokens";

export type SceneProps = { t: Captions; lang: Lang; dur: number };

/** Wraps a scene with soft physical exit fade and subtle depth drift. */
const SceneShell: FC<{ dur: number; children: ReactNode }> = ({ dur, children }) => {
  const f = useCurrentFrame();
  const out = sp(f, "soft", dur - 22);
  return (
    <AbsoluteFill
      style={{
        opacity: 1 - out,
        transform: `scale(${lerp(1, 0.985, out)})`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

// =============================================================================
// 1. OVERTURE: Procedural 3D Dot Mars assembles beside "MARS: A Reading Server"
// =============================================================================
export const OvertureScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const planetAssemble = sp(f, "massive", 4);
  const badge = sp(f, "crisp", 22);
  const title = sp(f, "window", 26);
  const sub = sp(f, "soft", 36);
  const desc = sp(f, "soft", 48);
  const trackIn = sp(f, "soft", 58);

  return (
    <SceneShell dur={dur}>
      {/* Left editorial identity lockup */}
      <div
        style={{
          position: "absolute",
          left: 140,
          top: 256,
          width: 840,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          fontFamily: SANS(lang),
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            opacity: badge,
            transform: `translateY(${lerp(14, 0, badge)}px)`,
          }}
        >
          <AppMark size={56} />
          <div
            style={{
              padding: "6px 14px",
              borderRadius: 999,
              background: "rgba(229, 87, 58, 0.14)",
              border: "1px solid rgba(229, 87, 58, 0.38)",
              fontFamily: MONO,
              fontSize: 18,
              color: C.dust,
              letterSpacing: "0.04em",
            }}
          >
            v1.0.0 · OPEN SOURCE
          </div>
        </div>

        <div
          style={{
            marginTop: 28,
            fontSize: 152,
            lineHeight: "144px",
            fontWeight: 600,
            letterSpacing: "-0.04em",
            color: C.fg,
            opacity: title,
            transform: `translateY(${lerp(28, 0, title)}px)`,
          }}
        >
          MARS
        </div>

        <div
          style={{
            marginTop: 10,
            fontSize: 52,
            lineHeight: "60px",
            fontWeight: 500,
            letterSpacing: "-0.02em",
            color: C.brandBright,
            opacity: sub,
            transform: `translateY(${lerp(20, 0, sub)}px)`,
          }}
        >
          {t.ui.subtitle}
        </div>

        <div
          lang={lang}
          style={{
            marginTop: 28,
            maxWidth: 740,
            fontSize: 30,
            lineHeight: "46px",
            fontWeight: 400,
            color: C.fgSoft,
            opacity: desc,
            transform: `translateY(${lerp(16, 0, desc)}px)`,
          }}
        >
          {t.overtureSub}
        </div>

        <div
          style={{
            marginTop: 42,
            opacity: trackIn,
            transform: `translateY(${lerp(12, 0, trackIn)}px)`,
          }}
        >
          <DotTrack count={28} progress={clamp((f - 54) / 100, 0.08, 0.72)} dotSize={9} gap={9} />
        </div>
      </div>

      {/* Right hero 3D dot-rendered Mars */}
      <div
        style={{
          position: "absolute",
          right: 68,
          top: 140,
          transform: `scale(${lerp(0.92, 1, planetAssemble)})`,
        }}
      >
        <DotPlanet
          size={780}
          assemble={planetAssemble}
          spin={1.05 + f * 0.0045}
          moonAngle={2.2 + f * 0.015}
          density={3600}
          glow={1.15}
        />
      </div>

      <Sequence from={6}>
        <Audio src={staticFile("audio/ignite.mp3")} volume={0.62} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 2. FOLDERS -> LIBRARY: Stageshow Corner-Bleed + Straddling Folder Satellite
// =============================================================================
const MOCK_SERIES = [
  { ja: "ことのは図書館", en: "Kotonoha Library" },
  { ja: "千年喫茶ほたる", en: "Sennen Cafe Hotaru" },
  { ja: "遠雷マーチ", en: "Distant Thunder March" },
  { ja: "ネオン金魚", en: "Neon Goldfish" },
  { ja: "砂時計の騎士", en: "Knight of the Hourglass" },
];

export const FoldersScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const winIn = sp(f, "window", 10);
  const satIn = sp(f, "solid", 2);
  const winTilt = clamp(spVel(f, "window", 10) * 18, -1.5, 1.5);

  const rows: { kind: "dir" | "file" | "cover"; name: string; open?: boolean; idx?: number; badge?: string }[] = [
    { kind: "dir", name: MOCK_SERIES[0][lang], open: true, idx: 0 },
    { kind: "file", name: "vol01.cbz", badge: "ComicInfo.xml" },
    { kind: "file", name: "vol02.cbz" },
    { kind: "file", name: "vol03.cbz" },
    { kind: "cover", name: "cover.jpg" },
    ...MOCK_SERIES.slice(1).map((s, i) => ({ kind: "dir" as const, name: s[lang], idx: i + 1 })),
  ];

  return (
    <SceneShell dur={dur}>
      {/* Hero library window: Stageshow corner-bleed (bleeds right & bottom) */}
      <StageshowWindow
        w={1300}
        style={{
          left: 708,
          top: 72,
          opacity: winIn,
          transform: `translateX(${lerp(110, 0, winIn)}px) rotate(${winTilt * 0.4}deg)`,
        }}
      >
        <Shot src={`${lang}-library.jpg`} />
      </StageshowWindow>

      {/* Orbital dot bridge from folder satellite into MARS library */}
      <div
        style={{
          position: "absolute",
          left: 636,
          top: 320,
          display: "flex",
          gap: 10,
          alignItems: "center",
          zIndex: 4,
          opacity: sp(f, "crisp", 40),
        }}
      >
        {[0, 1, 2, 3, 4].map((k) => {
          const pulse = Math.sin((f - 40) * 0.16 - k * 0.7) * 0.5 + 0.5;
          return (
            <div
              key={k}
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: pulse > 0.55 ? C.brandBright : C.tint,
                boxShadow: pulse > 0.55 ? "0 0 10px rgba(229,87,58,0.7)" : "none",
                transform: `scale(${0.85 + pulse * 0.3})`,
              }}
            />
          );
        })}
      </div>

      {/* Straddling Folder Satellite Card */}
      <div
        style={{
          position: "absolute",
          left: 52,
          top: 108,
          width: 580,
          borderRadius: 18,
          background: "rgba(28, 20, 18, 0.94)",
          backdropFilter: "blur(14px)",
          boxShadow: SHADOW.satellite,
          overflow: "hidden",
          zIndex: 5,
          opacity: satIn,
          transform: `translateY(${lerp(34, 0, satIn)}px)`,
          fontFamily: SANS(lang),
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 24px",
            background: C.card,
            borderBottom: `1px solid ${C.line}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, fontFamily: MONO, fontSize: 20, color: C.fg }}>
            <Icon d={ICONS.folder} size={22} color={C.brand} />
            /comics/manga
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: MONO, fontSize: 15, color: C.muted }}>
            <span style={{ width: 7, height: 7, borderRadius: 4, background: C.ok }} />
            watching
          </div>
        </div>

        <div style={{ padding: "12px 0" }}>
          {rows.map((r, i) => {
            const rowIn = sp(f, "crisp", 8 + i * 3);
            const scanned = r.idx !== undefined ? sp(f, "crisp", 46 + r.idx * 8) : 0;
            const indent = r.kind === "dir" ? 0 : 40;
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  height: 48,
                  padding: `0 24px 0 ${24 + indent}px`,
                  opacity: rowIn,
                  transform: `translateY(${lerp(8, 0, rowIn)}px)`,
                }}
              >
                {r.kind === "dir" ? (
                  <>
                    <Icon d={r.open ? ICONS.down : ICONS.right} size={18} color={C.muted} />
                    <Icon d={ICONS.folder} size={22} color={scanned > 0.5 ? C.brandBright : C.fgSoft} />
                  </>
                ) : (
                  <Icon d={r.kind === "cover" ? ICONS.fileText : ICONS.file} size={20} color={r.kind === "cover" ? C.here : C.muted} />
                )}
                <span
                  lang={lang}
                  style={{
                    fontFamily: r.kind === "dir" ? SANS(lang) : MONO,
                    fontSize: r.kind === "dir" ? 23 : 19,
                    fontWeight: r.kind === "dir" ? 500 : 400,
                    color: r.kind === "dir" ? C.fg : r.kind === "cover" ? C.hereBright : C.muted,
                  }}
                >
                  {r.name}
                </span>
                {r.badge && (
                  <span
                    style={{
                      marginLeft: "auto",
                      padding: "2px 8px",
                      borderRadius: 6,
                      background: "rgba(77, 163, 255, 0.14)",
                      border: "1px solid rgba(77, 163, 255, 0.34)",
                      fontFamily: MONO,
                      fontSize: 13,
                      color: C.hereBright,
                    }}
                  >
                    {r.badge}
                  </span>
                )}
                {r.idx !== undefined && (
                  <div
                    style={{
                      marginLeft: "auto",
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      background: C.brand,
                      boxShadow: scanned > 0.5 ? "0 0 10px rgba(229,87,58,0.8)" : "none",
                      opacity: scanned,
                      transform: `scale(${scanned})`,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* 7 supported format chips lighting up */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            padding: "16px 24px 20px",
            borderTop: `1px solid ${C.line}`,
            background: "rgba(18, 13, 11, 0.7)",
          }}
        >
          {FORMATS.map((fmt, i) => {
            const lit = sp(f, "crisp", 86 + i * 5);
            return (
              <div
                key={fmt}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  fontFamily: MONO,
                  fontSize: 17,
                  fontWeight: 600,
                  background: lit > 0.5 ? "rgba(229, 87, 58, 0.18)" : C.card,
                  border: `1px solid ${lit > 0.5 ? "rgba(229, 87, 58, 0.55)" : C.line}`,
                  color: lit > 0.5 ? C.fg : C.muted,
                  transform: `scale(${lerp(0.92, 1, lit)})`,
                }}
              >
                {fmt}
              </div>
            );
          })}
        </div>
      </div>

      <CaptionBand kicker={t.kickers.folders} text={t.folders} lang={lang} />

      <Sequence from={10}>
        <Audio src={staticFile("audio/whoosh.mp3")} volume={0.34} />
      </Sequence>
      <Sequence from={46}>
        <Audio src={staticFile("audio/scan-tick.mp3")} volume={0.32} />
      </Sequence>
      <Sequence from={62}>
        <Audio src={staticFile("audio/scan-tick.mp3")} volume={0.28} />
      </Sequence>
      <Sequence from={86}>
        <Audio src={staticFile("audio/scan-tick.mp3")} volume={0.3} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 3. SERIES & METADATA: Stageshow Wide Bottom-Bleed + Floating Lock Satellite
// =============================================================================
export const SeriesScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const enter = sp(f, "window", 0);
  const push = sp(f, "calm", 26);
  const satIn = sp(f, "solid", 38);
  const LOCK_AT = 86;
  const locked = sp(f, "crisp", LOCK_AT);

  return (
    <SceneShell dur={dur}>
      {/* Hero series window bleeding cleanly off the bottom */}
      <StageshowWindow
        w={1400}
        style={{
          left: 140,
          top: 64,
          opacity: enter,
          transform: `translateY(${lerp(42, 0, enter)}px)`,
        }}
      >
        <Shot
          src={`${lang}-series.jpg`}
          style={{
            transformOrigin: "54% 72%",
            transform: `scale(${lerp(1, 1.18, push)})`,
          }}
        />
      </StageshowWindow>

      {/* Straddling Metadata & Field Lock Satellite Card (on the right chrome edge) */}
      <div
        style={{
          position: "absolute",
          left: 1356,
          top: 164,
          width: 472,
          borderRadius: 18,
          background: "rgba(28, 20, 18, 0.95)",
          backdropFilter: "blur(16px)",
          boxShadow: SHADOW.satellite,
          padding: 28,
          fontFamily: SANS(lang),
          opacity: satIn,
          transform: `translateX(${lerp(48, 0, satIn)}px)`,
          zIndex: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Icon d={ICONS.fileText} size={22} color={C.here} />
            <span lang={lang} style={{ fontSize: 22, fontWeight: 600, color: C.fg }}>
              {t.ui.metadataTitle}
            </span>
          </div>
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              background: "rgba(77, 163, 255, 0.14)",
              color: C.hereBright,
              fontFamily: MONO,
              fontSize: 14,
            }}
          >
            XML
          </span>
        </div>

        <div style={{ fontSize: 16, color: C.muted, marginBottom: 20 }}>{t.ui.metadataSource}</div>

        {[
          { label: t.ui.metadataSeriesLabel, value: t.ui.metadataSeries },
          { label: t.ui.metadataAuthorLabel, value: t.ui.metadataAuthor },
        ].map((field, idx) => (
          <div
            key={idx}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 16px",
              borderRadius: 12,
              background: C.card,
              border: `1px solid ${locked > 0.5 ? "rgba(229, 87, 58, 0.42)" : C.line}`,
              marginBottom: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 14, color: C.muted }}>{field.label}</div>
              <div lang={lang} style={{ fontSize: 22, fontWeight: 500, color: C.fg, marginTop: 2 }}>
                {field.value}
              </div>
            </div>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: locked > 0.5 ? "rgba(229, 87, 58, 0.2)" : C.surface,
                color: locked > 0.5 ? C.brandBright : C.muted,
                transform: `scale(${1 + Math.sin(locked * Math.PI) * 0.14})`,
              }}
            >
              <Icon d={ICONS.lock} size={18} />
            </div>
          </div>
        ))}

        {/* Lock status pill */}
        <div
          style={{
            marginTop: 14,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "10px 14px",
            borderRadius: 10,
            background: locked > 0.5 ? "rgba(229, 87, 58, 0.14)" : C.surface,
            border: `1px solid ${locked > 0.5 ? "rgba(229, 87, 58, 0.36)" : C.line}`,
          }}
        >
          <span lang={lang} style={{ fontSize: 17, fontWeight: 500, color: locked > 0.5 ? C.dust : C.muted }}>
            {locked > 0.5 ? t.ui.metadataLocked : t.ui.metadataUnlocked}
          </span>
          <div style={{ width: 42, height: 24, borderRadius: 12, background: locked > 0.5 ? C.brand : C.tint, position: "relative" }}>
            <div
              style={{
                position: "absolute",
                top: 3,
                left: lerp(3, 21, locked),
                width: 18,
                height: 18,
                borderRadius: 9,
                background: C.fg,
              }}
            />
          </div>
        </div>
      </div>

      <CaptionBand kicker={t.kickers.series} text={t.series} lang={lang} />

      <Sequence from={4}>
        <Audio src={staticFile("audio/whoosh.mp3")} volume={0.3} />
      </Sequence>
      <Sequence from={LOCK_AT}>
        <Audio src={staticFile("audio/lock-click.mp3")} volume={0.55} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 4. BROWSER READER: Physical 3D RTL Page Turn + Keycap + Live DotTrack
// =============================================================================
const PAGE_L = 0.2915;
const PAGE_R = 0.7082;

export const ReaderScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const W = 1280;
  const H = Math.round((W * 900) / 1440);
  const enter = sp(f, "window", 0);
  const TURN = 74;
  const keyPress = sp(f, "crisp", TURN - 6) - sp(f, "crisp", TURN + 4);
  const p = f >= TURN ? sp(f, "page", TURN) : 0;
  const pageLeft = PAGE_L * W;
  const pageW = (PAGE_R - PAGE_L) * W;

  return (
    <SceneShell dur={dur}>
      {/* Atmospheric subtle oxide glow behind reader */}
      <div
        style={{
          position: "absolute",
          left: 280,
          top: 32,
          width: W,
          height: H,
          background: "radial-gradient(60% 60% at 50% 45%, rgba(229, 87, 58, 0.12) 0%, transparent 72%)",
          filter: "blur(24px)",
          opacity: enter,
        }}
      />

      <StageshowWindow
        w={W}
        h={H}
        style={{
          left: 280,
          top: 40,
          opacity: enter,
          transform: `translateY(${lerp(42, 0, enter)}px)`,
        }}
      >
        <Shot src={f >= TURN ? `${lang}-reader-57.jpg` : `${lang}-reader.jpg`} />

        {/* Physical RTL page turn: opaque black backing + clamped incoming sheet prevent bleed-through and overshoot duplication */}
        {f >= TURN && (
          <div
            style={{
              position: "absolute",
              left: pageLeft,
              top: 0,
              width: pageW,
              height: H,
              overflow: "hidden",
              background: "#000",
              perspective: 1400,
            }}
          >
            {/* Incoming page 57 entering cleanly from left */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                overflow: "hidden",
                transform: `translateX(${Math.min(0, lerp(-pageW - 24, 0, p))}px) rotateY(${lerp(8, 0, clamp(p, 0, 1))}deg)`,
              }}
            >
              <Img
                src={staticFile(`shots/${lang}-reader-57.jpg`)}
                style={{ position: "absolute", top: 0, left: -pageLeft, width: W, height: H }}
              />
            </div>
            {/* Outgoing page 56 turning cleanly out to the right (top HUD bar cropped off so no dark bar slides over paper) */}
            <div
              style={{
                position: "absolute",
                inset: 0,
                overflow: "hidden",
                transform: `translateX(${lerp(0, pageW + 24, p)}px) rotateY(${lerp(0, -10, clamp(p, 0, 1))}deg)`,
                boxShadow: "-24px 0 40px rgba(0,0,0,0.45)",
              }}
            >
              <Img
                src={staticFile(`shots/${lang}-reader.jpg`)}
                style={{ position: "absolute", top: 0, left: -pageLeft, width: W, height: H }}
              />
              <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 48, background: C.paper }} />
            </div>
          </div>
        )}

        {/* Crisp overlaid DotTrack footer showing live RTL progress increment */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 54,
            background: "rgba(11, 7, 6, 0.92)",
            borderTop: `1px solid ${C.line}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 28px",
            fontFamily: MONO,
            fontSize: 17,
            color: C.muted,
          }}
        >
          <span style={{ color: C.fg, fontWeight: 500 }}>P.{p > 0.5 ? 57 : 56} / 193</span>
          <DotTrack count={34} rtl progress={lerp(10 / 34, 11 / 34, clamp(p, 0, 1))} dotSize={7} gap={7} />
          <span lang={lang} style={{ fontFamily: SANS(lang), fontSize: 16 }}>
            {t.ui.modes[0]}
          </span>
        </div>
      </StageshowWindow>

      {/* Tactile Stageshow Keycap straddling the right margin */}
      <div
        style={{
          position: "absolute",
          left: 280 + W + 28,
          top: 40 + 44 + H - 180,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          opacity: enter,
        }}
      >
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: 16,
            background: keyPress > 0.3 ? C.brandDeep : C.card,
            border: `1px solid ${keyPress > 0.3 ? C.brandBright : C.lineStrong}`,
            borderBottomWidth: keyPress > 0.3 ? 2 : 6,
            boxShadow: SHADOW.float,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: C.fg,
            transform: `translateY(${keyPress * 4}px) scale(${1 - keyPress * 0.05})`,
          }}
        >
          <Icon d={ICONS.arrowLeft} size={34} />
        </div>
        <div style={{ fontFamily: MONO, fontSize: 14, color: C.muted }}>NEXT</div>
      </div>

      <CaptionBand kicker={t.kickers.reader} text={t.reader} lang={lang} />

      <Sequence from={TURN - 5}>
        <Audio src={staticFile("audio/tap.mp3")} volume={0.42} />
      </Sequence>
      <Sequence from={TURN}>
        <Audio src={staticFile("audio/page-turn.mp3")} volume={0.85} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 5. READING MODES: 3-State Physical Morph (RTL -> Spread -> Webtoon Scroll)
// =============================================================================
const MangaMiniPage: FC<{ idx: number; highlight?: boolean }> = ({ idx, highlight }) => {
  const toneBg = `radial-gradient(rgba(28, 24, 22, 0.24) 1px, transparent 1.4px) 0 0 / 5px 5px ${C.paper}`;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: C.paper,
        borderRadius: 6,
        padding: 9,
        display: "grid",
        gridTemplateRows: idx % 2 === 0 ? "1.2fr 1fr 1.1fr" : "1fr 1.35fr 1fr",
        gap: 7,
        boxShadow: highlight
          ? "0 0 0 2px rgba(229, 87, 58, 0.7), 0 18px 36px rgba(0,0,0,0.65)"
          : "0 12px 28px rgba(0,0,0,0.55)",
      }}
    >
      {[0, 1, 2].map((r) => {
        const split = (idx + r) % 3 !== 0;
        const screened = (idx + r) % 2 === 1;
        return (
          <div
            key={r}
            style={{
              display: "grid",
              gridTemplateColumns: split ? "1fr 1.15fr" : "1fr",
              gap: 6,
            }}
          >
            <div
              style={{
                position: "relative",
                border: `2.2px solid ${C.ink}`,
                background: screened ? toneBg : C.paper,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  width: "30%",
                  aspectRatio: "1",
                  borderRadius: "50%",
                  background: "#36312f",
                  left: `${22 + ((idx * 17 + r * 23) % 38)}%`,
                  top: "28%",
                }}
              />
            </div>
            {split && (
              <div style={{ position: "relative", border: `2.2px solid ${C.ink}`, background: C.paper, overflow: "hidden" }}>
                <div
                  style={{
                    position: "absolute",
                    width: "42%",
                    height: "34%",
                    borderRadius: "50%",
                    border: `1.8px solid ${C.ink}`,
                    background: "#fff",
                    right: "10%",
                    top: "12%",
                  }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const DirectionScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const enter = sp(f, "window", 0);

  // Beat 1 (0..52): RTL row
  // Beat 2 (52..112): Cursor clicks index 1 (Two-page spread)
  // Beat 3 (112..180): Cursor clicks index 3 (Webtoon vertical scroll + gentle continuous scroll)
  const TO_SPREAD = 52;
  const TO_WEBTOON = 112;

  const s1 = sp(f, "crisp", TO_SPREAD);
  const s2 = sp(f, "crisp", TO_WEBTOON);
  const m1 = sp(f, "window", TO_SPREAD + 3);
  const m2 = sp(f, "window", TO_WEBTOON + 3);

  const SEG_W = 277;
  const pillX = lerp(0, SEG_W, s1) + lerp(0, SEG_W * 2, s2);
  const activeIdx = s2 > 0.5 ? 3 : s1 > 0.5 ? 1 : 0;

  // Cursor glides between segmented control targets
  const cur1 = sp(f, "soft", 26);
  const cur2 = sp(f, "soft", 86);
  const cx = lerp(190, 46 + SEG_W * 1.5, cur1) + lerp(0, SEG_W * 2, cur2);
  const cy = lerp(240, 126, cur1);
  const press1 = sp(f, "crisp", TO_SPREAD - 2) - sp(f, "crisp", TO_SPREAD + 4);
  const press2 = sp(f, "crisp", TO_WEBTOON - 2) - sp(f, "crisp", TO_WEBTOON + 4);
  const rip1 = f >= TO_SPREAD ? sp(f, "soft", TO_SPREAD) : 0;
  const rip2 = f >= TO_WEBTOON ? sp(f, "soft", TO_WEBTOON) : 0;

  const webtoonScroll = f > TO_WEBTOON + 12 ? (f - (TO_WEBTOON + 12)) * 2.1 : 0;

  // Stage geometry inside the 1120 x 440 canvas
  const PW = 152;
  const PH = 218;
  const pages = [0, 1, 2, 3, 4].map((i) => {
    // 1. RTL horizontal row (page 1 on right, flowing left)
    const rowX = 560 - (i - 2) * (PW + 28) - PW / 2;
    const rowY = 108;
    const rowS = 1;
    const rowOp = 1;

    // 2. Two-page spread (pages 0 & 1 paired tightly center-stage; one quiet ghost each side)
    const spreadX = i === 0 ? 560 + 4 : i === 1 ? 560 - PW * 1.25 - 4 : i === 2 ? 960 : 80;
    const spreadY = i <= 1 ? 74 : 114;
    const spreadS = i <= 1 ? 1.25 : 0.78;
    const spreadOp = i <= 1 ? 1 : i === 4 ? 0 : 0.22;

    // 3. Webtoon continuous vertical column scrolling upward
    const colX = 560 - (PW * 1.18) / 2;
    const colY = 34 + i * (PH * 1.18 + 8) - webtoonScroll;
    const colS = 1.18;
    const colOp = 1;

    const x = lerp(lerp(rowX, spreadX, m1), colX, m2);
    const y = lerp(lerp(rowY, spreadY, m1), colY, m2);
    const scale = lerp(lerp(rowS, spreadS, m1), colS, m2);
    const opacity = lerp(lerp(rowOp, spreadOp, m1), colOp, m2);
    return { x, y, scale, opacity };
  });

  return (
    <SceneShell dur={dur}>
      <div
        style={{
          position: "absolute",
          left: 360,
          top: 72,
          width: 1200,
          borderRadius: 22,
          background: "rgba(28, 20, 18, 0.94)",
          boxShadow: SHADOW.hero,
          padding: 40,
          fontFamily: SANS(lang),
          opacity: enter,
          transform: `translateY(${lerp(40, 0, enter)}px)`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div lang={lang} style={{ fontSize: 28, fontWeight: 600, color: C.fg }}>
            {t.ui.readingDirection}
          </div>
          <DotTrack count={12} progress={activeIdx === 0 ? 0.25 : activeIdx === 1 ? 0.58 : 0.92} dotSize={7} gap={6} />
        </div>

        {/* Segmented control */}
        <div
          style={{
            position: "relative",
            display: "flex",
            padding: 6,
            borderRadius: 14,
            background: C.bg,
            border: `1px solid ${C.line}`,
            width: SEG_W * 4 + 12,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: 6,
              left: 6,
              width: SEG_W,
              height: 60,
              borderRadius: 10,
              background: C.brandDeep,
              boxShadow: "0 4px 16px rgba(201, 52, 26, 0.45)",
              transform: `translateX(${pillX}px)`,
            }}
          />
          {t.ui.modes.map((label, i) => (
            <div
              key={label}
              lang={lang}
              style={{
                position: "relative",
                width: SEG_W,
                height: 60,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 23,
                fontWeight: activeIdx === i ? 600 : 500,
                color: activeIdx === i ? C.fg : C.muted,
              }}
            >
              {label}
            </div>
          ))}
        </div>

        {/* Live morphing manga stage */}
        <div
          style={{
            position: "relative",
            width: 1120,
            height: 450,
            marginTop: 26,
            borderRadius: 16,
            background: C.bgDeep,
            border: `1px solid ${C.line}`,
            overflow: "hidden",
          }}
        >
          {/* Subtle screentone inside preview */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `radial-gradient(${C.dot} 1.2px, transparent 1.6px)`,
              backgroundSize: "16px 16px",
            }}
          />

          {pages.map((p, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                left: p.x,
                top: p.y,
                width: PW,
                height: PH,
                opacity: p.opacity,
                transformOrigin: "top left",
                transform: `scale(${p.scale})`,
              }}
            >
              <MangaMiniPage idx={i} highlight={activeIdx === 1 && i <= 1} />
            </div>
          ))}

          {/* Directional cue overlays */}
          <div
            style={{
              position: "absolute",
              left: 44,
              bottom: 24,
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: C.dust,
              fontFamily: MONO,
              fontSize: 18,
              opacity: 1 - m1,
            }}
          >
            <Icon d={ICONS.arrowLeft} size={24} color={C.brandBright} />
            RTL
          </div>

          <div
            style={{
              position: "absolute",
              right: 44,
              top: 190,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 8,
              color: C.dust,
              fontFamily: MONO,
              fontSize: 16,
              opacity: m2,
            }}
          >
            <div style={{ transform: "rotate(90deg)" }}>
              <Icon d={ICONS.arrowRight} size={26} color={C.brandBright} />
            </div>
            SCROLL
          </div>
        </div>

        <MeasuredCursor
          x={cx}
          y={cy}
          press={Math.max(press1, press2)}
          ripple={f >= TO_WEBTOON ? rip2 : rip1}
          opacity={sp(f, "soft", 18)}
        />
      </div>

      <CaptionBand kicker={t.kickers.direction} text={t.direction} lang={lang} />

      <Sequence from={TO_SPREAD - 1}>
        <Audio src={staticFile("audio/tap.mp3")} volume={0.55} />
      </Sequence>
      <Sequence from={TO_SPREAD + 2}>
        <Audio src={staticFile("audio/morph.mp3")} volume={0.42} />
      </Sequence>
      <Sequence from={TO_WEBTOON - 1}>
        <Audio src={staticFile("audio/tap.mp3")} volume={0.55} />
      </Sequence>
      <Sequence from={TO_WEBTOON + 2}>
        <Audio src={staticFile("audio/morph.mp3")} volume={0.46} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 6. RESUME & SCALE: Stageshow Device Pair (Desktop + Straddling Phone)
// =============================================================================
export const ResumeScaleScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const winIn = sp(f, "window", 0);
  const phoneIn = sp(f, "window", 10);
  const scaleIn = sp(f, "solid", 28);
  const zoom = sp(f, "calm", 18);

  const W = 1280;
  const H = Math.round((W * 900) / 1440);
  const s = W / 1440;
  const btn = { x: 500 * s, y: 245 * s };
  const arrive = sp(f, "soft", 34);
  const CLICK = 76;
  const press = sp(f, "crisp", CLICK) - sp(f, "crisp", CLICK + 5);
  const ripple = f >= CLICK ? sp(f, "soft", CLICK) : 0;
  const synced = sp(f, "crisp", CLICK + 6);

  return (
    <SceneShell dur={dur}>
      {/* Hero Desktop Home window (inset top-left, bottom bleed) */}
      <StageshowWindow
        w={W}
        h={H}
        style={{
          left: 112,
          top: 76,
          opacity: winIn,
          transform: `translateY(${lerp(42, 0, winIn)}px)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            transformOrigin: `${0.42 * W}px ${0.26 * H}px`,
            transform: `scale(${lerp(1, 1.38, zoom)})`,
          }}
        >
          <Shot src={`${lang}-home.jpg`} />
          <MeasuredCursor
            x={lerp(btn.x + 220, btn.x - 4, arrive)}
            y={lerp(btn.y + 140, btn.y - 4, arrive)}
            press={press}
            ripple={ripple}
            opacity={sp(f, "soft", 28)}
          />
        </div>
      </StageshowWindow>

      {/* Straddling iPhone satellite on right edge */}
      <StageshowPhone
        src={`${lang}-m-home.jpg`}
        h={684}
        style={{
          left: 1368,
          top: 132,
          opacity: phoneIn,
          transform: `translateY(${lerp(72, 0, phoneIn)}px)`,
          zIndex: 6,
        }}
      />

      {/* Live Sync confirmation floating chip bridging desktop & phone */}
      <div
        style={{
          position: "absolute",
          left: 1110,
          top: 230,
          padding: "12px 20px",
          borderRadius: 14,
          background: "rgba(28, 20, 18, 0.96)",
          border: `1px solid ${synced > 0.5 ? "rgba(77, 163, 255, 0.55)" : C.line}`,
          boxShadow: SHADOW.float,
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontFamily: SANS(lang),
          opacity: synced,
          transform: `translateY(${lerp(14, 0, synced)}px) scale(${lerp(0.94, 1, synced)})`,
          zIndex: 8,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            background: C.hereBright,
            boxShadow: "0 0 12px rgba(77, 163, 255, 0.85)",
          }}
        />
        <span lang={lang} style={{ fontSize: 20, fontWeight: 600, color: C.fg }}>
          {t.ui.syncedLabel}
        </span>
        <span style={{ fontFamily: MONO, fontSize: 18, color: C.hereBright }}>P.56</span>
      </div>

      {/* Large Library Scale subtle pill straddling top-right of desktop chrome */}
      <div
        style={{
          position: "absolute",
          left: 1084,
          top: 52,
          padding: "12px 22px",
          borderRadius: 14,
          background: "rgba(28, 20, 18, 0.94)",
          border: `1px solid ${C.lineStrong}`,
          boxShadow: SHADOW.float,
          fontFamily: SANS(lang),
          opacity: scaleIn,
          transform: `translateY(${lerp(-16, 0, scaleIn)}px)`,
          zIndex: 7,
        }}
      >
        <div lang={lang} style={{ fontSize: 19, fontWeight: 600, color: C.fg }}>
          {t.ui.scaleTitle}
        </div>
        <div lang={lang} style={{ fontSize: 15, color: C.muted, marginTop: 2 }}>
          {t.ui.scaleSub}
        </div>
      </div>

      <CaptionBand kicker={t.kickers.resume} text={t.resume} lang={lang} />

      <Sequence from={6}>
        <Audio src={staticFile("audio/whoosh.mp3")} volume={0.3} />
      </Sequence>
      <Sequence from={CLICK}>
        <Audio src={staticFile("audio/tap.mp3")} volume={0.55} />
      </Sequence>
      <Sequence from={CLICK + 6}>
        <Audio src={staticFile("audio/sync-ping.mp3")} volume={0.5} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 7. EVERY DEVICE & APP: Orbital Dot-Mars Constellation + Mobile Reader Peek
// =============================================================================
export const AppsConstellationScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const hubIn = sp(f, "window", 0);
  const phoneIn = sp(f, "window", 14);
  const cx = 680;
  const cy = 436;

  const nodes = [
    { x: 250, y: 205, title: t.ui.browser, note: t.ui.browserNote, icon: ICONS.globe, delay: 14 },
    { x: 1110, y: 205, title: "Mihon", note: t.ui.mihonNote, icon: ICONS.smartphone, delay: 22 },
    { x: 250, y: 665, title: "OPDS 1.2", note: t.ui.opdsNote, icon: ICONS.book, delay: 30 },
    { x: 1110, y: 665, title: t.ui.usersTitle, note: t.ui.usersNote, icon: ICONS.lock, delay: 38 },
  ];

  return (
    <SceneShell dur={dur}>
      {/* Concentric dotted orbital rings around central Dot Mars */}
      <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0, opacity: hubIn }}>
        <circle cx={cx} cy={cy} r={220} fill="none" stroke="rgba(243, 201, 189, 0.14)" strokeWidth={1.5} strokeDasharray="4 10" />
        <circle cx={cx} cy={cy} r={370} fill="none" stroke="rgba(243, 201, 189, 0.08)" strokeWidth={1.5} strokeDasharray="3 12" />

        {/* Animated dot streams connecting MARS hub outer rim to each satellite card */}
        {nodes.map((n, ni) => {
          const p = sp(f, "crisp", n.delay);
          const steps = 8;
          return Array.from({ length: steps }, (_, k) => {
            const u = 0.28 + (k / (steps - 1)) * 0.50;
            const px = lerp(cx, n.x, u);
            const py = lerp(cy, n.y, u);
            const lit = sp(f, "crisp", n.delay + 10 + k * 2);
            const pulse = Math.sin(f * 0.14 - k * 0.65 - ni) * 0.5 + 0.5;
            return (
              <circle
                key={`${ni}-${k}`}
                cx={px}
                cy={py}
                r={lit > 0.5 ? 4.2 + pulse * 1.4 : 3.2}
                fill={lit > 0.5 ? (pulse > 0.72 ? C.hereBright : C.brand) : C.tint}
                fillOpacity={p * (lit > 0.5 ? 0.92 : 0.45)}
              />
            );
          });
        })}
      </svg>

      {/* Central spinning miniature Dot Mars */}
      <div
        style={{
          position: "absolute",
          left: cx - 150,
          top: cy - 150,
          opacity: hubIn,
          transform: `scale(${lerp(0.84, 1, hubIn)})`,
        }}
      >
        <DotPlanet
          size={300}
          assemble={1}
          spin={1.4 + f * 0.01}
          moonAngle={0.8 + f * 0.025}
          density={1500}
          glow={1.1}
        />
      </div>

      {/* 4 Orbital Feature Cards */}
      {nodes.map((n) => {
        const p = sp(f, "solid", n.delay);
        return (
          <div
            key={n.title}
            style={{
              position: "absolute",
              left: n.x - 190,
              top: n.y - 68,
              width: 380,
              padding: "22px 26px",
              borderRadius: 18,
              background: "rgba(28, 20, 18, 0.94)",
              border: `1px solid ${C.lineStrong}`,
              boxShadow: SHADOW.satellite,
              fontFamily: SANS(lang),
              opacity: p,
              transform: `translateY(${lerp(18, 0, p)}px) scale(${lerp(0.95, 1, p)})`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 11,
                  background: "rgba(229, 87, 58, 0.16)",
                  border: "1px solid rgba(229, 87, 58, 0.36)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: C.brandBright,
                }}
              >
                <Icon d={n.icon} size={22} />
              </div>
              <div lang={lang} style={{ fontSize: 28, fontWeight: 600, color: C.fg }}>
                {n.title}
              </div>
            </div>
            <div lang={lang} style={{ fontSize: 20, color: C.muted, marginTop: 10, lineHeight: "28px" }}>
              {n.note}
            </div>
          </div>
        );
      })}

      {/* Right bleed iPhone showing mobile reader */}
      <StageshowPhone
        src={`${lang}-m-reader.jpg`}
        h={720}
        style={{
          left: 1468,
          top: 86,
          opacity: phoneIn,
          transform: `translateX(${lerp(90, 0, phoneIn)}px)`,
        }}
      />

      <CaptionBand kicker={t.kickers.apps} text={t.apps} lang={lang} />

      <Sequence from={4}>
        <Audio src={staticFile("audio/whoosh.mp3")} volume={0.32} />
      </Sequence>
      <Sequence from={24}>
        <Audio src={staticFile("audio/scan-tick.mp3")} volume={0.28} />
      </Sequence>
      <Sequence from={40}>
        <Audio src={staticFile("audio/scan-tick.mp3")} volume={0.28} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 8. ONE DOCKER COMMAND: Stageshow Terminal + Server-Ready Satellite
// =============================================================================
export const DockerScene: FC<SceneProps> = ({ t, lang, dur }) => {
  const f = useCurrentFrame();
  const enter = sp(f, "window", 0);
  const START = 18;
  const CHARS_PER_FRAME = 2.05;
  const typedLen = clamp(Math.floor((f - START) * CHARS_PER_FRAME), 0, COMMAND.length);
  const doneAt = START + Math.ceil(COMMAND.length / CHARS_PER_FRAME);
  const isDone = typedLen >= COMMAND.length;
  const ready = sp(f, "solid", doneAt + 12);

  // Highlight the image reference from its very first typed character
  const shown = COMMAND.slice(0, typedLen);
  const tagMarker = "ghcr.io/tabunugoku/mars:1";
  const tagStart = COMMAND.indexOf("ghcr.io/");
  const tagIdx = typedLen > tagStart ? tagStart : -1;

  return (
    <SceneShell dur={dur}>
      {/* Sleek Dark Terminal Window */}
      <div
        style={{
          position: "absolute",
          left: 160,
          top: 132,
          width: 1340,
          borderRadius: 20,
          overflow: "hidden",
          background: "#0f0a09",
          boxShadow: SHADOW.hero,
          opacity: enter,
          transform: `translateY(${lerp(42, 0, enter)}px)`,
        }}
      >
        <div
          style={{
            height: 48,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 20px",
            background: C.surface,
            borderBottom: `1px solid ${C.line}`,
          }}
        >
          <div style={{ display: "flex", gap: 8 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ width: 11, height: 11, borderRadius: 6, background: C.tint }} />
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: MONO, fontSize: 16, color: C.muted }}>
            <Icon d={ICONS.terminal} size={18} color={C.brand} />
            docker · {tagMarker}
          </div>
          <div style={{ width: 52 }} />
        </div>

        <div
          style={{
            padding: "42px 48px 56px",
            fontFamily: MONO,
            fontSize: 34,
            lineHeight: "54px",
            color: C.fg,
            minHeight: 300,
            wordBreak: "break-word",
          }}
        >
          <span style={{ color: C.brandBright, fontWeight: 600 }}>$ </span>
          {tagIdx === -1 ? (
            shown
          ) : (
            <>
              {shown.slice(0, tagIdx)}
              <span style={{ color: C.brandBright, fontWeight: 600 }}>{shown.slice(tagIdx)}</span>
            </>
          )}
          <span
            style={{
              display: "inline-block",
              width: 16,
              height: 36,
              verticalAlign: "-6px",
              marginLeft: 4,
              borderRadius: 2,
              background: isDone ? C.muted : C.brandBright,
              opacity: isDone ? (Math.floor(f / 14) % 2 === 0 ? 0.8 : 0.2) : 1,
            }}
          />
        </div>
      </div>

      {/* Straddling Server Ready Satellite Card */}
      <div
        style={{
          position: "absolute",
          left: 1170,
          top: 432,
          width: 590,
          borderRadius: 18,
          background: "rgba(28, 20, 18, 0.96)",
          backdropFilter: "blur(16px)",
          border: `1px solid rgba(87, 199, 133, 0.35)`,
          boxShadow: SHADOW.satellite,
          padding: "24px 28px",
          fontFamily: SANS(lang),
          opacity: ready,
          transform: `translateY(${lerp(28, 0, ready)}px) scale(${lerp(0.95, 1, ready)})`,
          zIndex: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              background: "rgba(87, 199, 133, 0.18)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: C.ok,
            }}
          >
            <Icon d={ICONS.check} size={18} />
          </div>
          <span lang={lang} style={{ fontSize: 22, fontWeight: 600, color: C.fg }}>
            {t.ui.readyStatus}
          </span>
        </div>

        <div
          style={{
            marginTop: 16,
            padding: "12px 18px",
            borderRadius: 12,
            background: C.bg,
            border: `1px solid ${C.line}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span lang={lang} style={{ fontSize: 18, color: C.muted }}>
            {t.ui.open}
          </span>
          <span style={{ fontFamily: MONO, fontSize: 21, color: C.hereBright }}>http://localhost:25600</span>
        </div>

        <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
          {["amd64 / arm64", "~8 MiB", "MIT"].map((tag) => (
            <span
              key={tag}
              style={{
                padding: "5px 12px",
                borderRadius: 8,
                background: C.card,
                border: `1px solid ${C.line}`,
                fontFamily: MONO,
                fontSize: 16,
                color: C.dust,
              }}
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      <CaptionBand kicker={t.kickers.docker} text={t.docker} lang={lang} />

      <Sequence from={START} durationInFrames={doneAt - START + 4}>
        <Audio
          src={staticFile("audio/typing.mp3")}
          volume={(fr) =>
            interpolate(fr, [0, Math.max(1, doneAt - START - 8), doneAt - START + 4], [0.46, 0.46, 0], {
              extrapolateRight: "clamp",
            })
          }
        />
      </Sequence>
      <Sequence from={doneAt + 12}>
        <Audio src={staticFile("audio/sync-ping.mp3")} volume={0.55} />
      </Sequence>
    </SceneShell>
  );
};

// =============================================================================
// 9. FINALE: Martian Dot Horizon + Spinning Dot Mars + Tagline + Dot Glyphs
// =============================================================================
export const FinaleScene: FC<{ t: Captions; lang: Lang }> = ({ t, lang }) => {
  const f = useCurrentFrame();
  const horizon = sp(f, "massive", 2);
  const planet = sp(f, "window", 6);
  const brand = sp(f, "soft", 14);
  const statsIn = sp(f, "soft", 54);
  const repoIn = sp(f, "soft", 78);

  return (
    <AbsoluteFill style={{ alignItems: "center", fontFamily: SANS(lang) }}>
      {/* Martian dot horizon rising from bottom */}
      <MartianHorizon rise={horizon} frame={f} />

      {/* Spinning miniature Dot Mars crowning the lockup */}
      <div
        style={{
          marginTop: 72,
          opacity: planet,
          transform: `scale(${lerp(0.85, 1, planet)})`,
        }}
      >
        <DotPlanet
          size={240}
          assemble={1}
          spin={1.8 + f * 0.008}
          moonAngle={3.1 + f * 0.02}
          density={1600}
          glow={1.25}
        />
      </div>

      {/* Brand name */}
      <div
        style={{
          marginTop: 6,
          display: "flex",
          alignItems: "baseline",
          gap: 18,
          opacity: brand,
          transform: `translateY(${lerp(16, 0, brand)}px)`,
        }}
      >
        <span style={{ fontSize: 54, fontWeight: 600, letterSpacing: "-0.03em", color: C.fg }}>MARS</span>
        <span style={{ fontSize: 28, fontWeight: 500, color: C.brandBright }}>{t.ui.subtitle}</span>
      </div>

      {/* Kinetic English Tagline (both languages) */}
      <div
        lang="en"
        style={{
          marginTop: 26,
          display: "flex",
          gap: 28,
          fontSize: 84,
          lineHeight: "94px",
          fontWeight: 600,
          letterSpacing: "-0.03em",
        }}
      >
        {TAGLINE_LINES.map((phrase, i) => {
          const p = sp(f, "soft", 22 + i * 11);
          const isLast = i === TAGLINE_LINES.length - 1;
          return (
            <span
              key={phrase}
              style={{
                color: isLast ? C.brandBright : C.fg,
                opacity: p,
                transform: `translateY(${lerp(20, 0, p)}px)`,
                textShadow: isLast ? "0 0 42px rgba(229, 87, 58, 0.45)" : "none",
              }}
            >
              {phrase}
            </span>
          );
        })}
      </div>

      {/* Three Dot-Matrix Proof Numerals (MIT / 7 / 2) */}
      <div
        style={{
          marginTop: 48,
          display: "flex",
          gap: 72,
          alignItems: "center",
          opacity: statsIn,
          transform: `translateY(${lerp(18, 0, statsIn)}px)`,
        }}
      >
        {[
          { glyph: "MIT", label: t.ui.statLicense, d: 52 },
          { glyph: "7", label: t.ui.statFormats, d: 60 },
          { glyph: "2", label: t.ui.statLanguages, d: 68 },
        ].map((s) => (
          <div
            key={s.glyph}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 12,
              padding: "18px 28px",
              borderRadius: 16,
              background: "rgba(28, 20, 18, 0.78)",
              border: `1px solid ${C.line}`,
              backdropFilter: "blur(8px)",
            }}
          >
            <DotGlyph text={s.glyph} reveal={sp(f, "soft", s.d)} height={46} />
            <span lang={lang} style={{ fontSize: 19, color: C.fgSoft }}>
              {s.label}
            </span>
          </div>
        ))}
      </div>

      {/* Repository URL */}
      <div
        style={{
          marginTop: 44,
          padding: "10px 24px",
          borderRadius: 999,
          background: "rgba(18, 13, 11, 0.85)",
          border: `1px solid ${C.lineStrong}`,
          fontFamily: MONO,
          fontSize: 28,
          color: C.dust,
          opacity: repoIn,
          transform: `translateY(${lerp(12, 0, repoIn)}px)`,
        }}
      >
        {REPO}
      </div>

      <Sequence from={18}>
        <Audio src={staticFile("audio/chime.mp3")} volume={0.62} />
      </Sequence>
    </AbsoluteFill>
  );
};
