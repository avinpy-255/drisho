"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { DrishoMark } from "@/components/DrishoLogo";
import { PrintView } from "@/components/PrintView";
import { formatExportFilename } from "@/lib/export";
import { getScriptLocal, getSettingsLocal } from "@/lib/sync";
import { DEFAULT_SETTINGS, type AppSettings, type ScriptRecord } from "@/lib/types";

export default function ScriptPrintPage() {
  const params = useParams<{ id: string }>();
  const scriptId = params.id;
  const [script, setScript] = useState<ScriptRecord | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    Promise.all([getScriptLocal(scriptId), getSettingsLocal()]).then(([s, cfg]) => {
      if (s) setScript(s);
      setSettings(cfg);
    });
  }, [scriptId]);

  const handlePrint = () => {
    if (!script) return;
    const prev = document.title;
    document.title = formatExportFilename(script.title, "pdf").replace(/\.pdf$/, "");
    window.print();
    setTimeout(() => {
      document.title = prev;
    }, 300);
  };

  if (!script) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm font-mono text-[var(--text-secondary)]">Loading print preview...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-app)] py-6 px-4 print:p-0 print:bg-white">
      <div className="max-w-[8.5in] mx-auto mb-4 flex items-center justify-between gap-2 no-print">
        <Link
          href={`/script/${script.id}`}
          className="min-h-[44px] px-3 flex items-center gap-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs font-mono font-medium"
        >
          <ArrowLeft className="w-4 h-4" />
          <DrishoMark size={18} />
          <span>Back to Editor</span>
        </Link>
        <button
          type="button"
          onClick={handlePrint}
          className="min-h-[44px] px-4 flex items-center gap-2 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
        >
          <Printer className="w-4 h-4" />
          Save as PDF / Print ({settings.paperSize.toUpperCase()})
        </button>
      </div>

      <PrintView
        title={script.title}
        author={settings.titlePageAuthor}
        document={script.content}
        paperSize={settings.paperSize}
        fontSize={settings.fontSize}
        showSceneNumbers={settings.showSceneNumbers}
        showTitlePage={settings.showTitlePage}
        showBrandHeader={settings.showExportHeader}
        forceVisible
      />
    </div>
  );
}
