export type ElementType =
  | "scene"
  | "action"
  | "character"
  | "parenthetical"
  | "dialogue"
  | "transition"
  | "note";

export type DocumentKind = "screenplay" | "story";

export type AppMode = "script" | "story";

export type StoryBlockType =
  | "chapter"
  | "paragraph"
  | "sceneBreak"
  | "blockquote"
  | "note";

export type DialogueQuoteStyle = "double" | "single" | "none";

export type UpdateChannel = "stable" | "beta";

export type TypingLanguage = "bn" | "en";

export type PaperSize = "a4" | "letter";

export type ThemeMode = "dracula" | "cyberpunk" | "matte";

export type SyncStatus = "saved_local" | "synced" | "offline" | "conflict" | "syncing";

export type StorageMode = "app" | "folder";

export type SyncTarget = "none" | "drive" | "supabase";

export interface LinkedGoogleDoc {
  docId: string;
  url: string;
  title: string;
  lastSentAt: string;
}

export interface GoogleDriveFileMeta {
  fountainFileId?: string;
  sidecarFileId?: string;
  lastSyncedHash?: string;
  modifiedTime?: string;
}

export type SceneStatus = "draft" | "rewrite" | "done";

export type SceneTagColor = "none" | "violet" | "cyan" | "amber" | "emerald" | "rose";

export interface SceneMeta {
  status: SceneStatus;
  color: SceneTagColor;
  summary?: string;
  /** Private side note that is never exported */
  note?: string;
}

export interface ScriptBlock {
  id: string;
  type: ElementType;
  text: string;
}

export interface StoryBlock {
  id: string;
  type: StoryBlockType;
  text: string;
  /** Optional inline formatting spans or plain text fallback */
  runs?: Array<{
    text: string;
    bold?: boolean;
    italic?: boolean;
    roman?: string;
  }>;
}

export interface ScriptDocument {
  schema: 1;
  /** Document workspace kind; defaults to "screenplay" for existing documents */
  kind?: DocumentKind;
  blocks: ScriptBlock[];
  /** Prose blocks used when kind === "story" */
  storyBlocks?: StoryBlock[];
  /** Optional rich TipTap JSON preserving Roman marks (and bold/italic in story mode) */
  tiptap?: unknown;
  /** Optional per-scene planning metadata keyed by scene block ID (never exported) */
  sceneMeta?: Record<string, SceneMeta>;
  /** Optional per-chapter planning metadata keyed by chapter block ID (never exported) */
  chapterMeta?: Record<string, SceneMeta>;
}

export interface ScriptRecord {
  id: string;
  userId: string;
  title: string;
  /** Document workspace kind; defaults to "screenplay" */
  kind?: DocumentKind;
  content: ScriptDocument;
  revision: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  /** Local-only sync metadata */
  dirty?: boolean;
  isConflict?: boolean;
  conflictOf?: string;
  /** v3 per-script cloud sync target (one cloud per script) */
  syncTarget?: SyncTarget;
  /** v3 linked Google Doc metadata */
  linkedDoc?: LinkedGoogleDoc;
  /** v3 Google Drive file sync metadata */
  driveMeta?: GoogleDriveFileMeta;
  /** True when `.fountain` or `.md` was modified outside DRISHO and sidecar metadata may be out of date */
  sidecarStale?: boolean;
}

export function getDocumentKind(
  input?: { kind?: DocumentKind; content?: { kind?: DocumentKind } } | null,
): DocumentKind {
  if (!input) return "screenplay";
  if (input.kind === "story") return "story";
  if (input.content?.kind === "story") return "story";
  return "screenplay";
}

export function kindToAppMode(kind: DocumentKind): AppMode {
  return kind === "story" ? "story" : "script";
}

export function appModeToKind(mode: AppMode): DocumentKind {
  return mode === "story" ? "story" : "screenplay";
}

export interface VersionRecord {
  id: string;
  scriptId: string;
  userId: string;
  content: ScriptDocument;
  createdAt: string;
}

export interface DictionaryEntry {
  userId?: string;
  roman: string;
  bengali: string;
  uses: number;
}

export interface AppSettings {
  paperSize: PaperSize;
  fontSize: number; // pt for print / px scaling in editor, default 12
  theme: ThemeMode;
  autoSwitchThemeByTime: boolean;
  reducedMotion: boolean;
  showExportHeader: boolean;
  showSceneNumbers: boolean;
  showTitlePage: boolean;
  titlePageAuthor: string;
  typewriterScroll: boolean;
  smartBengaliPunctuation: boolean;
  autoDashesAndEllipsis: boolean;
  defaultLanguageByElement: Record<ElementType, TypingLanguage>;
  updatedAt?: string;
  /** v3 guided setup & storage/integrations/AI preferences */
  wizardCompleted?: boolean;
  defaultTypingMode?: TypingLanguage;
  storageMode?: StorageMode;
  storageFolderLabel?: string;
  storageFolderPath?: string;
  defaultSyncTarget?: SyncTarget;
  lastBackupAt?: string;
  integrations?: {
    driveConnected?: boolean;
    driveEmail?: string;
    docsConnected?: boolean;
  };
  ai?: {
    enabled?: boolean;
    provider?: string;
    model?: string;
  };
  /** Story mode & mode switch preferences */
  lastMode?: AppMode;
  lastScriptId?: string;
  lastStoryId?: string;
  dialogueQuoteStyle?: DialogueQuoteStyle;
  readingWpm?: number;
  dailyWordGoal?: number;
  storyFontSize?: number;
  lastSeenVersion?: string;
  updates?: {
    autoCheck?: boolean;
    channel?: UpdateChannel;
    skippedVersion?: string;
    lastCheckedAt?: string;
  };
}

