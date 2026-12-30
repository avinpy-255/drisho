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
  BookOpen,
  Bot,
  Download,
  Eye,
  HelpCircle,
  History,
  LayoutGrid,
  List,
  Maximize2,
  Minimize2,
  MoreVertical,
  Search,
  Settings,
  Sparkles,
} from "lucide-react";
import {
  DocumentNode,
  EMPTY_SUGGESTION,
  RomanOriginMark,
  ScreenplayBlockNode,
  applyCandidateToEditor,
  convertSelectedTextInEditor,
  createScreenplayKeymapExtension,
  extractScriptBlocks,
  getActiveBlockElementType,
  setActiveBlockElementType,
  type SuggestionState,
  type TranslitControllerRef,
  type TranslitControllerStore,
} from "@/lib/editor/extensions";
import {
  CHARACTER_EXTENSIONS,
  blocksToTiptapDoc,
  collectScriptEntities,
  computeScriptStats,
  createEmptyDocument,
} from "@/lib/editor/helpers";
import {
  reorderSceneInDocument,
  restoreSingleSceneFromSnapshot,
} from "@/lib/editor/scenes";
import {
  exportToFountain,
  exportToMarkdown,
  exportToTxt,
  formatExportFilename,
  triggerDownload,
} from "@/lib/export";
import {
  flushGoogleDocsQueue,
  syncAllWithDriveWithRetry,
} from "@/lib/google";
import {
  createVersionSnapshot,
  getDictionaryLocal,
  getScriptLocal,
  getSettingsLocal,
  getVersionsForScriptMerged,
  incrementDictionaryUsageLocal,
  saveLocalDraft,
  saveScriptLocal,
  syncDictionaryEntryRemote,
  syncScriptWithServer,
} from "@/lib/sync";
import {
  DEFAULT_SETTINGS,
  ELEMENT_META,
  ELEMENT_ORDER,
  type AppSettings,
  type DictionaryEntry,
  type ElementType,
  type SceneMeta,
  type ScriptDocument,
  type ScriptRecord,
  type SyncStatus,
  type SyncTarget,
  type TypingLanguage,
  type VersionRecord,
} from "@/lib/types";
import { AiAssistantModal } from "./AiAssistantModal";
import { CorkboardPanel } from "./CorkboardPanel";
import { DrishoMark } from "./DrishoLogo";
import { FindReplaceBar } from "./FindReplaceBar";
import { MobileToolbar } from "./MobileToolbar";
import { ModeSwitch } from "./ModeSwitch";
import { PrintView } from "./PrintView";
import { applyDocumentTitleForMode, persistLastMode, resolveModeSwitchHref } from "@/lib/mode";
import { QuickGuideModal } from "./QuickGuideModal";
import { SceneNavigator } from "./SceneNavigator";
import { ScriptStatsModal } from "./ScriptStatsModal";
import { SendToDocsModal } from "./SendToDocsModal";
import { StorageStatusBadge } from "./StorageStatusBadge";
import { SuggestionStrip } from "./SuggestionStrip";
import { VersionsDialog } from "./VersionsDialog";

const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  saved_local: "Saved on device",
  synced: "Synced",
  offline: "Offline",
  conflict: "Conflict",
  syncing: "Syncing...",
};

interface ScreenplayEditorProps {
  scriptId: string;
}

