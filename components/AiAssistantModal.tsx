"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Bot, Check, Eye, GitCompare, Plus, Sparkles, WifiOff, X } from "lucide-react";
import {
  AI_FEATURES,
  AI_PROVIDER_META,
  buildCandidateDocumentFromAi,
  buildFeaturePrompt,
  extractScopedFountainText,
  getAiApiKey,
  parseBanglishRescueResponse,
  parseDialogueVariantsResponse,
  parseFountainCandidateBlocks,
  runAiRequest,
  type AiFeatureId,
  type AiProvider,
  type BanglishRescueCandidate,
} from "@/lib/ai";
import { diffScriptDocuments, groupDocumentIntoScenes } from "@/lib/editor/scenes";
import {
  ELEMENT_META,
  type AppSettings,
  type ScriptDocument,
} from "@/lib/types";

interface AiAssistantModalProps {
  open: boolean;
  settings: AppSettings;
  currentDoc: ScriptDocument;
  selectedText?: string;
  activeSceneId?: string;
  onClose: () => void;
  onSaveBanglishWord: (roman: string, bengali: string) => Promise<void>;
  onSaveSceneSummary: (sceneId: string, summary: string) => Promise<void>;
  onApplyVariantToActiveBlock: (text: string) => Promise<void>;
  onApplyCandidateDocument: (candidateDoc: ScriptDocument) => Promise<void>;
}

