<p align="center">
  <img src="public/brand/drisho-readme-banner.svg" alt="DRISHO — দৃশ্য · Banglish Screenplay Studio" width="760" />
</p>

<p align="center">
  <strong>Offline-first Bengali screenplay editor for Windows, macOS, Linux, Android, iOS, and Web.</strong><br />
  Type phonetic <em>Banglish</em> and get Unicode NFC Bengali inside a distraction-free screenplay studio with Fountain, Markdown, TXT, and print-to-PDF exports.
</p>

<p align="center">
  <a href="https://drisho-site.vercel.app">Website &amp; Downloads</a> ·
  <a href="https://drisho-app.vercel.app">Open Live App (PWA)</a> ·
  <a href="https://github.com/avinpy-255/drisho/releases/latest">Latest Releases</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-bd93f9.svg?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-282a36.svg?style=flat-square&logo=nextdotjs" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/TypeScript-5-282a36.svg?style=flat-square&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Electron-Desktop-282a36.svg?style=flat-square&logo=electron" alt="Electron Desktop" />
  <img src="https://img.shields.io/badge/Capacitor-Mobile-282a36.svg?style=flat-square&logo=capacitor" alt="Capacitor Mobile" />
  <img src="https://img.shields.io/badge/PWA-Offline--First-50fa7b.svg?style=flat-square" alt="Offline-First PWA" />
</p>

---

## Contents

