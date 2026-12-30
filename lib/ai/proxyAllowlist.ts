const GEMINI_GENERATE_PATH_RE =
  /^\/v1beta\/models\/[a-zA-Z0-9._-]+:generateContent$/;

const ALLOWED_AI_PROXY_ENDPOINTS: Record<string, (pathname: string) => boolean> = {
  "api.openai.com": (pathname) => pathname === "/v1/chat/completions",
  "api.anthropic.com": (pathname) => pathname === "/v1/messages",
  "generativelanguage.googleapis.com": (pathname) =>
    GEMINI_GENERATE_PATH_RE.test(pathname),
};

/**
 * Validates that a proxied AI upstream URL targets an exact allowed provider endpoint over HTTPS.
 */
export function isAllowedAiProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.search || parsed.hash) return false;
    const pathCheck = ALLOWED_AI_PROXY_ENDPOINTS[parsed.hostname];
    return Boolean(pathCheck && pathCheck(parsed.pathname));
  } catch {
    return false;
  }
}
