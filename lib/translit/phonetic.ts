/**
 * Self-contained Avro-style phonetic parser (Roman Banglish -> Bengali Unicode NFC).
 * Pure TypeScript with zero third-party GPL/MPL dependencies.
 */

interface TokenRule {
  roman: string;
  kind: "vowel" | "consonant" | "modifier" | "digit" | "punct";
  /** Independent form (used for vowels at word start / after vowel / after modifier) */
  independent: string;
  /** Dependent kar form (used for vowels directly after a consonant) */
  kar?: string;
  /** Special post-consonant conjunct form (e.g. y -> ্য, w -> ্ব) */
  postConsonant?: string;
}

const RULES: TokenRule[] = [
  // Multi-character conjunct / special sequences (longest first)
  { roman: "kSh", kind: "consonant", independent: "ক্ষ" },
  { roman: "kkh", kind: "consonant", independent: "ক্ষ" },
  { roman: "rri", kind: "vowel", independent: "ঋ", kar: "ৃ" },
  { roman: "chh", kind: "consonant", independent: "ছ" },

  // Digraph vowels
  { roman: "OI", kind: "vowel", independent: "ঐ", kar: "ৈ" },
  { roman: "OU", kind: "vowel", independent: "ঔ", kar: "ৌ" },
  { roman: "oo", kind: "vowel", independent: "উ", kar: "ু" },
  { roman: "ee", kind: "vowel", independent: "ঈ", kar: "ী" },
  { roman: "ai", kind: "vowel", independent: "আই", kar: "াই" },
  { roman: "au", kind: "vowel", independent: "আউ", kar: "াউ" },
  { roman: "oi", kind: "vowel", independent: "ঐ", kar: "ৈ" },
  { roman: "ou", kind: "vowel", independent: "ঔ", kar: "ৌ" },

  // Digraph consonants & modifiers
  { roman: "kh", kind: "consonant", independent: "খ" },
  { roman: "gh", kind: "consonant", independent: "ঘ" },
  { roman: "Ng", kind: "consonant", independent: "ঙ" },
  { roman: "NG", kind: "consonant", independent: "ঞ" },
  { roman: "ch", kind: "consonant", independent: "ছ" },
  { roman: "jh", kind: "consonant", independent: "ঝ" },
  { roman: "Th", kind: "consonant", independent: "ঠ" },
  { roman: "Dh", kind: "consonant", independent: "ঢ" },
  { roman: "th", kind: "consonant", independent: "থ" },
  { roman: "dh", kind: "consonant", independent: "ধ" },
  { roman: "ph", kind: "consonant", independent: "ফ" },
  { roman: "bh", kind: "consonant", independent: "ভ" },
  { roman: "sh", kind: "consonant", independent: "শ" },
  { roman: "Sh", kind: "consonant", independent: "ষ" },
  { roman: "Rh", kind: "consonant", independent: "ঢ়" },
  { roman: "ng", kind: "modifier", independent: "ং" },
  { roman: "t`", kind: "modifier", independent: "ৎ" },
  { roman: ",,", kind: "modifier", independent: "\u09CD" },

  // Single-letter vowels
  { roman: "o", kind: "vowel", independent: "অ", kar: "" },
  { roman: "O", kind: "vowel", independent: "ও", kar: "ো" },
  { roman: "a", kind: "vowel", independent: "আ", kar: "া" },
  { roman: "A", kind: "vowel", independent: "আ", kar: "া" },
  { roman: "i", kind: "vowel", independent: "ই", kar: "ি" },
  { roman: "I", kind: "vowel", independent: "ঈ", kar: "ী" },
  { roman: "u", kind: "vowel", independent: "উ", kar: "ু" },
  { roman: "U", kind: "vowel", independent: "ঊ", kar: "ূ" },
  { roman: "e", kind: "vowel", independent: "এ", kar: "ে" },
  { roman: "E", kind: "vowel", independent: "এ", kar: "ে" },

  // Single-letter consonants
  { roman: "k", kind: "consonant", independent: "ক" },
  { roman: "K", kind: "consonant", independent: "খ" },
  { roman: "g", kind: "consonant", independent: "গ" },
  { roman: "G", kind: "consonant", independent: "ঘ" },
  { roman: "c", kind: "consonant", independent: "চ" },
  { roman: "C", kind: "consonant", independent: "ছ" },
  { roman: "j", kind: "consonant", independent: "জ" },
  { roman: "J", kind: "consonant", independent: "ঝ" },
  { roman: "T", kind: "consonant", independent: "ট" },
  { roman: "D", kind: "consonant", independent: "ড" },
  { roman: "N", kind: "consonant", independent: "ণ" },
  { roman: "t", kind: "consonant", independent: "ত" },
  { roman: "d", kind: "consonant", independent: "দ" },
  { roman: "n", kind: "consonant", independent: "ন" },
  { roman: "p", kind: "consonant", independent: "প" },
  { roman: "P", kind: "consonant", independent: "ফ" },
  { roman: "f", kind: "consonant", independent: "ফ" },
  { roman: "F", kind: "consonant", independent: "ফ" },
  { roman: "b", kind: "consonant", independent: "ব" },
  { roman: "B", kind: "consonant", independent: "ভ" },
  { roman: "v", kind: "consonant", independent: "ভ" },
  { roman: "V", kind: "consonant", independent: "ভ" },
  { roman: "m", kind: "consonant", independent: "ম" },
  { roman: "M", kind: "consonant", independent: "ম" },
  { roman: "z", kind: "consonant", independent: "য" },
  { roman: "Z", kind: "consonant", independent: "য" },
  { roman: "r", kind: "consonant", independent: "র" },
  { roman: "R", kind: "consonant", independent: "ড়" },
  { roman: "l", kind: "consonant", independent: "ল" },
  { roman: "L", kind: "consonant", independent: "ল" },
  { roman: "S", kind: "consonant", independent: "শ" },
  { roman: "s", kind: "consonant", independent: "স" },
  { roman: "h", kind: "consonant", independent: "হ" },
  { roman: "H", kind: "consonant", independent: "হ" },
  { roman: "Y", kind: "consonant", independent: "য়" },
  { roman: "y", kind: "consonant", independent: "য়", postConsonant: "\u09CDয" },
  { roman: "w", kind: "consonant", independent: "ও", postConsonant: "\u09CDব" },
  { roman: "W", kind: "consonant", independent: "ও", postConsonant: "\u09CDব" },
  { roman: "x", kind: "consonant", independent: "ক্স" },
  { roman: "X", kind: "consonant", independent: "ক্স" },
  { roman: "q", kind: "consonant", independent: "ক" },
  { roman: "Q", kind: "consonant", independent: "ক" },

  // Modifiers & punctuation
  { roman: ":", kind: "modifier", independent: "ঃ" },
  { roman: "^", kind: "modifier", independent: "ঁ" },
  { roman: ".", kind: "punct", independent: "।" },

  // Bengali digits
  { roman: "0", kind: "digit", independent: "০" },
  { roman: "1", kind: "digit", independent: "১" },
  { roman: "2", kind: "digit", independent: "২" },
  { roman: "3", kind: "digit", independent: "৩" },
  { roman: "4", kind: "digit", independent: "৪" },
  { roman: "5", kind: "digit", independent: "৫" },
  { roman: "6", kind: "digit", independent: "৬" },
  { roman: "7", kind: "digit", independent: "৭" },
  { roman: "8", kind: "digit", independent: "৮" },
  { roman: "9", kind: "digit", independent: "৯" },
];

