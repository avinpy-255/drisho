"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { StoryPrintView } from "@/components/StoryPrintView";
import { getScriptLocal, getSettingsLocal } from "@/lib/sync";
import type { AppSettings, ScriptRecord } from "@/lib/types";

export default function StoryPrintPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  const [story, setStory] = useState<ScriptRecord | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([getScriptLocal(id), getSettingsLocal()]).then(([rec, s]) => {
      setStory(rec ?? null);
      setSettings(s);
    });
  }, [id]);

  if (!story) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-sm text-[var(--text-secondary)]">
        Loading story for print...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-black p-6">
      <div className="no-print mb-6 flex items-center justify-between max-w-2xl mx-auto">
        <Link href={`/story/${story.id}`} className="text-sm underline">
          ← Back to editor
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="px-4 py-2 rounded-lg bg-black text-white text-xs font-mono"
        >
          Print / Save PDF
        </button>
      </div>
      <StoryPrintView
        title={story.title}
        author={settings?.titlePageAuthor || undefined}
        document={story.content}
        paperSize={settings?.paperSize ?? "a4"}
        showTitlePage={settings?.showTitlePage ?? true}
        showBrandHeader={settings?.showExportHeader ?? true}
      />
    </div>
  );
}

