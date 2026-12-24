import type { ScriptDocument } from "@/lib/types";
import { createBlockId } from "./helpers";

export function createSampleScriptDocument(): ScriptDocument {
  const blocks = [
    {
      id: createBlockId(),
      type: "scene" as const,
      text: "INT. চা-দোকান - সন্ধ্যা",
    },
    {
      id: createBlockId(),
      type: "action" as const,
      text: "বাইরে হালকা বৃষ্টি। টিনের চালে বৃষ্টির শব্দ। কাউন্টারের কোণে বসে রাজু খাতায় কিছু লিখছে।",
    },
    {
      id: createBlockId(),
      type: "character" as const,
      text: "অনু",
    },
    {
      id: createBlockId(),
      type: "parenthetical" as const,
      text: "ভেজা ছাতা বন্ধ করতে করতে",
    },
    {
      id: createBlockId(),
      type: "dialogue" as const,
      text: "এত রাতেও লিখছো? চা ঠান্ডা হয়ে গেল তো।",
    },
    {
      id: createBlockId(),
      type: "character" as const,
      text: "রাজু",
    },
    {
      id: createBlockId(),
      type: "dialogue" as const,
      text: "দৃশ্যটা শেষ না করে উঠতে পারছি না।",
    },
    {
      id: createBlockId(),
      type: "note" as const,
      text: "Tip: Switch typing mode with Ctrl+M (বাং / EN). Press Backspace right after a converted word to restore the Banglish spelling.",
    },
    {
      id: createBlockId(),
      type: "transition" as const,
      text: "CUT TO:",
    },
  ];

  return {
    schema: 1,
    blocks: blocks.map((b) => ({
      ...b,
      text: b.text.normalize("NFC"),
    })),
  };
}
