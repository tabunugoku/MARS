import { Link, useLocation, useNavigate } from "react-router";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { MenuItem } from "@/components/ui/menu-item";
import { SidebarUserFooter } from "@/components/sidebar-app/user-footer";
import { SidebarSearchField } from "@/components/sidebar-app/search-field";
import type { IconComponent } from "@/lib/icon-context";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, useApi } from "@/api";
import { defineMessages, useT } from "@/i18n";
import {
  House,
  Bookmarks,
  Grid2x2,
  LibraryBig,
  Settings,
  Users,
  Activity,
  FileAlert,
  Sun,
  Moon,
  LogOut,
  BookOpen,
  CircleUser,
} from "@keyline-icons/react";
import { useTheme } from "./theme";
import { LibraryGlyph } from "./library-glyph";
import { AppMark } from "@/components/brand/app-mark";
import { Wordmark } from "@/components/brand/wordmark";
import { motion } from "motion/react";

const I = (c: unknown) => c as IconComponent;

const m = defineMessages({
  ja: {
    homeLabel: "MARS ホーム",
    searchPlaceholder: "シリーズ・巻・著者を検索",
    search: "検索",
    home: "ホーム",
    collections: "コレクション",
    readLists: "リーディングリスト",
    library: "ライブラリ",
    all: "すべて",
    settings: "設定",
    reader: "リーダー",
    account: "アカウント",
    admin: "管理",
    libraryAdmin: "ライブラリ設定",
    users: "ユーザー",
    tasks: "タスク",
    media: "メディア管理",
    server: "サーバー設定",
    themeDark: "テーマ: ダーク",
    themeLight: "テーマ: ライト",
    logout: "ログアウト",
  },
  en: {
    homeLabel: "MARS home",
    searchPlaceholder: "Search series, books, authors",
    search: "Search",
    home: "Home",
    collections: "Collections",
    readLists: "Read lists",
    library: "Library",
    all: "All",
    settings: "Settings",
    reader: "Reader",
    account: "Account",
    admin: "Admin",
    libraryAdmin: "Libraries",
    users: "Users",
    tasks: "Tasks",
    media: "Media issues",
    server: "Server settings",
    themeDark: "Theme: dark",
    themeLight: "Theme: light",
    logout: "Sign out",
  },
});

