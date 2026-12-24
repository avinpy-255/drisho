import type { DictionaryEntry } from "@/lib/types";
import { transliteratePhonetic } from "./phonetic";
import type { TranslitCandidate } from "./types";
import { CASUAL_WORDLIST } from "./wordlist";

interface SoundSwap {
  pattern: RegExp;
  replacements: string[];
}

const CONFUSED_SOUND_SWAPS: SoundSwap[] = [
  { pattern: /j/g, replacements: ["z"] },
  { pattern: /z/g, replacements: ["j"] },
  { pattern: /o$/g, replacements: ["O"] },
  { pattern: /o/g, replacements: ["O"] },
  { pattern: /O/g, replacements: ["o"] },
  { pattern: /t/g, replacements: ["T"] },
  { pattern: /T/g, replacements: ["t"] },
  { pattern: /d/g, replacements: ["D"] },
  { pattern: /D/g, replacements: ["d"] },
  { pattern: /n/g, replacements: ["N"] },
  { pattern: /N/g, replacements: ["n"] },
  { pattern: /r/g, replacements: ["R"] },
  { pattern: /R/g, replacements: ["r"] },
  { pattern: /sh/g, replacements: ["s", "Sh", "S"] },
  { pattern: /Sh/g, replacements: ["sh", "s"] },
  { pattern: /s/g, replacements: ["sh", "S", "Sh"] },
  { pattern: /S/g, replacements: ["s", "sh"] },
  { pattern: /ch/g, replacements: ["c"] },
  { pattern: /c/g, replacements: ["ch"] },
  { pattern: /i/g, replacements: ["I"] },
  { pattern: /I/g, replacements: ["i"] },
  { pattern: /u/g, replacements: ["U"] },
  { pattern: /U/g, replacements: ["u"] },
];

function generateRomanVariants(word: string): string[] {
  const variants = new Set<string>();
  const lower = word.toLowerCase();

  // Always prioritize trailing o -> O (e.g. bhalo -> bhalO -> ভালো, koro -> korO -> করো)
  if (word.endsWith("o")) {
    variants.add(word.slice(0, -1) + "O");
  }
  if (lower.endsWith("o") && lower !== word) {
    variants.add(lower.slice(0, -1) + "O");
  }

  // Single-rule substitutions
  for (const { pattern, replacements } of CONFUSED_SOUND_SWAPS) {
    if (pattern.test(word)) {
      for (const rep of replacements) {
        variants.add(word.replace(pattern, rep));
      }
    }
    if (lower !== word && pattern.test(lower)) {
      for (const rep of replacements) {
        variants.add(lower.replace(pattern, rep));
      }
    }
  }

  // Two-step common combination: j->z + trailing o->O (e.g. jabo -> zabO -> যাবো)
  if (word.includes("j") && word.endsWith("o")) {
    variants.add(word.replace(/j/g, "z").slice(0, -1) + "O");
  }
  // s/sh + trailing o->O
  if (word.endsWith("o") && (word.includes("s") || word.includes("sh"))) {
    const base = word.slice(0, -1) + "O";
    variants.add(base.replace(/sh/g, "s"));
    variants.add(base.replace(/s/g, "sh"));
  }

  variants.delete(word);
  return Array.from(variants);
}

/**
 * Pure transliteration function: convert(word, dictionary) -> candidates[]
 *
 * Lookup order:
 * 1. Personal dictionary (ranked by uses desc)
 * 2. Built-in list of common casual spellings
 * 3. Avro-style phonetic rules
 * 4. Confused-sound variants (j/z, o/O, t/T, d/D, n/N, r/R, s/sh/S, etc.)
 *    with dictionary matches ranked first by use count.
 */
export function convert(
  word: string,
  dictionary: readonly DictionaryEntry[] = [],
  limit = 4,
): TranslitCandidate[] {
  const trimmed = word.trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const seen = new Set<string>();
  const results: TranslitCandidate[] = [];

  const pushCandidate = (
    bengali: string,
    source: TranslitCandidate["source"],
    uses = 0,
  ) => {
    const normalized = bengali.normalize("NFC");
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    results.push({ bengali: normalized, source, uses });
  };

  // Build quick lookup from dictionary for exact word + lowercase + variants
  const dictExact = dictionary
    .filter((d) => d.roman === trimmed || d.roman.toLowerCase() === lower)
    .sort((a, b) => b.uses - a.uses);

  for (const entry of dictExact) {
    pushCandidate(entry.bengali, "dictionary", entry.uses);
  }

  // Also check if any generated Roman variants have dictionary matches
  const romanVariants = generateRomanVariants(trimmed);
  const variantSet = new Set(romanVariants.map((v) => v.toLowerCase()));
  const dictVariantMatches = dictionary
    .filter(
      (d) =>
        d.roman !== trimmed &&
        d.roman.toLowerCase() !== lower &&
        (romanVariants.includes(d.roman) || variantSet.has(d.roman.toLowerCase())),
    )
    .sort((a, b) => b.uses - a.uses);

  for (const entry of dictVariantMatches) {
    pushCandidate(entry.bengali, "dictionary", entry.uses);
  }

  // 2. Built-in casual wordlist
  const wordlistExact = CASUAL_WORDLIST[trimmed] ?? CASUAL_WORDLIST[lower];
  if (wordlistExact) {
    for (const bn of wordlistExact) {
      pushCandidate(bn, "wordlist", 0);
    }
  }

  // 3. Phonetic rules on the direct word
  const phoneticPrimary = transliteratePhonetic(trimmed);
  if (phoneticPrimary) {
    pushCandidate(phoneticPrimary, "phonetic", 0);
  }

  // 4. Confused-sound variants (wordlist hits first, then phonetic)
  for (const v of romanVariants) {
    const wl = CASUAL_WORDLIST[v] ?? CASUAL_WORDLIST[v.toLowerCase()];
    if (wl) {
      for (const bn of wl) {
        pushCandidate(bn, "variant", 0);
      }
    }
  }

  for (const v of romanVariants) {
    if (results.length >= limit * 2) break;
    const bn = transliteratePhonetic(v);
    if (bn) {
      pushCandidate(bn, "variant", 0);
    }
  }

  return results.slice(0, limit);
}

/**
 * Converts a multi-word Banglish string (e.g. from "Convert selection")
 * preserving whitespace and punctuation.
 */
export function convertSelectionText(
  text: string,
  dictionary: readonly DictionaryEntry[] = [],
): string {
  // Split into tokens of ASCII letters/apostrophes/digits/carets vs delimiters
  const tokens = text.split(/([A-Za-z0-9^`:']+)/);
  return tokens
    .map((tok) => {
      if (!tok) return tok;
      if (/^[A-Za-z0-9^`:']+$/.test(tok)) {
        const candidates = convert(tok, dictionary, 1);
        return candidates[0]?.bengali ?? tok;
      }
      if (tok === ".") return "।";
      return tok;
    })
    .join("")
    .normalize("NFC");
}

