# Drisho v3 Plan

Builds on v1 (core app) and v2 (identity, themes, writing features). Items marked **verify** rest on third-party behaviour that should be checked against current documentation when you build them.

## 1. Goals

1. Make it obvious, and safe, where scripts are stored.
2. Sync that storage with Google Drive so work follows the user across devices, offline or online.
3. Let a user send a finished script to Google Docs with one tap.
4. Add AI help that is optional, private and paid for by the user.

## 2. Decisions made

| Topic | Decision |
|---|---|
| AI | Users bring their own API key |
| Google Docs | One-way: send to Docs only. No import, no sidebar add-on |
| Default storage (desktop and Android apps) | A folder of plain files |
| Cloud | Sync that folder with Google Drive when online |

## 3. Settings structure

Three opt-in sections, all reachable from the first-run wizard and from Settings:

- **Storage:** where scripts live, Drive sync, backups.
- **Integrations:** Google Docs first, built on a small plugin interface (`connect`, `status`, `run`, `disconnect`) so other services can be added later.
- **AI:** provider, key, features.

The offline writing core must work with all three switched off.

## 4. Guided setup (first run)

1. Welcome and typing mode (বাং or EN).
2. **Where should your scripts live?** (see 4.1).
3. Theme.
4. Optional: connect Google Drive, connect AI. Each has "Skip for now".
5. Open the sample script or start a new one.

### 4.1 Storage choices

| Platform | Default | Alternatives |
|---|---|---|
| Windows, Mac, Linux app | A folder (native folder dialog) | App storage only |
| Android app | A folder (see open question on how the app is built) | App storage only |
| Chrome, Edge, Android Chrome (web app) | App storage, with the option to pick a folder | |
| Firefox, Safari, iPhone (web app) | App storage plus Drive sync | Manual export |

The browser folder picker is not available in Firefox or Safari, which is why Drive sync matters for those users: it gives them durable storage that doesn't rely on the browser.

### 4.2 What is stored
In the chosen folder, for each script:

- `title-xxxx.fountain`: the script as plain text.
- `title-xxxx.drisho.json`: a sidecar with scene status, tags, private notes, Roman originals of converted words, and snapshot references.
- `snapshots/`: version history.

If a sidecar is missing or out of date, the script still opens from the `.fountain` file. Metadata for lines that were edited outside Drisho may be lost; that is acceptable and should be stated plainly.

### 4.3 Always visible
- Header badge: "Saving to: <folder> · saved 2s ago · synced with Drive".
- Launch check: is the folder still reachable? Show "Reconnect folder" if not.
- Change location: copy or move files, then verify.
- "Download everything" as a ZIP.
- Last backup date, with a gentle reminder after 7 days.

## 5. Google Drive sync

### 5.1 Approach
Create a visible folder called **Drisho** in the user's Drive and keep it in step with the local folder. Use the `drive.file` scope, which limits the app to files it created or the user picked. That is the least powerful option that works here. (Hidden app-data storage exists, but it would hide the files from the user, which defeats the goal.)

If a desktop user already puts their folder inside Google Drive for desktop, Drive's own client handles syncing and Drisho does nothing extra. Android has no equivalent, so in-app sync is what covers phones.

### 5.2 One cloud per script
Drisho currently also supports Supabase sync. Having two clouds for one script would create conflicts. Each script gets a single **sync target**: None, Drive, or Supabase. Recommend Drive as the default and treat Supabase as the advanced or self-hosted option.

### 5.3 Sync engine
- Keep a local record per file: last synced content hash and Drive's version information.
- **When to sync:** on app start, when the device comes online, when the window regains focus, and a few seconds after a save. No server is involved, so no push notifications; use polling plus Drive's change list (**verify** how it behaves under `drive.file`).
- **Upload** when local changed and remote did not. **Download** when remote changed and local did not.
- **Both changed (conflict):** never overwrite. Keep both, rename one `title (conflict, device, date)`, and show a banner to resolve it with the version-compare screen.
- **Deletes:** deleting locally moves the remote file to Drive trash, not permanent delete. Deleting on Drive asks before removing local copies.
- Sync the `.fountain` and sidecar as a pair, so a script never has a new body with old metadata.
- Retries with backoff; queue changes while offline.
- Show clear states: Synced, Syncing, Waiting for connection, Needs attention.

### 5.4 Sign-in
- Web app: Google Identity Services in the browser.
- Desktop: OAuth with PKCE through a loopback redirect, refresh token in the operating system keychain.
- Android: Google sign-in through the platform's account APIs.

