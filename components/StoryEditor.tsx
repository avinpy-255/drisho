"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import {
  AlignCenter,
  ArrowLeft,
  BarChart3,
  Bold,
  BookOpen,
  Download,
  Eye,
  Heading1,
  History as HistoryIcon,
  Italic,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  MoreVertical,
  Quote,
  Search,
  Settings,
  StickyNote,
} from "lucide-react";
import {
  EMPTY_SUGGESTION,
  applyCandidateToEditor,
  type SuggestionState,
} from "@/lib/editor/extensions";
import { formatExportFilename, triggerDownload } from "@/lib/export";
import { applyDocumentTitleForMode, persistLastMode, resolveModeSwitchHref } from "@/lib/mode";
import {
  ChapterNode,
  RomanOriginMark,
  SceneBreakNode,
  StoryBoldMark,
  StoryDocumentNode,
  StoryItalicMark,
  StoryNoteNode,
  StoryParagraphNode,
  StoryQuoteNode,
  createStoryKeymapExtension,
  extractStoryDocument,
  getActiveStoryBlockType,
  setActiveStoryBlockType,
  toggleStoryMark,
  type StoryControllerRef,
  type StoryControllerStore,
} from "@/lib/story/extensions";
import {
  computeStoryStats,
  reorderStoryChapters,
  restoreSingleChapter,
  storyBlocksToTiptapDoc,
} from "@/lib/story/helpers";
import { exportStoryToMarkdown, exportStoryToTxt } from "@/lib/story/markdown";
import {
  createVersionSnapshot,
  getDictionaryLocal,
  getScriptLocal,
  getSettingsLocal,
  getStorageMeta,
  getVersionsForScriptMerged,
  incrementDictionaryUsageLocal,
  saveLocalDraft,
  saveSettingsLocal,
  setStorageMeta,
  syncDictionaryEntryRemote,
} from "@/lib/sync";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type DialogueQuoteStyle,
  type DictionaryEntry,
  type SceneMeta,
  type ScriptDocument,
  type ScriptRecord,
  type StoryBlockType,
  type SyncStatus,
  type TypingLanguage,
  type VersionRecord,
} from "@/lib/types";
import { ChapterCardsPanel } from "./ChapterCardsPanel";
import { ChapterNavigator } from "./ChapterNavigator";
import { DrishoMark } from "./DrishoLogo";
import { FindReplaceBar } from "./FindReplaceBar";
import { ModeSwitch } from "./ModeSwitch";
import { SendToDocsModal } from "./SendToDocsModal";
import { StorageStatusBadge } from "./StorageStatusBadge";
import { StoryPrintView } from "./StoryPrintView";
import { StoryStatsModal } from "./StoryStatsModal";
import { StoryVersionsDialog } from "./StoryVersionsDialog";
import { SuggestionStrip } from "./SuggestionStrip";

const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  saved_local: "Saved on device",
  synced: "Synced",
  offline: "Offline",
  conflict: "Conflict",
  syncing: "Syncing...",
};

