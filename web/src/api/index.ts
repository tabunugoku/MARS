// The only module screens talk to for data: the API (Go server, or the mock
// with VITE_API=mock), its types, reader settings and small formatters.
// Keep screens free of direct "@/mock" imports.
import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";
import { toast } from "@yusufceng1z/ding-react";
import { defineMessages, intlLocale, translate } from "@/i18n";
import { ApiError } from "./http";
import type { Series } from "./types";

export * from "./types";
export * from "./reader-prefs";
export { api } from "./impl";
export type { Api } from "./real";
export { ApiError, safeNext } from "./http";

/** Download links (ファイルのダウンロード). Plain URLs, not fetch calls: the
 *  browser streams the file straight to disk, which a series ZIP of many GB
 *  needs. The session cookie goes along with a same-origin link. */
export const bookFileUrl = (bookId: string) => `/api/v1/books/${encodeURIComponent(bookId)}/file`;
/** A PDF for the browser's own viewer (ブラウザで開く). The server refuses non-PDF books. */
export const bookInlineUrl = (bookId: string) => `/api/v1/books/${encodeURIComponent(bookId)}/file?inline=true`;
export const seriesFileUrl = (seriesId: string) => `/api/v1/series/${encodeURIComponent(seriesId)}/file`;

/** Starts a download without leaving the page. If the server refuses, the
 *  browser shows a failed download rather than an error page. */
export function startDownload(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

const m = defineMessages({
  ja: {
    offline: "サーバーに接続できませんでした",
    ongoing: "連載中",
    ended: "完結",
    hiatus: "休載中",
    abandoned: "打ち切り",
  },
  en: {
    offline: "Could not reach the server",
    ongoing: "Ongoing",
    ended: "Ended",
    hiatus: "On hiatus",
    abandoned: "Abandoned",
  },
});

/** The message to show for a failed call. */
export function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : translate(m, "offline");
}

/** Loads data for a screen. A new deps list starts over (never shows the
 *  previous request's result under a new heading). error is set when the
 *  call failed; reload() runs it again.
 *
 *  A failed reload keeps the data on screen and shows the message as a toast
 *  (error stays null), so a screen never swaps to its error view under an
 *  open dialog or a draft. A failed reload with no data yet, and any failed
 *  load for new deps, sets error as before. */
