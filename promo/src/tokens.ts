// Shared visual tokens uniting the MARS app (web/) and official site (site/).
import type { Lang } from "./captions";

export const C = {
  bgDeep: "#0b0706",
  bg: "#120d0b",
  bgWarm: "#1a120f",
  surface: "#1c1412",
  card: "#231a17",
  elevated: "#2b201c",
  tint: "#392c27",
  selected: "#44342e",
  fg: "#f6f0ec",
  fgSoft: "#e2d8d2",
  muted: "#a99c96",
  faint: "#6e625c",
  line: "rgba(255, 240, 232, 0.10)",
  lineStrong: "rgba(255, 240, 232, 0.18)",
  dot: "rgba(243, 201, 189, 0.08)",
  brand: "#e5573a",
  brandBright: "#f0694a",
  brandDeep: "#c9341a",
  dust: "#f3c9bd",
  here: "#4da3ff",
  hereBright: "#6bb5ff",
  paper: "#fbf7f0",
  ink: "#1c1816",
  ok: "#57c785",
} as const;

export const SANS = (lang: Lang) =>
  lang === "ja"
    ? '"Geist", "Noto Sans JP", "Yu Gothic UI", system-ui, sans-serif'
    : '"Geist", "Noto Sans JP", system-ui, sans-serif';

export const MONO = '"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace';

// Stageshow shadow hierarchy: distinct elevation for hero windows vs satellites vs float badges.
export const SHADOW = {
  hero: "0 0 0 1px rgba(255, 240, 232, 0.11), 0 44px 100px -28px rgba(0, 0, 0, 0.92), 0 12px 32px -12px rgba(0, 0, 0, 0.65)",
  satellite: "0 0 0 1px rgba(255, 240, 232, 0.14), 0 28px 64px -18px rgba(0, 0, 0, 0.88), 0 6px 18px -6px rgba(0, 0, 0, 0.6)",
  float: "0 0 0 1px rgba(255, 240, 232, 0.16), 0 18px 40px -12px rgba(0, 0, 0, 0.8)",
  phone: "0 0 0 1px rgba(255, 240, 232, 0.16), 0 36px 84px -20px rgba(0, 0, 0, 0.92)",
} as const;
