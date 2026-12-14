// Every call the screens make, against the Go server. The mock in mock.ts
// implements the same Api interface for `VITE_API=mock`.
import { ApiError, query, request, requestPage } from "./http";
import type {
  AdjacentBooks, ApiKey, ApiKeyCreated, Book, BookUpdate, Collection, CollectionCreate, CollectionUpdate,
  Dashboard, Health, Library, LibraryCreate, LibraryUpdate, LoginRequest, LoginScreen, MediaIssue, Page,
  DirectoryListing, ReaderPrefsAll, ReadList, ReadListCreate, ReadListUpdate, ReadProgress, SearchResult, Series, SeriesQuery,
  SeriesFacets, SeriesBulkUpdate, BookBulkUpdate, BulkResult, CblImportResult,
  SeriesUpdate, ServerSettings, SetupRequest, Task, TrashList, TrashResult, User, UserCreate, UserUpdate,
} from "./types";
import type { GlobalReaderPrefs, ReaderPrefs, ReaderProfile } from "./reader-prefs";

const enc = encodeURIComponent;
const get = <T,>(path: string, signal?: AbortSignal) => request<T>("GET", path, undefined, signal ? { signal } : undefined);
const byId = <T,>(path: string, signal?: AbortSignal) => request<T | null>("GET", path, undefined, { nullOn404: true, signal });

const notNull = <T,>(xs: (T | null)[]) => xs.filter((x): x is T => x !== null);

let meInFlight: Promise<User> | null = null;
let meGen = 0;
function resetMe() {
  meGen++;
  meInFlight = null;
}
function mutMe<T>(p: Promise<T>): Promise<T> {
  resetMe();
  return p.finally(resetMe);
}

