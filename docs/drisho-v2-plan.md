# Drisho v2 Plan

Assumes v1 matches `scriptwriting-app-spec.md`. Items marked **(pick)** are proposals that need your decision.

## 1. Goals

1. Give the app a finished identity built on the ASCII-art DRISHO wordmark.
2. Make the three themes (Dracula, Cyberpunk, Matte black) feel designed, not just recoloured.
3. Fix whatever rough edges you hit while writing real scripts (see section 7).
4. Add the features you choose from section 5.

## 2. Brand identity

### 2.1 What the logo is
The supplied image is a grayscale, dithered ASCII-art rendering of the letters D R I S H O on a dark background. Its character is pixel texture, monospace and a terminal feel. That becomes the brand language: dither patterns, block characters and monospace labels.

### 2.2 Name
The image spells **DRISHO**, while the earlier brand kit used "Drishyo" (দৃশ্য). Pick one spelling and use it everywhere: app title, PWA name, exports and repo. **Decision needed.**

### 2.3 Asset pipeline
The source is a small raster image, which will blur if scaled. Plan:

| Asset | How |
|---|---|
| Master wordmark | Re-draw as an SVG grid of rectangles (one per dither cell), or re-render the same style from text at high resolution |
| Theme-aware wordmark | Turn the image's brightness into transparency, then use it as a CSS mask so the fill colour follows `--accent` or `--text` |
| Compact mark | The "D" cut from the wordmark, in the same dither style |
| Favicon | 16, 32 and 48 px, compact mark only (the full wordmark is unreadable that small) |
| PWA icons | 192 and 512 px, plus a maskable 512 px with safe padding |
| Social/OG image | 1200 x 630, wordmark on theme background |
| Splash screen | Wordmark with a short "dither-in" animation |

If the pixel grid is rendered at fractional sizes it will shimmer, so use `image-rendering: pixelated` for raster versions and integer scale factors.

### 2.4 Usage rules
- Minimum wordmark width: 120 px. Below that, use the compact mark.
- Clear space around the logo: one letter-height (the height of the "D") on all sides.
- Don't stretch, recolour outside the theme tokens, or add outlines.
- Light backgrounds are not supported in v2; all three themes are dark.

### 2.5 Typography
- Brand and UI labels: a monospace font (for example JetBrains Mono or Space Mono) to match the ASCII character.
- Reading and Bengali UI text: Noto Sans Bengali.
- Script pages: Courier Prime for Latin, Noto Sans Bengali for Bengali, as in v1.

### 2.6 Tone
Small, quiet, tool-like. No mascots. The Bengali name দৃশ্য appears as a subtitle where there's room.

## 3. Themes

### 3.1 Token system
Keep the CSS variable approach from `themes.css`. All colours in the UI, editor and exports come from tokens; nothing is hard-coded.

### 3.2 Per-theme treatment of the logo

| Theme | Wordmark colour | Extra |
|---|---|---|
| Dracula | Foreground white, purple accent on hover | None |
| Cyberpunk | Cyan | Soft glow, optional slow scanline on the splash |
| Matte black | Warm off-white | No glow, no animation |

### 3.3 Settings
- Theme picker with live preview.
- Follow system setting is not needed (all dark), but add an "auto-switch by time" option **(pick)**.
- Reduced-motion setting turns off splash and glow animation.
- Theme persists on the device and syncs to your account.

### 3.4 Accessibility
Check text contrast in each theme on a phone outdoors. Muted text (`--muted`) is for secondary labels only. Never use accent colours alone to mark element types; keep indentation and capitalisation as well.

## 4. Technical changes

- Move theme tokens into the app's design system (Tailwind config plus the CSS file).
- Add `manifest.webmanifest` with the new icons and theme colours.
- Add a service worker for offline use if not already done in v1 milestone 5.
- Replace the favicon and `<title>`.
- Export headers (PDF, Markdown, TXT) show the wordmark text, not the image, and can be switched off in settings.

## 5. Feature proposals

Effort: S = a few hours, M = a day or two, L = a week or more.

### Writing flow
| Feature | What it does | Effort |
|---|---|---|
| Focus mode | Hides all chrome, dims everything except the current block | S |
| Typewriter scroll | Keeps the current line vertically centred | S |
| Voice dictation | Speak in Bengali, text appears in the current block | M |
| Roman/Bengali view toggle | Shows the Roman original of converted words, useful for checking spelling | M |
| Smart quotes and Bengali punctuation | `.` becomes `।` in বাং mode, plus a toggle for ellipsis and dashes | S |

### Structure and planning
| Feature | What it does | Effort |
|---|---|---|
| Scene cards (corkboard) | Each scene as a card with a summary; drag to reorder, which reorders the script | L |
| Scene status and tags | Draft / rewrite / done, plus colour tags | S |
| Per-scene notes | A side note that never exports | S |
| Beat sheet template | Save the Fountain-style structure of your own templates | M |
| Character and location bible | Name, description, notes, with a count of scenes each appears in | M |

### Review and revision
| Feature | What it does | Effort |
|---|---|---|
| Version compare | Side-by-side diff of two snapshots | M |
| Restore a single scene | Bring back one scene from an old version | M |
| Table read | Text-to-speech reads the script, one voice per character | L |
| Statistics | Pages, dialogue share per character, longest scenes, scenes per location | M |

### Export and sharing
| Feature | What it does | Effort |
|---|---|---|
| Title page editor | Title, author, contact, draft date | S |
| Import | Fountain and plain text, with block detection | M |
| Read-only share link | A link to a rendered script you can send to someone, revocable | M |
| Full backup | One ZIP of all scripts and the dictionary | S |

### Quality of life
| Feature | What it does | Effort |
|---|---|---|
| Writing goals | Daily page or word goal with a quiet progress bar | S |
| Dictionary manager upgrades | Search, merge duplicates, import a word list | S |
| Command palette | Ctrl+K for every action, not just scene jump | M |

## 6. Milestones

| # | Deliverable | Done when |
|---|---|---|
| 1 | Brand assets | Wordmark SVG, compact mark, favicon, PWA icons exist and look right on all three themes |
| 2 | Theme polish | All screens and exports use tokens only; contrast checked on a phone |
| 3 | Identity in the app | Splash, header, login page, manifest, title and exports updated |
| 4 | First feature batch | The features you pick as "must" are working |
| 5 | Second batch and clean-up | Remaining picks done; bugs from section 7 closed |

## 7. Bugs and annoyances to collect

Keep a running list while you write. A good format is one line each: where you were, what you did, what happened, what you expected. Include anything about Banglish conversion that came out wrong, since those become dictionary entries or rule fixes.

## 8. Open questions

1. Spelling of the name: DRISHO or Drishyo?
2. Which features from section 5 do you want, and in what order?
3. Do you want the splash animation, or should the app open straight into your last script?
4. Is the ASCII wordmark final, or will you try other styles?
