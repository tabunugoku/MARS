export type Lang = "en" | "ja";

export type Captions = {
  overtureSub: string;
  folders: string;
  series: string;
  reader: string;
  direction: string;
  resume: string;
  apps: string;
  docker: string;
  kickers: {
    folders: string;
    series: string;
    reader: string;
    direction: string;
    resume: string;
    apps: string;
    docker: string;
  };
  ui: {
    subtitle: string;
    metadataTitle: string;
    metadataSource: string;
    metadataAuthorLabel: string;
    metadataAuthor: string;
    metadataSeriesLabel: string;
    metadataSeries: string;
    metadataLocked: string;
    metadataUnlocked: string;
    readingDirection: string;
    modes: [string, string, string, string];
    syncedLabel: string;
    scaleTitle: string;
    scaleSub: string;
    browser: string;
    browserNote: string;
    mihonNote: string;
    opdsNote: string;
    usersTitle: string;
    usersNote: string;
    readyStatus: string;
    open: string;
    statLicense: string;
    statFormats: string;
    statLanguages: string;
  };
};

// The tagline is always English, in both videos.
export const TAGLINE_LINES = ["Your manga.", "Your server.", "Your universe."] as const;
export const REPO = "github.com/tabunugoku/MARS";
export const COMMAND =
  "docker run -d --name mars -p 25600:25600 -v mars-data:/data -v /path/to/comics:/comics:ro ghcr.io/tabunugoku/mars:1";
export const FORMATS = ["CBZ", "CBR", "CB7", "ZIP", "RAR", "7z", "PDF"] as const;