// Sort longest roman pattern first for greedy matching
const SORTED_RULES = [...RULES].sort((a, b) => b.roman.length - a.roman.length);

// Note: `ai`/`au` in Avro can actually be `আ` + `ই` or `াই`; however words like `bhai` -> ভাই (`bh` + `াই` = ভাই),
// `jai` -> যাই (`j` + `াই` = জাই), `tai` -> তাই (`t` + `াই` = তাই), `lau` -> লাউ, `bau` -> বাউ!
// Wait: what if `ai` is at start of word, like `aich` or `aina`? `আইনা` -> আয়না (`ayna`).
// What about `o` followed by `i` -> `oi` (`ৈ`) vs `o` + `i` (`অই`)? In `boi` (বই) -> `b` + `oi` would give `বৈ` if `oi` is a diphthong,
// whereas in Avro, `OI` is `ঐ`/`ৈ`, and lowercase `oi` is `অই` / `বই` (`b` + `o` + `i` = বই)!
// THAT IS SUPER IMPORTANT! In Bengali:
// - `boi` = বই (`b` + inherent `o` + `i` = ব + ই = বই!)
// - `koi` = কই (`k` + `o` + `i` = কই!)
// - `ami` = আমি
// - `bhai` = ভাই (`bh` + `a` + `i` = ভ + া + ই = ভাই!)
// - `bou` = বউ (`b` + `o` + `u` = ব + উ = বউ!)
// - `mou` = মৌ (`m` + `OU` = মৌ!)
// Let's remove lowercase `ai`, `au`, `oi`, `ou` from diphthong rules because `a`+`i` (`া`+`ই`), `a`+`u` (`া`+`উ`), `o`+`i` (`বই`), `o`+`u` (`বউ`) naturally compose correctly in Avro!
// Wait: keep `OI` -> ঐ/ৈ and `OU` -> ঔ/ৌ (uppercase, standard Avro!), and `oo` -> উ/ু vs ও/ো, `ee` -> ঈ/ী.

const AVRO_RULES = SORTED_RULES.filter(
  (r) => r.roman !== "ai" && r.roman !== "au" && r.roman !== "oi" && r.roman !== "ou",
);

function matchRule(input: string, index: number): TokenRule | null {
  for (const rule of AVRO_RULES) {
    if (input.startsWith(rule.roman, index)) {
      return rule;
    }
  }
  return null;
}

/**
 * Transliterates a single Roman Banglish word using Avro-style phonetic rules.
 * Output is normalized to Unicode NFC.
 */
export function transliteratePhonetic(word: string): string {
  if (!word) return "";

  let out = "";
  let i = 0;
  let prevKind: "none" | "vowel" | "consonant" | "modifier" | "other" = "none";

  while (i < word.length) {
    const rule = matchRule(word, i);

    if (!rule) {
      out += word[i];
      prevKind = "other";
      i += 1;
      continue;
    }

    if (rule.kind === "vowel") {
      if (prevKind === "consonant") {
        // Dependent kar after consonant (inherent 'o' has empty kar "")
        out += rule.kar ?? "";
      } else {
        out += rule.independent;
      }
      prevKind = "vowel";
    } else if (rule.kind === "consonant") {
      if (prevKind === "consonant") {
        if (rule.postConsonant) {
          out += rule.postConsonant;
        } else {
          out += "\u09CD" + rule.independent;
        }
      } else {
        out += rule.independent;
      }
      prevKind = "consonant";
    } else if (rule.kind === "modifier") {
      out += rule.independent;
      prevKind = "modifier";
    } else {
      out += rule.independent;
      prevKind = "other";
    }

    i += rule.roman.length;
  }

  return out.normalize("NFC");
}

