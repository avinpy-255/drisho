import { describe, expect, it } from "vitest";
import {
  canonicalManifestPayload,
  compareVersions,
  computeSha256Hex,
  isNativeUpdateRequired,
  isNewerVersion,
  shouldCheckForUpdates,
  validateManifestUrls,
  verifyManifestSignature,
  verifySha256,
  type UpdateManifest,
} from "@/lib/updates/manifest";

describe("auto-update manifest, semver, SHA-256, and Ed25519 signature verification", () => {
  it("compares semantic versions accurately", () => {
    expect(compareVersions("0.2.0", "0.2.0")).toBe(0);
    expect(compareVersions("0.3.0", "0.2.0")).toBe(1);
    expect(compareVersions("v0.2.1", "0.2.0")).toBe(1);
    expect(compareVersions("0.2.0", "0.10.0")).toBe(-1);
    expect(compareVersions("1.0.0-beta.1", "1.0.0")).toBe(-1);
    expect(isNewerVersion("0.3.0", "0.2.0")).toBe(true);
    expect(isNewerVersion("0.2.0", "0.2.0")).toBe(false);
    expect(isNativeUpdateRequired("0.1.0", "0.2.0")).toBe(true);
    expect(isNativeUpdateRequired("0.2.0", "0.2.0")).toBe(false);
  });

  it("computes and verifies SHA-256 checksums", async () => {
    const bytes = new TextEncoder().encode("drisho-release-test");
    const hex = await computeSha256Hex(bytes);
    expect(hex).toMatch(/^[a-f0-9]{64}$/);
    expect(await verifySha256(bytes, hex)).toBe(true);
    expect(await verifySha256(bytes, hex.toUpperCase())).toBe(true);
    expect(await verifySha256(new TextEncoder().encode("tampered"), hex)).toBe(false);
    expect(await verifySha256(bytes, "not-a-hash")).toBe(false);
  });

  it("verifies valid Ed25519 signatures and rejects tampered manifests", async () => {
    const keyPair = (await crypto.subtle.generateKey(
      { name: "Ed25519" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;

    const spki = await crypto.subtle.exportKey("spki", keyPair.publicKey);
    const pubKeyB64 = Buffer.from(spki).toString("base64");

    const validHash = "a".repeat(64);
    const unsigned: Omit<UpdateManifest, "signature"> = {
      version: "0.3.0",
      date: "2027-01-10",
      notes: "https://drisho-site.vercel.app/changelog#0.3.0",
      minNativeVersion: "0.2.0",
      assets: {
        linux: {
          url: "https://github.com/avinpy-255/drisho/releases/download/v0.3.0/drisho-linux.AppImage",
          sha256: validHash,
          size: 123456,
        },
      },
    };

    const payload = new TextEncoder().encode(canonicalManifestPayload(unsigned));
    const sigBuf = await crypto.subtle.sign({ name: "Ed25519" }, keyPair.privateKey, payload);
    const signed: UpdateManifest = {
      ...unsigned,
      signature: Buffer.from(sigBuf).toString("base64"),
    };

    expect(validateManifestUrls(signed)).toBe(true);
    expect(await verifyManifestSignature(signed, pubKeyB64)).toBe(true);

    // Tampered version must fail
    expect(
      await verifyManifestSignature({ ...signed, version: "0.3.1" }, pubKeyB64),
    ).toBe(false);

    // Tampered asset URL must fail
    expect(
      await verifyManifestSignature(
        {
          ...signed,
          assets: {
            linux: {
              ...signed.assets.linux!,
              url: "https://evil.example/malware.AppImage",
            },
          },
        },
        pubKeyB64,
      ),
    ).toBe(false);

    // Missing public key must fail closed
    expect(await verifyManifestSignature(signed, "")).toBe(false);
  });

  it("rejects non-HTTPS download URLs", () => {
    const manifest: UpdateManifest = {
      version: "0.3.0",
      date: "2027-01-10",
      notes: "https://drisho-site.vercel.app/changelog",
      assets: {
        windows: {
          url: "http://insecure.example/drisho.exe",
          sha256: "b".repeat(64),
          size: 100,
        },
      },
      signature: "",
    };
    expect(validateManifestUrls(manifest)).toBe(false);
  });

  it("respects update check scheduling rules", () => {
    const now = Date.parse("2027-01-10T12:00:00.000Z");
    expect(shouldCheckForUpdates({ autoCheck: false, online: true, nowMs: now })).toBe(false);
    expect(shouldCheckForUpdates({ autoCheck: true, online: false, nowMs: now })).toBe(false);
    expect(shouldCheckForUpdates({ autoCheck: true, online: true, saveData: true, nowMs: now })).toBe(false);
    expect(shouldCheckForUpdates({ autoCheck: true, online: true, isMetered: true, nowMs: now })).toBe(false);
    expect(shouldCheckForUpdates({ autoCheck: true, online: true, isTyping: true, nowMs: now })).toBe(false);
    expect(
      shouldCheckForUpdates({
        autoCheck: true,
        online: true,
        lastCheckedAt: "2027-01-10T06:00:00.000Z",
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      shouldCheckForUpdates({
        autoCheck: true,
        online: true,
        lastCheckedAt: "2027-01-09T06:00:00.000Z",
        nowMs: now,
      }),
    ).toBe(true);
  });
});