export function AiAssistantModal({
  open,
  settings,
  currentDoc,
  selectedText,
  activeSceneId,
  onClose,
  onSaveBanglishWord,
  onSaveSceneSummary,
  onApplyVariantToActiveBlock,
  onApplyCandidateDocument,
}: AiAssistantModalProps) {
  const provider: AiProvider = (settings.ai?.provider as AiProvider) || "gemini";
  const model = settings.ai?.model || AI_PROVIDER_META[provider].defaultModel;

  const scenes = useMemo(() => groupDocumentIntoScenes(currentDoc).scenes, [currentDoc]);
  const [feature, setFeature] = useState<AiFeatureId>("proofread");
  const [scope, setScope] = useState<"selection" | "scene" | "full" | "custom">(
    selectedText?.trim() ? "selection" : scenes.length > 0 ? "scene" : "full",
  );
  const [targetSceneId, setTargetSceneId] = useState<string>(
    activeSceneId || scenes[0]?.id || "",
  );
  const [customInput, setCustomInput] = useState("");
  const [translateDir, setTranslateDir] = useState<"bn_to_en" | "en_to_bn">("bn_to_en");
  const [brainstormGoal, setBrainstormGoal] = useState("");
  const [hasKey, setHasKey] = useState<boolean>(!AI_PROVIDER_META[provider].requiresKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawOutput, setRawOutput] = useState<string | null>(null);
  const [savedWords, setSavedWords] = useState<Record<string, boolean>>({});
  const [summarySaved, setSummarySaved] = useState(false);

  const isOffline =
    typeof navigator !== "undefined" && !navigator.onLine && provider !== "ollama";

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setScope(selectedText?.trim() ? "selection" : scenes.length > 0 ? "scene" : "full");
      setTargetSceneId(activeSceneId || scenes[0]?.id || "");
      setRawOutput(null);
      setError(null);
      setSavedWords({});
      setSummarySaved(false);
    });
    if (AI_PROVIDER_META[provider].requiresKey) {
      getAiApiKey(provider).then((k) => {
        if (active) setHasKey(Boolean(k));
      });
    } else {
      Promise.resolve().then(() => {
        if (active) setHasKey(true);
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, provider, selectedText, activeSceneId, scenes, onClose]);

  const effectiveInputText = useMemo(() => {
    if (scope === "custom" || feature === "paste_structure") {
      if (customInput.trim()) return customInput;
    }
    return extractScopedFountainText(currentDoc, {
      selectedText: scope === "selection" ? selectedText : undefined,
      sceneId: scope === "scene" ? targetSceneId : undefined,
      fullScript: scope === "full",
    });
  }, [scope, feature, customInput, currentDoc, selectedText, targetSceneId]);

  const preview = useMemo(
    () =>
      buildFeaturePrompt({
        feature,
        provider,
        model,
        inputText: effectiveInputText,
        translateDirection: translateDir,
        brainstormGoal,
      }),
    [feature, provider, model, effectiveInputText, translateDir, brainstormGoal],
  );

  const rescueCandidates: BanglishRescueCandidate[] = useMemo(() => {
    if (!rawOutput || feature !== "banglish_rescue") return [];
    return parseBanglishRescueResponse(rawOutput);
  }, [rawOutput, feature]);

  const dialogueVariants: string[] = useMemo(() => {
    if (!rawOutput || feature !== "dialogue_variants") return [];
    return parseDialogueVariantsResponse(rawOutput);
  }, [rawOutput, feature]);

  const candidateDoc: ScriptDocument | null = useMemo(() => {
    if (
      !rawOutput ||
      (feature !== "proofread" && feature !== "paste_structure" && feature !== "translate")
    ) {
      return null;
    }
    const blocks = parseFountainCandidateBlocks(rawOutput);
    if (blocks.length === 0) return null;
    const mode =
      feature === "paste_structure"
        ? "append"
        : scope === "scene" && targetSceneId
          ? "scene"
          : "full";
    return buildCandidateDocumentFromAi(currentDoc, blocks, {
      mode,
      sceneId: targetSceneId,
    });
  }, [rawOutput, feature, scope, targetSceneId, currentDoc]);

  const diffPreview = useMemo(() => {
    if (!candidateDoc) return null;
    return diffScriptDocuments(currentDoc, candidateDoc);
  }, [currentDoc, candidateDoc]);

  if (!open) return null;

  const handleSend = async () => {
    if (!effectiveInputText.trim()) {
      setError("Nothing to send yet. Select text, pick a scene, or enter text.");
      return;
    }
    setBusy(true);
    setError(null);
    setRawOutput(null);
    try {
      const apiKey = AI_PROVIDER_META[provider].requiresKey
        ? await getAiApiKey(provider)
        : null;
      const res = await runAiRequest({
        provider,
        model,
        apiKey,
        systemPrompt: preview.systemPrompt,
        userPrompt: preview.userPrompt,
      });
      setRawOutput(res.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-assistant-title"
        data-testid="ai-assistant-dialog"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-[var(--accent)]" />
            <h2 id="ai-assistant-title" className="font-mono font-semibold text-sm">
              AI Assistant (BYOK · {AI_PROVIDER_META[provider].label})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isOffline && (
            <div className="rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] p-3 text-xs font-mono flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                Offline: AI requests are paused until you reconnect (or switch provider to local
                Ollama in Settings).
              </span>
            </div>
          )}

          {!hasKey && (
            <div className="rounded-xl bg-[var(--warning-soft)] text-[var(--warning)] p-3 text-xs font-mono flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                No API key saved for {AI_PROVIDER_META[provider].label}. Add your key in Settings.
              </span>
            </div>
          )}

          {/* Feature & Scope controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-feature-select" className="block text-xs font-mono text-[var(--text-secondary)] mb-1">
                Tool
              </label>
              <select
                id="ai-feature-select"
                data-testid="ai-feature-select"
                value={feature}
                onChange={(e) => {
                  setFeature(e.target.value as AiFeatureId);
                  setRawOutput(null);
                  setError(null);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
              >
                {AI_FEATURES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ai-scope-select" className="block text-xs font-mono text-[var(--text-secondary)] mb-1">
                Scope (only this text is sent)
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="ai-scope-select"
                  value={scope}
                  onChange={(e) =>
                    setScope(e.target.value as "selection" | "scene" | "full" | "custom")
                  }
                  className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm font-mono"
                >
                  {selectedText?.trim() && <option value="selection">Selected text</option>}
                  {scenes.length > 0 && <option value="scene">Current scene</option>}
                  <option value="full">Full script</option>
                  <option value="custom">Custom / pasted text</option>
                </select>
                {scope === "scene" && scenes.length > 0 && (
                  <select
                    aria-label="Choose scene"
                    value={targetSceneId}
                    onChange={(e) => setTargetSceneId(e.target.value)}
                    className="max-w-[160px] px-2.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-xs font-mono truncate"
                  >
                    {scenes.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.sceneNumber}. {sc.heading}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>

          {feature === "translate" && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <span>Direction:</span>
              <button
                type="button"
                onClick={() => setTranslateDir("bn_to_en")}
                className={`px-3 py-1 rounded-lg border ${
                  translateDir === "bn_to_en"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-color)] bg-[var(--bg-app)]"
                }`}
              >
                Bengali → English
              </button>
              <button
                type="button"
                onClick={() => setTranslateDir("en_to_bn")}
                className={`px-3 py-1 rounded-lg border ${
                  translateDir === "en_to_bn"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                    : "border-[var(--border-color)] bg-[var(--bg-app)]"
                }`}
              >
                English → Bengali
              </button>
            </div>
          )}

          {feature === "brainstorm" && (
            <input
              type="text"
              value={brainstormGoal}
              onChange={(e) => setBrainstormGoal(e.target.value)}
              placeholder="Optional goal (e.g. Give 3 twist endings or a 2-line logline)"
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm"
            />
          )}

          {(scope === "custom" || feature === "paste_structure") && (
            <textarea
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              rows={4}
              placeholder="Paste raw story prose, Banglish words, or notes here..."
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm"
            />
          )}

          {/* Mandatory "What will be sent" preview before every request */}
          <div
            data-testid="ai-what-will-be-sent"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-3.5 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="font-semibold flex items-center gap-1.5 text-[var(--accent)]">
                <Eye className="w-3.5 h-3.5" />
                What will be sent to {AI_PROVIDER_META[provider].label} ({model})
              </span>
              <span className="text-[var(--text-secondary)]">
                ~{preview.estimatedInputTokens} in / ~{preview.estimatedOutputTokens} out tokens ·{" "}
                <strong>{preview.costEstimateLabel}</strong>
              </span>
            </div>
            <pre className="text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap max-h-36 overflow-y-auto bg-[var(--bg-surface)] rounded-lg p-2.5 border border-[var(--border-color)]">
              {preview.userPrompt || "(empty)"}
            </pre>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSend}
                disabled={busy || isOffline || !hasKey}
                data-testid="ai-send-btn"
                className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy ? "Thinking…" : "Send to AI"}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-[var(--danger-soft)] text-[var(--danger)] p-3 text-xs font-mono">
              {error}
            </div>
          )}

          {/* Output / Diff / Accept controls */}
          {rawOutput !== null && (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] p-4 space-y-3">
              <div className="text-xs font-mono font-semibold text-[var(--accent)] flex items-center gap-1.5">
                <GitCompare className="w-3.5 h-3.5" />
                AI Suggestions (nothing changes until you accept)
              </div>

              {feature === "banglish_rescue" && rescueCandidates.length > 0 && (
                <div className="space-y-2">
                  {rescueCandidates.map((item, idx) => {
                    const key = `${item.roman}:${item.bengali}`;
                    const saved = savedWords[key];
                    return (
                      <div
                        key={`${key}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-semibold">{item.roman}</span> →{" "}
                          <span className="text-sm font-semibold text-[var(--accent)]">
                            {item.bengali}
                          </span>
                          {item.reason && (
                            <span className="ml-2 text-[var(--text-secondary)]">
                              ({item.reason})
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={saved}
                          onClick={async () => {
                            await onSaveBanglishWord(item.roman, item.bengali);
                            setSavedWords((prev) => ({ ...prev, [key]: true }));
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] font-mono font-semibold inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          {saved ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          {saved ? "Saved" : "Save to Dictionary"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {feature === "scene_summary" && targetSceneId && (
                <div className="space-y-2">
                  <p className="text-sm bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-3">
                    {rawOutput}
                  </p>
                  <button
                    type="button"
                    disabled={summarySaved}
                    onClick={async () => {
                      await onSaveSceneSummary(targetSceneId, rawOutput);
                      setSummarySaved(true);
                    }}
                    className="min-h-[38px] px-3.5 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {summarySaved ? "Saved to Corkboard Card" : "Apply to Corkboard Card"}
                  </button>
                </div>
              )}

              {feature === "dialogue_variants" && dialogueVariants.length > 0 && (
                <div className="space-y-2">
                  {dialogueVariants.map((variant, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-sm"
                    >
                      <span>{variant}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await onApplyVariantToActiveBlock(variant);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold shrink-0"
                      >
                        Snapshot &amp; Use Line
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {diffPreview && candidateDoc && (
                <div className="space-y-3" data-testid="ai-diff-preview">
                  <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                    +{diffPreview.added} added · -{diffPreview.removed} removed · ~
                    {diffPreview.modified} modified
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1.5">
                    {diffPreview.rows
                      .filter((r) => r.status !== "unchanged")
                      .map((row, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 text-xs space-y-1"
                        >
                          {row.left && (
                            <div className="text-[var(--danger)] line-through opacity-80">
                              [{ELEMENT_META[row.left.type].shortLabel}] {row.left.text}
                            </div>
                          )}
                          {row.right && (
                            <div className="text-[var(--accent)] font-medium">
                              [{ELEMENT_META[row.right.type].shortLabel}] {row.right.text}
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                  <button
                    type="button"
                    data-testid="ai-apply-diff-btn"
                    onClick={async () => {
                      await onApplyCandidateDocument(candidateDoc);
                      onClose();
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    Take Snapshot &amp; Apply Changes
                  </button>
                </div>
              )}

              {(feature === "continuity_check" ||
                feature === "brainstorm" ||
                (feature === "banglish_rescue" && rescueCandidates.length === 0) ||
                (feature === "dialogue_variants" && dialogueVariants.length === 0)) && (
                <pre className="text-sm whitespace-pre-wrap bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-3">
                  {rawOutput}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
