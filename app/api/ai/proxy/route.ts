import type { NextRequest } from "next/server";

const ALLOWED_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
]);

const ALLOWED_FORWARD_HEADERS = new Set([
  "authorization",
  "x-api-key",
  "anthropic-version",
  "x-goog-api-key",
  "content-type",
]);

export function isAllowedAiProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && ALLOWED_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Tiny stateless proxy for BYOK providers that refuse direct browser CORS requests.
 * Holds zero keys, persists nothing, and logs no request payloads or headers.
 */
export async function POST(request: NextRequest) {
  let payload: {
    endpointUrl?: string;
    headers?: Record<string, string>;
    body?: unknown;
  };

  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return Response.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  if (!payload?.endpointUrl || !isAllowedAiProxyUrl(payload.endpointUrl)) {
    return Response.json(
      { error: "Upstream URL is not on the AI provider allowlist" },
      { status: 400 },
    );
  }

  const forwardHeaders: Record<string, string> = {
    "content-type": "application/json",
  };

  if (payload.headers && typeof payload.headers === "object") {
    for (const [k, v] of Object.entries(payload.headers)) {
      const lower = k.toLowerCase();
      if (ALLOWED_FORWARD_HEADERS.has(lower) && typeof v === "string") {
        forwardHeaders[lower] = v;
      }
    }
  }

  try {
    const upstream = await fetch(payload.endpointUrl, {
      method: "POST",
      headers: forwardHeaders,
      body: JSON.stringify(payload.body ?? {}),
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "Failed to reach upstream AI provider" },
      { status: 502 },
    );
  }
}
