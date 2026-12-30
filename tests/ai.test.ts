import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAllowedAiProxyUrl } from "@/lib/ai/proxyAllowlist";
import {
  buildCandidateDocumentFromAi,
  buildFeaturePrompt,
  deleteAiApiKey,
  estimateCostLabel,
  estimateTokens,
  getAiApiKey,
  getAiKeyStorageSecurityInfo,
  parseBanglishRescueResponse,
  parseDialogueVariantsResponse,
  runAiRequest,
  saveAiApiKey,
} from "@/lib/ai";
import type { ScriptDocument } from "@/lib/types";

describe("v3 BYOK AI keystore, client, proxy allowlist, and features (Milestones 6–8)", () => {
  beforeEach(() => {
    delete window.drishoDesktop;
    delete window.Capacitor;
    Object.defineProperty(globalThis.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("reports browser unencrypted warning and uses Electron/Android secure keystores when present", async () => {
    expect(getAiKeyStorageSecurityInfo().encryptedAtRest).toBe(false);
    expect(getAiKeyStorageSecurityInfo().warning).toContain("not encrypted");

    const mem = new Map<string, string>();
    window.drishoDesktop = {
      retryConnection: () => { },
      platform: "darwin",
      aiKeys: {
        saveKey: async (p, k) => {
          mem.set(p, k);
          return { ok: true };
        },
        getKey: async (p) => ({ apiKey: mem.get(p) ?? null }),
        deleteKey: async (p) => {
          mem.delete(p);
          return { ok: true };
        },
        hasKey: async (p) => ({ hasKey: mem.has(p) }),
      },
    };

    expect(getAiKeyStorageSecurityInfo()).toEqual({
      storageKind: "os_keychain",
      encryptedAtRest: true,
    });

    await saveAiApiKey("gemini", "secret-gemini-key");
    expect(await getAiApiKey("gemini")).toBe("secret-gemini-key");
    await deleteAiApiKey("gemini");
    expect(await getAiApiKey("gemini")).toBeNull();
  });

  it("strictly allowlists AI proxy upstream URLs", () => {
    expect(isAllowedAiProxyUrl("https://api.openai.com/v1/chat/completions")).toBe(true);
    expect(isAllowedAiProxyUrl("https://api.anthropic.com/v1/messages")).toBe(true);
    expect(
      isAllowedAiProxyUrl(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      ),
    ).toBe(true);
    expect(isAllowedAiProxyUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isAllowedAiProxyUrl("https://evil.example.com/steal")).toBe(false);
    expect(isAllowedAiProxyUrl("https://api.openai.com/v1/files")).toBe(false);
    expect(isAllowedAiProxyUrl("https://api.anthropic.com/v1/complete")).toBe(false);
    expect(isAllowedAiProxyUrl("https://generativelanguage.googleapis.com/v1beta/files")).toBe(false);
    expect(isAllowedAiProxyUrl("https://api.openai.com/v1/chat/completions?foo=bar")).toBe(false);
    expect(isAllowedAiProxyUrl("https://user:pass@api.openai.com/v1/chat/completions")).toBe(false);
  });

  it("estimates tokens & cost and builds transparent prompt previews", () => {
    const tokens = estimateTokens("আমি ভালো আছি।");
    expect(tokens).toBeGreaterThan(3);
    expect(estimateCostLabel("ollama", 1000, 500)).toBe("Local (free)");
    expect(estimateCostLabel("gemini", 1000, 500)).toContain("~$");

    const preview = buildFeaturePrompt({
      feature: "banglish_rescue",
      provider: "gemini",
      inputText: "shondhya",
    });
    expect(preview.userPrompt).toContain("shondhya");
    expect(preview.estimatedInputTokens).toBeGreaterThan(0);
  });

  it("calls Gemini, falls back to proxy on browser CORS TypeError, and pauses offline", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      // 1. Direct browser fetch fails with CORS TypeError
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      // 2. Stateless proxy succeeds
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: '[{"roman":"shondhya","bengali":"সন্ধ্যা"}]' }] } }],
          }),
          { status: 200 },
        ),
      );

    const res = await runAiRequest({
      provider: "gemini",
      apiKey: "key-1",
      systemPrompt: "sys",
      userPrompt: "shondhya",
    });
    expect(res.viaProxy).toBe(true);
    const parsed = parseBanglishRescueResponse(res.text);
    expect(parsed).toEqual([{ roman: "shondhya", bengali: "সন্ধ্যা", reason: undefined }]);

    Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
    await expect(
      runAiRequest({
        provider: "openai",
        apiKey: "key-2",
        systemPrompt: "sys",
        userPrompt: "hi",
      }),
    ).rejects.toThrow(/Offline/);

    fetchSpy.mockRestore();
  });

  it("parses dialogue variants and builds non-destructive scene diff documents", () => {
    const variants = parseDialogueVariantsResponse('["আমি আসছি।", "এখনই আসছি।", "অপেক্ষা করো।"]');
    expect(variants).toHaveLength(3);

    const current: ScriptDocument = {
      schema: 1,
      blocks: [
        { id: "s1", type: "scene", text: "INT. ঘর - রাত" },
        { id: "a1", type: "action", text: "ভুল বানান।" },
        { id: "s2", type: "scene", text: "EXT. রাস্তা - দিন" },
        { id: "a2", type: "action", text: "অপরিবর্তিত দৃশ্য।" },
      ],
    };

    const candidate = buildCandidateDocumentFromAi(
      current,
      [
        { id: "s1-new", type: "scene", text: "INT. ঘর - রাত" },
        { id: "a1-new", type: "action", text: "সঠিক বানান।" },
      ],
      { mode: "scene", sceneId: "s1" },
    );

    expect(candidate.blocks).toHaveLength(4);
    expect(candidate.blocks[1].text).toBe("সঠিক বানান।");
    expect(candidate.blocks[3].text).toBe("অপরিবর্তিত দৃশ্য।");
    expect(current.blocks[1].text).toBe("ভুল বানান।");
  });
});
