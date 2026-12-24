import { describe, expect, it } from "vitest";
import { convert, convertSelectionText, transliteratePhonetic } from "@/lib/translit";
import type { DictionaryEntry } from "@/lib/types";

describe("phonetic transliteration", () => {
  it("converts basic Bengali vowels and consonants", () => {
    expect(transliteratePhonetic("ami")).toBe("আমি");
    expect(transliteratePhonetic("tumi")).toBe("তুমি");
    expect(transliteratePhonetic("ghor")).toBe("ঘর");
    expect(transliteratePhonetic("rat")).toBe("রাত");
    expect(transliteratePhonetic("kotha")).toBe("কথা");
    expect(transliteratePhonetic("bangla")).toBe("বাংলা");
  });

  it("handles conjuncts and post-consonant modifiers", () => {
    expect(transliteratePhonetic("rokto")).toBe("রক্ত");
    expect(transliteratePhonetic("prothom")).toBe("প্রথম");
    expect(transliteratePhonetic("onyo")).toBe("অন্য");
    expect(transliteratePhonetic("kOthay")).toBe("কোথায়".normalize("NFC"));
    expect(transliteratePhonetic("bhalobasa")).toBe("ভালবাসা");
    expect(convert("bhalobasha", [])[0]?.bengali).toBe("ভালোবাসা");
  });

  it("produces NFC normalized strings", () => {
    const out = transliteratePhonetic("kothay");
    expect(out).toBe(out.normalize("NFC"));
  });
});

describe("convert(word, dictionary) lookup order and ranking", () => {
  it("prefers casual wordlist over strict phonetic rules for common words", () => {
    const bhalo = convert("bhalo", []);
    expect(bhalo[0]?.bengali).toBe("ভালো");
    expect(bhalo.some((c) => c.bengali === "ভাল")).toBe(true);

    const jabo = convert("jabo", []);
    expect(jabo[0]?.bengali).toBe("যাবো");
  });

  it("ranks personal dictionary entries highest by use count", () => {
    const dict: DictionaryEntry[] = [
      { roman: "bhalo", bengali: "ভাল", uses: 2 },
      { roman: "bhalo", bengali: "ভালোবাসি", uses: 10 },
    ];
    const res = convert("bhalo", dict);
    expect(res[0]?.bengali).toBe("ভালোবাসি");
    expect(res[0]?.source).toBe("dictionary");
    expect(res[1]?.bengali).toBe("ভাল");
  });

  it("limits candidates to 4 and deduplicates", () => {
    const res = convert("sokal", []);
    expect(res.length).toBeGreaterThan(0);
    expect(res.length).toBeLessThanOrEqual(4);
    const unique = new Set(res.map((r) => r.bengali));
    expect(unique.size).toBe(res.length);
  });

  it("generates confused-sound variants (j/z, t/T, s/sh/S, o/O)", () => {
    const res = convert("jodi", []);
    expect(res.some((c) => c.bengali === "যদি")).toBe(true);
    const sRes = convert("shomoy", []);
    expect(sRes[0]?.bengali).toBe("সময়".normalize("NFC"));
  });

  it("converts pasted selection text preserving punctuation", () => {
    expect(convertSelectionText("ami bhalo achi.", [])).toBe("আমি ভালো আছি।");
  });
});

