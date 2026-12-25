import { AI_PROVIDER_META, type AiProvider } from "./types";

const BENGALI_CHAR_RE = /[\u0980-\u09FF]/g;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const bnCount = (text.match(BENGALI_CHAR_RE) || []).length;
  const otherCount = Math.max(0, text.length - bnCount);
  return Math.max(1, Math.ceil(bnCount / 1.7 + otherCount / 4));
}

export function estimateCostLabel(
  provider: AiProvider,
  inputTokens: number,
  outputTokens: number,
): string {
  const meta = AI_PROVIDER_META[provider];
  if (meta.inputUsdPerMillion === 0 && meta.outputUsdPerMillion === 0) {
    return "Local (free)";
  }
  const usd =
    (inputTokens / 1_000_000) * meta.inputUsdPerMillion +
    (outputTokens / 1_000_000) * meta.outputUsdPerMillion;
  if (usd < 0.0001) return "<$0.0001";
  return `~$${usd.toFixed(4)}`;
}

export interface AiCompletionRequest {
  provider: AiProvider;
  model?: string;
  apiKey?: string | null;
  systemPrompt: string;
  userPrompt: string;
  ollamaUrl?: string;
  preferProxy?: boolean;
}

export interface AiCompletionResponse {
  text: string;
  provider: AiProvider;
  model: string;
  viaProxy: boolean;
}

function buildProviderPayload(req: AiCompletionRequest): {
  endpointUrl: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  model: string;
} {
  const model = req.model?.trim() || AI_PROVIDER_META[req.provider].defaultModel;

  switch (req.provider) {
    case "gemini": {
      const endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      return {
        model,
        endpointUrl,
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": req.apiKey || "",
        },
        body: {
          system_instruction: { parts: [{ text: req.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: req.userPrompt }] }],
          generationConfig: { temperature: 0.4 },
        },
      };
    }
    case "openai": {
      return {
        model,
        endpointUrl: "https://api.openai.com/v1/chat/completions",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${req.apiKey || ""}`,
        },
        body: {
          model,
          temperature: 0.4,
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
        },
      };
    }
    case "anthropic": {
      return {
        model,
        endpointUrl: "https://api.anthropic.com/v1/messages",
        headers: {
          "content-type": "application/json",
          "x-api-key": req.apiKey || "",
          "anthropic-version": "2023-06-01",
        },
        body: {
          model,
          max_tokens: 2048,
          system: req.systemPrompt,
          messages: [{ role: "user", content: req.userPrompt }],
        },
      };
    }
    case "ollama": {
      const base = (req.ollamaUrl || "http://localhost:11434").replace(/\/+$/, "");
      return {
        model,
        endpointUrl: `${base}/api/chat`,
        headers: { "content-type": "application/json" },
        body: {
          model,
          stream: false,
          messages: [
            { role: "system", content: req.systemPrompt },
            { role: "user", content: req.userPrompt },
          ],
        },
      };
    }
  }
}

export function extractProviderText(provider: AiProvider, json: unknown): string {
  if (!json || typeof json !== "object") return "";
  const obj = json as Record<string, unknown>;

  if (provider === "gemini") {
    const candidates = obj.candidates as
      | Array<{ content?: { parts?: Array<{ text?: string }> } }>
      | undefined;
    return (
      candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim() ?? ""
    );
  }

  if (provider === "openai") {
    const choices = obj.choices as
      | Array<{ message?: { content?: string } }>
      | undefined;
    return choices?.[0]?.message?.content?.trim() ?? "";
  }

  if (provider === "anthropic") {
    const content = obj.content as Array<{ type?: string; text?: string }> | undefined;
    return (
      content
        ?.filter((c) => c.type === "text" || typeof c.text === "string")
        .map((c) => c.text ?? "")
        .join("")
        .trim() ?? ""
    );
  }

  if (provider === "ollama") {
    const msg = obj.message as { content?: string } | undefined;
    return msg?.content?.trim() ?? "";
  }

  return "";
}

export async function runAiRequest(
  req: AiCompletionRequest,
): Promise<AiCompletionResponse> {
  if (
    req.provider !== "ollama" &&
    typeof navigator !== "undefined" &&
    !navigator.onLine
  ) {
    throw new Error(
      "Offline: AI features pause until connected (or use local Ollama).",
    );
  }

  const meta = AI_PROVIDER_META[req.provider];
  if (meta.requiresKey && !req.apiKey?.trim()) {
    throw new Error(`No API key saved for ${meta.label}. Add your key in Settings.`);
  }

  const { endpointUrl, headers, body, model } = buildProviderPayload(req);

  const callViaProxy = async (): Promise<AiCompletionResponse> => {
    const proxyRes = await fetch("/api/ai/proxy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpointUrl, headers, body }),
    });
    const text = await proxyRes.text();
    if (!proxyRes.ok) {
      throw new Error(`AI proxy error (${proxyRes.status}): ${text}`);
    }
    const parsed = JSON.parse(text) as unknown;
    return {
      text: extractProviderText(req.provider, parsed),
      provider: req.provider,
      model,
      viaProxy: true,
    };
  };

  if (req.preferProxy && meta.supportsBrowserProxy) {
    return callViaProxy();
  }

  try {
    const directRes = await fetch(endpointUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const raw = await directRes.text();
    if (!directRes.ok) {
      throw new Error(`${meta.label} error (${directRes.status}): ${raw}`);
    }
    const parsed = JSON.parse(raw) as unknown;
    return {
      text: extractProviderText(req.provider, parsed),
      provider: req.provider,
      model,
      viaProxy: false,
    };
  } catch (err) {
    // Fallback to stateless proxy if browser CORS blocked direct fetch
    if (meta.supportsBrowserProxy && err instanceof TypeError) {
      return callViaProxy();
    }
    throw err;
  }
}
