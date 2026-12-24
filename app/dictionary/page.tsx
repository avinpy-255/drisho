"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Search, Trash2 } from "lucide-react";
import { DrishoMark } from "@/components/DrishoLogo";
import {
  deleteDictionaryEntryLocal,
  deleteDictionaryEntryRemote,
  getDictionaryLocal,
  syncDictionaryEntryRemote,
  upsertDictionaryEntryLocal,
} from "@/lib/sync";
import type { DictionaryEntry } from "@/lib/types";

export default function DictionaryPage() {
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [query, setQuery] = useState("");
  const [newRoman, setNewRoman] = useState("");
  const [newBengali, setNewBengali] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editBengali, setEditBengali] = useState("");

  const refresh = useCallback(async () => {
    setEntries(await getDictionaryLocal());
  }, []);

  useEffect(() => {
    let active = true;
    getDictionaryLocal().then((rows) => {
      if (active) setEntries(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.roman.toLowerCase().includes(q) ||
        e.bengali.toLowerCase().includes(q),
    );
  }, [entries, query]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = newRoman.trim();
    const b = newBengali.trim().normalize("NFC");
    if (!r || !b) return;
    const entry: DictionaryEntry = { roman: r, bengali: b, uses: 1 };
    await upsertDictionaryEntryLocal(entry);
    syncDictionaryEntryRemote(entry).catch(() => {});
    setNewRoman("");
    setNewBengali("");
    await refresh();
  };

  const handleSaveEdit = async (oldEntry: DictionaryEntry) => {
    const nextBn = editBengali.trim().normalize("NFC");
    setEditingKey(null);
    if (!nextBn || nextBn === oldEntry.bengali) return;

    await deleteDictionaryEntryLocal(oldEntry.roman, oldEntry.bengali);
    deleteDictionaryEntryRemote(oldEntry.roman, oldEntry.bengali).catch(() => {});

    const next: DictionaryEntry = {
      roman: oldEntry.roman,
      bengali: nextBn,
      uses: oldEntry.uses,
    };
    await upsertDictionaryEntryLocal(next);
    syncDictionaryEntryRemote(next).catch(() => {});
    await refresh();
  };

  const handleDelete = async (entry: DictionaryEntry) => {
    await deleteDictionaryEntryLocal(entry.roman, entry.bengali);
    deleteDictionaryEntryRemote(entry.roman, entry.bengali).catch(() => {});
    await refresh();
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-color)] px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <Link
            href="/"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Back to scripts"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <DrishoMark size={24} interactive />
          <div>
            <h1 className="text-base font-mono font-bold tracking-wide">Personal Dictionary</h1>
            <p className="text-xs font-mono text-[var(--text-secondary)]">
              Banglish → Bengali entries ({entries.length})
            </p>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-3xl w-full mx-auto px-4 py-6 space-y-5">
        <form
          onSubmit={handleAdd}
          className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={newRoman}
            onChange={(e) => setNewRoman(e.target.value)}
            placeholder="Banglish (e.g. bhalo)"
            aria-label="Banglish word"
            className="flex-1 px-3 py-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={newBengali}
            onChange={(e) => setNewBengali(e.target.value)}
            placeholder="Bengali (e.g. ভালো)"
            aria-label="Bengali word"
            className="flex-1 px-3 py-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
          <Search className="w-4 h-4 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dictionary..."
            aria-label="Search dictionary"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl divide-y divide-[var(--border-color)]">
          {filtered.length === 0 ? (
            <p className="p-8 text-center text-sm text-[var(--text-secondary)]">
              No dictionary entries yet. Pick suggestions in the editor or add one above.
            </p>
          ) : (
            filtered.map((entry) => {
              const rowKey = `${entry.roman}:${entry.bengali}`;
              return (
                <div
                  key={rowKey}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <span className="font-mono text-sm text-[var(--text-secondary)] w-28 truncate">
                      {entry.roman}
                    </span>
                    {editingKey === rowKey ? (
                      <input
                        type="text"
                        value={editBengali}
                        onChange={(e) => setEditBengali(e.target.value)}
                        onBlur={() => handleSaveEdit(entry)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveEdit(entry);
                          if (e.key === "Escape") setEditingKey(null);
                        }}
                        autoFocus
                        className="px-2.5 py-1 rounded border border-[var(--accent)] bg-[var(--bg-app)] text-sm outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingKey(rowKey);
                          setEditBengali(entry.bengali);
                        }}
                        className="text-base font-medium hover:underline text-left"
                      >
                        {entry.bengali}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-mono text-[var(--text-secondary)]">
                      {entry.uses} uses
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry)}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                      aria-label={`Delete ${entry.roman}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
