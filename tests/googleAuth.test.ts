import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearWebGoogleTokenCache,
  getGoogleAuthStatus,
  getValidGoogleToken,
  signInGoogle,
  signOutGoogle,
} from "@/lib/google/auth";

vi.mock("@/lib/sync/idb", () => {
  let mockSettings = {
    integrations: {},
  };
  return {
    getSettingsLocal: async () => mockSettings,
    saveSettingsLocal: async (next: typeof mockSettings) => {
      mockSettings = next;
    },
  };
});

describe("Google OAuth client across Web, Desktop, and Android", () => {
  beforeEach(() => {
    clearWebGoogleTokenCache();
    delete window.drishoDesktop;
    delete window.Capacitor;
    delete window.google;
  });

  it("signs in via Web GIS initTokenClient and revokes token on signOut", async () => {
    const revokeSpy = vi.fn((_token: string, cb?: () => void) => cb?.());
    const requestAccessToken = vi.fn();

    window.google = {
      accounts: {
        oauth2: {
          initTokenClient: ({ callback }) => ({
            requestAccessToken: () => {
              requestAccessToken();
              callback({ access_token: "web-tok-123", expires_in: 3600 });
            },
          }),
          revoke: revokeSpy,
        },
      },
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ email: "writer@example.com" }), { status: 200 }),
    );

    const session = await signInGoogle({
      interactive: true,
      clientId: "test-web-client-id.apps.googleusercontent.com",
    });
    expect(session.provider).toBe("web");
    expect(session.accessToken).toBe("web-tok-123");
    expect(session.email).toBe("writer@example.com");
    expect(requestAccessToken).toHaveBeenCalledOnce();

    const cached = await getValidGoogleToken();
    expect(cached?.accessToken).toBe("web-tok-123");

    await signOutGoogle();
    expect(revokeSpy).toHaveBeenCalledWith("web-tok-123", expect.any(Function));
    expect(await getValidGoogleToken()).toBeNull();
    fetchSpy.mockRestore();
  });

  it("delegates to Electron PKCE bridge when running in Desktop app", async () => {
    const signOutMock = vi.fn(async () => ({ ok: true }));
    window.drishoDesktop = {
      retryConnection: () => {},
      platform: "linux",
      googleAuth: {
        signIn: async () => ({
          ok: true,
          accessToken: "desk-tok-456",
          expiresAt: Date.now() + 3600_000,
          email: "desktop@example.com",
        }),
        getToken: async () => ({
          ok: true,
          accessToken: "desk-tok-456",
          expiresAt: Date.now() + 3600_000,
          email: "desktop@example.com",
        }),
        status: async () => ({ connected: true, email: "desktop@example.com" }),
        signOut: signOutMock,
      },
    };

    const session = await signInGoogle({
      interactive: true,
      clientId: "test-desktop-client.apps.googleusercontent.com",
    });
    expect(session.provider).toBe("electron");
    expect(session.accessToken).toBe("desk-tok-456");

    const status = await getGoogleAuthStatus();
    expect(status.connected).toBe(true);
    expect(status.email).toBe("desktop@example.com");

    await signOutGoogle();
    expect(signOutMock).toHaveBeenCalledOnce();
  });

  it("delegates to Capacitor DrishoGoogleAuth plugin on Android", async () => {
    const androidSignOut = vi.fn(async () => ({ ok: true }));
    window.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        DrishoGoogleAuth: {
          authorize: async () => ({
            accessToken: "and-tok-789",
            email: "android@example.com",
            expiresIn: 3600,
          }),
          signOut: androidSignOut,
        },
      },
    };

    const session = await signInGoogle({ interactive: true });
    expect(session.provider).toBe("android");
    expect(session.accessToken).toBe("and-tok-789");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 200 }),
    );
    await signOutGoogle();
    expect(androidSignOut).toHaveBeenCalledOnce();
    fetchSpy.mockRestore();
  });
});