export const realApi = {
  // Sign-in (public: a 401 here is a wrong password, not an expired session)
  loginScreen: () => request<LoginScreen>("GET", "/public/login-screen", undefined, { public: true }),
  /** Liveness and the build version (the release tag, or "dev"). */
  health: () => request<Health>("GET", "/healthz", undefined, { public: true }),
  login: (body: LoginRequest) => mutMe(request<User>("POST", "/auth/login", body, { public: true })),
  setup: (body: SetupRequest) => mutMe(request<User>("POST", "/setup", body, { public: true })),
  logout: () => mutMe(request<void>("POST", "/auth/logout", undefined, { public: true })),

  // The caller: coalesce concurrent /me requests within the same auth generation.
  me: () => {
    if (meInFlight) return meInFlight;
    const g = meGen;
    const p = get<User>("/me").finally(() => {
      if (meGen === g && meInFlight === p) meInFlight = null;
    });
    meInFlight = p;
    return p;
  },
  /** The caller, or null when nobody is signed in. Never redirects to sign-in,
   *  so the reader and the app's language sync can ask at any time. */
  sessionUser: () =>
    request<User>("GET", "/me", undefined, { public: true }).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }),
  /** locale "" follows the browser; omitted, the server keeps the stored choice. */
  updateMe: (name: string, locale?: "" | "ja" | "en") =>
    mutMe(request<User>("PATCH", "/me", locale === undefined ? { name } : { name, locale })),
  changePassword: (currentPassword: string, newPassword: string) =>
    mutMe(request<void>("PUT", "/me/password", { currentPassword, newPassword })),
  apiKeys: () => get<ApiKey[]>("/me/api-keys"),
  createApiKey: (name: string) => request<ApiKeyCreated>("POST", "/me/api-keys", { name }),
  deleteApiKey: (id: string) => request<void>("DELETE", `/me/api-keys/${enc(id)}`),

  // Libraries
  libraries: (signal?: AbortSignal) => get<Library[]>("/libraries", signal),
  library: (id: string, signal?: AbortSignal) => byId<Library>(`/libraries/${enc(id)}`, signal),
  createLibrary: (body: LibraryCreate) => request<Library>("POST", "/libraries", body),
  updateLibrary: (id: string, body: LibraryUpdate) => request<Library>("PATCH", `/libraries/${enc(id)}`, body),
  deleteLibrary: (id: string) => request<void>("DELETE", `/libraries/${enc(id)}`),
  /** deep: analyse every book again, even unchanged ones (詳細スキャン). */
  scanLibrary: (id: string, deep = false) => request<Task>("POST", `/libraries/${enc(id)}/scan` + query({ deep: deep || undefined })),
  regenerateLibraryThumbnails: (id: string) => request<Task>("POST", `/libraries/${enc(id)}/regenerate-thumbnails`),
  markLibraryRead: (id: string, completed: boolean) =>
    request<void>("PUT", `/libraries/${enc(id)}/read-progress`, { completed }),

  // Series and books
  /** One page of series (limit/offset) and the count of all that match.
   *  There is deliberately no call for every series at once: a big library
   *  has tens of thousands. */
  seriesPage: (q: SeriesQuery & { limit: number; offset: number }, signal?: AbortSignal) =>
    requestPage<Series>("/series" + query({ ...q }), signal),
  /** Genres of the visible series (the genre filter's options). */
  genres: (libraryId?: string, signal?: AbortSignal) => get<string[]>("/genres" + query({ libraryId }), signal),
  /** Every filter's options over the visible series (optionally one library). */
  seriesFacets: (libraryId?: string, signal?: AbortSignal) => get<SeriesFacets>("/series/facets" + query({ libraryId }), signal),
  /** Same changes on many series, one transaction; changed fields lock (admin). */
  bulkUpdateSeries: (body: SeriesBulkUpdate) => request<BulkResult>("POST", "/series/bulk", body),
  /** Add or remove tags on many books, one transaction (admin). */
  bulkUpdateBooks: (body: BookBulkUpdate) => request<BulkResult>("POST", "/books/bulk", body),
  /** Mark every book of these series read or unread for the caller. */
  setSeriesReadState: (seriesIds: string[], read: boolean) => request<void>("POST", "/series/read-state", { seriesIds, read }),
  /** Mark these books read or unread for the caller. */
  setBooksReadState: (bookIds: string[], read: boolean) => request<void>("POST", "/books/read-state", { bookIds, read }),
  /** Replace the series cover with an image file (JPEG, PNG or WebP, ≤ 20 MB; admin). */
  uploadSeriesThumbnail: (id: string, file: Blob) => request<Series>("PUT", `/series/${enc(id)}/thumbnail`, file),
  /** Drop the uploaded series cover (admin). */
  deleteSeriesThumbnail: (id: string) => request<Series>("DELETE", `/series/${enc(id)}/thumbnail`),
  /** Replace the book's thumbnail with an image file (admin). */
  uploadBookThumbnail: (id: string, file: Blob) => request<Book>("PUT", `/books/${enc(id)}/thumbnail`, file),
  seriesById: (id: string, signal?: AbortSignal) => byId<Series>(`/series/${enc(id)}`, signal),
  seriesByIds: async (ids: string[]) => notNull(await Promise.all(ids.map((id) => realApi.seriesById(id)))),
  updateSeries: (id: string, changes: SeriesUpdate) => request<Series>("PATCH", `/series/${enc(id)}`, changes),
  markSeriesRead: (id: string, completed: boolean) =>
    request<void>("PUT", `/series/${enc(id)}/read-progress`, { completed }),
  booksOfSeries: (seriesId: string, signal?: AbortSignal) => get<Book[]>(`/series/${enc(seriesId)}/books`, signal),
  book: (id: string, signal?: AbortSignal) => byId<Book>(`/books/${enc(id)}`, signal),
  booksByIds: async (ids: string[]) => notNull(await Promise.all(ids.map((id) => realApi.book(id)))),
  updateBook: (id: string, changes: BookUpdate) => request<Book>("PATCH", `/books/${enc(id)}`, changes),
  adjacentBooks: (id: string, signal?: AbortSignal) => get<AdjacentBooks>(`/books/${enc(id)}/adjacent`, signal),
  pages: (bookId: string, signal?: AbortSignal) => get<Page[]>(`/books/${enc(bookId)}/pages`, signal),
  /** writer + seq order writes from one reader: the server ignores a write
   *  older than the last one it stored from the same writer. */
  setProgress: (bookId: string, page: number, completed?: boolean, opts: { keepalive?: boolean; writer?: string; seq?: number } = {}) =>
    request<ReadProgress>("PUT", `/books/${enc(bookId)}/progress`, { page, completed, writer: opts.writer, seq: opts.seq }, { keepalive: opts.keepalive }),
  clearProgress: (bookId: string) => request<void>("DELETE", `/books/${enc(bookId)}/progress`),
  analyzeBook: (bookId: string) => request<Task>("POST", `/books/${enc(bookId)}/analyze`),
  regenerateBookThumbnail: (bookId: string) => request<void>("POST", `/books/${enc(bookId)}/regenerate-thumbnail`),
  setBookCover: (bookId: string, page: number) => request<Book>("PUT", `/books/${enc(bookId)}/cover`, { page }),
  regenerateSeriesThumbnails: (seriesId: string) => request<Task>("POST", `/series/${enc(seriesId)}/regenerate-thumbnails`),

  dashboard: (libraryId?: string, signal?: AbortSignal) => get<Dashboard>("/dashboard" + query({ libraryId }), signal),
  search: (q: string, signal?: AbortSignal) => get<SearchResult>("/search" + query({ q: q.trim() }), signal),

  // Collections and read lists
  collections: () => get<Collection[]>("/collections"),
  collection: (id: string) => byId<Collection>(`/collections/${enc(id)}`),
  collectionSeries: (id: string) => get<Series[]>(`/collections/${enc(id)}/series`),
  createCollection: (body: CollectionCreate) => request<Collection>("POST", "/collections", body),
  updateCollection: (id: string, body: CollectionUpdate) => request<Collection>("PATCH", `/collections/${enc(id)}`, body),
  deleteCollection: (id: string) => request<void>("DELETE", `/collections/${enc(id)}`),
  /** One member at a time; each returns the list as the caller now sees it. */
  /** Append several series in order (admin). */
  addCollectionSeriesMany: (id: string, seriesIds: string[]) =>
    request<Collection>("POST", `/collections/${enc(id)}/series`, { seriesIds }),
  addCollectionSeries: (id: string, seriesId: string) =>
    request<Collection>("POST", `/collections/${enc(id)}/series/${enc(seriesId)}`),
  removeCollectionSeries: (id: string, seriesId: string) =>
    request<Collection>("DELETE", `/collections/${enc(id)}/series/${enc(seriesId)}`),
  /** seriesIds: exactly the visible members in the new order (409 if they changed). */
  reorderCollection: (id: string, seriesIds: string[]) =>
    request<Collection>("PUT", `/collections/${enc(id)}/order`, { seriesIds }),
  readLists: () => get<ReadList[]>("/read-lists"),
  readList: (id: string) => byId<ReadList>(`/read-lists/${enc(id)}`),
  readListBooks: (id: string) => get<Book[]>(`/read-lists/${enc(id)}/books`),
  createReadList: (body: ReadListCreate) => request<ReadList>("POST", "/read-lists", body),
  /** Read a ComicRack CBL file into a new read list; dryRun only reports the matches (admin). */
  importReadList: (file: Blob, dryRun: boolean) =>
    request<CblImportResult>("POST", "/read-lists/import" + query({ dryRun: dryRun || undefined }), file),
  /** Append several books in order (admin). */
  addReadListBooks: (id: string, bookIds: string[]) => request<ReadList>("POST", `/read-lists/${enc(id)}/books`, { bookIds }),
  updateReadList: (id: string, body: ReadListUpdate) => request<ReadList>("PATCH", `/read-lists/${enc(id)}`, body),
  deleteReadList: (id: string) => request<void>("DELETE", `/read-lists/${enc(id)}`),
  /** One book at a time; each returns the list as the caller now sees it. */
  addReadListBook: (id: string, bookId: string) =>
    request<ReadList>("POST", `/read-lists/${enc(id)}/books/${enc(bookId)}`),
  removeReadListBook: (id: string, bookId: string) =>
    request<ReadList>("DELETE", `/read-lists/${enc(id)}/books/${enc(bookId)}`),
  /** bookIds: exactly the visible members in the new order (409 if they changed). */
  reorderReadList: (id: string, bookIds: string[]) =>
    request<ReadList>("PUT", `/read-lists/${enc(id)}/order`, { bookIds }),

  // Reader settings (per user, on the server)
  readerPrefs: () => get<ReaderPrefsAll>("/me/reader-prefs"),
  putGlobalPrefs: (p: GlobalReaderPrefs, profile: ReaderProfile = "desktop") =>
    request<void>("PUT", `/me/reader-prefs/global${profile === "mobile" ? "?profile=mobile" : ""}`, p),
  putSeriesPrefs: (id: string, p: ReaderPrefs) => request<void>("PUT", `/me/reader-prefs/series/${enc(id)}`, p),
  deleteSeriesPrefs: (id: string) => request<void>("DELETE", `/me/reader-prefs/series/${enc(id)}`),
  putBookPrefs: (id: string, p: ReaderPrefs) => request<void>("PUT", `/me/reader-prefs/books/${enc(id)}`, p),
  deleteBookPrefs: (id: string) => request<void>("DELETE", `/me/reader-prefs/books/${enc(id)}`),

  // Administration
  /** Folders under an absolute path (empty: the filesystem root), for picking a library folder. */
  directories: (path?: string) => get<DirectoryListing>("/fs/directories" + query({ path: path || undefined })),
  users: () => get<User[]>("/users"),
  createUser: (body: UserCreate) => request<User>("POST", "/users", body),
  updateUser: (id: string, body: UserUpdate) => request<User>("PATCH", `/users/${enc(id)}`, body),
  deleteUser: (id: string) => request<void>("DELETE", `/users/${enc(id)}`),
  tasks: () => get<Task[]>("/tasks"),
  cancelTask: (id: string) => request<void>("POST", `/tasks/${enc(id)}/cancel`),
  mediaIssues: () => get<MediaIssue[]>("/media/issues"),
  trash: () => get<TrashList>("/trash"),
  deleteTrashedSeries: (id: string) => request<void>("DELETE", `/trash/series/${enc(id)}`),
  deleteTrashedBook: (id: string) => request<void>("DELETE", `/trash/books/${enc(id)}`),
  emptyTrash: () => request<TrashResult>("POST", "/trash/empty"),
  settings: () => get<ServerSettings>("/settings"),
  /** Sends only the changed fields; the server merges them into the stored
   *  settings, so an older tab cannot undo a change it never saw. */
  saveSettings: (changes: Partial<ServerSettings>) => request<ServerSettings>("PATCH", "/settings", changes),
};

export type Api = typeof realApi;
