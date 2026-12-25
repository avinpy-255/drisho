import React from "react";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { DrishoMark } from "@/components/DrishoLogo";

export const metadata = {
  title: "Privacy & Storage Note",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="bg-[var(--bg-surface)] border-b border-[var(--border-color)] px-4 py-3">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <Link
            href="/settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
            aria-label="Back to Settings"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <DrishoMark size={24} interactive />
          <h1 className="text-base font-mono font-bold tracking-wide">
            Privacy &amp; Storage Note
          </h1>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-2xl w-full mx-auto px-4 py-6 space-y-5">
        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
            Offline-First by Default
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            DRISHO works completely offline without an account, cloud sync, or AI key. Scripts save
            locally as plain <code className="font-mono">.fountain</code> files,{" "}
            <code className="font-mono">.drisho.json</code> sidecars, and{" "}
            <code className="font-mono">snapshots/</code> inside your chosen folder or local app
            storage.
          </p>
        </section>

        <section className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-5 space-y-3">
          <h2 className="font-mono font-semibold text-sm uppercase tracking-wider flex items-center gap-2">
            <Lock className="w-4 h-4 text-[var(--accent)]" />
            What goes where
          </h2>
          <ul className="space-y-2.5 text-sm text-[var(--text-secondary)] leading-relaxed list-disc pl-5">
            <li>
              <strong className="text-[var(--text-primary)]">Private notes:</strong> Never leave your
              device in PDF, TXT, Markdown, Fountain, or Google Docs exports. When Google Drive sync
              is enabled for a script, private scene notes travel inside its{" "}
              <code className="font-mono">.drisho.json</code> sidecar in your own Drive.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Google Drive &amp; Docs:</strong> Uses
              the narrow <code className="font-mono">drive.file</code> scope so DRISHO only accesses
              files it creates in your visible <code className="font-mono">Drisho</code> folder.
              Disconnecting revokes your OAuth token and deletes local tokens.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">AI Assistant (BYOK):</strong> Off by
              default. Your API key is stored in the OS keychain (desktop) or Android Keystore
              (phone) — or browser storage with an explicit unencrypted warning — and is never synced
              to your scripts folder, Drive, or Supabase. Before every AI call, a{" "}
              <strong className="text-[var(--text-primary)]">What will be sent</strong> preview is
              shown.
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">Stateless proxy:</strong> When a
              browser blocks direct requests to an AI provider,{" "}
              <code className="font-mono">/api/ai/proxy</code> forwards your request without storing
              or logging keys or prompts.
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}

