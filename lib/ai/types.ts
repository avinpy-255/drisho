export type AiProvider = "gemini" | "openai" | "anthropic" | "ollama";

export type AiFeatureId =
  | "banglish_rescue"
  | "proofread"
  | "scene_summary"
  | "paste_structure"
  | "dialogue_variants"
  | "continuity_check"
  | "brainstorm"
  | "translate";

export interface AiProviderMeta {
  id: AiProvider;
  label: string;
  defaultModel: string;
  requiresKey: boolean;
  /** Rough USD per 1M input / output tokens for user cost awareness */
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  supportsBrowserProxy: boolean;
  note: string;
}

export const AI_PROVIDER_META: Record<AiProvider, AiProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    defaultModel: "gemini-2.5-flash",
    requiresKey: true,
    inputUsdPerMillion: 0.15,
    outputUsdPerMillion: 0.6,
    supportsBrowserProxy: true,
    note: "Fast, strong Bengali support.",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    defaultModel: "gpt-4o-mini",
    requiresKey: true,
    inputUsdPerMillion: 0.15,
    outputUsdPerMillion: 0.6,
    supportsBrowserProxy: true,
    note: "Uses Chat Completions API.",
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic Claude",
    defaultModel: "claude-3-5-haiku-latest",
    requiresKey: true,
    inputUsdPerMillion: 0.8,
    outputUsdPerMillion: 4.0,
    supportsBrowserProxy: true,
    note: "Routes via stateless proxy if browser CORS is blocked.",
  },
  ollama: {
    id: "ollama",
    label: "Ollama (Local)",
    defaultModel: "gemma3",
    requiresKey: false,
    inputUsdPerMillion: 0,
    outputUsdPerMillion: 0,
    supportsBrowserProxy: false,
    note: "Runs locally on your machine. Works offline, zero API cost.",
  },
};

export interface AiPromptPreview {
  feature: AiFeatureId;
  provider: AiProvider;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  costEstimateLabel: string;
}

export interface BanglishRescueCandidate {
  roman: string;
  bengali: string;
  reason?: string;
}
