# Changelog

All notable changes to **DRISHO (দৃশ্য)** are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- **Story Mode** workspace for prose and chapters (`/story`, `/story/[id]`, `/story/[id]/print`) with `Noto Serif Bengali` typography, generous line height, and calm single reading column.
- **Mode Switch** segmented radio control with crisp pixel-aligned Script & Story icons (`mode-script.svg`, `mode-story.svg`), keyboard navigation, reduced-motion flip, and `Ctrl/Cmd+Alt+0` shortcut.
- Document `kind` (`"screenplay" | "story"`) across IndexedDB v3 migration, Supabase migration `0003_document_kind.sql`, `.md`/`.fountain` + `.drisho.json` sidecars, Google Drive sync, and ZIP backups.
- Chapter outline (`Ctrl/Cmd+K`), drag-to-reorder chapter cards (`Ctrl/Cmd+Shift+C`), Bengali-aware word count, reading time (adjustable WPM), daily word goal, snapshots with single-chapter restore.
- Story exports: PDF book layout (chapter page breaks and page numbers), Markdown (`.md`), Plain Text (`.txt`), and Google Docs Heading 1 mapper.
- Auto-update foundation: `latest.json` Ed25519 manifest verification, SHA-256 verification, release manifest generator script, Settings > Updates controls, What's New dialog, and non-disruptive PWA reload prompt.

### Changed
- Added story mode theme tokens (`--story-text`, `--story-heading`, `--story-quote-bar`, `--story-note`, `--story-column-width`) across Dracula, Cyberpunk, and Matte Black themes.
- Updated desktop and Android storage plugins and Drive sync to recognize `.md` + `.drisho.json` pairs alongside `.fountain`.

## [0.2.0] - 2026-12-25

### Added
- Local folder storage (`.fountain` + `.drisho.json` sidecars + snapshots) across web, Electron, and Android.
- Google OAuth, two-way Google Drive sync with conflict preservation, and one-way Google Docs export.
- BYOK AI assistant with local encrypted key storage and stateless allowlisted proxy.
- Privacy policy page (`/privacy`) and `PRIVACY.md`.

### Fixed
- Refined Banglish conversion edge cases and Android Backspace revert after conversion.