export const THEME_ORDER: ThemeMode[] = ["dracula", "cyberpunk", "matte"];

export const THEME_META: Record<
  ThemeMode,
  {
    name: string;
    subtitle: string;
    logoTreatment: string;
    bgApp: string;
    bgSurface: string;
    borderColor: string;
    textPrimary: string;
    accent: string;
    logoColor: string;
    themeColorMeta: string;
  }
> = {
  dracula: {
    name: "Dracula",
    subtitle: "Midnight slate & violet accent",
    logoTreatment: "White foreground, purple on hover",
    bgApp: "#1e1f29",
    bgSurface: "#282a36",
    borderColor: "#44475a",
    textPrimary: "#f8f8f2",
    accent: "#bd93f9",
    logoColor: "#f8f8f2",
    themeColorMeta: "#282a36",
  },
  cyberpunk: {
    name: "Cyberpunk",
    subtitle: "Deep void & electric cyan",
    logoTreatment: "Cyan glow + optional splash scanline",
    bgApp: "#090b12",
    bgSurface: "#101421",
    borderColor: "#25304d",
    textPrimary: "#ecf4ff",
    accent: "#22e6ff",
    logoColor: "#22e6ff",
    themeColorMeta: "#101421",
  },
  matte: {
    name: "Matte Black",
    subtitle: "Quiet OLED charcoal & warm paper",
    logoTreatment: "Warm off-white, zero glow, zero motion",
    bgApp: "#0a0a0a",
    bgSurface: "#141413",
    borderColor: "#2e2e2a",
    textPrimary: "#ebe7df",
    accent: "#d9c29c",
    logoColor: "#ebe7df",
    themeColorMeta: "#141413",
  },
};

export function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === "dracula" || value === "cyberpunk" || value === "matte") {
    return value;
  }
  if (value === "dark") return "matte";
  return "dracula";
}

export const ELEMENT_ORDER: ElementType[] = [
  "scene",
  "action",
  "character",
  "parenthetical",
  "dialogue",
  "transition",
  "note",
];

export const ELEMENT_META: Record<
  ElementType,
  {
    label: string;
    shortLabel: string;
    enterCreates: ElementType;
    defaultLang: TypingLanguage;
    shortcutNumber: number;
  }
> = {
  scene: {
    label: "Scene heading",
    shortLabel: "Scene",
    enterCreates: "action",
    defaultLang: "en",
    shortcutNumber: 1,
  },
  action: {
    label: "Action",
    shortLabel: "Action",
    enterCreates: "action",
    defaultLang: "bn",
    shortcutNumber: 2,
  },
  character: {
    label: "Character",
    shortLabel: "Char",
    enterCreates: "dialogue",
    defaultLang: "bn",
    shortcutNumber: 3,
  },
  parenthetical: {
    label: "Parenthetical",
    shortLabel: "( )",
    enterCreates: "dialogue",
    defaultLang: "bn",
    shortcutNumber: 4,
  },
  dialogue: {
    label: "Dialogue",
    shortLabel: "Dialogue",
    enterCreates: "character",
    defaultLang: "bn",
    shortcutNumber: 5,
  },
  transition: {
    label: "Transition",
    shortLabel: "Trans",
    enterCreates: "scene",
    defaultLang: "en",
    shortcutNumber: 6,
  },
  note: {
    label: "Note",
    shortLabel: "Note",
    enterCreates: "action",
    defaultLang: "bn",
    shortcutNumber: 7,
  },
};

export const DEFAULT_SETTINGS: AppSettings = {
  paperSize: "a4",
  fontSize: 12,
  theme: "dracula",
  autoSwitchThemeByTime: false,
  reducedMotion: false,
  showExportHeader: true,
  showSceneNumbers: true,
  showTitlePage: false,
  titlePageAuthor: "",
  typewriterScroll: false,
  smartBengaliPunctuation: true,
  autoDashesAndEllipsis: true,
  defaultLanguageByElement: {
    scene: "en",
    action: "bn",
    character: "bn",
    parenthetical: "bn",
    dialogue: "bn",
    transition: "en",
    note: "bn",
  },
  wizardCompleted: false,
  defaultTypingMode: "bn",
  storageMode: "app",
  defaultSyncTarget: "none",
  integrations: {},
  ai: {
    enabled: false,
  },
  lastMode: "script",
  dialogueQuoteStyle: "double",
  readingWpm: 180,
  dailyWordGoal: 500,
  storyFontSize: 19,
  updates: {
    autoCheck: true,
    channel: "stable",
  },
};
