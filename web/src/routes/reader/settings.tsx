import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { bgLabel, directionLabel, fitLabel, profileForLabel, spreadLabel, activeProfile, type GlobalReaderPrefs, type ReaderPrefs, type ReaderScope, type TapTurn, type VolumeTurn } from "@/api";
import { spring } from "@/lib/springs";
import { typeClass } from "@/lib/type-scale";
import { fontWeights } from "@/lib/font-weight";
import { cn } from "@/lib/utils";
import { defineMessages, useT } from "@/i18n";

const opts = <T extends string>(labels: Record<T, string>) => Object.entries(labels) as [T, string][];

function Segmented<T extends string>({ label, value, options, onChange, disabled }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className={cn(typeClass("caption"), "text-white/60")}>{label}</legend>
      <div
        className={cn("grid gap-1 rounded-lg bg-white/8 p-1", disabled && "opacity-50")}
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(max-content,1fr))` }}
        role="radiogroup"
      >
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn(
              typeClass("caption"),
              "inline-flex h-9 pointer-coarse:h-11 items-center justify-center whitespace-nowrap rounded-md px-2 transition-colors duration-80 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]",
              value === v ? "bg-white text-neutral-900" : "text-white/80 enabled:hover:bg-white/10",
            )}
            style={{ fontVariationSettings: value === v ? fontWeights.semibold : fontWeights.normal }}
          >
            <span className="[text-box:trim-both_cap_alphabetic]">{text}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const m = defineMessages({
  ja: {
    title: "表示設定",
    close: "閉じる",
    useSettings: "使う設定",
    scopeGlobal: "全体設定",
    scopeSeries: "シリーズ共通",
    scopeBook: "この巻だけ",
    seriesNote: "このシリーズの全巻が下の設定で開きます。",
    bookNote: "この巻だけ下の設定で開きます。",
    globalNote: "全体設定（{profile}）の値を使っています。",
    openGlobal: "全体設定を開く",
    direction: "読み方向",
    spread: "見開き",
    pageSize: "表示サイズ",
    background: "背景",
    tapTurn: "タップでページ送り",
    tapRight: "右で進む",
    tapLeft: "左で進む",
    tapOff: "オフ",
    volumeTurn: "音量ボタンでページ送り",
    volOff: "オフ",
    volDown: "音量下げ",
    volUp: "音量上げ",
    mobileControlsNote: "モバイル全体設定に保存されます。音量ボタンは選んだ側で進み、反対側で戻ります（iOS Safari 等では OS の制限により動作しない場合があります）。",
    keyHint: "キー操作: ← → ページ送り / Space 次へ / M メニュー / Esc 閉じる",
    tapHint: "画面の左右をタップでページ送り、中央でメニュー。",
    tapHintRight: "右端タップで進む、左端で戻る、中央でメニュー。",
    tapHintLeft: "左端タップで進む、右端で戻る、中央でメニュー。",
    tapHintOff: "フリックまたはページバーで移動、タップでメニュー。",
    webtoonHint: "スクロールで読み進め、タップでメニューを開閉します。",
  },
  en: {
    title: "Display settings",
    close: "Close",
    useSettings: "Settings to use",
    scopeGlobal: "Global",
    scopeSeries: "Whole series",
    scopeBook: "This book only",
    seriesNote: "All volumes of this series open with the settings below",
    bookNote: "Only this volume opens with the settings below",
    globalNote: "Using the global settings ({profile})",
    openGlobal: "Open global settings",
    direction: "Reading direction",
    spread: "Spread",
    pageSize: "Page size",
    background: "Background",
    tapTurn: "Tap to turn pages",
    tapRight: "Right",
    tapLeft: "Left",
    tapOff: "Off",
    volumeTurn: "Volume buttons",
    volOff: "Off",
    volDown: "Vol −",
    volUp: "Vol +",
    mobileControlsNote: "Saved to the mobile global profile. The selected volume button advances and the other goes back (may not work in iOS Safari or browsers that intercept volume keys).",
    keyHint: "Keys: ← → turn pages / Space next / M menu / Esc close",
    tapHint: "Tap the left or right side to turn pages, the middle for the menu",
    tapHintRight: "Tap the right side to advance, left to go back, middle for the menu",
    tapHintLeft: "Tap the left side to advance, right to go back, middle for the menu",
    tapHintOff: "Swipe or use the page bar to move, tap anywhere for the menu",
    webtoonHint: "Scroll to read, tap anywhere for the menu",
  },
});

/** The reader's 表示設定 panel. Settings come from one of three scopes: the
 *  global set (the master, edited at /settings/reader), one shared by every
 *  volume of the series, or one for this volume only. Under 全体設定 the
 *  controls show the values in effect but are locked; switching scope starts
 *  the new scope from the values in effect. */
export function ReaderSettings({
  open,
  scope,
  prefs,
  isMobile,
  tapTurn,
  volumeTurn,
  onScope,
  onChange,
  onMobileControl,
  onClose,
}: {
  open: boolean;
  scope: ReaderScope;
  /** The values in effect for this volume. */
  prefs: ReaderPrefs;
  isMobile: boolean;
  tapTurn: TapTurn;
  volumeTurn: VolumeTurn;
  onScope: (s: ReaderScope) => void;
  /** Edit the values of the current (non-global) scope. */
  onChange: (p: ReaderPrefs) => void;
  /** Edit mobile page-turn controls (saved to the mobile global profile). */
  onMobileControl: (patch: Partial<Pick<GlobalReaderPrefs, "tapTurn" | "volumeTurn">>) => void;
  onClose: () => void;
}) {
  const custom = scope !== "global";
  const t = useT(m);
  const set = <K extends keyof ReaderPrefs>(k: K) => (v: ReaderPrefs[K]) => onChange({ ...prefs, [k]: v });
  const paged = prefs.direction !== "webtoon";
  const tapHintText = !paged
    ? t("webtoonHint")
    : !isMobile
      ? t("tapHint")
      : tapTurn === "off"
        ? t("tapHintOff")
        : tapTurn === "left"
          ? t("tapHintLeft")
          : t("tapHintRight");
  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="settings"
          role="dialog"
          aria-label={t("title")}
          initial={{ x: "100%" }}
          animate={{ x: 0 }}
          exit={{ x: "100%", transition: spring.slow.exit }}
          transition={spring.slow}
          className="absolute inset-y-0 right-0 z-30 flex w-full max-w-xs flex-col gap-5 overflow-y-auto border-l border-white/8 bg-reader p-5 pb-[max(env(safe-area-inset-bottom),20px)] pr-[max(env(safe-area-inset-right),20px)] pt-[max(env(safe-area-inset-top),20px)] text-white"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <p className={typeClass("title")} style={{ fontVariationSettings: fontWeights.semibold }}>
              {t("title")}
            </p>
            <button type="button" onClick={onClose} className={cn(typeClass("caption"), "-mr-3 -my-2 inline-flex h-11 items-center rounded px-3 text-white/70 hover:text-white")}>
              <span className="[text-box:trim-both_cap_alphabetic]">{t("close")}</span>
            </button>
          </div>

          <div className="space-y-2">
            <Segmented
              label={t("useSettings")}
              value={scope}
              onChange={onScope}
              options={[
                ["global", t("scopeGlobal")],
                ["series", t("scopeSeries")],
                ["book", t("scopeBook")],
              ]}
            />
            <p className={cn(typeClass("caption"), "text-white/60")}>
              {scope === "global" ? t("globalNote", { profile: profileForLabel()[activeProfile()] }) : t(scope === "series" ? "seriesNote" : "bookNote")}
              <Link to="/settings/reader" className="relative ml-1 text-white/80 underline underline-offset-2 touch-hit hover:text-white">
                {t("openGlobal")}
              </Link>
            </p>
          </div>

          <div className="h-px bg-white/8" />

          <Segmented label={t("direction")} value={prefs.direction} onChange={set("direction")} options={opts(directionLabel())} disabled={!custom} />
          {paged && <Segmented label={t("spread")} value={prefs.spread} onChange={set("spread")} options={opts(spreadLabel())} disabled={!custom} />}
          {paged && <Segmented label={t("pageSize")} value={prefs.fit} onChange={set("fit")} options={opts(fitLabel())} disabled={!custom} />}
          <Segmented label={t("background")} value={prefs.bg} onChange={set("bg")} options={opts(bgLabel())} disabled={!custom} />

          {isMobile && paged && (
            <>
              <div className="h-px bg-white/8" />
              <Segmented
                label={t("tapTurn")}
                value={tapTurn}
                onChange={(v) => onMobileControl({ tapTurn: v })}
                options={[
                  ["right", t("tapRight")],
                  ["left", t("tapLeft")],
                  ["off", t("tapOff")],
                ]}
              />
              <div className="space-y-1.5">
                <Segmented
                  label={t("volumeTurn")}
                  value={volumeTurn}
                  onChange={(v) => onMobileControl({ volumeTurn: v })}
                  options={[
                    ["off", t("volOff")],
                    ["down", t("volDown")],
                    ["up", t("volUp")],
                  ]}
                />
                <p className={cn(typeClass("caption"), "text-white/50")}>{t("mobileControlsNote")}</p>
              </div>
            </>
          )}

          <div className={cn(typeClass("caption"), "mt-auto space-y-1 text-white/60")}>
            <p className="pointer-coarse:hidden">{t("keyHint")}</p>
            <p>{tapHintText}</p>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