- [Live Links & Downloads](#live-links--downloads)
- [Features](#features)
- [Install & Run](#install--run)
  - [1. Pre-Built Desktop & Mobile Installers](#1-pre-built-desktop--mobile-installers)
  - [2. Install as a Web App (PWA — iOS, Desktop, Android)](#2-install-as-a-web-app-pwa--ios-desktop-android)
  - [3. Run Locally from Source](#3-run-locally-from-source)
  - [4. Build Desktop / Mobile Wrappers from Source](#4-build-desktop--mobile-wrappers-from-source)
  - [5. Self-Host with Docker](#5-self-host-with-docker)
  - [6. Deploy to Vercel (+ Optional Supabase Sync)](#6-deploy-to-vercel--optional-supabase-sync)
- [Keyboard Shortcuts & Screenplay Formatting](#keyboard-shortcuts--screenplay-formatting)
- [How Banglish Transliteration Works](#how-banglish-transliteration-works)
- [Export Formats](#export-formats)
- [Environment Variables](#environment-variables)
- [Development & Testing](#development--testing)
- [Project Structure](#project-structure)
- [Contributing & Security](#contributing--security)
- [License](#license)

---

## Live Links & Downloads

- **Website & One-Click Downloads:** [https://drisho-site.vercel.app](https://drisho-site.vercel.app)
- **Live Web App (Offline PWA):** [https://drisho-app.vercel.app](https://drisho-app.vercel.app)
- **GitHub Releases (`v0.2.0`):** [https://github.com/avinpy-255/drisho/releases/latest](https://github.com/avinpy-255/drisho/releases/latest)

| Platform | Package | Download / Install |
| --- | --- | --- |
| **Windows (10/11 x64)** | NSIS Setup `.exe` | [`drisho-windows.exe`](https://github.com/avinpy-255/drisho/releases/latest/download/drisho-windows.exe) |
| **Linux (x86_64)** | Portable `.AppImage` | [`drisho-linux.AppImage`](https://github.com/avinpy-255/drisho/releases/latest/download/drisho-linux.AppImage) |
| **macOS (Apple Silicon & Intel)** | Universal `.dmg` | [`drisho-mac.dmg`](https://github.com/avinpy-255/drisho/releases/latest/download/drisho-mac.dmg) *(built via `desktop/` CI or `npm run build:mac` on macOS)* |
| **Android** | Signed `.apk` | [`drisho-android.apk`](https://github.com/avinpy-255/drisho/releases/latest/download/drisho-android.apk) |
| **iPhone / iPad & Browsers** | Offline PWA (`/?install=1`) | Open [drisho-app.vercel.app/?install=1](https://drisho-app.vercel.app/?install=1) in Safari → **Share → Add to Home Screen** (Capacitor Xcode project also included in `mobile/ios/`) |

---

## Features

- **Banglish → Bengali phonetic typing**: Self-contained Avro-style parser with zero GPL/MPL dependencies, a built-in casual spelling list (`bhalo` → `ভালো`, `jabo` → `যাবো`), up to 4 live candidate suggestions + original Roman fallback, immediate `Backspace` revert, tap-to-reopen suggestions, and a learning personal dictionary.
- **Zero-friction onboarding**: Includes a one-click **Try Sample Script** starter screenplay on the home screen and an in-app **Banglish & Shortcut Guide** (`Guide` / `?` button).
- **Screenplay editor on PC & phone**: Built on TipTap/ProseMirror with 7 screenplay block types, smart `Enter` element flow, **Focus mode**, **Typewriter scroll**, inline **Roman/Bengali view toggle**, smart quotes/dashes/ellipsis (`--` → `—`, `...` → `…`, `.` → `।`), character/location/time-of-day autocomplete, `Ctrl/Cmd+K` scene navigator, `Ctrl/Cmd+F` find & replace, live word/scene/page counts, and a mobile floating toolbar tracked above the virtual keyboard (`visualViewport`).
- **Structure, planning & revision**: **Scene Corkboard** with drag-and-drop reordering, `Draft / Rewrite / Done` status & color tags, private per-scene notes (never exported), side-by-side **Version Compare**, **Restore Single Scene** from any snapshot, and **Script Statistics** (pages, dialogue share per character, longest scenes, scenes per location).
- **Offline-first & cross-platform**: Saves drafts to IndexedDB (~500 ms debounce), retains up to 50 snapshots per script, caches the app shell via [`public/sw.js`](public/sw.js), installs as a standalone PWA (with direct `/?install=1` mobile banner & **Settings → App & Backup** links), and packages native desktop (Electron: Windows `.exe`, macOS `.dmg`, Linux `.AppImage`) and mobile (Capacitor Android `.apk` & iOS Xcode project) wrappers.
- **Optional Supabase cloud sync**: Email/password sign-in and sign-up, optimistic revision checks that preserve both copies as `(Conflict)` scripts if edited simultaneously on two devices, plus synced dictionary and theme preferences.
- **Three dark themes & accessibility**: **Dracula**, **Cyberpunk**, and **Matte Black** with live preview cards, optional time-of-day auto-switching, `Reduced motion` mode, skip-to-content navigation, `Esc`-dismissible dialogs, and focus-visible outlines.
- **Standard & Bengali-aware exports**: Print-to-PDF (`A4` / `US Letter`, optional title page & scene numbers), `.txt`, `.md`, `.fountain` (bidirectional export + import), and full JSON backup.

---

## Install & Run

DRISHO runs **100% locally in your browser** by default—no database, API keys, or login required.

### 1. Pre-Built Desktop & Mobile Installers

Download ready-to-run installers from the [Website](https://drisho-site.vercel.app/#install) or [GitHub Releases](https://github.com/avinpy-255/drisho/releases/latest):

- **Windows (`.exe`)**: Download `drisho-windows.exe` and run the NSIS setup wizard.
- **Linux (`.AppImage`)**:
  ```bash
  chmod +x ~/Downloads/drisho-linux.AppImage
  ~/Downloads/drisho-linux.AppImage
  ```
  *(If your distribution restricts Chromium's unprivileged SUID sandbox, pass `--no-sandbox`.)*
- **macOS (`.dmg`)**: Download `drisho-mac.dmg`, drag **DRISHO** to **Applications**, and on first launch Right-click → **Open** (or build directly on a Mac from [`desktop/`](desktop/)).
- **Android (`.apk`)**: Download `drisho-android.apk` on your phone, allow browser installs once if prompted, and install.

### 2. Install as a Web App (PWA — iOS, Desktop, Android)

Visit [https://drisho-app.vercel.app/?install=1](https://drisho-app.vercel.app/?install=1) (or run locally at `http://localhost:3000`):

- **iPhone / iPad Safari**: Open in **Safari** and tap **Share → Add to Home Screen** (Apple restricts direct `.ipa` website downloads outside TestFlight/App Store).
- **Desktop Chrome / Edge / Android Chrome**: Click **Install App** in the top bar (or **Install Now** on the banner) or under **Settings → App & Backup**.

### 3. Run Locally from Source

Requires **Node.js 20+** and **npm**:

```bash
git clone https://github.com/avinpy-255/drisho.git
cd drisho
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Build Desktop / Mobile Wrappers from Source

- **Desktop (Electron — [`desktop/`](desktop/))**:
  ```bash
  cd desktop
  npm install
  npm start            # Launch locally
  npm run build:win    # Windows .exe installer
  npm run build:mac    # macOS universal .dmg (run on macOS)
  npm run build:linux  # Linux x86_64 .AppImage
  ```
- **Mobile (Capacitor — [`mobile/`](mobile/))**:
  ```bash
  cd mobile
  npm install
  npx cap sync
  # Open mobile/android in Android Studio (or run ./gradlew assembleRelease with Java 21 + Android SDK)
  # Open mobile/ios/App/App.xcodeproj in Xcode on macOS for iOS signing / TestFlight
  ```

### 5. Self-Host with Docker

Run a standalone production container using [`Dockerfile`](Dockerfile) and [`docker-compose.yml`](docker-compose.yml):

```bash
docker compose up --build -d
```

Open [http://localhost:3000](http://localhost:3000). To enable Supabase sync inside the container build, export `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or put them in `.env`) before building.

### 6. Deploy to Vercel (+ Optional Supabase Sync)

1. Push this repo to GitHub and import it in **Vercel** (zero environment variables needed for local-only mode).
2. *(Optional)* Enable multi-device cloud sync with **Supabase**:
   - Create a Supabase project and run these migrations in order inside the **SQL Editor**:
     1. [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) (`scripts`, `versions`, `dictionary` + Row Level Security)
     2. [`supabase/migrations/0002_user_settings.sql`](supabase/migrations/0002_user_settings.sql) (`user_settings` + Row Level Security)
   - Copy `.env.example` to `.env.local` locally (or add the variables in Vercel Project Settings):
     ```bash
     cp .env.example .env.local
     ```
   - Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - > **Security warning:** Only the public project URL and public anon/publishable key belong in `NEXT_PUBLIC_*`. **Never** put a `service_role` or `sb_secret_*` key in `.env.local` or any client-side variable.
   - Sign in or create an account at `/login`. *(For single-owner deployments, disable public sign-ups in Supabase Auth settings and create your user from the Supabase dashboard.)*

---

## Keyboard Shortcuts & Screenplay Formatting

### Shortcuts

| Keys | Action |
| --- | --- |
| `Enter` | Insert next block based on the element flow table below (or turn an empty block into `Action`) |
| `Shift + Enter` | Line break inside the current block |
| `Tab` / `Shift + Tab` | Cycle element type forward / backward |
| `Ctrl/Cmd + Alt + 1..7` | Jump directly to element type (`1` Scene → `7` Note) |
| `Ctrl/Cmd + M` | Toggle Banglish (`বাং`) / English (`EN`) typing mode |
| `Backspace` | Immediately after conversion, restores the original Banglish Roman word |
| `Ctrl/Cmd + K` | Open Scene Navigator |
| `Ctrl/Cmd + Shift + C` | Open Scene Corkboard (cards, reorder, tags, per-scene notes) |
| `Ctrl/Cmd + Shift + F` | Toggle Focus mode (`Esc` to exit) |
| `Ctrl/Cmd + F` | Open Find & Replace |
| `Ctrl/Cmd + S` | Save immediately and create a version snapshot |
| `Ctrl/Cmd + P` | Print / Save as PDF |
| `(` at start of `Dialogue` | Converts block to `Parenthetical` |
| `INT.` or `EXT.` at start of line | Converts block to `Scene heading` |

### Element Flow & Defaults

| # | Element | `Enter` creates | Default language | Exported |
| --- | --- | --- | --- | --- |
| 1 | **Scene heading** | Action | `EN` | Yes |
| 2 | **Action** | Action | `বাং` | Yes |
| 3 | **Character** | Dialogue | `বাং` | Yes |
| 4 | **Parenthetical** | Dialogue | `বাং` | Yes |
| 5 | **Dialogue** | Character | `বাং` | Yes |
| 6 | **Transition** | Scene heading | `EN` | Yes |
| 7 | **Note** | Action | `বাং` | Fountain & JSON only |

*(Default typing languages per element can be customized in **Settings**.)*

---

## How Banglish Transliteration Works

The transliteration engine in [`lib/translit/`](lib/translit/) is a pure function (`convert(word, dictionary) → candidates[]`) that normalizes all output to **Unicode NFC**:

1. **Personal Dictionary** — Words you previously picked or added at `/dictionary`, ranked by usage count.
2. **Built-in Casual Wordlist** — Common conversational spellings where strict phonetic rules differ (e.g., `bhalo` → `ভালো`, `jabo` → `যাবো`).
3. **Avro-Style Phonetic Rules** — Greedy longest-match parser with sound-confusion candidate variants (`j/z`, `o/O`, `t/T`, `d/D`, `n/N`, `r/R`, `s/sh/S`).

Pasted text is never altered automatically—select text and click **Convert selection** in the editor toolbar whenever you want to transliterate a pasted passage.

---

## Export Formats

All exports run client-side in the browser and download as `<title>-YYYY-MM-DD.<ext>`:

- **PDF (`Save as PDF` / `/script/[id]/print`)**: Dedicated `@page` print stylesheet (`1.5 in` left margin, `1 in` top/right/bottom margins), `Courier Prime` + `Noto Sans Bengali`, optional title page and scene numbers.
- **Plain Text (`.txt`)**: UTF-8 with screenplay column indentation.
- **Markdown (`.md`)**: Headings for scenes, bold characters, italic parentheticals, blockquotes for transitions.
- **Fountain (`.fountain`)**: Exports and imports Bengali scripts cleanly using Fountain forced markers (`.` for non-`INT./EXT.` scenes, `@` for Bengali characters, `>` for transitions, `!` for ambiguous action lines, `[[ ]]` for notes).
- **JSON Backup**: Exports all scripts (including trash), personal dictionary, and settings from **Settings → App & Backup**.

PDF, Markdown, and TXT exports include a toggleable `DRISHO · দৃশ্য` text header (configurable in **Settings**).

---

## Environment Variables

All environment variables are optional. Without them, DRISHO operates purely offline with IndexedDB.

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | No | Your Supabase project URL (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | Your Supabase **public** anon/publishable key (never a secret key) |
| `NEXT_PUBLIC_SITE_URL` | No | Canonical URL used to resolve Open Graph / Twitter metadata |

---

## Development & Testing

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build production bundle (`DOCKER_BUILD=1` enables standalone output) |
| `npm run start` | Serve production build |
| `npm run check` | Run ESLint, TypeScript typecheck, and Vitest unit tests |
| `npm test` | Run Vitest unit tests (`tests/*.test.ts`) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run ESLint |
| `npm run test:e2e` | Run Playwright end-to-end tests (`tests/e2e/`) across desktop & mobile Chrome |

---

## Project Structure

```text
app/
  dictionary/       Personal Banglish -> Bengali dictionary manager
  login/            Optional Supabase sign-in & account creation
  script/[id]/      Screenplay editor & dedicated print preview route
  settings/         Theme picker (Dracula, Cyberpunk, Matte Black), downloads/PWA & JSON backup
  globals.css       Tailwind v4 theme bindings, screenplay layout, print styles
  themes.css        Design tokens, dither splash animations, reduced-motion rules
  manifest.ts       PWA manifest
  opengraph-image.tsx  Dynamic 1200x630 Open Graph card
components/         ScreenplayEditor, CorkboardPanel, VersionsDialog, ScriptStatsModal, DrishoLogo, SplashScreen, InstallAppButton, QuickGuideModal, PrintView
desktop/            Electron wrapper & electron-builder config (Windows .exe, macOS .dmg, Linux .AppImage)
mobile/             Capacitor Android & iOS native wrapper projects (Android Studio & Xcode)
lib/
  translit/         Pure Avro-style parser, casual wordlist, candidate ranker
  editor/           TipTap schema, RomanOriginMark, scene reorder/diff/stats, sample script, shortcuts, helpers
  export/           Fountain (import/export), Markdown, TXT, filename utilities
  sync/             IndexedDB wrapper, Supabase client, optimistic revision sync engine
public/
  brand/            Master wordmark SVG, compact D mark SVG, brightness mask PNG, README banner SVG
  icons/            16/32/48 favicons and 192/512/maskable PWA icons
  sw.js             Offline service worker
docs/               v1 specification and DRISHO v2 brand/feature plan
supabase/migrations/  Postgres schema & RLS policies
tests/              Vitest unit tests & Playwright E2E suite
.github/workflows/  CI verification, Android APK release, and Desktop installer release workflows
```

---

## Contributing & Security

- Read [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request.
- See [`SECURITY.md`](SECURITY.md) for reporting vulnerabilities privately and deployment security guidelines.
- Automated CI runs `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` via [`.github/workflows/ci.yml`](.github/workflows/ci.yml), alongside [`mobile-release.yml`](.github/workflows/mobile-release.yml) and [`desktop-release.yml`](.github/workflows/desktop-release.yml).

## License

Licensed under the [MIT License](LICENSE).