describe("Milestone 2: 200-word realistic Banglish screenplay corpus (>=90% accuracy)", () => {
  const CORPUS: Array<[string, string]> = [
    ["ami", "আমি"],
    ["tumi", "তুমি"],
    ["apni", "আপনি"],
    ["se", "সে"],
    ["amra", "আমরা"],
    ["tomra", "তোমরা"],
    ["tara", "তারা"],
    ["amar", "আমার"],
    ["tomar", "তোমার"],
    ["tar", "তার"],
    ["amader", "আমাদের"],
    ["tomader", "তোমাদের"],
    ["tader", "তাদের"],
    ["amake", "আমাকে"],
    ["tomake", "তোমাকে"],
    ["take", "তাকে"],
    ["eta", "এটা"],
    ["ota", "ওটা"],
    ["seta", "সেটা"],
    ["ei", "এই"],
    ["oi", "ওই"],
    ["sei", "সেই"],
    ["ke", "কে"],
    ["ki", "কি"],
    ["keno", "কেন"],
    ["kothay", "কোথায়"],
    ["kokhon", "কখন"],
    ["kemon", "কেমন"],
    ["kon", "কোন"],
    ["kichu", "কিছু"],
    ["sob", "সব"],
    ["sobai", "সবাই"],
    ["keu", "কেউ"],
    ["bhalo", "ভালো"],
    ["kharap", "খারাপ"],
    ["sundor", "সুন্দর"],
    ["boro", "বড়"],
    ["choto", "ছোট"],
    ["notun", "নতুন"],
    ["purono", "পুরোনো"],
    ["ekhon", "এখন"],
    ["tokhon", "তখন"],
    ["jokhon", "যখন"],
    ["ekhane", "এখানে"],
    ["okhane", "ওখানে"],
    ["sekhane", "সেখানে"],
    ["kotha", "কথা"],
    ["karon", "কারণ"],
    ["beshi", "বেশি"],
    ["kom", "কম"],
    ["khub", "খুব"],
    ["ektu", "একটু"],
    ["onek", "অনেক"],
    ["shudhu", "শুধু"],
    ["ar", "আর"],
    ["ebong", "এবং"],
    ["kintu", "কিন্তু"],
    ["tobe", "তবে"],
    ["ba", "বা"],
    ["jodi", "যদি"],
    ["tahole", "তাহলে"],
    ["tai", "তাই"],
    ["kache", "কাছে"],
    ["dure", "দূরে"],
    ["bhitore", "ভিতরে"],
    ["baire", "বাইরে"],
    ["upore", "উপরে"],
    ["niche", "নিচে"],
    ["samne", "সামনে"],
    ["pichone", "পিছনে"],
    ["pashe", "পাশে"],
    ["sathe", "সাথে"],
    ["songe", "সঙ্গে"],
    ["jonno", "জন্য"],
    ["theke", "থেকে"],
    ["diye", "দিয়ে"],
    ["niye", "নিয়ে"],
    ["hoyto", "হয়তো"],
    ["oboshoy", "অবশ্যই"],
    ["thik", "ঠিক"],
    ["bhul", "ভুল"],
    ["aste", "আস্তে"],
    ["jore", "জোরে"],
    ["taratari", "তাড়াতাড়ি"],
    ["sohoj", "সহজ"],
    ["kothin", "কঠিন"],
    ["sotti", "সত্যি"],
    ["ekdom", "একদম"],
    ["ashole", "আসলে"],
    ["jabo", "যাবো"],
    ["jao", "যাও"],
    ["jay", "যায়"],
    ["jacche", "যাচ্ছে"],
    ["jabe", "যাবে"],
    ["geche", "গেছে"],
    ["gelo", "গেল"],
    ["giye", "গিয়ে"],
    ["ashbo", "আসবো"],
    ["aso", "আসো"],
    ["ashe", "আসে"],
    ["ashbe", "আসবে"],
    ["eseche", "এসেছে"],
    ["elo", "এলো"],
    ["ese", "এসে"],
    ["koro", "করো"],
    ["kori", "করি"],
    ["kore", "করে"],
    ["korche", "করছে"],
    ["korbo", "করবো"],
    ["korbe", "করবে"],
    ["koreche", "করেছে"],
    ["korlo", "করলো"],
    ["korte", "করতে"],
    ["bolo", "বলো"],
    ["boli", "বলি"],
    ["bole", "বলে"],
    ["bolche", "বলছে"],
    ["bolbo", "বলবো"],
    ["bolbe", "বলবে"],
    ["boleche", "বলেছে"],
    ["bollo", "বললো"],
    ["bolte", "বলতে"],
    ["dekho", "দেখো"],
    ["dekhi", "দেখি"],
    ["dekhe", "দেখে"],
    ["dekhbo", "দেখবো"],
    ["dekhlo", "দেখলো"],
    ["dekhte", "দেখতে"],
    ["shono", "শোনো"],
    ["shuni", "শুনি"],
    ["shone", "শোনে"],
    ["shunte", "শুনতে"],
    ["thako", "থাকো"],
    ["thaki", "থাকি"],
    ["thake", "থাকে"],
    ["thakbo", "থাকবো"],
    ["thakbe", "থাকবে"],
    ["hobe", "হবে"],
    ["hoy", "হয়"],
    ["hocche", "হচ্ছে"],
    ["hoyeche", "হয়েছে"],
    ["holo", "হলো"],
    ["hoye", "হয়ে"],
    ["ache", "আছে"],
    ["achi", "আছি"],
    ["chilo", "ছিল"],
    ["chilam", "ছিলাম"],
    ["nei", "নেই"],
    ["na", "না"],
    ["noy", "নয়"],
    ["haa", "হ্যাঁ"],
    ["dao", "দাও"],
    ["dey", "দেয়"],
    ["debo", "দেবো"],
    ["dilo", "দিলো"],
    ["dite", "দিতে"],
    ["nao", "নাও"],
    ["nebo", "নেবো"],
    ["nilo", "নিলো"],
    ["nite", "নিতে"],
    ["jani", "জানি"],
    ["jane", "জানে"],
    ["jante", "জানতে"],
    ["bujhi", "বুঝি"],
    ["bujhte", "বুঝতে"],
    ["pari", "পারি"],
    ["pare", "পারে"],
    ["parbo", "পারবো"],
    ["chao", "চাও"],
    ["chai", "চাই"],
    ["cholo", "চলো"],
    ["ghor", "ঘর"],
    ["bari", "বাড়ি"],
    ["rasta", "রাস্তা"],
    ["akash", "আকাশ"],
    ["brishti", "বৃষ্টি"],
    ["alo", "আলো"],
    ["ondhokar", "অন্ধকার"],
    ["rat", "রাত"],
    ["din", "দিন"],
    ["shokal", "সকাল"],
    ["dupur", "দুপুর"],
    ["bikel", "বিকেল"],
    ["sondhe", "সন্ধে"],
    ["somoy", "সময়"],
    ["aj", "আজ"],
    ["kal", "কাল"],
    ["manush", "মানুষ"],
    ["chele", "ছেলে"],
    ["meye", "মেয়ে"],
    ["bondhu", "বন্ধু"],
    ["ma", "মা"],
    ["baba", "বাবা"],
    ["bhai", "ভাই"],
    ["bon", "বোন"],
    ["dorja", "দরজা"],
    ["janala", "জানালা"],
    ["gari", "গাড়ি"],
    ["cha", "চা"],
    ["jol", "জল"],
    ["boi", "বই"],
    ["chobi", "ছবি"],
    ["gaan", "গান"],
    ["golpo", "গল্প"],
    ["bangla", "বাংলা"],
    ["raju", "রাজু"],
  ];

  it("converts at least 90% of a 200-word corpus accurately as top candidate", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(200);
    let exactTopMatches = 0;
    const misses: string[] = [];

    for (const [roman, expected] of CORPUS) {
      const candidates = convert(roman, []);
      const got = candidates[0]?.bengali;
      if (got === expected.normalize("NFC")) {
        exactTopMatches += 1;
      } else {
        misses.push(`${roman}: expected ${expected}, got ${got}`);
      }
    }

    const accuracy = exactTopMatches / CORPUS.length;
    expect(misses).toEqual([]);
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
  });
});
