import type { UpdateChannel } from "@/lib/types";
import packageJson from "../../package.json";

export const APP_VERSION: string = packageJson.version;
export const UPDATE_MANIFEST_URL =
  process.env.NEXT_PUBLIC_UPDATE_MANIFEST_URL ||
  "https://drisho-site.vercel.app/latest.json";
export const UPDATE_BETA_MANIFEST_URL =
  process.env.NEXT_PUBLIC_UPDATE_BETA_MANIFEST_URL || "";

/**
 * Optional SPKI base64-encoded Ed25519 public key used to verify `latest.json`.
 * Set `NEXT_PUBLIC_UPDATE_PUBLIC_KEY` in production builds to pin your release signing key.
 */
export const UPDATE_MANIFEST_PUBLIC_KEY_SPKI_B64 =
  process.env.NEXT_PUBLIC_UPDATE_PUBLIC_KEY || "";

export interface ReleaseAsset {
  url: string;
  sha256: string;
  size: number;
  versionCode?: number;
}

export interface UpdateManifest {
  version: string;
  date: string;
  notes: string;
  channel?: UpdateChannel;
  minNativeVersion?: string;
  assets: {
    windows?: ReleaseAsset;
    mac?: ReleaseAsset;
    linux?: ReleaseAsset;
    android?: ReleaseAsset;
  };
  signature: string;
}

function parseSemver(raw: string): { major: number; minor: number; patch: number; pre: string } | null {
  const cleaned = raw.trim().replace(/^v/i, "");
  const m = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] ?? "",
  };
}

/**
 * Compares two semantic version strings. Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    if (a === b) return 0;
    return a < b ? -1 : 1;
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;
  if (pa.pre === pb.pre) return 0;
  // Release beats prerelease (e.g. 1.0.0 > 1.0.0-beta.1)
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

export function isNewerVersion(candidate: string, current = APP_VERSION): boolean {
  return compareVersions(candidate, current) > 0;
}

export function isNativeUpdateRequired(
  nativeVersion: string | undefined,
  minNativeVersion: string | undefined,
): boolean {
  if (!nativeVersion || !minNativeVersion) return false;
  return compareVersions(nativeVersion, minNativeVersion) < 0;
}

export function isHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function canonicalManifestPayload(manifest: Omit<UpdateManifest, "signature">): string {
  const sortedAssets: Record<string, unknown> = {};
  for (const key of Object.keys(manifest.assets).sort()) {
    const asset = manifest.assets[key as keyof UpdateManifest["assets"]];
    if (!asset) continue;
    sortedAssets[key] = {
      ...(asset.versionCode !== undefined ? { versionCode: asset.versionCode } : {}),
      sha256: asset.sha256,
      size: asset.size,
      url: asset.url,
    };
  }

  return JSON.stringify({
    assets: sortedAssets,
    ...(manifest.channel ? { channel: manifest.channel } : {}),
    date: manifest.date,
    ...(manifest.minNativeVersion ? { minNativeVersion: manifest.minNativeVersion } : {}),
    notes: manifest.notes,
    version: manifest.version,
  });
}

function base64ToUint8Array(b64: string): Uint8Array {
  const normalized = b64.replace(/\s+/g, "");
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(normalized, "base64"));
  }
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function computeSha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifySha256(
  data: ArrayBuffer | Uint8Array,
  expectedHex: string,
): Promise<boolean> {
  if (!/^[a-fA-F0-9]{64}$/.test(expectedHex.trim())) return false;
  const actual = await computeSha256Hex(data);
  return actual.toLowerCase() === expectedHex.trim().toLowerCase();
}

/**
 * Verifies an Ed25519 signature over the canonical JSON representation of an UpdateManifest.
 * Returns false on any missing key, malformed signature, or tampered field.
 */
export async function verifyManifestSignature(
  manifest: UpdateManifest,
  publicKeySpkiBase64 = UPDATE_MANIFEST_PUBLIC_KEY_SPKI_B64,
): Promise<boolean> {
  if (!publicKeySpkiBase64 || !manifest?.signature) return false;
  if (typeof crypto === "undefined" || !crypto.subtle) return false;

  try {
    const keyBytes = base64ToUint8Array(publicKeySpkiBase64);
    const sigBytes = base64ToUint8Array(manifest.signature);
    const { signature: _sig, ...unsigned } = manifest;
    void _sig;
    const payload = new TextEncoder().encode(canonicalManifestPayload(unsigned));

    const cryptoKey = await crypto.subtle.importKey(
      "spki",
      toArrayBuffer(keyBytes),
      { name: "Ed25519" },
      false,
      ["verify"],
    );

    return await crypto.subtle.verify(
      { name: "Ed25519" },
      cryptoKey,
      toArrayBuffer(sigBytes),
      toArrayBuffer(payload),
    );
  } catch {
    return false;
  }
}

export function validateManifestUrls(manifest: UpdateManifest): boolean {
  if (manifest.notes && !isHttpsUrl(manifest.notes)) return false;
  for (const asset of Object.values(manifest.assets)) {
    if (asset && !isHttpsUrl(asset.url)) return false;
    if (asset && !/^[a-fA-F0-9]{64}$/.test(asset.sha256)) return false;
  }
  return true;
}

export function shouldCheckForUpdates(options: {
  autoCheck: boolean;
  online: boolean;
  saveData?: boolean;
  isMetered?: boolean;
  isTyping?: boolean;
  lastCheckedAt?: string;
  nowMs?: number;
}): boolean {
  if (!options.autoCheck) return false;
  if (!options.online) return false;
  if (options.saveData || options.isMetered) return false;
  if (options.isTyping) return false;
  if (options.lastCheckedAt) {
    const last = Date.parse(options.lastCheckedAt);
    const now = options.nowMs ?? Date.now();
    const twentyFourHours = 24 * 60 * 60 * 1000;
    if (!Number.isNaN(last) && now - last < twentyFourHours) {
      return false;
    }
  }
  return true;
}

