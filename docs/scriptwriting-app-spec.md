# Screenwriting App: Specification (v1)

"Script app" is a working title.

## 1. Overview

A personal screenwriting web app for writing Bengali screenplays by typing Banglish (Bengali in English letters), on phone or PC.

**Goals**
- Type Banglish, get Bengali script.
- Write screenplay format with very few taps or keys.
- Never lose work.
- Export to PDF, TXT, Markdown and Fountain.
- Run on the Vercel and Supabase free tiers.

**Not in v1:** collaboration, public sign-up, comments, AI writing help, native mobile apps, production features (revision colours, locked pages).

**User:** one person, the owner.

## 2. Tech stack

| Area | Choice |
|---|---|
| Framework | Next.js (App Router), TypeScript |
| Editor | TipTap (built on ProseMirror) |
| Styling | Tailwind CSS |
| Database and login | Supabase (Postgres, Auth) |
| Local storage | IndexedDB (through a small wrapper such as `idb`) |
| Transliteration | Avro-style phonetic rules, in the browser |
| PDF | Print stylesheet and the browser's "Save as PDF" |
| Hosting | Vercel Hobby plan |
| Tests | Vitest (logic), Playwright (flows) |

## 3. Screens

1. **Login** (`/login`): email and password.
2. **Script list** (`/`): title, last edited, sync status. Actions: new, rename, duplicate, delete (to trash), import.
3. **Editor** (`/script/[id]`): page, toolbar, scene navigator, export menu.
4. **Dictionary** (`/dictionary`): view, edit and delete Banglish → Bengali entries.
5. **Settings** (`/settings`): paper size, font size, default typing language per element, theme.

## 4. Editor

### 4.1 Elements
Each line is one block with a type and an ID.

| Element | Enter creates | Default typing |
|---|---|---|
| Scene heading | Action | EN |
| Action | Action | বাং |
| Character | Dialogue | বাং |
| Parenthetical | Dialogue | বাং |
| Dialogue | Character | বাং |
| Transition | Scene heading | EN |
| Note (not exported to PDF) | Action | বাং |

Enter on an empty block changes it to Action.

### 4.2 PC shortcuts

| Keys | Action |
|---|---|
| Enter | New block, type chosen from the table above |
| Tab / Shift+Tab | Cycle element type forward / back |
| Ctrl+Alt+1 to 7 | Set type, in the table's order |
| Shift+Enter | Line break inside a block |
| Ctrl+M | Toggle বাং / EN |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Ctrl+F | Find and replace |
| Ctrl+S | Save now and create a version |
| Ctrl+P | Export PDF |
| Ctrl+K | Jump to scene |
| `(` at the start of Dialogue | Becomes Parenthetical |
| `INT.` or `EXT.` at the start of a line | Becomes Scene heading |

Use Cmd for Ctrl and Option for Alt on macOS. Test every combination in your browser and desktop, since some may already be taken.

### 4.3 Mobile
- A toolbar fixed above the keyboard (positioned with the `visualViewport` API).
- Buttons: Scene, Action, Character, Dialogue, ( ), Transition, বাং/EN, Undo. It scrolls sideways.
- Suggestion strip directly above the toolbar.
- Enter behaves as on PC.
- Tap targets at least 44 px.
- Indents shrink on narrow screens. Export layout is unaffected.
- Scene navigator opens as a bottom sheet.

### 4.4 Helpers
- Autocomplete for character names, locations and time of day, collected from the current script.
- `(CONT'D)`, `(V.O.)` and `(O.S.)` offered after a character name.
- Scene numbers generated automatically, with a show/hide setting.
- Word count, scene count and estimated page count.

## 5. Banglish to Bengali

### 5.1 Behaviour
1. In বাং mode, a word converts on space, punctuation or Enter.
2. Backspace immediately after conversion restores the Roman text.
3. The suggestion strip shows up to 4 candidates, plus the original Roman word.
4. Picking a different candidate saves it to the dictionary.
5. Tapping an already converted word reopens its suggestions.
6. EN mode leaves text untouched.
7. Pasted text is never converted automatically. A "Convert selection" command does it.

### 5.2 Lookup order
1. Your personal dictionary.
2. A built-in list of common casual spellings.
3. Phonetic rules.

The list matters because Avro rules are strict. For example:

| Typed | Strict rules give | You probably mean |
|---|---|---|
| `bhalo` | ভাল | ভালো |
| `jabo` | জাব | যাবো |

### 5.3 Candidates
Generate variants by swapping commonly confused sounds: j/z (জ/য), o/O, t/T, d/D, n/N, r/R, s/sh/S. Rank dictionary matches first, then by use count.

