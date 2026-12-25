# DRISHO Privacy & Data Storage Note

DRISHO (দৃশ্য) is **offline-first** by design. You can write, organize scenes, and export screenplays without creating an account, connecting Google Drive, or enabling AI.

## 1. What is stored locally on your device

- **Scripts folder (Desktop, Android, and supported browsers):**
  - `title-xxxx.fountain`: plain-text screenplay body.
  - `title-xxxx.drisho.json`: sidecar containing scene status, color tags, scene summaries, **private scene notes**, Roman origins of converted Banglish words, and snapshot references.
  - `snapshots/`: local version history snapshots (up to 50 per script).
- **App storage (IndexedDB):** Offline working cache for scripts, snapshots, personal Banglish dictionary, and settings.
- **API keys & OAuth tokens:**
  - **Desktop app:** Encrypted using your operating system keychain (`safeStorage`) in app userData.
  - **Android app:** Encrypted using Android Keystore (AES-256-GCM) / Play Services Auth.
  - **Web browser:** Google OAuth access tokens stay in memory; BYOK AI keys use browser `localStorage` (not encrypted at rest — we warn you before saving).
  - **Your AI API key is never written into your scripts folder, `.drisho.json` sidecar, ZIP backups, Google Drive, or Supabase.**

## 2. What is sent to external services (opt-in only)

| Service | When data leaves your device | What is sent | Scope / Controls |
| --- | --- | --- | --- |
| **Google Drive Sync** | Only if you connect Google and set a script's sync target to **Drive** | `.fountain` + `.drisho.json` (including private scene notes inside the sidecar) in a visible `Drisho` folder | Uses narrow `drive.file` scope — DRISHO can only access files it created or you opened with it |
| **Send to Google Docs** | Only when you tap **Send to Google Docs** | Formatted screenplay blocks in `Drisho/Docs`. **Private notes (`[[note]]` and scene notes) are excluded.** | One-way export; edits made in Google Docs are not imported back |
| **Supabase (Optional)** | Only if you sign in and set a script's sync target to **Supabase** | Scripts, versions, dictionary, and theme/app settings | One cloud per script enforced (Drive or Supabase, never both) |
| **AI Assistant (BYOK)** | Off by default. Only after you tap **Send to AI** on the **What will be sent** preview | Only the selected text, chosen scene, or explicit prompt you review in the preview | Uses your own API key (Gemini, OpenAI, Anthropic, or local offline Ollama). Requests via `/api/ai/proxy` (when CORS requires) are stateless and store no keys or logs |

## 3. Disconnecting & removing credentials

- **Google Drive & Docs:** Click **Disconnect Google** in **Settings → Integrations** to revoke your OAuth token and clear local credentials.
- **AI Assistant:** Click **Remove key** in **Settings → AI Assistant** to delete your API key from this device.
- **Full export:** Use **Settings → Storage → Download everything (.zip)** at any time to take all your `.fountain`, `.drisho.json`, and `snapshots/` files with you.

