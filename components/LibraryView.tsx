"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Copy,
  FilePlus2,
  FileUp,
  HelpCircle,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import { DrishoBrandLockup, DrishoMark } from "@/components/DrishoLogo";
import { InstallAppButton, InstallPwaBanner } from "@/components/InstallAppButton";
import { ModeSwitch } from "@/components/ModeSwitch";
import { QuickGuideModal } from "@/components/QuickGuideModal";
import { StorageStatusBadge } from "@/components/StorageStatusBadge";
import { createEmptyDocument } from "@/lib/editor/helpers";
import { createSampleScriptDocument } from "@/lib/editor/sample";
import { parseFountain, parseStoryMarkdown } from "@/lib/export";
import { applyDocumentTitleForMode, persistLastMode, resolveModeSwitchHref } from "@/lib/mode";
import { getValidGoogleToken, trashDriveFile } from "@/lib/google";
import { deleteScriptFromFolder, loadScriptsFromFolder } from "@/lib/storage";
import { computeStoryStats, createEmptyStoryDocument } from "@/lib/story/helpers";
import {
  deleteScriptPermanentlyLocal,
  deleteScriptRemote,
  generateUuid,
  getAllScriptsLocal,
  getSettingsLocal,
  saveScriptLocal,
} from "@/lib/sync";
import {
  appModeToKind,
  getDocumentKind,
  type AppMode,
  type ScriptRecord,
} from "@/lib/types";

type SortKey = "updated" | "title" | "created";

interface LibraryViewProps {
  mode: AppMode;
}