function todayKey(): string {
  const d = new Date();
  return `dailyWords:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function StoryEditor({ storyId }: { storyId: string }) {
  const router = useRouter();
  const [notFound, setNotFound] = useState(false);
  const [title, setTitle] = useState("Untitled Story");
  const [activeBlockType, setActiveBlockType] = useState<StoryBlockType>("paragraph");
  const [language, setLanguage] = useState<TypingLanguage>("bn");
  const [romanView, setRomanView] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [typewriterScroll, setTypewriterScroll] = useState(false);
  const [suggestion, setSuggestion] = useState<SuggestionState>(EMPTY_SUGGESTION);
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saved_local");
  const [currentDoc, setCurrentDoc] = useState<ScriptDocument>({
    schema: 1,
    kind: "story",
    blocks: [],
    storyBlocks: [],
  });
  const [versions, setVersions] = useState<VersionRecord[]>([]);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [cardsOpen, setCardsOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [loadedStoryState, setLoadedStoryState] = useState<ScriptRecord | null>(null);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [wordsWrittenToday, setWordsWrittenToday] = useState(0);
  const [isBoldActive, setIsBoldActive] = useState(false);
  const [isItalicActive, setIsItalicActive] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileBottomOffset, setMobileBottomOffset] = useState(0);
  const [headerHeight, setHeaderHeight] = useState(61);
  const [toolbarHeight, setToolbarHeight] = useState(45);

  const storyRef = useRef<ScriptRecord | null>(null);
  const titleRef = useRef("Untitled Story");
  const chapterMetaRef = useRef<Record<string, SceneMeta>>({});
  const editorRef = useRef<Editor | null>(null);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVersionTimeRef = useRef<number>(0);
  const prevWordsRef = useRef<number | null>(null);
  const dailyDataRef = useRef<{ total: number; byStory: Record<string, number> }>({
    total: 0,
    byStory: {},
  });
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const controllerRef = useRef<StoryControllerRef>({
    language: "bn",
    dictionary: [],
    dialogueQuoteStyle: "double",
    smartBengaliPunctuation: true,
    autoDashesAndEllipsis: true,
    onSuggestionChange: (next) => setSuggestion(next),
  });

  const [controllerStore] = useState<StoryControllerStore>(() => ({
    get: () => controllerRef.current,
  }));

  useEffect(() => {
    lastVersionTimeRef.current = Date.now();
  }, []);

  useEffect(() => {
    controllerRef.current.language = language;
  }, [language]);

  useEffect(() => {
    controllerRef.current.dictionary = dictionary;
  }, [dictionary]);

  useEffect(() => {
    controllerRef.current.dialogueQuoteStyle = settings.dialogueQuoteStyle ?? "double";
    controllerRef.current.smartBengaliPunctuation = settings.smartBengaliPunctuation;
    controllerRef.current.autoDashesAndEllipsis = settings.autoDashesAndEllipsis;
  }, [settings]);

  useEffect(() => {
    applyDocumentTitleForMode("story", title);
  }, [title]);

  const trackDailyWords = useCallback((doc: ScriptDocument) => {
    const wc = computeStoryStats(doc, settings.readingWpm ?? 180).wordCount;
    if (prevWordsRef.current === null) {
      prevWordsRef.current = wc;
      dailyDataRef.current.byStory[storyId] = wc;
      return;
    }
    const delta = wc - prevWordsRef.current;
    prevWordsRef.current = wc;
    dailyDataRef.current.byStory[storyId] = wc;
    if (delta > 0) {
      dailyDataRef.current.total += delta;
      setWordsWrittenToday(dailyDataRef.current.total);
      void setStorageMeta(todayKey(), dailyDataRef.current);
    }
  }, [settings.readingWpm, storyId]);

  const syncMarkStates = useCallback((ed: Editor) => {
    setIsBoldActive(ed.isActive("bold"));
    setIsItalicActive(ed.isActive("italic"));
  }, []);

  const saveImmediately = useCallback(async () => {
    if (localSaveTimerRef.current) {
      clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    const rec = storyRef.current;
    const ed = editorRef.current;
    if (!rec || !ed) return;
    const doc = extractStoryDocument(ed, chapterMetaRef.current);
    setCurrentDoc(doc);
    const saved = await saveLocalDraft(rec, doc, titleRef.current);
    storyRef.current = saved;
    setLoadedStoryState(saved);
    setSyncStatus(
      typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "saved_local",
    );
  }, []);

  const handleSwitchMode = useCallback(async () => {
    if (switchingMode) return;
    setSwitchingMode(true);
    try {
      await saveImmediately();
      const targetHref = await resolveModeSwitchHref("script", {
        currentMode: "story",
        currentDocId: storyId,
      });
      router.push(targetHref);
    } finally {
      setSwitchingMode(false);
    }
  }, [router, saveImmediately, storyId, switchingMode]);

  const handlePrintPdf = useCallback(async () => {
    await saveImmediately();
    if (typeof window !== "undefined") {
      window.print();
    }
  }, [saveImmediately]);

  useEffect(() => {
    controllerRef.current.onShortcutAction = (action) => {
      if (action === "toggle_lang") {
        setLanguage((prev) => (prev === "bn" ? "en" : "bn"));
      } else if (action === "find") {
        setFindOpen((v) => !v);
      } else if (action === "jump") {
        setChaptersOpen((v) => !v);
      } else if (action === "cards") {
        setCardsOpen((v) => !v);
      } else if (action === "focus") {
        setFocusMode((v) => !v);
      } else if (action === "save") {
        void saveImmediately();
      } else if (action === "print") {
        void handlePrintPdf();
      } else if (action === "switch_mode") {
        void handleSwitchMode();
      }
    };
  }, [handlePrintPdf, handleSwitchMode, saveImmediately]);

  const centerActiveCaret = useCallback(
    (ed: Editor) => {
      if (!typewriterScroll) return;
      try {
        const coords = ed.view.coordsAtPos(ed.state.selection.from);
        const targetY = window.innerHeight * 0.45;
        const delta = coords.top - targetY;
        if (Math.abs(delta) > 24) {
          window.scrollBy({ top: delta, behavior: "auto" });
        }
      } catch {
        // Ignore transient DOM measurement issues
      }
    },
    [typewriterScroll],
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        document: false,
        paragraph: false,
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        codeBlock: false,
        horizontalRule: false,
        bold: false,
        italic: false,
        strike: false,
        code: false,
      }),
      StoryDocumentNode,
      ChapterNode,
      StoryParagraphNode,
      StoryQuoteNode,
      StoryNoteNode,
      SceneBreakNode,
      StoryBoldMark,
      StoryItalicMark,
      RomanOriginMark,
      createStoryKeymapExtension(controllerStore),
    ],
    editorProps: {
      attributes: {
        class: "story-editor-content",
        autocapitalize: "none",
        autocorrect: "off",
        spellcheck: "false",
        "data-testid": "story-editor-input",
      },
    },
    onUpdate({ editor: ed }) {
      setActiveBlockType(getActiveStoryBlockType(ed));
      syncMarkStates(ed);
      centerActiveCaret(ed);

      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = setTimeout(async () => {
        const rec = storyRef.current;
        if (!rec) return;
        const doc = extractStoryDocument(ed, chapterMetaRef.current);
        setCurrentDoc(doc);
        trackDailyWords(doc);
        const saved = await saveLocalDraft(rec, doc, titleRef.current);
        storyRef.current = saved;
        setSyncStatus(
          typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "saved_local",
        );

        if (Date.now() - lastVersionTimeRef.current >= 10 * 60 * 1000) {
          await createVersionSnapshot(saved.id, saved.content, saved.userId);
          lastVersionTimeRef.current = Date.now();
        }
      }, 450);
    },
    onSelectionUpdate({ editor: ed }) {
      setActiveBlockType(getActiveStoryBlockType(ed));
      syncMarkStates(ed);
      centerActiveCaret(ed);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Load initial story, settings, dictionary, and today's word count
  useEffect(() => {
    let active = true;
    (async () => {
      const [loaded, loadedSettings, loadedDict, storedToday] = await Promise.all([
        getScriptLocal(storyId),
        getSettingsLocal(),
        getDictionaryLocal(),
        getStorageMeta<number | { total?: number; byStory?: Record<string, number> }>(todayKey()),
      ]);
      if (!active) return;

      setSettings(loadedSettings);
      setTypewriterScroll(loadedSettings.typewriterScroll);
      setDictionary(loadedDict);
      if (typeof storedToday === "number") {
        dailyDataRef.current = { total: storedToday, byStory: {} };
      } else if (storedToday && typeof storedToday === "object") {
        dailyDataRef.current = {
          total: typeof storedToday.total === "number" ? storedToday.total : 0,
          byStory:
            storedToday.byStory && typeof storedToday.byStory === "object"
              ? { ...storedToday.byStory }
              : {},
        };
      } else {
        dailyDataRef.current = { total: 0, byStory: {} };
      }
      setWordsWrittenToday(dailyDataRef.current.total);

      if (!loaded) {
        setNotFound(true);
        return;
      }

      storyRef.current = loaded;
      setLoadedStoryState(loaded);
      titleRef.current = loaded.title;
      chapterMetaRef.current = loaded.content.chapterMeta ?? {};
      setTitle(loaded.title);
      setCurrentDoc(loaded.content);
      const initialWc = computeStoryStats(
        loaded.content,
        loadedSettings.readingWpm ?? 180,
      ).wordCount;
      prevWordsRef.current =
        typeof dailyDataRef.current.byStory[storyId] === "number"
          ? dailyDataRef.current.byStory[storyId]
          : initialWc;
      setLanguage(loadedSettings.defaultTypingMode ?? "bn");
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "offline"
          : loaded.dirty
            ? "saved_local"
            : "synced",
      );

      void persistLastMode("story", loaded.id);

      if (editor) {
        const json =
          loaded.content.tiptap &&
          typeof loaded.content.tiptap === "object" &&
          (loaded.content.tiptap as { type?: string }).type === "doc"
            ? loaded.content.tiptap
            : storyBlocksToTiptapDoc(loaded.content);
        editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
      }
    })();

    return () => {
      active = false;
    };
  }, [storyId, editor]);

  useEffect(() => {
    if (!exportOpen && !mobileToolsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportOpen && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setExportOpen(false);
      }
      if (mobileToolsOpen && mobileToolsRef.current && !mobileToolsRef.current.contains(target)) {
        setMobileToolsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setExportOpen(false);
        setMobileToolsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [exportOpen, mobileToolsOpen]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;
    const updateOffset = () => {
      const keyboardHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setMobileBottomOffset(keyboardHeight);
    };
    updateOffset();
    vv.addEventListener("resize", updateOffset);
    vv.addEventListener("scroll", updateOffset);
    return () => {
      vv.removeEventListener("resize", updateOffset);
      vv.removeEventListener("scroll", updateOffset);
    };
  }, []);

  useEffect(() => {
    if (focusMode || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (headerRef.current) {
        setHeaderHeight(Math.round(headerRef.current.getBoundingClientRect().height));
      }
      if (toolbarRef.current) {
        setToolbarHeight(Math.round(toolbarRef.current.getBoundingClientRect().height));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (headerRef.current) ro.observe(headerRef.current);
    if (toolbarRef.current) ro.observe(toolbarRef.current);
    return () => ro.disconnect();
  }, [focusMode]);

  // Save on visibility hidden and flush pending debounce timer on unmount
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden" && storyRef.current) {
        void saveImmediately();
      }
    };
    window.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("visibilitychange", onHidden);
      if (localSaveTimerRef.current) {
        clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
        const rec = storyRef.current;
        const ed = editorRef.current;
        if (rec && ed && !ed.isDestroyed) {
          const doc = extractStoryDocument(ed, chapterMetaRef.current);
          void saveLocalDraft(rec, doc, titleRef.current);
        }
      }
    };
  }, [saveImmediately]);

  const handleTitleChange = (next: string) => {
    setTitle(next);
    titleRef.current = next;
    if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
    localSaveTimerRef.current = setTimeout(() => {
      void saveImmediately();
    }, 450);
  };

  const handlePickCandidate = async (bengali: string) => {
    if (!editor || !suggestion.active) return;
    applyCandidateToEditor(editor, suggestion, bengali, true);
    const entry = await incrementDictionaryUsageLocal(suggestion.roman, bengali);
    setDictionary((prev) => {
      const idx = prev.findIndex(
        (d) => d.roman === entry.roman && d.bengali === entry.bengali,
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = entry;
        return copy;
      }
      return [entry, ...prev];
    });
    void syncDictionaryEntryRemote(entry);
  };

  const handleKeepRoman = () => {
    if (!editor || !suggestion.active) return;
    applyCandidateToEditor(editor, suggestion, suggestion.roman, false);
  };

  const handleJumpToChapter = (chapterId: string) => {
    if (!editor) return;
    let foundPos = -1;
    editor.state.doc.forEach((node, pos) => {
      if (foundPos < 0 && node.attrs.id === chapterId) {
        foundPos = pos;
      }
    });
    if (foundPos >= 0) {
      const tr = editor.state.tr.setSelection(
        TextSelection.create(editor.state.doc, foundPos + 1),
      );
      editor.view.dispatch(tr.scrollIntoView());
      editor.commands.focus();
    }
  };

  const handleReorderChapters = async (fromId: string, toId: string) => {
    if (!editor || !storyRef.current) return;
    const latest = extractStoryDocument(editor, chapterMetaRef.current);
    const reordered = reorderStoryChapters(latest.storyBlocks ?? [], fromId, toId);
    const nextDoc: ScriptDocument = {
      ...latest,
      kind: "story",
      storyBlocks: reordered,
    };
    const json = storyBlocksToTiptapDoc(nextDoc);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
    const withTiptap: ScriptDocument = { ...nextDoc, tiptap: editor.getJSON() };
    setCurrentDoc(withTiptap);
    const saved = await saveLocalDraft(storyRef.current, withTiptap, titleRef.current);
    storyRef.current = saved;
  };

  const handleUpdateChapterMeta = async (chapterId: string, meta: SceneMeta) => {
    chapterMetaRef.current = { ...chapterMetaRef.current, [chapterId]: meta };
    await saveImmediately();
  };

  const handleOpenVersions = async () => {
    setVersionsOpen(true);
    const list = await getVersionsForScriptMerged(storyId);
    setVersions(list);
  };

  const handleSaveSnapshot = async () => {
    if (!storyRef.current || !editor) return;
    const doc = extractStoryDocument(editor, chapterMetaRef.current);
    await createVersionSnapshot(storyRef.current.id, doc, storyRef.current.userId);
    lastVersionTimeRef.current = Date.now();
    const list = await getVersionsForScriptMerged(storyId);
    setVersions(list);
  };

  const handleRestoreVersion = async (ver: VersionRecord) => {
    if (!editor || !storyRef.current) return;
    chapterMetaRef.current = ver.content.chapterMeta ?? {};
    const json = storyBlocksToTiptapDoc(ver.content);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
    const withTiptap: ScriptDocument = {
      ...ver.content,
      kind: "story",
      tiptap: editor.getJSON(),
    };
    setCurrentDoc(withTiptap);
    const saved = await saveLocalDraft(storyRef.current, withTiptap, titleRef.current);
    storyRef.current = saved;
    setLoadedStoryState(saved);
    setSyncStatus(
      typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "saved_local",
    );
  };

  const handleRestoreSingleChapter = async (snapshotDoc: ScriptDocument, chapterId: string) => {
    if (!editor || !storyRef.current) return;
    const latest = extractStoryDocument(editor, chapterMetaRef.current);
    const merged = restoreSingleChapter(
      latest.storyBlocks ?? [],
      snapshotDoc.storyBlocks ?? [],
      chapterId,
    );
    if (!merged) return;
    const nextDoc: ScriptDocument = { ...latest, kind: "story", storyBlocks: merged };
    editor.commands.setContent(storyBlocksToTiptapDoc(nextDoc) as Record<string, unknown>, {
      emitUpdate: false,
    });
    const withTiptap: ScriptDocument = { ...nextDoc, tiptap: editor.getJSON() };
    setCurrentDoc(withTiptap);
    const saved = await saveLocalDraft(storyRef.current, withTiptap, titleRef.current);
    storyRef.current = saved;
    handleJumpToChapter(chapterId);
  };

  const handleUpdateGoal = async (nextGoal: number, nextWpm: number) => {
    const next: AppSettings = {
      ...settings,
      dailyWordGoal: nextGoal,
      readingWpm: nextWpm,
      updatedAt: new Date().toISOString(),
    };
    setSettings(next);
    await saveSettingsLocal(next);
  };

  const handleCycleQuoteStyle = async () => {
    const order: DialogueQuoteStyle[] = ["double", "single", "none"];
    const cur = settings.dialogueQuoteStyle ?? "double";
    const nextStyle = order[(order.indexOf(cur) + 1) % order.length];
    const next: AppSettings = {
      ...settings,
      dialogueQuoteStyle: nextStyle,
      updatedAt: new Date().toISOString(),
    };
    setSettings(next);
    await saveSettingsLocal(next);
  };

  const stats = useMemo(
    () => computeStoryStats(currentDoc, settings.readingWpm ?? 180),
    [currentDoc, settings.readingWpm],
  );

  const exportMarkdown = () => {
    const doc = editor ? extractStoryDocument(editor, chapterMetaRef.current) : currentDoc;
    const md = exportStoryToMarkdown(doc, {
      title,
      author: settings.titlePageAuthor || undefined,
      includeFrontmatter: true,
    });
    triggerDownload(formatExportFilename(title, "md"), md, "text/markdown");
    setExportOpen(false);
  };

  const exportTxt = () => {
    const doc = editor ? extractStoryDocument(editor, chapterMetaRef.current) : currentDoc;
    const txt = exportStoryToTxt(doc, {
      title,
      author: settings.titlePageAuthor || undefined,
      includeBrandHeader: settings.showExportHeader,
    });
    triggerDownload(formatExportFilename(title, "txt"), txt, "text/plain");
    setExportOpen(false);
  };

  const quoteLabel =
    settings.dialogueQuoteStyle === "single"
      ? "‘’"
      : settings.dialogueQuoteStyle === "none"
        ? '""'
        : "“”";

  if (notFound) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 gap-4">
        <p className="text-lg font-medium">Story not found on this device.</p>
        <Link
          href="/story"
          className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
        >
          Back to Stories
        </Link>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col bg-[var(--bg-app)]"
      style={{ "--editor-header-h": `${headerHeight}px` } as React.CSSProperties}
    >
      {focusMode && (
        <div className="fixed top-3 right-3 z-40 flex items-center gap-1.5 no-print">
          <button
            type="button"
            onClick={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
            className="min-h-9 px-3 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)]/90 backdrop-blur text-xs font-mono font-bold text-[var(--accent)] shadow"
          >
            {language === "bn" ? "বাং" : "EN"}
          </button>
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="min-h-9 px-3 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)]/90 backdrop-blur text-xs font-mono font-medium inline-flex items-center gap-1.5 shadow hover:border-[var(--accent)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Exit Focus</span>
          </button>
        </div>
      )}

      {!focusMode && (
        <header
          ref={headerRef}
          className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-color)] px-2 sm:px-3 py-2 flex items-center justify-between gap-1.5 sm:gap-2 no-print"
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <Link
              href="/story"
              className="min-h-11 px-1.5 sm:px-2 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] shrink-0"
              aria-label="Back to stories"
            >
              <ArrowLeft className="w-4 h-4" />
              <DrishoMark size={20} interactive />
            </Link>
            <input
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              aria-label="Story title"
              placeholder="Story title"
              className="min-w-0 w-full max-w-[260px] bg-transparent text-base font-semibold outline-none border-b border-transparent focus:border-[var(--accent)] truncate"
            />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ModeSwitch
              mode="story"
              disabled={switchingMode}
              onChange={(next) => {
                if (next === "script") void handleSwitchMode();
              }}
            />

            <span
              data-testid="story-sync-status"
              className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            >
              {SYNC_STATUS_LABELS[syncStatus]}
            </span>

            <button
              type="button"
              onClick={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
              data-testid="story-lang-toggle"
              className="min-h-10 px-2.5 hidden sm:inline-flex items-center justify-center rounded-lg text-xs font-mono font-bold border border-[var(--border-color)] bg-[var(--bg-app)] text-[var(--accent)]"
              title="Toggle Banglish / English (Ctrl+M)"
            >
              {language === "bn" ? "বাং" : "EN"}
            </button>

            <button
              type="button"
              onClick={() => setChaptersOpen(true)}
              className="min-h-10 min-w-10 hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Chapters outline (Ctrl+K)"
              aria-label="Open chapters outline"
            >
              <BookOpen className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setCardsOpen(true)}
              className="min-h-10 min-w-10 hidden md:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Chapter cards (Ctrl+Shift+C)"
              aria-label="Open chapter cards"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="min-h-10 min-w-10 hidden md:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Stats & daily word goal"
              aria-label="Open story stats"
            >
              <BarChart3 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleOpenVersions()}
              className="min-h-10 min-w-10 hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Snapshots"
              aria-label="Open snapshots"
            >
              <HistoryIcon className="w-4 h-4" />
            </button>

            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                aria-expanded={exportOpen}
                className="min-h-10 px-2.5 flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono hover:border-[var(--accent)]"
                aria-label="Export story"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Export</span>
              </button>
              {exportOpen && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl p-1.5 z-50 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      void handlePrintPdf();
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)]"
                  >
                    PDF (Book Layout)
                  </button>
                  <button
                    type="button"
                    onClick={exportMarkdown}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)]"
                  >
                    Markdown (.md)
                  </button>
                  <button
                    type="button"
                    onClick={exportTxt}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)]"
                  >
                    Plain Text (.txt)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      void saveImmediately().then(() => setDocsModalOpen(true));
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--bg-subtle)] border-t border-[var(--border-color)] mt-1 pt-2"
                  >
                    Send to Google Docs
                  </button>
                </div>
              )}
            </div>

            <Link
              href="/settings"
              className="min-h-10 min-w-10 hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </Link>

            <div className="relative lg:hidden" ref={mobileToolsRef}>
              <button
                type="button"
                onClick={() => setMobileToolsOpen((v) => !v)}
                aria-expanded={mobileToolsOpen}
                aria-label="More story tools"
                className="min-h-10 min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {mobileToolsOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl p-1.5 z-50 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setChaptersOpen(true);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    Chapters Outline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setCardsOpen(true);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] md:hidden"
                  >
                    Chapter Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setStatsOpen(true);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] md:hidden"
                  >
                    Stats &amp; Goal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      void handleOpenVersions();
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                  >
                    Snapshots
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setRomanView((v) => !v);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    {romanView ? "Hide Roman View" : "Show Roman View"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setTypewriterScroll((v) => !v);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    {typewriterScroll ? "Disable Typewriter" : "Enable Typewriter"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setFocusMode(true);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    Focus Mode
                  </button>
                  <Link
                    href="/settings"
                    onClick={() => setMobileToolsOpen(false)}
                    className="block w-full text-left px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] border-t border-[var(--border-color)] mt-1 pt-2 sm:hidden"
                  >
                    Settings
                  </Link>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Story Formatting Toolbar */}
      {!focusMode && (
        <div
          ref={toolbarRef}
          style={{ top: `${headerHeight}px` }}
          className="sticky z-20 bg-[var(--bg-app)]/95 backdrop-blur border-b border-[var(--border-color)] px-2 sm:px-4 py-1.5 flex items-center justify-between gap-2 overflow-x-auto no-print"
        >
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor && setActiveStoryBlockType(editor, "chapter")}
              title="Chapter heading (Ctrl+Alt+1)"
              className={`min-h-9 px-2.5 rounded-lg text-xs font-mono inline-flex items-center gap-1 ${
                activeBlockType === "chapter"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                  : "hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]"
              }`}
            >
              <Heading1 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chapter</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor && setActiveStoryBlockType(editor, "sceneBreak")}
              title="Scene break (Ctrl+Alt+2)"
              className="min-h-9 px-2.5 rounded-lg text-xs font-mono inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)]"
            >
              <Minus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Break</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor && setActiveStoryBlockType(editor, "blockquote")}
              title="Quote (Ctrl+Alt+3)"
              className={`min-h-9 px-2.5 rounded-lg text-xs font-mono inline-flex items-center gap-1 ${
                activeBlockType === "blockquote"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)] font-semibold"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <Quote className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Quote</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!editor) return;
                toggleStoryMark(editor, "bold");
                syncMarkStates(editor);
              }}
              aria-pressed={isBoldActive}
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              className={`min-h-9 min-w-9 flex items-center justify-center rounded-lg ${
                isBoldActive
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!editor) return;
                toggleStoryMark(editor, "italic");
                syncMarkStates(editor);
              }}
              aria-pressed={isItalicActive}
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              className={`min-h-9 min-w-9 flex items-center justify-center rounded-lg ${
                isItalicActive
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor && setActiveStoryBlockType(editor, "note")}
              title="Private note (Ctrl+Alt+4)"
              className={`min-h-9 px-2.5 rounded-lg text-xs font-mono inline-flex items-center gap-1 ${
                activeBlockType === "note"
                  ? "bg-[var(--note-soft)] text-[var(--story-note)] font-semibold"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Note</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 text-xs font-mono text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => void handleCycleQuoteStyle()}
              title="Dialogue quote style"
              className="min-h-9 px-2 rounded-lg border border-[var(--border-color)] hover:border-[var(--accent)]"
            >
              {quoteLabel}
            </button>
            <button
              type="button"
              onClick={() => setRomanView((v) => !v)}
              aria-pressed={romanView}
              title="Toggle Roman view"
              className={`min-h-9 px-2 rounded-lg border hidden sm:inline-flex items-center gap-1 ${
                romanView
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-color)]"
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFindOpen((v) => !v)}
              title="Find & Replace (Ctrl+F)"
              aria-label="Find and replace"
              className="min-h-9 min-w-9 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTypewriterScroll((v) => !v)}
              title="Typewriter scroll"
              aria-label="Toggle typewriter scroll"
              className={`min-h-9 min-w-9 hidden sm:flex items-center justify-center rounded-lg ${
                typewriterScroll
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFocusMode(true)}
              title="Focus mode (Ctrl+Shift+F)"
              aria-label="Enter focus mode"
              className="min-h-9 min-w-9 hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="px-2 py-1 rounded-lg hover:bg-[var(--bg-subtle)] whitespace-nowrap"
              data-testid="story-word-count"
            >
              {stats.wordCount} w · {stats.readingTimeMinutes}m
            </button>
          </div>
        </div>
      )}

      <FindReplaceBar editor={editor} open={findOpen} onClose={() => setFindOpen(false)} />

      {/* Suggestion strip */}
      <div
        className="hidden sm:block sticky z-10 px-4 pt-2 no-print"
        style={{ top: `${headerHeight + toolbarHeight}px` }}
      >
        <div className="story-editor-column">
          <SuggestionStrip
            suggestion={suggestion}
            autocompleteItems={[]}
            fontFamily="var(--font-story)"
            onPickCandidate={(bn) => void handlePickCandidate(bn)}
            onPickOriginalRoman={handleKeepRoman}
            onPickAutocomplete={() => {}}
          />
        </div>
      </div>

      {/* Main single reading column */}
      <main
        id="main-content"
        className={`flex-1 px-4 sm:px-8 pt-6 pb-28 sm:pb-24 no-print ${
          focusMode ? "story-focus-mode" : ""
        } ${romanView ? "sp-show-roman-view" : ""}`}
      >
        <div
          className="story-editor-column"
          style={{ fontSize: `${settings.storyFontSize ?? 19}px` }}
        >
          <EditorContent editor={editor} />
        </div>
      </main>

      {/* Bottom status strip on desktop */}
      {!focusMode && (
        <footer className="hidden sm:flex fixed bottom-0 inset-x-0 z-20 bg-[var(--bg-surface)]/92 backdrop-blur border-t border-[var(--border-color)] px-4 py-1.5 items-center justify-between text-[11px] font-mono text-[var(--text-secondary)] no-print">
          <StorageStatusBadge compact />
          <span>
            {stats.chapterCount} ch · {stats.wordCount} words · {stats.readingTimeMinutes} min read
          </span>
        </footer>
      )}

      {/* Mobile suggestion & language bar (no ModeSwitch in keyboard toolbar per spec) */}
      {!focusMode && (
        <div
          className="sm:hidden fixed inset-x-0 z-30 bg-[var(--bg-surface)] border-t border-[var(--border-color)] px-2 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] space-y-1 no-print"
          style={{ bottom: `${mobileBottomOffset}px` }}
        >
          <SuggestionStrip
            suggestion={suggestion}
            autocompleteItems={[]}
            fontFamily="var(--font-story)"
            onPickCandidate={(bn) => void handlePickCandidate(bn)}
            onPickOriginalRoman={handleKeepRoman}
            onPickAutocomplete={() => {}}
          />
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
              className="min-h-10 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono font-bold text-[var(--accent)]"
            >
              {language === "bn" ? "বাং" : "EN"}
            </button>
            <button
              type="button"
              onClick={() => setChaptersOpen(true)}
              className="min-h-10 px-3 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-mono"
            >
              Chapters
            </button>
            <button
              type="button"
              onClick={() => setCardsOpen(true)}
              className="min-h-10 px-3 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-mono"
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="min-h-10 px-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-xs font-mono text-[var(--text-secondary)]"
            >
              {stats.wordCount}w
            </button>
          </div>
        </div>
      )}

      {/* Print-only Book Layout */}
      <div className="hidden print-only">
        <StoryPrintView
          title={title}
          author={settings.titlePageAuthor || undefined}
          document={currentDoc}
          paperSize={settings.paperSize}
          showTitlePage={settings.showTitlePage}
          showBrandHeader={settings.showExportHeader}
        />
      </div>

      <ChapterNavigator
        open={chaptersOpen}
        document={currentDoc}
        onClose={() => setChaptersOpen(false)}
        onJumpToChapter={handleJumpToChapter}
      />

      <ChapterCardsPanel
        open={cardsOpen}
        document={currentDoc}
        onClose={() => setCardsOpen(false)}
        onReorderChapters={handleReorderChapters}
        onUpdateChapterMeta={handleUpdateChapterMeta}
        onJumpToChapter={handleJumpToChapter}
      />

      <StoryStatsModal
        open={statsOpen}
        document={currentDoc}
        readingWpm={settings.readingWpm ?? 180}
        dailyWordGoal={settings.dailyWordGoal ?? 500}
        wordsWrittenToday={wordsWrittenToday}
        onUpdateGoal={handleUpdateGoal}
        onClose={() => setStatsOpen(false)}
      />

      <StoryVersionsDialog
        open={versionsOpen}
        versions={versions}
        currentDoc={currentDoc}
        onClose={() => setVersionsOpen(false)}
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreVersion={handleRestoreVersion}
        onRestoreSingleChapter={handleRestoreSingleChapter}
      />

      <SendToDocsModal
        open={docsModalOpen}
        script={loadedStoryState}
        settings={settings}
        onClose={() => setDocsModalOpen(false)}
        onSent={async () => {
          const refreshed = await getScriptLocal(storyId);
          if (refreshed) {
            storyRef.current = refreshed;
            setLoadedStoryState(refreshed);
          }
        }}
      />
    </div>
  );
}
