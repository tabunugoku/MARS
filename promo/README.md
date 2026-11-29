# MARS promo video

A 56-second launch promo for MARS, built with [Remotion](https://www.remotion.dev).
It has no narration, only captions and picture-synced sound design. Two versions
render from one component: `promo-en` and `promo-ja` (1920x1080, 30 fps, 1680
frames). The Japanese captions are the original; the English captions translate
them.

## Scenes

| Frames | Scene | Caption (ja) |
|---|---|---|
| 0–165 | Overture: procedural 3D dot-rendered Mars assembling beside "MARS: A Reading Server" | — |
| 155–345 | Corner-bleed library with straddling folder tree & 7 format chips | マンガのフォルダを指定すると、MARS が自動で読み込みます |
| 335–515 | Series page with camera push & metadata lock satellite | シリーズと巻にまとまり、メタデータも編集できます |
| 505–715 | Browser reader with physical 3D RTL page turn, keycap & DotTrack | 専用アプリなしでブラウザからそのまま読めます |
| 705–885 | Interactive reading modes morphing RTL → Spread → Webtoon scroll | 右開き・見開き・縦スクロールを切り替えられます |
| 875–1055 | Device pair (desktop + straddling iPhone) cross-device sync & scale | 続きは別の端末から。数万冊のライブラリにも対応します |
| 1045–1235 | Orbital Dot-Mars hub (PWA, Mihon, OPDS 1.2, multi-user) & mobile reader | PWA や Mihon、OPDS 1.2 対応アプリからも読めます |
| 1225–1435 | `docker run` typed live with server-ready satellite (`:1`, ~8 MiB, MIT) | Docker コマンド 1 行ですぐに起動できます |
| 1425–1680 | Finale: Martian dot horizon, Dot Mars, tagline & 5x7 dot stats (`MIT`, `7`, `2`) | — |

Each scene overlaps the next by 10 frames. Every motion is a damped spring
(`src/motion.ts`) derived from the `feel` skill's physical vocabulary (mass,
stiffness, damping) with no hand-picked easing curves. Framing uses `stageshow`
crops and straddling satellites.

## Files

- `src/Promo.tsx` — master composition, timeline, DotTrack rail, and BGM envelope
- `src/Scenes.tsx` — the nine scenes and frame-synced audio cues
- `src/DotPlanet.tsx` — deterministic 3D Fibonacci-sphere dot-rendered Mars planet
- `src/Motifs.tsx` — cosmic backdrop, DotTrack, 5x7 DotGlyphs, Martian horizon, Stageshow frames & cursor
- `src/tokens.ts` — shared MARS dark visual palette and shadow hierarchy
- `src/motion.ts` — Feel physical spring presets
- `src/Root.tsx` — the two compositions (`promo-en`, `promo-ja`)
- `src/captions.ts`, `src/captions.ja.ts`, `src/captions.en.ts` — bilingual captions and UI strings
- `public/fonts/` — Geist (SIL OFL 1.1). Japanese text uses Noto Sans JP from the system.
- `public/shots/` — app screenshots from mock data (gitignored)
- `public/audio/` — ElevenLabs background music and sound effects (gitignored)
- `out/` — rendered MP4s (gitignored)

## Regenerate the audio

The music and sound effects come from the ElevenLabs API:

```sh
ELEVENLABS_API_KEY=... npm run audio
```

The script writes `bgm.mp3` (60 s) and 10 sound effects (`ignite.mp3`,
`whoosh.mp3`, `scan-tick.mp3`, `lock-click.mp3`, `page-turn.mp3`, `tap.mp3`,
`morph.mp3`, `sync-ping.mp3`, `typing.mp3`, `chime.mp3`) into `public/audio/`
and skips existing files. Pass `--force` to replace them, or name specific
files (`npm run audio -- --force bgm.mp3`). The key is read from the
environment and never printed.

## Regenerate the screenshots

The screenshots come from the mock data, never from a real library:

1. In `web/`, run `npm run dev:mock`.
2. Use a 1440x900 viewport at 2x device scale, dark theme. Phone shots use a
   390x844 viewport at 3x with touch emulation.
3. To pick the language, set `localStorage['mars.locale']` to `en` or `ja`
   **and** override `navigator.language`/`navigator.languages` before the app
   loads (an init script).
4. Save JPEGs as `public/shots/{en,ja}-<name>.jpg`, where `<name>` is `home`,
   `library`, `series`, `reader`, `reader-57`, `m-home` and `m-reader`.

## Render

```sh
npm run render        # both videos
npm run render:en     # out/mars-promo-en.mp4
npm run render:ja     # out/mars-promo-ja.mp4
npm run studio        # preview in the Remotion studio
```

Remotion ships its headless Chromium and ffmpeg for x64 only. On Windows on
arm64, run this once, then render as usual:

```sh
npm run setup:arm64   # downloads the x64 compositor into .x64/ (gitignored)
npm run render
```

`remotion.config.ts` then uses the installed Chrome and the x64 compositor,
both running under emulation. Set `MARS_PROMO_BROWSER` or
`MARS_PROMO_BINARIES` to use other paths. Other machines need no setup.