export function LibraryView({ mode }: LibraryViewProps) {
  const router = useRouter();
  const isStory = mode === "story";
  const targetKind = appModeToKind(mode);

  const [items, setItems] = useState<ScriptRecord[]>([]);
  const [trashItems, setTrashItems] = useState<ScriptRecord[]>([]);
  const [showTrash, setShowTrash] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("updated");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = useCallback(async () => {
    const all = await getAllScriptsLocal(true);
    const matching = all.filter((r) => getDocumentKind(r) === targetKind);
    setItems(matching.filter((r) => !r.deletedAt));
    setTrashItems(matching.filter((r) => Boolean(r.deletedAt)));
  }, [targetKind]);

  useEffect(() => {
    applyDocumentTitleForMode(mode);
    void persistLastMode(mode);
    (async () => {
      await loadScriptsFromFolder().catch(() => {});
      await refresh();
    })();
  }, [mode, refresh]);

  const handleModeChange = async (nextMode: AppMode) => {
    if (nextMode === mode) return;
    const href = await resolveModeSwitchHref(nextMode, { preferLibrary: true });
    router.push(href);
  };

  const handleCreateNew = async () => {
    const settings = await getSettingsLocal();
    const now = new Date().toISOString();
    const record: ScriptRecord = {
      id: generateUuid(),
      userId: "local",
      title: isStory ? "Untitled Story" : "Untitled",
      kind: targetKind,
      content: isStory ? createEmptyStoryDocument() : createEmptyDocument(),
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
      syncTarget: settings.defaultSyncTarget ?? "none",
    };
    await saveScriptLocal(record);
    router.push(isStory ? `/story/${record.id}` : `/script/${record.id}`);
  };

  const handleOpenSample = async () => {
    const settings = await getSettingsLocal();
    const now = new Date().toISOString();
    const record: ScriptRecord = isStory
      ? {
          id: generateUuid(),
          userId: "local",
          title: "বৃষ্টির বিকেল (Sample)",
          kind: "story",
          content: {
            schema: 1,
            kind: "story",
            blocks: [],
            storyBlocks: [
              { id: "c1", type: "chapter", text: "প্রথম অধ্যায়: স্টেশনের চা" },
              {
                id: "p1",
                type: "paragraph",
                text: "বিকেল গড়াতেই আকাশ কালো হয়ে এলো। স্টেশনের এক কোণে টিনের ছাদের নিচে চায়ের কেটলি থেকে ধোঁয়া উঠছে।",
              },
              {
                id: "q1",
                type: "blockquote",
                text: "“যারা বৃষ্টিতে ফেরে, তারা কেবল ছাতা নয়, পুরনো স্মৃতিও সঙ্গে আনে।”",
              },
              { id: "b1", type: "sceneBreak", text: "" },
              {
                id: "p2",
                type: "paragraph",
                text: "অরুণ পকেট থেকে একটি পুরনো চিঠি বের করলো।",
              },
              {
                id: "n1",
                type: "note",
                text: "পরবর্তী খসড়ায় চিঠির তারিখ যোগ করতে হবে।",
              },
            ],
          },
          revision: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          dirty: true,
          syncTarget: settings.defaultSyncTarget ?? "none",
        }
      : {
          id: generateUuid(),
          userId: "local",
          title: "চা-দোকানের সন্ধ্যা (Sample)",
          kind: "screenplay",
          content: createSampleScriptDocument(),
          revision: 1,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          dirty: true,
          syncTarget: settings.defaultSyncTarget ?? "none",
        };
    await saveScriptLocal(record);
    router.push(isStory ? `/story/${record.id}` : `/script/${record.id}`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    const now = new Date().toISOString();
    const settings = await getSettingsLocal();

    if (isStory || /\.md$/i.test(file.name)) {
      const parsed = parseStoryMarkdown(text);
      const record: ScriptRecord = {
        id: generateUuid(),
        userId: "local",
        title: parsed.title || file.name.replace(/\.(md|markdown|txt)$/i, "") || "Imported Story",
        kind: "story",
        content: parsed.document,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        dirty: true,
        syncTarget: settings.defaultSyncTarget ?? "none",
      };
      await saveScriptLocal(record);
      router.push(`/story/${record.id}`);
      return;
    }

    const parsed = parseFountain(text);
    const record: ScriptRecord = {
      id: generateUuid(),
      userId: "local",
      title: parsed.title || file.name.replace(/\.(fountain|txt)$/i, "") || "Imported Script",
      kind: "screenplay",
      content: parsed.document,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
      syncTarget: settings.defaultSyncTarget ?? "none",
    };
    await saveScriptLocal(record);
    router.push(`/script/${record.id}`);
  };

  const handleDuplicate = async (item: ScriptRecord) => {
    const now = new Date().toISOString();
    await saveScriptLocal({
      ...item,
      id: generateUuid(),
      title: `${item.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      dirty: true,
    });
    await refresh();
  };

  const handleRenameSubmit = async (item: ScriptRecord) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === item.title) return;
    await saveScriptLocal({
      ...item,
      title: trimmed.normalize("NFC"),
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
    await refresh();
  };

  const handleSoftDelete = async (item: ScriptRecord) => {
    await saveScriptLocal({
      ...item,
      deletedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
    await refresh();
  };

  const handleRestore = async (item: ScriptRecord) => {
    await saveScriptLocal({
      ...item,
      deletedAt: null,
      updatedAt: new Date().toISOString(),
      dirty: true,
    });
    await refresh();
  };

  const handlePermanentDelete = async (item: ScriptRecord) => {
    const label = isStory ? "story" : "script";
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Permanently delete "${item.title}"? This ${label} and its snapshots cannot be recovered.`)
    ) {
      return;
    }

    await deleteScriptPermanentlyLocal(item.id);
    await deleteScriptFromFolder(item);

    // Best-effort remote deletion propagation
    await deleteScriptRemote(item.id).catch(() => {});
    if (item.driveMeta?.fountainFileId || item.driveMeta?.sidecarFileId) {
      try {
        const session = await getValidGoogleToken();
        if (session?.accessToken) {
          if (item.driveMeta.fountainFileId) {
            await trashDriveFile(session.accessToken, item.driveMeta.fountainFileId).catch(() => {});
          }
          if (item.driveMeta.sidecarFileId) {
            await trashDriveFile(session.accessToken, item.driveMeta.sidecarFileId).catch(() => {});
          }
        }
      } catch {
        // Ignore offline/auth errors during permanent delete cleanup
      }
    }

    await refresh();
  };

  const visibleItems = useMemo(() => {
    const list = showTrash ? trashItems : items;
    const q = search.trim().toLowerCase();
    const filtered = q ? list.filter((i) => i.title.toLowerCase().includes(q)) : list;
    return [...filtered].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "created") return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [items, trashItems, showTrash, search, sortBy]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-app)]">
      <header className="sticky top-0 z-20 bg-[var(--bg-surface)]/95 backdrop-blur border-b border-[var(--border-color)] px-2.5 sm:px-5 py-2.5 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Link href={isStory ? "/story" : "/"} className="inline-flex items-center py-0.5 shrink-0" aria-label="DRISHO Home">
            <span className="sm:hidden">
              <DrishoMark size={24} interactive />
            </span>
            <span className="hidden sm:inline-flex">
              <DrishoBrandLockup wordmarkWidth={124} subtitle="দৃশ্য" />
            </span>
          </Link>
          <ModeSwitch mode={mode} onChange={(m) => void handleModeChange(m)} />
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <span className="hidden sm:inline-flex">
            <InstallAppButton />
          </span>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label="Quick guide"
            className="min-h-10 min-w-9 sm:min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          >
            <HelpCircle className="w-4 h-4" />
          </button>
          <Link
            href="/dictionary"
            className="min-h-10 min-w-9 sm:min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Personal dictionary"
            title="Dictionary"
          >
            <BookOpen className="w-4 h-4" />
          </Link>
          <Link
            href="/settings"
            className="min-h-10 min-w-9 sm:min-w-10 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Settings"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </Link>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 space-y-5">
        <InstallPwaBanner />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-mono tracking-tight">
              {isStory ? "Stories" : "Scripts"}
            </h1>
            <p className="text-xs text-[var(--text-secondary)] font-mono mt-0.5">
              {isStory
                ? "Chapters, prose & Banglish in a calm reading column"
                : "Screenplay studio · Fountain · PDF"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-10 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono inline-flex items-center gap-1.5 hover:border-[var(--accent)]"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>{isStory ? "Import .md" : "Import .fountain"}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={isStory ? ".md,.markdown,.txt" : ".fountain,.txt"}
              className="hidden"
              onChange={(e) => void handleImportFile(e)}
            />
            <button
              type="button"
              onClick={() => void handleCreateNew()}
              data-testid={isStory ? "new-story-btn" : "new-script-btn"}
              className="min-h-10 px-4 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-bold inline-flex items-center gap-1.5"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{isStory ? "New Story" : "New Script"}</span>
            </button>
          </div>
        </div>

        {/* Search, Sort & Trash bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isStory ? "Search stories..." : "Search scripts..."}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-sm outline-none focus:border-[var(--accent)]"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort documents"
            className="min-h-10 px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono"
          >
            <option value="updated">Recent</option>
            <option value="title">Title</option>
            <option value="created">Created</option>
          </select>
          <button
            type="button"
            onClick={() => setShowTrash((v) => !v)}
            className={`min-h-10 px-3 rounded-lg border text-xs font-mono inline-flex items-center gap-1.5 ${
              showTrash
                ? "border-[var(--danger)] text-[var(--danger)] bg-[var(--danger-soft)]"
                : "border-[var(--border-color)] bg-[var(--bg-surface)]"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Trash ({trashItems.length})</span>
          </button>
        </div>

        {/* List */}
        {visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)]/50 p-10 text-center space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">
              {showTrash
                ? "Trash is empty."
                : isStory
                  ? "No stories yet. Start writing your first chapter in Banglish or English."
                  : "No scripts yet. Start a new screenplay or open a sample."}
            </p>
            {!showTrash && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCreateNew()}
                  className="px-4 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-bold"
                >
                  {isStory ? "Create First Story" : "Create First Script"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOpenSample()}
                  className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-mono hover:border-[var(--accent)]"
                >
                  Open Sample
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {visibleItems.map((item) => {
              const storyStats = isStory ? computeStoryStats(item.content) : null;
              const href = isStory ? `/story/${item.id}` : `/script/${item.id}`;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 flex flex-col gap-3 hover:border-[var(--accent)]/60 transition"
                >
                  {renamingId === item.id ? (
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      autoFocus
                      onBlur={() => void handleRenameSubmit(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleRenameSubmit(item);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      className="px-2 py-1 rounded border border-[var(--accent)] bg-[var(--bg-app)] text-sm font-semibold outline-none"
                    />
                  ) : (
                    <Link href={href} className="font-semibold text-base truncate hover:text-[var(--accent)]">
                      {item.title}
                    </Link>
                  )}

                  <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                    {isStory && storyStats
                      ? `${storyStats.chapterCount} ch · ${storyStats.wordCount} words`
                      : `${item.content.blocks.length} blocks`}
                    {" · "}
                    {new Date(item.updatedAt).toLocaleDateString()}
                  </div>

                  <div className="mt-auto pt-2 border-t border-[var(--border-color)] flex items-center justify-end gap-1">
                    {showTrash ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRestore(item)}
                          className="min-h-11 px-3 rounded-lg text-xs font-mono inline-flex items-center gap-1 hover:bg-[var(--bg-subtle)]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePermanentDelete(item)}
                          className="min-h-11 px-3 rounded-lg text-xs font-mono text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(item.id);
                            setRenameValue(item.title);
                          }}
                          aria-label={`Rename ${item.title}`}
                          className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(item)}
                          aria-label={`Duplicate ${item.title}`}
                          className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSoftDelete(item)}
                          aria-label={`Move ${item.title} to trash`}
                          className="min-h-11 min-w-11 flex items-center justify-center rounded-lg hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-2">
          <StorageStatusBadge compact />
        </div>
      </main>

      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