### 5.4 Implementation notes
- Keep the engine a pure function, `convert(word, dictionary) → candidates[]`, separate from the editor.
- Android keyboards often do not report real key codes. Detect word boundaries from `beforeinput`/`input` and composition events, not `keydown`.
- Set `autocapitalize="none"`, `autocorrect="off"` and `spellcheck="false"`, because letter case changes the output.
- Store the original Roman text as a mark on each converted word, so it can be reverted later.
- Before choosing a library, check its maintenance and license. `nodejs-avro-phonetic` is MPL 1.1.

## 6. Data

### 6.1 Document format
```json
{
  "schema": 1,
  "blocks": [
    { "id": "b1", "type": "scene", "text": "INT. ঘর - রাত" },
    { "id": "b2", "type": "character", "text": "রাজু" },
    { "id": "b3", "type": "dialogue", "text": "আমি যাবো।" }
  ]
}
```
The editor's JSON also keeps the Roman originals. Normalise all text to Unicode NFC before saving.

### 6.2 Tables
```sql
create table scripts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users,
  title text not null default 'Untitled',
  content jsonb not null,
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table versions (
  id uuid primary key default gen_random_uuid(),
  script_id uuid not null references scripts on delete cascade,
  user_id uuid not null default auth.uid() references auth.users,
  content jsonb not null,
  created_at timestamptz not null default now()
);

create table dictionary (
  user_id uuid not null default auth.uid() references auth.users,
  roman text not null,
  bengali text not null,
  uses int not null default 1,
  primary key (user_id, roman, bengali)
);

alter table scripts enable row level security;
alter table versions enable row level security;
alter table dictionary enable row level security;

create policy own_scripts on scripts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_versions on versions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_dictionary on dictionary for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
```

## 7. Saving and sync
- Save to IndexedDB about 500 ms after typing stops.
- Sync to Supabase about 3 s after typing stops, and when the tab is hidden.
- Each update sends the revision it was based on. It succeeds only if the server still has that revision, then increments it.
- On a conflict (edited on phone and PC), keep both: save the local copy as a new script marked "conflict". No automatic merging.
- Status indicator: Saved on device / Synced / Offline / Conflict.
- Create a version every 10 minutes of active editing and on Ctrl+S. Keep the latest 50 per script.

## 8. Export

All exports run in the browser. File name: `title-YYYY-MM-DD`.

### 8.1 PDF
- A separate print view with `@page` rules; A4 by default, Letter optional.
- Fonts: Courier Prime for Latin, Noto Sans Bengali for Bengali.
- Margins: left 1.5 in, others 1 in.
- Indents from the left margin: dialogue 1 in, parenthetical 1.5 in, character 2 in. Transitions align right.
- Keep a scene heading with the next block, and a character name with its dialogue.
- Optional title page. Page numbers where the browser supports them.
- `(MORE)` and `(CONT'D)` across page breaks are left for later.
- Bengali pages will not follow the "one page per minute" rule exactly.

### 8.2 TXT
UTF-8, spaces for indentation, a blank line between elements.

### 8.3 Markdown

| Element | Output |
|---|---|
| Scene heading | `## INT. ঘর - রাত` |
| Action | plain paragraph |
| Character | `**রাজু**` |
| Parenthetical | `*(আস্তে)*` |
| Dialogue | line directly under the character |
| Transition | `> CUT TO:` |

### 8.4 Fountain (export and import)
Bengali has no capital letters, so use forced markers: `.` for scene headings that do not start with INT./EXT., `@` for characters, `>` for transitions, and `!` for action that could be misread. Notes use `[[ ]]`.

## 9. Non-functional requirements
- Typing stays smooth on a mid-range phone with a 120-page script.
- Installable as a PWA.
- Light and dark themes.
- Public sign-up disabled in Supabase.
- Only the Supabase URL and public anon key reach the browser. Never ship the service role key.

**Free tier limits to check before launch:** Vercel Hobby is for non-commercial use, and Supabase pauses inactive free projects after about a week. Export a backup regularly; Settings should offer "Download all scripts".

## 10. Project structure
```
app/            routes
components/     editor, toolbar, suggestion strip
lib/translit/   rules, word list, candidates
lib/editor/     node types, keymap
lib/sync/       IndexedDB, Supabase, conflicts
lib/export/     pdf, txt, markdown, fountain
supabase/       SQL migrations
tests/
```

## 11. Milestones

| # | Deliverable | Done when |
|---|---|---|
| 1 | Editor and shortcuts, local save | A full scene can be written on PC and phone, and survives a reload |
| 2 | Banglish conversion | A test list of 200 words you actually type converts at least 90% correctly |
| 3 | Login, sync, versions | A phone edit appears on PC; a forced conflict loses nothing |
| 4 | Exports | Bengali conjuncts and vowel signs render correctly in the PDF on phone and PC |
| 5 | PWA and offline | The app opens and saves in airplane mode, then syncs |

## 12. Assumptions to confirm
- A4 is the default paper size.
- Email and password login is acceptable.
- Offline support can wait until milestone 5.
