import { getSettingsLocal, saveSettingsLocal } from "@/lib/sync/idb";
import {
  GOOGLE_OAUTH_SCOPES,
  type GoogleAuthStatus,
  type GoogleTokenResult,
} from "./types";

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const CLIENT_ID_STORAGE_KEY = "drisho:google-client-id";

let webTokenCache: GoogleTokenResult | null = null;
let gisLoadPromise: Promise<void> | null = null;

export function getConfiguredGoogleClientId(isDesktop = false): string {
  if (typeof window !== "undefined") {
    try {
      const override = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
      if (override?.trim()) return override.trim();
    } catch {
      // Ignore storage access errors
    }
  }
  if (isDesktop && process.env.NEXT_PUBLIC_GOOGLE_DESKTOP_CLIENT_ID) {
    return process.env.NEXT_PUBLIC_GOOGLE_DESKTOP_CLIENT_ID;
  }
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
}

export function setCustomGoogleClientId(clientId: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = clientId.trim();
    if (clean) {
      window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(CLIENT_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function clearWebGoogleTokenCache(): void {
  webTokenCache = null;
}

export async function loadGisScript(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Google sign-in is only available in the client.");
  }
  if (window.google?.accounts?.oauth2) return;
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`,
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Google Identity Services script")),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Identity Services script"));
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchGoogleEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { email?: string };
    return data.email;
  } catch {
    return undefined;
  }
}

async function saveGoogleConnectionSettings(connected: boolean, email?: string): Promise<void> {
  try {
    const current = await getSettingsLocal();
    await saveSettingsLocal({
      ...current,
      integrations: {
        ...current.integrations,
        driveConnected: connected,
        docsConnected: connected,
        driveEmail: connected ? email || current.integrations?.driveEmail : undefined,
      },
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Ignore IDB errors in Node unit tests
  }
}

export async function signInGoogle(options?: {
  interactive?: boolean;
  clientId?: string;
}): Promise<GoogleTokenResult> {
  const interactive = options?.interactive ?? true;

  // 1. Desktop (Electron PKCE + OS keychain)
  if (typeof window !== "undefined" && window.drishoDesktop?.googleAuth) {
    const clientId = options?.clientId || getConfiguredGoogleClientId(true);
    if (!clientId) {
      throw new Error(
        "Google Desktop Client ID is not configured (set NEXT_PUBLIC_GOOGLE_DESKTOP_CLIENT_ID).",
      );
    }
    const res = interactive
      ? await window.drishoDesktop.googleAuth.signIn({
          clientId,
          scopes: [...GOOGLE_OAUTH_SCOPES],
        })
      : await window.drishoDesktop.googleAuth.getToken({ clientId });

    if (!res.ok || !res.accessToken) {
      throw new Error(res.error || "Desktop Google sign-in failed");
    }
    const session: GoogleTokenResult = {
      accessToken: res.accessToken,
      expiresAt: res.expiresAt ?? Date.now() + 3500_000,
      email: res.email,
      provider: "electron",
    };
    await saveGoogleConnectionSettings(true, session.email);
    return session;
  }

  // 2. Android (Capacitor Google Play Services AuthorizationClient)
  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoGoogleAuth
  ) {
    const authRes = await window.Capacitor.Plugins.DrishoGoogleAuth.authorize({
      scopes: [...GOOGLE_OAUTH_SCOPES],
    });
    if (!authRes?.accessToken) {
      throw new Error("Android Google authorization returned no token");
    }
    const email = authRes.email || (await fetchGoogleEmail(authRes.accessToken));
    const session: GoogleTokenResult = {
      accessToken: authRes.accessToken,
      expiresAt: Date.now() + (authRes.expiresIn ?? 3500) * 1000,
      email,
      provider: "android",
    };
    webTokenCache = session;
    await saveGoogleConnectionSettings(true, email);
    return session;
  }

  // 3. Web (Google Identity Services token client)
  if (webTokenCache && webTokenCache.expiresAt - 60_000 > Date.now()) {
    return webTokenCache;
  }

  const clientId = options?.clientId || getConfiguredGoogleClientId(false);
  if (!clientId) {
    throw new Error(
      "Google Web Client ID is not configured (set NEXT_PUBLIC_GOOGLE_CLIENT_ID).",
    );
  }

  await loadGisScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error("Google Identity Services library is unavailable.");
  }

  const tokenResp = await new Promise<{ accessToken: string; expiresIn: number }>(
    (resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_OAUTH_SCOPES.join(" "),
        callback: (response) => {
          if (response.error || !response.access_token) {
            reject(
              new Error(
                response.error_description || response.error || "Google authorization failed",
              ),
            );
            return;
          }
          resolve({
            accessToken: response.access_token,
            expiresIn: response.expires_in ?? 3599,
          });
        },
        error_callback: (err) => {
          reject(new Error(err.message || err.type || "Google sign-in popup closed"));
        },
      });
      client.requestAccessToken({ prompt: interactive ? "consent" : "" });
    },
  );

  const email = await fetchGoogleEmail(tokenResp.accessToken);
  const session: GoogleTokenResult = {
    accessToken: tokenResp.accessToken,
    expiresAt: Date.now() + tokenResp.expiresIn * 1000,
    email,
    provider: "web",
  };
  webTokenCache = session;
  await saveGoogleConnectionSettings(true, email);
  return session;
}

export async function getValidGoogleToken(): Promise<GoogleTokenResult | null> {
  if (typeof window !== "undefined" && window.drishoDesktop?.googleAuth) {
    const clientId = getConfiguredGoogleClientId(true);
    if (!clientId) return null;
    const res = await window.drishoDesktop.googleAuth.getToken({ clientId });
    if (!res.ok || !res.accessToken) return null;
    return {
      accessToken: res.accessToken,
      expiresAt: res.expiresAt ?? Date.now() + 3500_000,
      email: res.email,
      provider: "electron",
    };
  }

  if (webTokenCache && webTokenCache.expiresAt - 60_000 > Date.now()) {
    return webTokenCache;
  }

  return null;
}

export async function getGoogleAuthStatus(): Promise<GoogleAuthStatus> {
  const isDesktop =
    typeof window !== "undefined" && Boolean(window.drishoDesktop?.googleAuth);
  const isAndroid =
    typeof window !== "undefined" &&
    Boolean(window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.DrishoGoogleAuth);

  const configured = isAndroid || Boolean(getConfiguredGoogleClientId(isDesktop));

  if (isDesktop && window.drishoDesktop?.googleAuth) {
    const st = await window.drishoDesktop.googleAuth.status();
    return {
      connected: st.connected,
      email: st.email,
      provider: "electron",
      configured,
    };
  }

  try {
    const settings = await getSettingsLocal();
    const hasToken = Boolean(webTokenCache && webTokenCache.expiresAt > Date.now());
    return {
      connected: Boolean(settings.integrations?.driveConnected || hasToken),
      email: webTokenCache?.email || settings.integrations?.driveEmail,
      provider: isAndroid ? "android" : "web",
      expiresAt: webTokenCache?.expiresAt,
      configured,
    };
  } catch {
    return {
      connected: Boolean(webTokenCache),
      email: webTokenCache?.email,
      provider: isAndroid ? "android" : "web",
      expiresAt: webTokenCache?.expiresAt,
      configured,
    };
  }
}

export async function signOutGoogle(): Promise<void> {
  if (typeof window !== "undefined" && window.drishoDesktop?.googleAuth) {
    await window.drishoDesktop.googleAuth.signOut();
    await saveGoogleConnectionSettings(false);
    return;
  }

  const token = webTokenCache?.accessToken;
  webTokenCache = null;

  if (
    typeof window !== "undefined" &&
    window.Capacitor?.isNativePlatform?.() &&
    window.Capacitor?.Plugins?.DrishoGoogleAuth
  ) {
    await window.Capacitor.Plugins.DrishoGoogleAuth.signOut().catch(() => {});
  }

  if (token) {
    if (typeof window !== "undefined" && window.google?.accounts?.oauth2) {
      await new Promise<void>((resolve) => {
        window.google!.accounts!.oauth2!.revoke(token, () => resolve());
      });
    } else {
      await fetch(`${GOOGLE_REVOKE_URL}?token=${encodeURIComponent(token)}`, {
        method: "POST",
      }).catch(() => {});
    }
  }

  await saveGoogleConnectionSettings(false);
}
