const ALLOWED_AI_PROXY_HOSTS = new Set([
  "api.openai.com",
  "api.anthropic.com",
  "generativelanguage.googleapis.com",
]);

export function isAllowedAiProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && ALLOWED_AI_PROXY_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}