function NavRow({ to, icon, label, badge, exact }: { to: string; icon: IconComponent; label: string; badge?: string | number; exact?: boolean }) {
  const { pathname } = useLocation();
  const active = exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`);
  // On phones the sidebar is mounted twice (the hidden rail and the sheet),
  // and two dots sharing one layoutId would hide each other. Each copy gets
  // its own id, read from where the row sits before the first paint.
  const gutter = useRef<HTMLSpanElement>(null);
  const [copy, setCopy] = useState<"rail" | "sheet">();
  useLayoutEffect(() => {
    setCopy(gutter.current?.closest('[data-mobile="true"]') ? "sheet" : "rail");
  }, []);
  return (
    <SidebarMenuItem className="relative">
      {/* The span is an invisible anchor in the gutter (its ref tells which
          sidebar copy this row is in). Only the blue "you are here" dot is
          drawn, gliding to the current row. */}
      <span ref={gutter} aria-hidden className="absolute -left-2.5 top-1/2 -mt-0.5 size-1" />
      {active && copy && (
        <motion.span
          layoutId={`cn-nav-here-${copy}`}
          aria-hidden
          className="absolute -left-3 top-1/2 z-10 -mt-1 size-2 rounded-full bg-here ring-[3px] ring-here/20"
          transition={{ type: "spring", mass: 0.6, stiffness: 380, damping: 26 }}
        />
      )}
      <SidebarMenuButton asChild icon={icon} isActive={active}>
        <Link to={to}>{label}</Link>
      </SidebarMenuButton>
      {badge !== undefined && <SidebarMenuBadge>{badge}</SidebarMenuBadge>}
    </SidebarMenuItem>
  );
}

/** Keeps the library counts and the task badge current from the event
 *  stream. live.ts is loaded with import() once the shell has mounted, so it
 *  stays out of the initial bundle. Only a task that appears or changes state
 *  reloads the badge; progress ticks do not. The last state seen in an event
 *  counts at once, so ticks that arrive while the list reloads do not start
 *  another reload. */
function useShellLive(reloadLibs: () => void, reloadTasks: () => void, tasks: { id: string; state: string }[] | undefined) {
  const latest = useRef({ reloadLibs, reloadTasks, states: new Map<string, string>() });
  useEffect(() => {
    latest.current = { reloadLibs, reloadTasks, states: new Map(tasks?.map((t) => [t.id, t.state])) };
  });
  useEffect(() => {
    let off: (() => void) | undefined;
    let dead = false;
    import("@/api/live").then(({ subscribeLive, debounce }) => {
      if (dead) return;
      const libsLater = debounce(() => latest.current.reloadLibs(), 2000, 10000);
      const tasksLater = debounce(() => latest.current.reloadTasks(), 500, 3000);
      const seen = new Map<string, string>();
      const unsubscribe = subscribeLive((e) => {
        if (e.type === "reconnect" || e.type === "open") {
          // A task may have ended before the stream opened, or in a gap.
          seen.clear();
          libsLater();
          tasksLater();
        } else if (e.type === "library") {
          libsLater();
        } else if (e.type === "task") {
          const was = seen.get(e.data.id) ?? latest.current.states.get(e.data.id);
          seen.set(e.data.id, e.data.state);
          if (was !== e.data.state) tasksLater();
        }
      });
      off = () => {
        unsubscribe();
        libsLater.cancel();
        tasksLater.cancel();
      };
    });
    return () => {
      dead = true;
      off?.();
    };
  }, []);
}

// "/" puts the cursor in the search field, as on GitHub or YouTube, unless the
// key is being typed somewhere (a field, an open dialog) or comes with a
// modifier. Where the sidebar is hidden (phones), it opens the search screen.
function useSlashToSearch(form: RefObject<HTMLFormElement | null>) {
  const navigate = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      const input = form.current?.querySelector<HTMLInputElement>('input[name="q"]');
      if (input && input.offsetParent !== null) {
        input.focus();
        input.select();
      } else {
        navigate("/search");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [form, navigate]);
}

export function AppSidebar() {
  const navigate = useNavigate();
  const searchForm = useRef<HTMLFormElement>(null);
  useSlashToSearch(searchForm);
  const { theme, toggle } = useTheme();
  const { isPeeking } = useSidebar();
  const { data: libs, reload: reloadLibs } = useApi(() => api.libraries(), []);
  const { data: me } = useApi(() => api.me(), []);
  const t = useT(m);
  // Running and queued tasks, for the badge on タスク (administrators only).
  const { data: tasks, reload: reloadTasks } = useApi(
    () => (me?.role === "admin" ? api.tasks() : Promise.resolve([])),
    [me?.role],
  );
  const activeTasks = tasks?.filter((t) => t.state === "running" || t.state === "queued").length ?? 0;
  useShellLive(reloadLibs, reloadTasks, tasks);

  return (
    <Sidebar variant="inset">
      <SidebarHeader className="pl-4">
        <div className="relative flex h-9 items-center">
          {/* While the collapsed sidebar is hover-peeking, it covers the
              topbar's SidebarTrigger. Cross-fade a trigger into the leading
              slot (matching SidebarWorkspaceHeader) so clicking pins it open. */}
          <SidebarTrigger
            size="icon-compact"
            aria-hidden={!isPeeking || undefined}
            tabIndex={isPeeking ? undefined : -1}
            className={`absolute left-1 top-1/2 z-20 -translate-y-1/2 [&>span:first-child]:hidden [&_svg]:size-4 transition-opacity duration-80 ${
              isPeeking ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          />
          <Link to="/" className="flex h-9 items-center gap-2 px-2" aria-label={t("homeLabel")}>
            <span className={`transition-opacity duration-80 ${isPeeking ? "opacity-0" : "opacity-100"}`}>
              <AppMark size={28} className="-ml-1" />
            </span>
            <Wordmark height={17} />
          </Link>
        </div>
        <form
          ref={searchForm}
          onSubmit={(e) => {
            e.preventDefault();
            const q = new FormData(e.currentTarget).get("q");
            navigate(`/search?q=${encodeURIComponent(String(q ?? ""))}`);
          }}
        >
          <SidebarSearchField name="q" placeholder={t("searchPlaceholder")} aria-label={t("search")} shortcut="/" />
        </form>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup className="pl-4">
          <SidebarMenu>
            <NavRow to="/" exact icon={I(House)} label={t("home")} />
            <NavRow to="/collections" icon={I(Grid2x2)} label={t("collections")} />
            <NavRow to="/readlists" icon={I(Bookmarks)} label={t("readLists")} />
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup collapsible className="pl-4">
          <SidebarGroupLabel>{t("library")}</SidebarGroupLabel>
          <SidebarMenu>
            <NavRow to="/libraries/all" icon={I(LibraryBig)} label={t("all")} />
            {libs?.map((l) => (
              <NavRow key={l.id} to={`/libraries/${l.id}`} icon={LibraryGlyph(l.kind)} label={l.name} badge={l.seriesCount} />
            ))}
          </SidebarMenu>
        </SidebarGroup>

        {/* Settings split by who they belong to: 設定 is the signed-in
            user's own (everyone), 管理 is the server's (admins only). */}
        <SidebarGroup collapsible className="pl-4">
          <SidebarGroupLabel>{t("settings")}</SidebarGroupLabel>
          <SidebarMenu>
            <NavRow to="/settings/reader" icon={I(BookOpen)} label={t("reader")} />
            <NavRow to="/settings/account" icon={I(CircleUser)} label={t("account")} />
          </SidebarMenu>
        </SidebarGroup>

        {me?.role === "admin" && (
          <SidebarGroup collapsible className="pl-4">
            <SidebarGroupLabel>{t("admin")}</SidebarGroupLabel>
            <SidebarMenu>
              <NavRow to="/admin/libraries" icon={I(LibraryBig)} label={t("libraryAdmin")} />
              <NavRow to="/admin/users" icon={I(Users)} label={t("users")} />
              <NavRow to="/admin/tasks" icon={I(Activity)} label={t("tasks")} badge={activeTasks || undefined} />
              <NavRow to="/admin/media" icon={I(FileAlert)} label={t("media")} />
              <NavRow to="/admin/settings" icon={I(Settings)} label={t("server")} />
            </SidebarMenu>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="pl-4">
        <SidebarUserFooter
          name={me?.name ?? "…"}
          avatar={
            <span className="flex size-5 items-center justify-center rounded-full bg-muted-foreground text-[length:var(--fs-micro-compact,10px)] leading-[var(--lh-micro-compact,12px)] text-background">
              {(me?.name ?? "?").slice(0, 1).toUpperCase()}
            </span>
          }
          menu={
            <>
              <MenuItem
                index={0}
                icon={I(theme === "dark" ? Moon : Sun)}
                label={theme === "dark" ? t("themeDark") : t("themeLight")}
                onSelect={() => toggle()}
              />
              <MenuItem index={1} icon={I(LogOut)} label={t("logout")} onSelect={() => void api.logout().finally(() => location.assign("/login"))} />
            </>
          }
        />
      </SidebarFooter>
    </Sidebar>
  );
}