export function ScreenplayEditor({ scriptId }: ScreenplayEditorProps) {
  const router = useRouter();
  const [notFound, setNotFound] = useState(false);
  const [title, setTitle] = useState("Untitled");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>([]);
  const [activeElement, setActiveElement] = useState<ElementType>("scene");
  const [activeBlockText, setActiveBlockText] = useState("");
  const [language, setLanguage] = useState<TypingLanguage>("en");
  const [suggestion, setSuggestion] = useState<SuggestionState>(EMPTY_SUGGESTION);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saved_local");
  const [syncTarget, setSyncTarget] = useState<SyncTarget | undefined>(undefined);
  const [conflictCopyId, setConflictCopyId] = useState<string | null>(null);
  const [sidecarStale, setSidecarStale] = useState(false);
  const [loadedScriptState, setLoadedScriptState] = useState<ScriptRecord | null>(null);
  const [currentDoc, setCurrentDoc] = useState<ScriptDocument>(() => createEmptyDocument());
  const [hasSelection, setHasSelection] = useState(false);

  // Writing flow & Workspace panels (Milestones 4 & 5)
  const [focusMode, setFocusMode] = useState(false);
  const [typewriterScroll, setTypewriterScroll] = useState(false);
  const [romanView, setRomanView] = useState(false);
  const [sceneNavOpen, setSceneNavOpen] = useState(false);
  const [corkboardOpen, setCorkboardOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [sendDocsOpen, setSendDocsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiSelectedText, setAiSelectedText] = useState("");
  const [aiActiveSceneId, setAiActiveSceneId] = useState<string | undefined>(undefined);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(61);
  const [versions, setVersions] = useState<VersionRecord[]>([]);

  const headerRef = useRef<HTMLElement | null>(null);

  const scriptRef = useRef<ScriptRecord | null>(null);
  const titleRef = useRef<string>("Untitled");
  const sceneMetaRef = useRef<Record<string, SceneMeta>>({});
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const typewriterScrollRef = useRef(false);
  const reducedMotionRef = useRef(false);
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVersionTimeRef = useRef<number>(0);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);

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
    if (focusMode || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      if (headerRef.current) {
        setHeaderHeight(Math.round(headerRef.current.getBoundingClientRect().height));
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (headerRef.current) ro.observe(headerRef.current);
    return () => ro.disconnect();
  }, [focusMode]);

  const controllerRef = useRef<TranslitControllerRef>({
    language: "en",
    dictionary: [],
    onSuggestionChange: setSuggestion,
    onLanguageAutoSwitch: setLanguage,
    defaultLanguageByElement: DEFAULT_SETTINGS.defaultLanguageByElement,
    smartBengaliPunctuation: true,
    autoDashesAndEllipsis: true,
  });

  const [controllerStore] = useState<TranslitControllerStore>(() => ({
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
    settingsRef.current = settings;
    controllerRef.current.defaultLanguageByElement = settings.defaultLanguageByElement;
    controllerRef.current.smartBengaliPunctuation = settings.smartBengaliPunctuation;
    controllerRef.current.autoDashesAndEllipsis = settings.autoDashesAndEllipsis;
    reducedMotionRef.current = settings.reducedMotion;
  }, [settings]);

  useEffect(() => {
    typewriterScrollRef.current = typewriterScroll;
  }, [typewriterScroll]);

  const toggleFocusMode = useCallback((next?: boolean) => {
    setFocusMode((prev) => (typeof next === "boolean" ? next : !prev));
  }, []);

  // Escape exits Focus mode when no overlay dialog or find bar is open
  useEffect(() => {
    if (!focusMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !sceneNavOpen &&
        !corkboardOpen &&
        !statsOpen &&
        !versionsOpen &&
        !guideOpen &&
        !findOpen
      ) {
        toggleFocusMode(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusMode, sceneNavOpen, corkboardOpen, statsOpen, versionsOpen, guideOpen, findOpen, toggleFocusMode]);

  const centerActiveCaret = useCallback((ed: Editor) => {
    if (!typewriterScrollRef.current || typeof window === "undefined") return;
    requestAnimationFrame(() => {
      try {
        const coords = ed.view.coordsAtPos(ed.state.selection.from);
        const targetY = window.innerHeight * 0.45;
        const delta = coords.top - targetY;
        if (Math.abs(delta) > 28) {
          window.scrollBy({
            top: delta,
            behavior: reducedMotionRef.current ? "auto" : "smooth",
          });
        }
      } catch {
        // Ignore coordinate lookup errors during teardown/unmount
      }
    });
  }, []);

  const handlePrintPdf = useCallback(() => {
    const prevTitle = document.title;
    document.title = formatExportFilename(titleRef.current, "pdf").replace(/\.pdf$/, "");
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  }, []);

  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const runCloudSync = useCallback(async (saved: ScriptRecord) => {
    const target = saved.syncTarget ?? settingsRef.current.defaultSyncTarget ?? "none";

    if (target === "drive") {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncStatus("offline");
        return;
      }
      setSyncStatus("syncing");
      const driveRes = await syncAllWithDriveWithRetry({
        maxRetries: 1,
        baseDelayMs: 400,
        scriptIdToQueueOnFail: saved.id,
      });
      setSyncStatus(
        driveRes.state === "synced"
          ? "synced"
          : driveRes.state === "waiting"
            ? "offline"
            : "conflict",
      );
      const mineConflict = driveRes.conflicts.find((c) => c.conflictOf === saved.id);
      if (mineConflict) {
        setConflictCopyId(mineConflict.id);
      }
      const refreshed = await getScriptLocal(saved.id);
      if (refreshed) {
        scriptRef.current = refreshed;
      }
      return;
    }

    if (target === "none") {
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "saved_local",
      );
      return;
    }

    setSyncStatus(
      typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "syncing",
    );
    const res = await syncScriptWithServer(saved);
    setSyncStatus(res.status);
    if (res.script) {
      scriptRef.current = res.script;
    }
    if (res.conflictCopy) {
      setConflictCopyId(res.conflictCopy.id);
    }
  }, []);

  const handleChangeSyncTarget = useCallback(
    async (nextTarget: SyncTarget) => {
      if (!scriptRef.current) return;
      const updated: ScriptRecord = {
        ...scriptRef.current,
        syncTarget: nextTarget,
        updatedAt: new Date().toISOString(),
        dirty: true,
      };
      scriptRef.current = updated;
      setSyncTarget(nextTarget);
      await saveScriptLocal(updated);
      await runCloudSync(updated);
    },
    [runCloudSync],
  );

  const performSaveAndSync = useCallback(
    async (createSnapshot = false) => {
      const rec = scriptRef.current;
      const ed = editorRef.current;
      if (!rec || !ed) return;
      const doc = extractScriptBlocks(ed, sceneMetaRef.current);
      setCurrentDoc(doc);

      const updated = await saveLocalDraft(rec, doc, titleRef.current);
      scriptRef.current = updated;

      if (createSnapshot) {
        await createVersionSnapshot(updated.id, updated.content, updated.userId);
        lastVersionTimeRef.current = Date.now();
      }

      await runCloudSync(updated);
    },
    [runCloudSync],
  );

  const handleSwitchToStoryMode = useCallback(async () => {
    await performSaveAndSync(false);
    const targetHref = await resolveModeSwitchHref("story", {
      currentMode: "script",
      currentDocId: scriptId,
    });
    router.push(targetHref);
  }, [performSaveAndSync, router, scriptId]);

  useEffect(() => {
    applyDocumentTitleForMode("script", title);
  }, [title]);

  useEffect(() => {
    controllerRef.current.onShortcutAction = (action) => {
      if (action === "toggle_lang") {
        setLanguage((prev) => (prev === "bn" ? "en" : "bn"));
      } else if (action === "find") {
        setFindOpen((v) => !v);
      } else if (action === "jump") {
        setSceneNavOpen((v) => !v);
      } else if (action === "print") {
        handlePrintPdf();
      } else if (action === "save") {
        performSaveAndSync(true);
      } else if (action === "focus") {
        toggleFocusMode();
      } else if (action === "corkboard") {
        setCorkboardOpen((v) => !v);
      } else if (action === "switch_mode") {
        void handleSwitchToStoryMode();
      }
    };
  }, [handlePrintPdf, handleSwitchToStoryMode, performSaveAndSync, toggleFocusMode]);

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
      DocumentNode,
      ScreenplayBlockNode,
      RomanOriginMark,
      createScreenplayKeymapExtension(controllerStore),
    ],
    editorProps: {
      attributes: {
        class: "sp-editor-content",
        autocapitalize: "none",
        autocorrect: "off",
        spellcheck: "false",
        "data-testid": "screenplay-editor-input",
      },
    },
    onUpdate({ editor: ed }) {
      // Lightweight O(1) state update per keystroke so 120-page scripts stay smooth
      setActiveElement(getActiveBlockElementType(ed));
      setActiveBlockText(ed.state.selection.$from.parent.textContent.trim());
      centerActiveCaret(ed);

      if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
      if (remoteSyncTimerRef.current) clearTimeout(remoteSyncTimerRef.current);

      statsTimerRef.current = setTimeout(() => {
        setCurrentDoc(extractScriptBlocks(ed, sceneMetaRef.current));
      }, 250);

      // Save to IndexedDB ~500ms after typing stops (Spec 7)
      localSaveTimerRef.current = setTimeout(async () => {
        const rec = scriptRef.current;
        if (!rec) return;
        const doc = extractScriptBlocks(ed, sceneMetaRef.current);
        setCurrentDoc(doc);
        const saved = await saveLocalDraft(rec, doc, titleRef.current);
        scriptRef.current = saved;
        setSyncStatus((prev) => (prev === "conflict" ? "conflict" : "saved_local"));

        // Create a version every 10 minutes of active editing (Spec 7)
        if (Date.now() - lastVersionTimeRef.current >= 10 * 60 * 1000) {
          await createVersionSnapshot(saved.id, saved.content, saved.userId);
          lastVersionTimeRef.current = Date.now();
        }
      }, 500);

      // Sync to configured cloud target ~3s after typing stops
      remoteSyncTimerRef.current = setTimeout(async () => {
        const rec = scriptRef.current;
        if (!rec) return;
        const doc = extractScriptBlocks(ed, sceneMetaRef.current);
        const saved = await saveLocalDraft(rec, doc, titleRef.current);
        scriptRef.current = saved;
        await runCloudSync(saved);
      }, 3000);
    },
    onSelectionUpdate({ editor: ed }) {
      const nextEl = getActiveBlockElementType(ed);
      setActiveElement(nextEl);
      setActiveBlockText(ed.state.selection.$from.parent.textContent.trim());
      setHasSelection(!ed.state.selection.empty);
      centerActiveCaret(ed);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const prevFocusModeRef = useRef(false);
  useEffect(() => {
    if (prevFocusModeRef.current !== focusMode) {
      prevFocusModeRef.current = focusMode;
      editor?.commands.focus();
    }
  }, [focusMode, editor]);

  // Load initial script, settings, and dictionary from IndexedDB
  useEffect(() => {
    let active = true;
    async function load() {
      const [loadedScript, loadedSettings, loadedDict] = await Promise.all([
        getScriptLocal(scriptId),
        getSettingsLocal(),
        getDictionaryLocal(),
      ]);

      if (!active) return;
      setSettings(loadedSettings);
      setTypewriterScroll(loadedSettings.typewriterScroll);
      setDictionary(loadedDict);

      if (!loadedScript) {
        setNotFound(true);
        return;
      }

      scriptRef.current = loadedScript;
      setLoadedScriptState(loadedScript);
      titleRef.current = loadedScript.title;
      sceneMetaRef.current = loadedScript.content.sceneMeta ?? {};
      setTitle(loadedScript.title);
      setCurrentDoc(loadedScript.content);
      setSyncTarget(loadedScript.syncTarget);
      setSidecarStale(Boolean(loadedScript.sidecarStale));
      void persistLastMode("script", loadedScript.id);
      setSyncStatus(
        typeof navigator !== "undefined" && !navigator.onLine
          ? "offline"
          : loadedScript.dirty
            ? "saved_local"
            : "synced",
      );

      if (editor) {
        const json =
          loadedScript.content.tiptap ?? blocksToTiptapDoc(loadedScript.content);
        editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
        const firstType = loadedScript.content.blocks[0]?.type ?? "scene";
        setActiveElement(firstType);
        setLanguage(loadedSettings.defaultLanguageByElement[firstType]);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [scriptId, editor]);

  // Sync when tab is hidden, window regains focus, & on online/offline transitions
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden" && scriptRef.current?.dirty) {
        performSaveAndSync(false);
      }
    };
    const handleFocus = () => {
      const target =
        scriptRef.current?.syncTarget ?? settingsRef.current.defaultSyncTarget ?? "none";
      if (target === "drive" && navigator.onLine && scriptRef.current) {
        void runCloudSync(scriptRef.current);
      }
    };
    const handleOffline = () => setSyncStatus("offline");
    const handleOnline = () => {
      void flushGoogleDocsQueue().catch(() => {});
      if (scriptRef.current) {
        void runCloudSync(scriptRef.current);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      if (statsTimerRef.current) {
        clearTimeout(statsTimerRef.current);
        statsTimerRef.current = null;
      }
      if (remoteSyncTimerRef.current) {
        clearTimeout(remoteSyncTimerRef.current);
        remoteSyncTimerRef.current = null;
      }
      if (localSaveTimerRef.current) {
        clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
        const rec = scriptRef.current;
        const ed = editorRef.current;
        if (rec && ed && !ed.isDestroyed) {
          const doc = extractScriptBlocks(ed, sceneMetaRef.current);
          void saveLocalDraft(rec, doc, titleRef.current);
        }
      }
    };
  }, [performSaveAndSync, runCloudSync]);

  const handleTitleChange = async (newTitle: string) => {
    setTitle(newTitle);
    titleRef.current = newTitle;
    if (!scriptRef.current) return;
    const doc = editor ? extractScriptBlocks(editor, sceneMetaRef.current) : currentDoc;
    const saved = await saveLocalDraft(scriptRef.current, doc, newTitle);
    scriptRef.current = saved;
  };

  const handlePickCandidate = useCallback(
    async (bengali: string) => {
      if (!editor || !suggestion.active) return;
      applyCandidateToEditor(editor, suggestion, bengali, true);

      // Spec 5.1 #4: Picking a different candidate saves it to the dictionary
      const updatedEntry = await incrementDictionaryUsageLocal(suggestion.roman, bengali);
      setDictionary(await getDictionaryLocal());
      syncDictionaryEntryRemote(updatedEntry).catch(() => {});
    },
    [editor, suggestion],
  );

  const handlePickOriginalRoman = useCallback(() => {
    if (!editor || !suggestion.active) return;
    applyCandidateToEditor(editor, suggestion, suggestion.roman, false);
  }, [editor, suggestion]);

  // Script-aware autocomplete for character names, locations, times of day, and (CONT'D)/(V.O.)/(O.S.)
  const entities = useMemo(() => collectScriptEntities(currentDoc.blocks), [currentDoc.blocks]);
  const stats = useMemo(() => computeScriptStats(currentDoc), [currentDoc]);

  const autocompleteItems = useMemo(() => {
    if (activeElement === "character") {
      if (!activeBlockText) {
        return entities.characters.slice(0, 5);
      }
      const matchingChars = entities.characters
        .filter(
          (c) => c !== activeBlockText && c.toLowerCase().startsWith(activeBlockText.toLowerCase()),
        )
        .slice(0, 3);
      const extensions = !/\((CONT'D|V\.O\.|O\.S\.)\)$/i.test(activeBlockText)
        ? [...CHARACTER_EXTENSIONS]
        : [];
      return [...matchingChars, ...extensions];
    }

    if (activeElement === "scene") {
      if (activeBlockText.includes(" - ")) {
        return entities.timesOfDay.slice(0, 5);
      }
      if (/^(INT\.|EXT\.)/i.test(activeBlockText)) {
        return entities.locations.slice(0, 4);
      }
      if (!activeBlockText) {
        return ["INT. ", "EXT. "];
      }
    }

    return [];
  }, [activeElement, activeBlockText, entities]);

  const handlePickAutocomplete = useCallback(
    (value: string) => {
      if (!editor) return;
      const { $from } = editor.state.selection;
      const blockStart = $from.start();
      const blockEnd = $from.end();
      const curText = $from.parent.textContent;

      let nextText = value;
      if (
        activeElement === "character" &&
        CHARACTER_EXTENSIONS.includes(value as (typeof CHARACTER_EXTENSIONS)[number])
      ) {
        nextText = `${curText.trim()} ${value}`;
      } else if (activeElement === "scene" && curText.includes(" - ")) {
        const prefix = curText.slice(0, curText.lastIndexOf(" - ") + 3);
        nextText = `${prefix}${value}`;
      } else if (
        activeElement === "scene" &&
        /^(INT\.|EXT\.)\s*/i.test(curText) &&
        !value.startsWith("INT.") &&
        !value.startsWith("EXT.")
      ) {
        const prefixMatch = curText.match(/^(INT\.|EXT\.)\s*/i);
        nextText = `${prefixMatch?.[0] ?? "INT. "}${value} - `;
      }

      const normalized = nextText.normalize("NFC");
      const tr = editor.state.tr.replaceWith(
        blockStart,
        blockEnd,
        editor.state.schema.text(normalized),
      );
      tr.setSelection(TextSelection.create(tr.doc, blockStart + normalized.length));
      editor.view.dispatch(tr);
      editor.view.focus();
    },
    [editor, activeElement],
  );

  const handleJumpToScene = useCallback(
    (blockId: string) => {
      if (!editor) return;
      let targetPos = -1;
      editor.state.doc.forEach((node, offset) => {
        if (node.attrs.id === blockId && targetPos < 0) {
          targetPos = offset + 1;
        }
      });
      if (targetPos >= 0) {
        const tr = editor.state.tr.setSelection(TextSelection.create(editor.state.doc, targetPos));
        editor.view.dispatch(tr.scrollIntoView());
        editor.view.focus();
      }
    },
    [editor],
  );

  const handleReorderScenes = useCallback(
    async (fromSceneId: string, toSceneId: string) => {
      if (!editor || !scriptRef.current) return;
      const latestDoc = extractScriptBlocks(editor, sceneMetaRef.current);
      const reordered = reorderSceneInDocument(latestDoc, fromSceneId, toSceneId);
      if (reordered === latestDoc) return;

      const json = reordered.tiptap ?? blocksToTiptapDoc(reordered);
      editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
      setCurrentDoc(reordered);

      const saved = await saveLocalDraft(scriptRef.current, reordered, titleRef.current);
      scriptRef.current = saved;
      setSyncStatus((prev) => (prev === "conflict" ? "conflict" : "saved_local"));
      syncScriptWithServer(saved).then((res) => {
        setSyncStatus(res.status);
        if (res.script) scriptRef.current = res.script;
      });
    },
    [editor],
  );

  const handleUpdateSceneMeta = useCallback(
    async (sceneId: string, meta: SceneMeta) => {
      if (!scriptRef.current) return;
      sceneMetaRef.current = {
        ...sceneMetaRef.current,
        [sceneId]: meta,
      };
      const baseDoc = editor
        ? extractScriptBlocks(editor, sceneMetaRef.current)
        : { ...currentDoc, sceneMeta: sceneMetaRef.current };
      const updatedDoc: ScriptDocument = {
        ...baseDoc,
        sceneMeta: sceneMetaRef.current,
      };
      setCurrentDoc(updatedDoc);
      const saved = await saveLocalDraft(scriptRef.current, updatedDoc, titleRef.current);
      scriptRef.current = saved;
      setSyncStatus((prev) => (prev === "conflict" ? "conflict" : "saved_local"));
    },
    [editor, currentDoc],
  );

  const openVersionsModal = async () => {
    const list = await getVersionsForScriptMerged(scriptId);
    setVersions(list);
    setVersionsOpen(true);
  };

  const openAiModal = () => {
    if (editor) {
      const { from, to, empty } = editor.state.selection;
      setAiSelectedText(empty ? "" : editor.state.doc.textBetween(from, to, "\n"));
      let currentScene: string | undefined;
      editor.state.doc.forEach((node, pos) => {
        if (pos <= from && node.attrs.elementType === "scene" && typeof node.attrs.id === "string") {
          currentScene = node.attrs.id;
        }
      });
      setAiActiveSceneId(currentScene);
    }
    setAiOpen(true);
  };

  const handleApplyAiDocument = async (candidateDoc: ScriptDocument) => {
    if (!editor || !scriptRef.current) return;
    // Snapshot before applying AI diff (v3 Section 7.1)
    const preApplyDoc = extractScriptBlocks(editor, sceneMetaRef.current);
    await createVersionSnapshot(scriptRef.current.id, preApplyDoc, scriptRef.current.userId);

    sceneMetaRef.current = candidateDoc.sceneMeta ?? sceneMetaRef.current;
    const json = blocksToTiptapDoc(candidateDoc);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
    const withTiptap = extractScriptBlocks(editor, sceneMetaRef.current);
    setCurrentDoc(withTiptap);
    const saved = await saveLocalDraft(scriptRef.current, withTiptap, titleRef.current);
    scriptRef.current = saved;
    await runCloudSync(saved);
  };

  const handleApplyAiVariant = async (variantText: string) => {
    if (!editor || !scriptRef.current) return;
    const preApplyDoc = extractScriptBlocks(editor, sceneMetaRef.current);
    await createVersionSnapshot(scriptRef.current.id, preApplyDoc, scriptRef.current.userId);

    const { $from } = editor.state.selection;
    const blockStart = $from.start();
    const blockEnd = $from.end();
    const normalized = variantText.normalize("NFC");
    const tr = editor.state.tr.replaceWith(
      blockStart,
      blockEnd,
      editor.state.schema.text(normalized),
    );
    tr.setSelection(TextSelection.create(tr.doc, blockStart + normalized.length));
    editor.view.dispatch(tr);

    const updatedDoc = extractScriptBlocks(editor, sceneMetaRef.current);
    setCurrentDoc(updatedDoc);
    const saved = await saveLocalDraft(scriptRef.current, updatedDoc, titleRef.current);
    scriptRef.current = saved;
    await runCloudSync(saved);
  };

  const restoreVersion = async (ver: VersionRecord) => {
    if (!editor || !scriptRef.current) return;
    sceneMetaRef.current = ver.content.sceneMeta ?? {};
    const json = blocksToTiptapDoc(ver.content);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: true });
    setCurrentDoc(ver.content);
    const saved = await saveLocalDraft(scriptRef.current, ver.content, titleRef.current);
    scriptRef.current = saved;
    setSyncStatus((prev) => (prev === "conflict" ? "conflict" : "saved_local"));
    void runCloudSync(saved);
    setVersionsOpen(false);
  };

  const handleRestoreSingleScene = async (snapshotDoc: ScriptDocument, sceneId: string) => {
    if (!editor || !scriptRef.current) return;
    const latestDoc = extractScriptBlocks(editor, sceneMetaRef.current);
    const restored = restoreSingleSceneFromSnapshot(latestDoc, snapshotDoc, sceneId);
    if (!restored) return;

    sceneMetaRef.current = restored.document.sceneMeta ?? {};
    const json = blocksToTiptapDoc(restored.document);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: false });
    const withTiptap: ScriptDocument = {
      ...restored.document,
      tiptap: editor.getJSON(),
    };
    setCurrentDoc(withTiptap);

    const saved = await saveLocalDraft(scriptRef.current, withTiptap, titleRef.current);
    scriptRef.current = saved;
    setVersionsOpen(false);
    handleJumpToScene(sceneId);
  };

  if (notFound) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 gap-4">
        <p className="text-lg font-medium">Script not found on this device.</p>
        <Link
          href="/"
          className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
        >
          Back to Scripts
        </Link>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ "--editor-header-h": `${headerHeight}px` } as React.CSSProperties}
    >
      {/* Quiet floating Focus Mode exit & language pill */}
      {focusMode && (
        <div className="fixed top-3 right-3 z-40 flex items-center gap-1.5 no-print">
          <button
            type="button"
            onClick={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
            className="min-h-[38px] px-3 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)]/90 backdrop-blur text-xs font-mono font-bold text-[var(--accent)] shadow"
            title="Toggle Banglish / English (Ctrl+M)"
          >
            {language === "bn" ? "বাং" : "EN"}
          </button>
          <button
            type="button"
            onClick={() => toggleFocusMode(false)}
            data-testid="exit-focus-btn"
            className="min-h-[38px] px-3 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)]/90 backdrop-blur text-xs font-mono font-medium inline-flex items-center gap-1.5 shadow hover:border-[var(--accent)]"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Exit Focus</span>
          </button>
        </div>
      )}

      {/* Top Bar (hidden in Focus mode) */}
      {!focusMode && (
        <header
          ref={headerRef}
          className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-color)] px-2 sm:px-3 py-2 flex items-center justify-between gap-1.5 sm:gap-2 no-print"
        >
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
            <Link
              href="/"
              className="min-h-[44px] px-1.5 sm:px-2 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] shrink-0"
              aria-label="Back to scripts"
            >
              <ArrowLeft className="w-4 h-4" />
              <DrishoMark size={20} interactive />
            </Link>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                aria-label="Script title"
                className="w-full min-w-[64px] font-semibold text-base bg-transparent outline-none truncate px-1 sm:px-1.5 py-0.5 rounded hover:bg-[var(--bg-subtle)] focus:bg-[var(--bg-app)]"
              />
              <div className="hidden lg:block px-1.5">
                <StorageStatusBadge
                  syncStatus={syncStatus}
                  syncTarget={syncTarget}
                  compact
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <select
              aria-label="Script cloud sync target"
              data-testid="script-sync-target-select"
              value={syncTarget ?? settings.defaultSyncTarget ?? "none"}
              onChange={(e) => handleChangeSyncTarget(e.target.value as SyncTarget)}
              className="hidden xl:inline-block min-h-[34px] px-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-[11px] font-mono text-[var(--text-secondary)]"
              title="One cloud sync target per script"
            >
              <option value="none">Local only</option>
              <option value="drive">Drive</option>
              <option value="supabase">Supabase</option>
            </select>
            <ModeSwitch
              mode="script"
              onChange={(next) => {
                if (next === "story") void handleSwitchToStoryMode();
              }}
            />
            <span
              data-testid="sync-status"
              className={`hidden lg:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono font-medium ${
                syncStatus === "conflict"
                  ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                  : syncStatus === "offline"
                    ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
              }`}
            >
              {SYNC_STATUS_LABELS[syncStatus]}
            </span>

            <button
              type="button"
              onClick={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
              data-testid="lang-toggle"
              className="hidden lg:inline-flex min-h-[38px] px-2.5 items-center justify-center rounded-lg text-xs font-mono font-bold border border-[var(--border-color)] bg-[var(--bg-app)] text-[var(--accent)]"
              title="Toggle Banglish / English (Ctrl+M)"
            >
              {language === "bn" ? "বাং" : "EN"}
            </button>

            <button
              type="button"
              onClick={() => {
                setRomanView((v) => !v);
                requestAnimationFrame(() => editor?.commands.focus());
              }}
              data-testid="roman-view-toggle"
              aria-pressed={romanView}
              className={`hidden lg:inline-flex min-h-[38px] px-2.5 items-center gap-1 rounded-lg text-xs font-mono border ${
                romanView
                  ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--accent)] font-semibold"
                  : "border-[var(--border-color)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
              title="Toggle inline Roman Banglish annotations"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Rom</span>
            </button>

            {hasSelection && editor && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => convertSelectedTextInEditor(editor, dictionary)}
                className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-lg text-xs font-medium bg-[var(--accent-soft)] text-[var(--accent)]"
                title="Convert selected Banglish text to Bengali"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Convert</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCorkboardOpen(true)}
              data-testid="corkboard-button"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Scene Corkboard (Ctrl+Shift+C)"
              aria-label="Scene Corkboard"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSceneNavOpen(true)}
              className="min-h-[44px] min-w-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Scene Navigator (Ctrl+K)"
              aria-label="Scene Navigator"
            >
              <List className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setFindOpen((v) => !v)}
              className="min-h-[44px] min-w-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Find and Replace (Ctrl+F)"
              aria-label="Find and Replace"
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              data-testid="stats-button"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Script Statistics"
              aria-label="Script Statistics"
            >
              <BarChart3 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={openVersionsModal}
              data-testid="versions-button"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Versions & Diff"
              aria-label="Version History and Compare"
            >
              <History className="w-4 h-4" />
            </button>

            {settings.ai?.enabled && (
              <button
                type="button"
                onClick={openAiModal}
                data-testid="ai-assistant-btn"
                className="min-h-[44px] min-w-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--accent)]"
                title="AI Assistant (BYOK)"
                aria-label="Open AI Assistant"
              >
                <Bot className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setTypewriterScroll((v) => !v);
                requestAnimationFrame(() => editor?.commands.focus());
              }}
              data-testid="typewriter-toggle"
              aria-pressed={typewriterScroll}
              className={`min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg ${
                typewriterScroll
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "hover:bg-[var(--bg-subtle)]"
              }`}
              title="Typewriter scroll (keep active line centered)"
              aria-label="Toggle Typewriter scroll"
            >
              <AlignCenter className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => toggleFocusMode(true)}
              data-testid="focus-mode-button"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Focus mode (Ctrl+Shift+F)"
              aria-label="Enter Focus mode"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            {/* Export dropdown */}
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setExportOpen((v) => !v)}
                data-testid="export-menu-button"
                className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Export</span>
              </button>

              {exportOpen && (
                <div
                  data-testid="export-menu"
                  className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl py-1.5 z-50"
                >
                  <button
                    type="button"
                    data-testid="export-send-to-docs"
                    onClick={() => {
                      setExportOpen(false);
                      setSendDocsOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-[var(--accent)] hover:bg-[var(--bg-subtle)]"
                  >
                    Send to Google Docs…
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      handlePrintPdf();
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    Save as PDF (Print)
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setExportOpen(false);
                      await performSaveAndSync(false);
                      router.push(`/script/${scriptId}/print`);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    Open Print Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      const content = exportToTxt(currentDoc, {
                        showSceneNumbers: settings.showSceneNumbers,
                        includeBrandHeader: settings.showExportHeader,
                        title,
                      });
                      triggerDownload(
                        formatExportFilename(title, "txt"),
                        content,
                        "text/plain",
                      );
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    Export TXT (.txt)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      const content = exportToMarkdown(currentDoc, {
                        showSceneNumbers: settings.showSceneNumbers,
                        includeBrandHeader: settings.showExportHeader,
                        title,
                      });
                      triggerDownload(
                        formatExportFilename(title, "md"),
                        content,
                        "text/markdown",
                      );
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    Export Markdown (.md)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportOpen(false);
                      const content = exportToFountain(currentDoc, {
                        title,
                        author: settings.titlePageAuthor,
                      });
                      triggerDownload(
                        formatExportFilename(title, "fountain"),
                        content,
                        "text/plain",
                      );
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                  >
                    Export Fountain (.fountain)
                  </button>
                </div>
              )}
            </div>

            {/* Mobile & tablet overflow tools menu */}
            <div className="relative lg:hidden" ref={mobileToolsRef}>
              <button
                type="button"
                onClick={() => setMobileToolsOpen((v) => !v)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                aria-label="More editor tools"
              >
                <MoreVertical className="w-4 h-4" />
              </button>
              {mobileToolsOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl py-1.5 z-50 text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setSceneNavOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    Scene Navigator
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setFindOpen((v) => !v);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)] sm:hidden"
                  >
                    Find &amp; Replace
                  </button>
                  {settings.ai?.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileToolsOpen(false);
                        openAiModal();
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)] text-[var(--accent)] sm:hidden"
                    >
                      AI Assistant
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setCorkboardOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Scene Corkboard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setStatsOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Script Statistics
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      openVersionsModal();
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Versions &amp; Compare
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setRomanView((v) => !v);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    {romanView ? "Hide Roman Tags" : "Show Roman Tags"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setTypewriterScroll((v) => !v);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    {typewriterScroll ? "Disable Typewriter" : "Enable Typewriter"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      toggleFocusMode(true);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Focus Mode
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileToolsOpen(false);
                      setGuideOpen(true);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Banglish Guide
                  </button>
                  <Link
                    href="/dictionary"
                    onClick={() => setMobileToolsOpen(false)}
                    className="block px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Dictionary
                  </Link>
                  <Link
                    href="/settings"
                    onClick={() => setMobileToolsOpen(false)}
                    className="block px-4 py-2.5 hover:bg-[var(--bg-subtle)]"
                  >
                    Settings
                  </Link>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Banglish & Shortcut Guide"
              aria-label="Banglish and shortcut guide"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <Link
              href="/dictionary"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Dictionary"
              aria-label="Dictionary"
            >
              <BookOpen className="w-4 h-4" />
            </Link>

            <Link
              href="/settings"
              className="min-h-[44px] min-w-[44px] hidden lg:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </Link>
          </div>
        </header>
      )}

      {/* Conflict Alert Banner */}
      {conflictCopyId && !focusMode && (
        <div className="bg-[var(--danger-soft)] border-b border-[var(--danger)]/35 text-[var(--danger)] px-4 py-2 text-xs font-mono flex items-center justify-between gap-2 no-print">
          <span>
            Sync conflict detected! Your local edits were preserved as a conflict copy so nothing was lost.
          </span>
          <Link href={`/script/${conflictCopyId}`} className="font-semibold underline shrink-0">
            Open Conflict Copy
          </Link>
        </div>
      )}

      {/* Stale sidecar banner after external .fountain edit */}
      {sidecarStale && !focusMode && (
        <div
          data-testid="sidecar-stale-banner"
          className="bg-[var(--warning-soft)] border-b border-[var(--warning)]/35 text-[var(--warning)] px-4 py-2 text-xs font-mono flex items-center justify-between gap-2 no-print"
        >
          <span>
            Opened from updated .fountain file: metadata for lines edited outside DRISHO may be out of date.
          </span>
          <button
            type="button"
            onClick={() => setSidecarStale(false)}
            className="font-semibold underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Element Toolbar + Suggestion Strip */}
      {!focusMode && (
        <div
          style={{ top: `${headerHeight}px` }}
          className="hidden md:block sticky z-20 bg-[var(--bg-surface)] border-b border-[var(--border-color)] no-print"
        >
          <div className="max-w-4xl mx-auto px-4 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {ELEMENT_ORDER.map((type) => {
                const meta = ELEMENT_META[type];
                const isActive = activeElement === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (!editor) return;
                      setActiveBlockElementType(editor, type, controllerStore.get());
                      setActiveElement(type);
                      editor.commands.focus();
                    }}
                    title={`${meta.label} (Ctrl+Alt+${meta.shortcutNumber})`}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-medium transition shrink-0 ${
                      isActive
                        ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                        : "hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--accent)] shrink-0 flex items-center gap-3"
              title="Open detailed script statistics"
            >
              <span>{stats.sceneCount} scenes</span>
              <span>{stats.wordCount} words</span>
              <span>~{stats.estimatedPages}p</span>
            </button>
          </div>
          <div className="hidden lg:block max-w-4xl mx-auto">
            <SuggestionStrip
              suggestion={suggestion}
              autocompleteItems={autocompleteItems}
              onPickCandidate={handlePickCandidate}
              onPickOriginalRoman={handlePickOriginalRoman}
              onPickAutocomplete={handlePickAutocomplete}
            />
          </div>
        </div>
      )}

      {/* Find & Replace */}
      <div className="px-3 pt-2 no-print">
        <FindReplaceBar editor={editor} open={findOpen} onClose={() => setFindOpen(false)} />
      </div>

      {/* Main Page Canvas */}
      <main
        id="main-content"
        className={`flex-1 py-4 md:py-8 px-2 sm:px-4 no-print ${
          typewriterScroll ? "pb-[45vh]" : "pb-36 lg:pb-16"
        }`}
      >
        <div
          data-testid="editor-page-canvas"
          className={`mx-auto max-w-[8.5in] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-sm px-4 py-6 sm:px-10 md:px-14 md:py-12 ${
            settings.showSceneNumbers ? "sp-show-scene-numbers" : ""
          } ${focusMode ? "sp-focus-mode" : ""} ${romanView ? "sp-show-roman-view" : ""}`}
          style={{ fontSize: `${settings.fontSize}pt` }}
        >
          {!focusMode && (
            <div className="text-[11px] font-mono text-[var(--text-secondary)] mb-3 flex items-center justify-between md:hidden">
              <button type="button" onClick={() => setStatsOpen(true)} className="hover:underline">
                {stats.sceneCount} scenes · {stats.wordCount} words · ~{stats.estimatedPages}p
              </button>
              <span>{SYNC_STATUS_LABELS[syncStatus]}</span>
            </div>
          )}

          <EditorContent editor={editor} />
        </div>
      </main>

      {/* Mobile Floating Toolbar + Suggestion Strip */}
      {!focusMode && (
        <MobileToolbar
          activeElement={activeElement}
          language={language}
          canUndo={Boolean(editor?.can().undo())}
          suggestion={suggestion}
          autocompleteItems={autocompleteItems}
          onSelectElement={(el) => {
            if (!editor) return;
            setActiveBlockElementType(editor, el, controllerStore.get());
            setActiveElement(el);
            editor.commands.focus();
          }}
          onToggleLanguage={() => setLanguage((l) => (l === "bn" ? "en" : "bn"))}
          onUndo={() => editor?.commands.undo()}
          onPickCandidate={handlePickCandidate}
          onPickOriginalRoman={handlePickOriginalRoman}
          onPickAutocomplete={handlePickAutocomplete}
        />
      )}

      {/* Scene Navigator */}
      <SceneNavigator
        open={sceneNavOpen}
        blocks={currentDoc.blocks}
        sceneMeta={currentDoc.sceneMeta}
        showSceneNumbers={settings.showSceneNumbers}
        onClose={() => setSceneNavOpen(false)}
        onSelectScene={handleJumpToScene}
      />

      {/* Scene Corkboard (Cards, Reorder, Status/Tags, Per-Scene Notes) */}
      <CorkboardPanel
        open={corkboardOpen}
        document={currentDoc}
        showSceneNumbers={settings.showSceneNumbers}
        onClose={() => setCorkboardOpen(false)}
        onReorderScenes={handleReorderScenes}
        onUpdateSceneMeta={handleUpdateSceneMeta}
        onJumpToScene={handleJumpToScene}
      />

      {/* Script Statistics */}
      <ScriptStatsModal
        open={statsOpen}
        document={currentDoc}
        onClose={() => setStatsOpen(false)}
        onJumpToScene={handleJumpToScene}
      />

      {/* Versions, Side-by-Side Compare & Single-Scene Restore */}
      <VersionsDialog
        open={versionsOpen}
        versions={versions}
        currentDoc={currentDoc}
        onClose={() => setVersionsOpen(false)}
        onSaveSnapshot={() => performSaveAndSync(true).then(openVersionsModal)}
        onRestoreVersion={restoreVersion}
        onRestoreSingleScene={handleRestoreSingleScene}
      />

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      <AiAssistantModal
        open={aiOpen}
        settings={settings}
        currentDoc={currentDoc}
        selectedText={aiSelectedText}
        activeSceneId={aiActiveSceneId}
        onClose={() => setAiOpen(false)}
        onSaveBanglishWord={async (roman, bengali) => {
          const updated = await incrementDictionaryUsageLocal(roman, bengali);
          setDictionary(await getDictionaryLocal());
          syncDictionaryEntryRemote(updated).catch(() => {});
        }}
        onSaveSceneSummary={async (sceneId, summary) => {
          const existing = sceneMetaRef.current[sceneId] ?? {
            status: "draft" as const,
            color: "none" as const,
          };
          await handleUpdateSceneMeta(sceneId, { ...existing, summary });
        }}
        onApplyVariantToActiveBlock={handleApplyAiVariant}
        onApplyCandidateDocument={handleApplyAiDocument}
      />

      <SendToDocsModal
        open={sendDocsOpen}
        script={
          loadedScriptState
            ? { ...loadedScriptState, title, content: currentDoc }
            : null
        }
        settings={settings}
        onClose={() => setSendDocsOpen(false)}
        onSent={() => {
          getScriptLocal(scriptId).then((refreshed) => {
            if (refreshed) {
              scriptRef.current = refreshed;
              setLoadedScriptState(refreshed);
            }
          });
        }}
      />

      {/* Hidden Print View for Ctrl+P / Save as PDF */}
      <PrintView
        title={title}
        author={settings.titlePageAuthor}
        document={currentDoc}
        paperSize={settings.paperSize}
        fontSize={settings.fontSize}
        showSceneNumbers={settings.showSceneNumbers}
        showTitlePage={settings.showTitlePage}
        showBrandHeader={settings.showExportHeader}
      />
    </div>
  );
}
