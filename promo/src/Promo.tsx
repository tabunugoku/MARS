// MARS v1.0 launch film: 56 s (1680 frames at 30 fps), 1920x1080, EN & JA.
// Nine richly choreographed scenes united by a living cosmic night chart,
// procedural 3D dot-rendered Mars, Feel physical springs, Stageshow framing,
// and ElevenLabs BGM + picture-synced SFX.
import { useEffect, useState, type FC } from "react";
import { AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import type { Lang } from "./captions";
import { en } from "./captions.en";
import { ja } from "./captions.ja";
import { CosmicBackdrop, DotTrack } from "./Motifs";
import {
  AppsConstellationScene,
  DirectionScene,
  DockerScene,
  FinaleScene,
  FoldersScene,
  OvertureScene,
  ReaderScene,
  ResumeScaleScene,
  SeriesScene,
} from "./Scenes";
import { C } from "./tokens";

// Each scene's start frame overlaps the previous scene's end by 10 frames.
const SCENES = [
  ["overture", 0, 165],
  ["folders", 155, 190],
  ["series", 335, 180],
  ["reader", 505, 210],
  ["direction", 705, 180],
  ["resume", 875, 180],
  ["apps", 1045, 190],
  ["docker", 1225, 210],
  ["finale", 1425, 255],
] as const;

export const DURATION = 1680;

function useGeist() {
  const [handle] = useState(() => delayRender("Loading Geist"));
  useEffect(() => {
    const face = new FontFace("Geist", `url(${staticFile("fonts/geist.woff2")}) format("woff2")`, { weight: "100 900" });
    face
      .load()
      .then((loaded) => {
        (document.fonts as unknown as { add: (f: FontFace) => void }).add(loaded);
        return document.fonts.ready;
      })
      .then(
        () => continueRender(handle),
        () => continueRender(handle),
      );
  }, [handle]);
}

export const Promo: FC<{ lang: Lang }> = ({ lang }) => {
  useGeist();
  const t = lang === "ja" ? ja : en;
  const f = useCurrentFrame();

  // Dynamic BGM envelope: blooms cleanly in opening, breathes under SFX, swells for finale, smooth fade-out.
  const musicVol = interpolate(
    f,
    [0, 24, 150, 1410, 1510, DURATION - 70, DURATION - 1],
    [0, 0.42, 0.48, 0.48, 0.56, 0.52, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  // Subtle top orbital progress rail visible across feature scenes (never overlaps Overture's DotTrack or Finale)
  const railOpacity = interpolate(
    f,
    [155, 175, 1410, 1430],
    [0, 0.72, 0.72, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill style={{ background: C.bgDeep }}>
      <CosmicBackdrop frame={f} totalFrames={DURATION} />

      {SCENES.map(([name, from, dur]) => {
        const props = { t, lang, dur };
        const body =
          name === "overture" ? (
            <OvertureScene {...props} />
          ) : name === "folders" ? (
            <FoldersScene {...props} />
          ) : name === "series" ? (
            <SeriesScene {...props} />
          ) : name === "reader" ? (
            <ReaderScene {...props} />
          ) : name === "direction" ? (
            <DirectionScene {...props} />
          ) : name === "resume" ? (
            <ResumeScaleScene {...props} />
          ) : name === "apps" ? (
            <AppsConstellationScene {...props} />
          ) : name === "docker" ? (
            <DockerScene {...props} />
          ) : (
            <FinaleScene t={t} lang={lang} />
          );
        return (
          <Sequence key={name} from={from} durationInFrames={dur} name={name}>
            {body}
          </Sequence>
        );
      })}

      {/* Subtle MARS DotTrack progress rail along top edge */}
      <div
        style={{
          position: "absolute",
          top: 20,
          left: "50%",
          transform: "translateX(-50%)",
          opacity: railOpacity,
          pointerEvents: "none",
        }}
      >
        <DotTrack count={32} progress={f / DURATION} dotSize={5} gap={7} />
      </div>

      <Audio src={staticFile("audio/bgm.mp3")} volume={musicVol} />
    </AbsoluteFill>
  );
};