export function useApi<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
): { data: T | undefined; loading: boolean; error: string | null; reload: () => void } {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: string | null }>({
    data: undefined,
    loading: true,
    error: null,
  });
  const [tick, setTick] = useState(0);
  // A reload keeps the current data on screen; new deps (another id) never do.
  const last = useRef<{ tick: number; deps: DependencyList }>({ tick, deps });
  // The data on screen, read by the effect when a reload fails.
  const shown = useRef<T | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const ac = new AbortController();
    const prev = last.current;
    const sameDeps = prev.deps.length === deps.length && prev.deps.every((d, i) => Object.is(d, deps[i]));
    const isReload = tick !== prev.tick && sameDeps;
    const keepShown = isReload && shown.current !== undefined;
    last.current = { tick, deps };
    if (!isReload) shown.current = undefined;
    setState((s) => (isReload ? { ...s, loading: true } : { data: undefined, loading: true, error: null }));
    fn(ac.signal).then(
      (data) => {
        if (!live || ac.signal.aborted) return;
        shown.current = data;
        setState({ data, loading: false, error: null });
      },
      (err: unknown) => {
        if (!live || ac.signal.aborted) return;
        const message = errorMessage(err);
        if (keepShown) {
          toast.error(message);
          setState((s) => ({ ...s, loading: false, error: null }));
        } else {
          setState({ data: undefined, loading: false, error: message });
        }
      },
    );
    return () => {
      live = false;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** One page of a list and the length of the whole list (from the server). */
export interface Paged<T> {
  items: T[];
  total: number;
}

/** Loads a long list a page at a time. A new deps list starts over from the
 *  first page; loadMore() appends the next one (ignored while a page is
 *  loading, after an error, or at the end). total is the server's count, not
 *  items.length. reload() refreshes the loaded extent in bounded windows
 *  (one call up to 1,000 items, sequential 1,000-row chunks beyond), keeping
 *  them on screen meanwhile; retry() repeats the call that failed. */
const MAX_PAGE_LIMIT = 1000;

export function usePagedApi<T extends { id: string }>(
  fetchPage: (offset: number, limit: number, signal?: AbortSignal) => Promise<Paged<T>>,
  deps: DependencyList,
  pageSize = 60,
): {
  items: T[] | undefined;
  total: number;
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => void;
  reload: () => void;
  retry: () => void;
} {
  const [state, setState] = useState<{
    items: T[] | undefined;
    total: number;
    loading: boolean;
    error: string | null;
    hasMore: boolean;
  }>({ items: undefined, total: 0, loading: true, error: null, hasMore: false });
  // The latest fetchPage (it closes over the current filters); the list as
  // it stands, kept in refs so loadMore never asks for the same page twice;
  // a generation that drops answers meant for an older list.
  const fetchRef = useRef(fetchPage);
  useEffect(() => {
    fetchRef.current = fetchPage;
  });
  type Req = { offset: number; limit: number; replace: boolean };
  // next is the server offset to ask for next. It counts rows the server
  // sent, not unique items shown: when series come and go between pages a
  // page can repeat rows already shown, and counting shown items would ask
  // for the same rows again forever. failed keeps the request to repeat.
  const empty = () => ({
    items: undefined as T[] | undefined,
    seen: new Set<string>(),
    total: 0,
    next: 0,
    end: false,
    busy: false,
    failed: null as Req | null,
  });
  const list = useRef(empty());
  const gen = useRef(0);
  const acRef = useRef<AbortController | null>(null);

  const load = useCallback((req: Req): void => {
    const g = gen.current;
    acRef.current?.abort();
    const ac = new AbortController();
    acRef.current = ac;
    Object.assign(list.current, { busy: true, failed: null });
    setState((s) => ({ ...s, loading: true, error: null }));

    const run = async () => {
      // A deep reload past the server's 1000-row cap fetches sequential chunks
      // so scrolling past 1000 items is never truncated on a live refresh.
      if (req.replace && req.limit > MAX_PAGE_LIMIT) {
        const items: T[] = [];
        const seen = new Set<string>();
        let offset = req.offset;
        let total = 0;
        let end = false;
        while (offset < req.offset + req.limit) {
          const chunkLimit = Math.min(MAX_PAGE_LIMIT, req.offset + req.limit - offset);
          const page = await fetchRef.current(offset, chunkLimit, ac.signal);
          if (g !== gen.current || ac.signal.aborted) return;
          total = page.total;
          for (const x of page.items) {
            if (!seen.has(x.id)) {
              seen.add(x.id);
              items.push(x);
            }
          }
          offset += page.items.length;
          if (page.items.length === 0 || offset >= total) {
            end = true;
            break;
          }
        }
        list.current = { items, seen, total, next: offset, end, busy: false, failed: null };
        setState({ items, total, loading: false, error: null, hasMore: !end });
        return;
      }

      const page = await fetchRef.current(req.offset, req.limit, ac.signal);
      if (g !== gen.current || ac.signal.aborted) return;
      let items: T[];
      let seen: Set<string>;
      let added: number;
      const prev = list.current.items;
      if (!req.replace && prev) {
        // Offsets shift when series come and go between pages: keep the first copy.
        seen = list.current.seen;
        const fresh: T[] = [];
        for (const x of page.items) {
          if (!seen.has(x.id)) {
            seen.add(x.id);
            fresh.push(x);
          }
        }
        added = fresh.length;
        items = [...prev, ...fresh];
      } else {
        seen = new Set<string>();
        items = [];
        for (const x of page.items) {
          if (!seen.has(x.id)) {
            seen.add(x.id);
            items.push(x);
          }
        }
        added = items.length;
      }
      const next = req.offset + page.items.length;
      const end = page.items.length === 0 || next >= page.total;
      list.current = { items, seen, total: page.total, next, end, busy: false, failed: null };
      setState({ items, total: page.total, loading: false, error: null, hasMore: !end });
      // A page of nothing but repeats changes nothing on screen, so the
      // scroll sentinel would not fire again: fetch the next one now.
      if (!req.replace && added === 0 && !end) load({ offset: next, limit: req.limit, replace: false });
    };

    run().catch((err: unknown) => {
      if (g !== gen.current || ac.signal.aborted) return;
      Object.assign(list.current, { busy: false, failed: req });
      setState((s) => ({ ...s, loading: false, error: errorMessage(err) }));
    });
  }, []);

  const abort = useCallback(() => {
    gen.current++;
    acRef.current?.abort();
    acRef.current = null;
  }, []);

  useEffect(() => {
    gen.current++;
    list.current = empty();
    setState({ items: undefined, total: 0, loading: true, error: null, hasMore: false });
    load({ offset: 0, limit: pageSize, replace: true });
    return abort;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, pageSize]);

  const loadMore = () => {
    const l = list.current;
    if (l.busy || l.failed || !l.items || l.end) return;
    load({ offset: l.next, limit: pageSize, replace: false });
  };
  const reload = () => {
    gen.current++;
    const n = list.current.items?.length ?? 0;
    load({ offset: 0, limit: Math.max(n, pageSize), replace: true });
  };
  // Repeat exactly what failed: a failed reload stays a reload, so its
  // answer replaces the stale list instead of being appended to it.
  const retry = () => {
    const l = list.current;
    if (l.busy) return;
    if (l.failed) load(l.failed);
    else if (!l.items) reload();
  };
  return { ...state, loadMore, reload, retry };
}

export const formatBytes = (n: number) => {
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
};
export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(intlLocale(), { year: "numeric", month: "short", day: "numeric" }).format(new Date(iso));
/** Series status labels in the current language. */
export const statusLabel = (): Record<Series["status"], string> => ({
  ongoing: translate(m, "ongoing"),
  ended: translate(m, "ended"),
  hiatus: translate(m, "hiatus"),
  abandoned: translate(m, "abandoned"),
});
