import type { NextRequest } from "next/server";
import { isAllowedAiProxyUrl } from "@/lib/ai/proxyAllowlist";

const ALLOWED_FORWARD_HEADERS = new Set([
  "authorization",
  "x-api-key",
  "anthropic-version",
  "x-goog-api-key",
  "content-type",
]);

const MAX_BODY_BYTES = 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 30_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;

const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function getClientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(clientKey: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
  if (rateLimitBuckets.size > 500) {
    for (const [key, bucket] of rateLimitBuckets) {
      if (bucket.resetAt <= now) rateLimitBuckets.delete(key);
    }
  }

  const existing = rateLimitBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    rateLimitBuckets.set(clientKey, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function isSameOriginRequest(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = (
      request.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
      request.headers.get("host") ||
      request.nextUrl.host
    ).toLowerCase();
    return originHost === expectedHost;
  } catch {
    return false;
  }
}

/**
 * Tiny stateless proxy for BYOK providers that refuse direct browser CORS requests.
 * Holds zero keys, persists nothing, and logs no request payloads or headers.
 */
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return Response.json(
      { error: "Cross-origin proxy requests are not allowed" },
      { status: 403 },
    );
  }

  const rate = checkRateLimit(getClientKey(request));
  if (!rate.allowed) {
    return Response.json(
      { error: "Too many AI proxy requests. Please wait and try again." },
      { status: 429, headers: { "retry-after": String(rate.retryAfterSec) } },
    );
  }

  const contentLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Request body exceeds 1 MB limit" }, { status: 413 });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return Response.json({ error: "Failed to read request body" }, { status: 400 });
  }

  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return Response.json({ error: "Request body exceeds 1 MB limit" }, { status: 413 });
  }

  let payload: {
    endpointUrl?: string;
    headers?: Record<string, string>;
    body?: unknown;
  };

  try {
    payload = JSON.parse(rawBody) as typeof payload;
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
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return Response.json(
        { error: "Upstream AI provider request timed out" },
        { status: 504 },
      );
    }
    return Response.json(
      { error: "Failed to reach upstream AI provider" },
      { status: 502 },
    );
  }
}
