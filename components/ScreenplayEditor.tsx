"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import {
  ArrowLeft,
  BookOpen,
  Download,
  HelpCircle,
  History,
  List,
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
  exportToFountain,
  exportToMarkdown,
  exportToTxt,
  formatExportFilename,
  triggerDownload,
} from "@/lib/export";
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
  type ScriptDocument,
  type ScriptRecord,
  type SyncStatus,
  type TypingLanguage,
  type VersionRecord,
} from "@/lib/types";
import { DrishoMark } from "./DrishoLogo";
import { FindReplaceBar } from "./FindReplaceBar";
import { MobileToolbar } from "./MobileToolbar";
import { PrintView } from "./PrintView";
import { QuickGuideModal } from "./QuickGuideModal";
import { SceneNavigator } from "./SceneNavigator";
import { SuggestionStrip } from "./SuggestionStrip";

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
  const [notFound, setNotFound] = useState(false);
  const [title, setTitle] = useState("Untitled");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [dictionary, setDictionary] = useState<DictionaryEntry[]>([]);
  const [activeElement, setActiveElement] = useState<ElementType>("scene");
  const [activeBlockText, setActiveBlockText] = useState("");
  const [language, setLanguage] = useState<TypingLanguage>("en");
  const [suggestion, setSuggestion] = useState<SuggestionState>(EMPTY_SUGGESTION);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("saved_local");
  const [conflictCopyId, setConflictCopyId] = useState<string | null>(null);
  const [currentDoc, setCurrentDoc] = useState<ScriptDocument>(() => createEmptyDocument());
  const [hasSelection, setHasSelection] = useState(false);

  const [sceneNavOpen, setSceneNavOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [versions, setVersions] = useState<VersionRecord[]>([]);

  const scriptRef = useRef<ScriptRecord | null>(null);
  const titleRef = useRef<string>("Untitled");
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVersionTimeRef = useRef<number>(0);

  const controllerRef = useRef<TranslitControllerRef>({
    language: "en",
    dictionary: [],
    onSuggestionChange: setSuggestion,
    onLanguageAutoSwitch: setLanguage,
    defaultLanguageByElement: DEFAULT_SETTINGS.defaultLanguageByElement,
  });

  const [controllerStore] = useState<TranslitControllerStore>(() => ({
    get: () => controllerRef.current,
  }));

  useEffect(() => {
    lastVersionTimeRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (!versionsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setVersionsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [versionsOpen]);

  useEffect(() => {
    controllerRef.current.language = language;
  }, [language]);

  useEffect(() => {
    controllerRef.current.dictionary = dictionary;
  }, [dictionary]);

  useEffect(() => {
    controllerRef.current.defaultLanguageByElement = settings.defaultLanguageByElement;
  }, [settings]);

  const handlePrintPdf = useCallback(() => {
    const prevTitle = document.title;
    document.title = formatExportFilename(titleRef.current, "pdf").replace(/\.pdf$/, "");
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  }, []);

  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const performSaveAndSync = useCallback(async (createSnapshot = false) => {
    const rec = scriptRef.current;
    const ed = editorRef.current;
    if (!rec || !ed) return;
    const doc = extractScriptBlocks(ed);
    setCurrentDoc(doc);

    const updated = await saveLocalDraft(rec, doc, titleRef.current);
    scriptRef.current = updated;

    if (createSnapshot) {
      await createVersionSnapshot(updated.id, updated.content, updated.userId);
      lastVersionTimeRef.current = Date.now();
    }

    setSyncStatus(navigator.onLine ? "syncing" : "offline");
    const res = await syncScriptWithServer(updated);
    setSyncStatus(res.status);
    if (res.script) {
      scriptRef.current = res.script;
    }
    if (res.conflictCopy) {
      setConflictCopyId(res.conflictCopy.id);
    }
  }, []);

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
      }
    };
  }, [handlePrintPdf, performSaveAndSync]);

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

      if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
      if (localSaveTimerRef.current) clearTimeout(localSaveTimerRef.current);
      if (remoteSyncTimerRef.current) clearTimeout(remoteSyncTimerRef.current);

      statsTimerRef.current = setTimeout(() => {
        setCurrentDoc(extractScriptBlocks(ed));
      }, 250);

      // Save to IndexedDB ~500ms after typing stops (Spec 7)
      localSaveTimerRef.current = setTimeout(async () => {
        const rec = scriptRef.current;
        if (!rec) return;
        const doc = extractScriptBlocks(ed);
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

      // Sync to Supabase ~3s after typing stops (Spec 7)
      remoteSyncTimerRef.current = setTimeout(async () => {
        const rec = scriptRef.current;
        if (!rec) return;
        const doc = extractScriptBlocks(ed);
        const saved = await saveLocalDraft(rec, doc, titleRef.current);
        scriptRef.current = saved;
        const res = await syncScriptWithServer(saved);
        setSyncStatus(res.status);
        if (res.script) {
          scriptRef.current = res.script;
        }
        if (res.conflictCopy) {
          setConflictCopyId(res.conflictCopy.id);
        }
      }, 3000);
    },
    onSelectionUpdate({ editor: ed }) {
      const nextEl = getActiveBlockElementType(ed);
      setActiveElement(nextEl);
      setActiveBlockText(ed.state.selection.$from.parent.textContent.trim());
      setHasSelection(!ed.state.selection.empty);
    },
  });

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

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
      setDictionary(loadedDict);

      if (!loadedScript) {
        setNotFound(true);
        return;
      }

      scriptRef.current = loadedScript;
      titleRef.current = loadedScript.title;
      setTitle(loadedScript.title);
      setCurrentDoc(loadedScript.content);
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

  // Sync when tab is hidden & on online/offline transitions (Spec 7)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden" && scriptRef.current?.dirty) {
        performSaveAndSync(false);
      }
    };
    const handleOffline = () => setSyncStatus("offline");
    const handleOnline = () => {
      if (scriptRef.current?.dirty) {
        performSaveAndSync(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [performSaveAndSync]);

  const handleTitleChange = async (newTitle: string) => {
    setTitle(newTitle);
    titleRef.current = newTitle;
    if (!scriptRef.current) return;
    const doc = editor ? extractScriptBlocks(editor) : currentDoc;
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

  const handleJumpToScene = (blockId: string) => {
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
  };

  const openVersionsModal = async () => {
    const list = await getVersionsForScriptMerged(scriptId);
    setVersions(list);
    setVersionsOpen(true);
  };

  const restoreVersion = async (ver: VersionRecord) => {
    if (!editor || !scriptRef.current) return;
    const json = blocksToTiptapDoc(ver.content);
    editor.commands.setContent(json as Record<string, unknown>, { emitUpdate: true });
    setCurrentDoc(ver.content);
    const updatedScript: ScriptRecord = {
      ...scriptRef.current,
      content: ver.content,
      updatedAt: new Date().toISOString(),
      dirty: true,
    };
    await saveScriptLocal(updatedScript);
    scriptRef.current = updatedScript;
    setVersionsOpen(false);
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
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-color)] px-3 py-2 flex items-center justify-between gap-2 no-print">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Link
            href="/"
            className="min-h-[44px] px-2 flex items-center justify-center gap-1.5 rounded-lg hover:bg-[var(--bg-subtle)] shrink-0"
            aria-label="Back to scripts"
          >
            <ArrowLeft className="w-4 h-4" />
            <DrishoMark size={20} interactive />
          </Link>
          <input
            type="text"
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            aria-label="Script title"
            className="font-semibold text-base bg-transparent outline-none truncate min-w-0 flex-1 px-1.5 py-1 rounded hover:bg-[var(--bg-subtle)] focus:bg-[var(--bg-app)]"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="sync-status"
            className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono font-medium ${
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
            className="hidden md:inline-flex min-h-[38px] px-3 items-center justify-center rounded-lg text-xs font-mono font-bold border border-[var(--border-color)] bg-[var(--bg-app)] text-[var(--accent)]"
            title="Toggle Banglish / English (Ctrl+M)"
          >
            {language === "bn" ? "বাং" : "EN"}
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
              <span className="hidden sm:inline">Convert selection</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSceneNavOpen(true)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Scene Navigator (Ctrl+K)"
            aria-label="Scene Navigator"
          >
            <List className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setFindOpen((v) => !v)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Find and Replace (Ctrl+F)"
            aria-label="Find and Replace"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={openVersionsModal}
            className="min-h-[44px] min-w-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Version History"
            aria-label="Version History"
          >
            <History className="w-4 h-4" />
          </button>

          {/* Export dropdown */}
          <div className="relative">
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
                className="absolute right-0 mt-1.5 w-48 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] shadow-xl py-1.5 z-50"
              >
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
                <Link
                  href={`/script/${scriptId}/print`}
                  onClick={() => setExportOpen(false)}
                  className="block w-full text-left px-4 py-2.5 text-sm hover:bg-[var(--bg-subtle)]"
                >
                  Open Print Preview
                </Link>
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

          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="min-h-[44px] min-w-[44px] hidden sm:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Banglish & Shortcut Guide"
            aria-label="Banglish and shortcut guide"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <Link
            href="/dictionary"
            className="min-h-[44px] min-w-[44px] hidden md:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Dictionary"
            aria-label="Dictionary"
          >
            <BookOpen className="w-4 h-4" />
          </Link>

          <Link
            href="/settings"
            className="min-h-[44px] min-w-[44px] hidden md:flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>
      </header>

      {/* Conflict Alert Banner */}
      {conflictCopyId && (
        <div className="bg-[var(--danger-soft)] border-b border-[var(--danger)]/35 text-[var(--danger)] px-4 py-2 text-xs font-mono flex items-center justify-between gap-2 no-print">
          <span>
            Sync conflict detected! Your local edits were preserved as a conflict copy so nothing was lost.
          </span>
          <Link href={`/script/${conflictCopyId}`} className="font-semibold underline shrink-0">
            Open Conflict Copy
          </Link>
        </div>
      )}

      {/* Desktop Element Toolbar + Suggestion Strip */}
      <div className="hidden md:block sticky top-[61px] z-20 bg-[var(--bg-surface)] border-b border-[var(--border-color)] no-print">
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
          <div className="text-xs font-mono text-[var(--text-secondary)] shrink-0 flex items-center gap-3">
            <span>{stats.sceneCount} scenes</span>
            <span>{stats.wordCount} words</span>
            <span>~{stats.estimatedPages}p</span>
          </div>
        </div>
        <div className="max-w-4xl mx-auto">
          <SuggestionStrip
            suggestion={suggestion}
            autocompleteItems={autocompleteItems}
            onPickCandidate={handlePickCandidate}
            onPickOriginalRoman={handlePickOriginalRoman}
            onPickAutocomplete={handlePickAutocomplete}
          />
        </div>
      </div>

      {/* Find & Replace */}
      <div className="px-3 pt-2 no-print">
        <FindReplaceBar editor={editor} open={findOpen} onClose={() => setFindOpen(false)} />
      </div>

      {/* Main Page Canvas */}
      <main id="main-content" className="flex-1 py-4 md:py-8 px-2 sm:px-4 pb-36 md:pb-16 no-print">
        <div
          className={`mx-auto max-w-[8.5in] bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-sm px-4 py-6 sm:px-10 md:px-14 md:py-12 ${
            settings.showSceneNumbers ? "sp-show-scene-numbers" : ""
          }`}
          style={{ fontSize: `${settings.fontSize}pt` }}
        >
          <div className="text-[11px] font-mono text-[var(--text-secondary)] mb-3 flex items-center justify-between md:hidden">
            <span>{stats.sceneCount} scenes · {stats.wordCount} words · ~{stats.estimatedPages}p</span>
            <span>{SYNC_STATUS_LABELS[syncStatus]}</span>
          </div>

          <EditorContent editor={editor} />
        </div>
      </main>

      {/* Mobile Floating Toolbar + Suggestion Strip */}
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

      {/* Scene Navigator (Bottom sheet on mobile, modal on desktop) */}
      <SceneNavigator
        open={sceneNavOpen}
        blocks={currentDoc.blocks}
        showSceneNumbers={settings.showSceneNumbers}
        onClose={() => setSceneNavOpen(false)}
        onSelectScene={handleJumpToScene}
      />

      {/* Version History Modal */}
      {versionsOpen && (
        <div
          className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-4 no-print"
          onClick={() => setVersionsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="versions-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-xl max-h-[70vh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between">
              <h2 id="versions-modal-title" className="font-mono font-semibold text-sm">
                Versions ({versions.length} / 50)
              </h2>
              <button
                type="button"
                onClick={() => performSaveAndSync(true).then(openVersionsModal)}
                className="text-xs font-mono font-semibold px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]"
              >
                Save Snapshot Now
              </button>
            </div>
            <div className="overflow-y-auto divide-y divide-[var(--border-color)]">
              {versions.length === 0 ? (
                <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  No snapshots yet. Press Ctrl+S to save a version.
                </p>
              ) : (
                versions.map((v) => (
                  <div
                    key={v.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {new Date(v.createdAt).toLocaleString()}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {v.content.blocks.length} blocks
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => restoreVersion(v)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)]"
                    >
                      Restore
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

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
