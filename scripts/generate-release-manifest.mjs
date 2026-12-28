#!/usr/bin/env node
/**
 * Generates SHA256SUMS.txt and a signed latest.json update manifest for DRISHO releases.
 *
 * Usage:
 *   node scripts/generate-release-manifest.mjs --dir release-assets --version 0.3.0 --base-url https://github.com/avinpy-255/drisho/releases/download/v0.3.0
 *
 * Env:
 *   ED25519_PRIVATE_KEY_PEM  Optional PKCS#8 Ed25519 private key PEM used to sign latest.json.
 *   MIN_NATIVE_VERSION       Optional minimum compatible Capacitor native version (default: 0.2.0).
 *   ANDROID_VERSION_CODE     Optional integer Android versionCode (default: 1).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function getArg(name, fallback = "") {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

const dir = path.resolve(getArg("dir", "release-assets"));
const version = getArg("version", "").replace(/^v/i, "");
const baseUrl = getArg("base-url", "").replace(/\/+$/, "");
const notesUrl = getArg(
  "notes",
  `https://drisho-site.vercel.app/changelog#${version || "latest"}`,
);
const minNativeVersion = process.env.MIN_NATIVE_VERSION || "0.2.0";
const androidVersionCode = Number(process.env.ANDROID_VERSION_CODE || "1");
const privateKeyPem = process.env.ED25519_PRIVATE_KEY_PEM || "";

if (!version) {
  console.error("Missing --version argument");
  process.exit(1);
}

const ASSET_MAP = {
  windows: "drisho-windows.exe",
  mac: "drisho-mac.dmg",
  linux: "drisho-linux.AppImage",
  android: "drisho-android.apk",
};

const checksums = [];
const assets = {};

for (const [key, filename] of Object.entries(ASSET_MAP)) {
  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) continue;
  const buf = fs.readFileSync(fullPath);
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  checksums.push(`${sha256}  ${filename}`);
  assets[key] = {
    url: baseUrl ? `${baseUrl}/${filename}` : `https://github.com/avinpy-255/drisho/releases/download/v${version}/${filename}`,
    sha256,
    size: buf.length,
    ...(key === "android" ? { versionCode: androidVersionCode } : {}),
  };
}

fs.writeFileSync(path.join(dir, "SHA256SUMS.txt"), checksums.join("\n") + "\n", "utf8");

// Canonical payload matching lib/updates/manifest.ts
const sortedAssets = {};
for (const key of Object.keys(assets).sort()) {
  const a = assets[key];
  sortedAssets[key] = {
    ...(a.versionCode !== undefined ? { versionCode: a.versionCode } : {}),
    sha256: a.sha256,
    size: a.size,
    url: a.url,
  };
}

const unsigned = {
  version,
  date: new Date().toISOString().slice(0, 10),
  notes: notesUrl,
  minNativeVersion,
  assets: sortedAssets,
};

const canonical = JSON.stringify({
  assets: sortedAssets,
  date: unsigned.date,
  minNativeVersion: unsigned.minNativeVersion,
  notes: unsigned.notes,
  version: unsigned.version,
});

let signature = "";
if (privateKeyPem) {
  const sigBuf = crypto.sign(null, Buffer.from(canonical, "utf8"), privateKeyPem);
  signature = sigBuf.toString("base64");
}

const manifest = { ...unsigned, signature };
fs.writeFileSync(path.join(dir, "latest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

console.log(`Generated SHA256SUMS.txt and latest.json (${signature ? "signed" : "unsigned"}) in ${dir}`);