All are **verify**-level details; this is the most intricate part of v3, so build it as its own milestone.

## 6. Send to Google Docs (one-way)

- Button: **Send to Google Docs**, from the Export menu and the command palette.
- Uses the same Google connection and the `drive.file` scope, so the app only touches Docs it created.
- First send creates a Doc and stores the link on the script. Later sends offer **Update linked doc** (replace contents) or **Create a new doc**. Edits made in Docs are not brought back; say so in the dialog.
- Put created Docs in a `Drisho/Docs` folder in Drive.
- Formatting:
  - Block types map to paragraph indents, matching the PDF layout.
  - Fonts: Courier Prime and Noto Sans Bengali (**verify** both are available in Docs).
  - Private notes are excluded.
  - Optional title page.
  - Scene numbers optional.
- If offline, queue the send and run it when online.
- Not in v3: importing from Docs, a Docs sidebar add-on, live syncing.

## 7. AI (bring your own key)

### 7.1 Principles
- Off by default, switched on in the wizard or Settings.
- **The key never leaves the device and is never synced.** Exclude it from the folder, the sidecar, Drive and Supabase. Store it in the keychain or Android keystore where available; in the browser, warn that browser storage is not encrypted.
- Supports a user-chosen provider; optionally a local model such as Ollama.
- Some providers refuse direct browser requests; if so, offer a tiny stateless proxy on Vercel that holds no keys or logs.
- Only selected text (or the current scene, if chosen) is sent. A **What will be sent** preview is shown before every request.
- Suggestions only: AI output arrives as a diff in the version-compare view, a snapshot is taken before applying, and nothing changes without a tap.
- Costs are the user's. Show an estimate before long requests.
- AI features degrade quietly when offline.

### 7.2 Features (in build order)
1. **Banglish rescue:** candidates for words the dictionary and rules miss. Accepted ones are saved to the personal dictionary.
2. **Bengali proofreading:** spelling, matra errors, name consistency.
3. **Scene summaries** for corkboard cards.
4. **Paste and structure:** raw text becomes screenplay blocks.
5. **Dialogue variants** for a selected line.
6. **Continuity check:** names, places, timeline.
7. **Brainstorm panel:** loglines, synopsis, ideas.
8. **Bengali ↔ English** translation for subtitles.

### 7.3 Before building
Run each planned feature on a few real scenes with each supported provider and rate the Bengali output. Drop or limit features that don't hold up.

## 8. Security and privacy
- Request the narrowest Google scope possible and explain each permission in the wizard.
- Disconnect buttons for Drive, Docs and AI that revoke tokens and delete stored keys.
- Private notes never leave the device through exports; they do travel inside the sidecar to Drive, so say so.
- Publish a short privacy note: what is stored where, and what is sent to which service.
- Update the website's download and privacy sections to match.

## 9. Milestones

| # | Deliverable | Done when |
|---|---|---|
| 1 | Storage layer and wizard | A new user can pick a folder, see it in the header, and move it; works on desktop; web fallbacks tested |
| 2 | Android folder storage | Scripts save to and load from a visible location on a phone |
| 3 | Google sign-in | Sign in and out works on web, desktop and Android |
| 4 | Drive sync | Two devices edit the same script offline; both sync later; a forced conflict loses nothing |
| 5 | Send to Docs | A Bengali script appears in Docs with correct layout; update and recreate both work |
| 6 | AI foundation | Key entry, preview-before-send, diff-based apply, snapshot-before-apply |
| 7 | AI features 1 to 4 | Each tested on real scenes |
| 8 | AI features 5 to 8 and polish | Remaining features done; privacy note published |

## 10. Risks

| Risk | Mitigation |
|---|---|
| Sync conflicts and data loss | Never overwrite, keep both, extensive tests with two devices and flaky connections |
| Folder access differs by browser and OS | Detect capability, show only options that work |
| Sidecar goes stale after outside edits | Treat the `.fountain` file as the source of truth |
| Google verification and policy changes | Stay on `drive.file`; read current requirements before launch |
| Android storage rules | Prototype the folder approach early (milestone 2) |
| Bengali quality of AI models | Test before committing to features |
| Users sync scripts twice (Drive and Supabase) | One sync target per script |

## 11. Open questions

1. What wraps the desktop and Android apps (Electron, Tauri, Capacitor, something else)? The folder and sign-in details depend on it.
2. Should Supabase stay as an option, or be retired once Drive sync works?
3. Should Drive sync be available in the web app, or only in the desktop and Android apps?
4. Which AI providers to support first?
