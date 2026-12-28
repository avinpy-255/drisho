import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { convert, convertSelectionText } from "@/lib/translit";
import type { TranslitCandidate } from "@/lib/translit";
import {
  ELEMENT_META,
  ELEMENT_ORDER,
  type DictionaryEntry,
  type ElementType,
  type SceneMeta,
  type ScriptBlock,
  type ScriptDocument,
  type TypingLanguage,
} from "@/lib/types";
import { createBlockId } from "./helpers";

export const DocumentNode = Node.create({
  name: "doc",
  topNode: true,
  content: "screenplayBlock+",
});

export const ScreenplayBlockNode = Node.create({
  name: "screenplayBlock",
  group: "block",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createBlockId(),
        renderHTML: (attrs) => ({
          "data-block-id": attrs.id || createBlockId(),
        }),
      },
      elementType: {
        default: "action" as ElementType,
        parseHTML: (el) => (el.getAttribute("data-element-type") as ElementType) || "action",
        renderHTML: (attrs) => ({
          "data-element-type": attrs.elementType || "action",
          class: `sp-block sp-block--${attrs.elementType || "action"}`,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="screenplay-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { "data-type": "screenplay-block" }),
      0,
    ];
  },
});

export const RomanOriginMark = Mark.create({
  name: "romanOrigin",
  inclusive: false,
  spanning: false,

  addAttributes() {
    return {
      roman: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-roman") || "",
        renderHTML: (attrs) =>
          attrs.roman ? { "data-roman": attrs.roman, class: "sp-roman-word" } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-roman]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});

export interface SuggestionState {
  active: boolean;
  roman: string;
  candidates: TranslitCandidate[];
  /** Document range of the word (either pending Roman or converted Bengali) */
  from: number;
  to: number;
  isConverted: boolean;
  /** True right after automatic space/punct conversion so immediate Backspace reverts */
  justConverted: boolean;
  trailingDelimitersLength: number;
}

export const EMPTY_SUGGESTION: SuggestionState = {
  active: false,
  roman: "",
  candidates: [],
  from: 0,
  to: 0,
  isConverted: false,
  justConverted: false,
  trailingDelimitersLength: 0,
};

export interface TranslitControllerRef {
  language: TypingLanguage;
  dictionary: DictionaryEntry[];
  onSuggestionChange: (state: SuggestionState) => void;
  onLanguageAutoSwitch: (lang: TypingLanguage) => void;
  defaultLanguageByElement: Record<ElementType, TypingLanguage>;
  smartBengaliPunctuation?: boolean;
  autoDashesAndEllipsis?: boolean;
  onShortcutAction?: (
    action:
      | "save"
      | "print"
      | "find"
      | "jump"
      | "toggle_lang"
      | "focus"
      | "corkboard"
      | "switch_mode",
  ) => void;
}

export const translitPluginKey = new PluginKey<{
  justConverted: boolean;
  lastRoman: string;
  lastFrom: number;
  lastTo: number;
  lastDelimitersLength: number;
  isComposing: boolean;
}>("banglishTranslit");

const WORD_BOUNDARY_CHAR_RE = /^[\s,.;:!?)\]}"'\-—–“”‘’]$/;
const ROMAN_WORD_RE = /([A-Za-z][A-Za-z0-9^`']*)$/;

function isSpaceOrPunctDelimiter(ch: string): boolean {
  return WORD_BOUNDARY_CHAR_RE.test(ch);
}

/**
 * Extracts active block's ElementType at selection anchor.
 */
export function getActiveBlockElementType(editor: Editor): ElementType {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d);
    if (node.type.name === "screenplayBlock") {
      return (node.attrs.elementType as ElementType) || "action";
    }
  }
  return "action";
}

export function setActiveBlockElementType(
  editor: Editor,
  elementType: ElementType,
  controller?: TranslitControllerRef,
): boolean {
  const { state, view } = editor;
  const { $from } = state.selection;
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d);
    if (node.type.name === "screenplayBlock") {
      const pos = $from.before(d);
      const tr = state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        elementType,
      });
      view.dispatch(tr);
      if (controller) {
        const nextLang = controller.defaultLanguageByElement[elementType];
        controller.language = nextLang;
        controller.onLanguageAutoSwitch(nextLang);
      }
      return true;
    }
  }
  return false;
}

export function cycleBlockElementType(
  editor: Editor,
  direction: 1 | -1,
  controller?: TranslitControllerRef,
): boolean {
  const current = getActiveBlockElementType(editor);
  const idx = ELEMENT_ORDER.indexOf(current);
  const nextIdx = (idx + direction + ELEMENT_ORDER.length) % ELEMENT_ORDER.length;
  return setActiveBlockElementType(editor, ELEMENT_ORDER[nextIdx], controller);
}

/**
 * Converts any unconverted Roman word immediately before the cursor in the active block.
 */
export function convertWordBeforeCursor(
  view: EditorView,
  controller: TranslitControllerRef,
): boolean {
  if (controller.language !== "bn") return false;
  const { state } = view;
  const { $from, empty } = state.selection;
  if (!empty) return false;

  const blockStart = $from.start();
  const textBefore = state.doc.textBetween(blockStart, $from.pos, "\n", "\0");
  const match = textBefore.match(ROMAN_WORD_RE);
  if (!match) return false;

  const romanWord = match[1];
  const wordFrom = $from.pos - romanWord.length;
  const wordTo = $from.pos;

  // Skip if already has romanOrigin mark
  if (state.doc.rangeHasMark(wordFrom, wordTo, state.schema.marks.romanOrigin)) {
    return false;
  }

  const candidates = convert(romanWord, controller.dictionary);
  const chosen = candidates[0]?.bengali;
  if (!chosen) return false;

  const mark = state.schema.marks.romanOrigin.create({ roman: romanWord });
  const tr = state.tr
    .replaceWith(wordFrom, wordTo, state.schema.text(chosen, [mark]))
    .setMeta("banglishConverted", true);
  view.dispatch(tr);
  return true;
}

/**
 * Replaces a converted or pending word in the editor with a selected candidate or raw Roman.
 */
export function applyCandidateToEditor(
  editor: Editor,
  suggestion: SuggestionState,
  text: string,
  keepRomanMark: boolean,
): void {
  const { state, view } = editor;
  const { from, to } = suggestion;
  if (from < 0 || to > state.doc.content.size || from > to) return;

  const normalized = text.normalize("NFC");
  const marks = keepRomanMark
    ? [state.schema.marks.romanOrigin.create({ roman: suggestion.roman })]
    : [];

  const tr = state.tr.replaceWith(from, to, state.schema.text(normalized, marks));
  const newTo = from + normalized.length;
  tr.setSelection(TextSelection.create(tr.doc, newTo));
  tr.setMeta("banglishManualCandidate", true);
  view.dispatch(tr);
  view.focus();
}

/**
 * Converts selected text in the editor (for pasted text - Spec Section 5.1 #7).
 */
export function convertSelectedTextInEditor(
  editor: Editor,
  dictionary: DictionaryEntry[],
): boolean {
  const { state, view } = editor;
  const { from, to, empty } = state.selection;
  if (empty) return false;

  const selected = state.doc.textBetween(from, to, "\n", "\0");
  if (!selected.trim()) return false;

  const converted = convertSelectionText(selected, dictionary);
  // Also attach romanOrigin marks word-by-word when possible
  const tokens = selected.split(/([A-Za-z0-9^`:']+)/);
  const nodes: ReturnType<typeof state.schema.text>[] = [];

  for (const tok of tokens) {
    if (!tok) continue;
    if (/^[A-Za-z0-9^`:']+$/.test(tok)) {
      const cands = convert(tok, dictionary, 1);
      const bn = cands[0]?.bengali ?? tok;
      const mark = state.schema.marks.romanOrigin.create({ roman: tok });
      nodes.push(state.schema.text(bn, [mark]));
    } else if (tok === ".") {
      nodes.push(state.schema.text("।"));
    } else if (tok === "\n") {
      // preserve block text cleanly as space or break
      nodes.push(state.schema.text(" "));
    } else {
      nodes.push(state.schema.text(tok));
    }
  }

  if (nodes.length === 0) {
    const tr = state.tr.insertText(converted, from, to);
    view.dispatch(tr);
    return true;
  }

  const tr = state.tr.replaceWith(from, to, nodes);
  view.dispatch(tr);
  return true;
}

export function extractScriptBlocks(
  editor: Editor,
  existingSceneMeta?: Record<string, SceneMeta>,
): ScriptDocument {
  const blocks: ScriptBlock[] = [];
  const sceneIds = new Set<string>();
  editor.state.doc.forEach((node) => {
    if (node.type.name === "screenplayBlock") {
      const id = (node.attrs.id as string) || createBlockId();
      const type = (node.attrs.elementType as ElementType) || "action";
      const text = node.textBetween(0, node.content.size, "\n", "\0").normalize("NFC");
      if (type === "scene") sceneIds.add(id);
      blocks.push({ id, type, text });
    }
  });

  let prunedMeta: Record<string, SceneMeta> | undefined;
  if (existingSceneMeta) {
    const kept: Record<string, SceneMeta> = {};
    for (const [id, meta] of Object.entries(existingSceneMeta)) {
      if (sceneIds.has(id) && meta) {
        kept[id] = meta;
      }
    }
    if (Object.keys(kept).length > 0) {
      prunedMeta = kept;
    }
  }

  return {
    schema: 1,
    blocks,
    tiptap: editor.getJSON(),
    ...(prunedMeta ? { sceneMeta: prunedMeta } : {}),
  };
}

export interface TranslitControllerStore {
  get: () => TranslitControllerRef;
}

export function createScreenplayPlugin(controllerStore: TranslitControllerStore) {
  return new Plugin({
    key: translitPluginKey,
    state: {
      init() {
        return {
          justConverted: false,
          lastRoman: "",
          lastFrom: 0,
          lastTo: 0,
          lastDelimitersLength: 0,
          isComposing: false,
        };
      },
      apply(tr, prev) {
        const meta = tr.getMeta(translitPluginKey);
        if (meta) return { ...prev, ...meta };
        if (tr.docChanged || tr.selectionSet) {
          if (tr.getMeta("banglishConverted")) {
            return prev;
          }
          return { ...prev, justConverted: false };
        }
        return prev;
      },
    },

    appendTransaction(transactions, oldState, newState) {
      const ctrl = controllerStore.get();
      const pluginState = translitPluginKey.getState(newState);
      if (pluginState?.isComposing) return null;

      // Never auto-convert pasted content (Spec 5.1 #7)
      const isPaste = transactions.some((t) => t.getMeta("paste") || t.getMeta("uiEvent") === "paste");
      if (isPaste) return null;

      const docChanged = transactions.some((t) => t.docChanged);
      if (!docChanged) return null;

      // Skip transactions we ourselves dispatched for conversion or manual selection
      if (
        transactions.some(
          (t) =>
            t.getMeta("banglishConverted") ||
            t.getMeta("banglishManualCandidate") ||
            t.getMeta("banglishAutoElement") ||
            t.getMeta("history$"),
        )
      ) {
        return null;
      }

      const { $from, empty } = newState.selection;
      if (!empty) return null;

      // Identify current screenplayBlock
      let blockNode = null;
      let blockPos = -1;
      for (let d = $from.depth; d >= 0; d--) {
        const n = $from.node(d);
        if (n.type.name === "screenplayBlock") {
          blockNode = n;
          blockPos = $from.before(d);
          break;
        }
      }
      if (!blockNode || blockPos < 0) return null;

      const blockStart = $from.start();
      const textBefore = newState.doc.textBetween(blockStart, $from.pos, "\n", "\0");
      const currentType = blockNode.attrs.elementType as ElementType;

      // Spec 4.2: "(" at the start of Dialogue -> becomes Parenthetical
      if (currentType === "dialogue" && textBefore === "(" && blockNode.textContent === "(") {
        const tr = newState.tr
          .setNodeMarkup(blockPos, undefined, {
            ...blockNode.attrs,
            elementType: "parenthetical",
          })
          .setMeta("banglishAutoElement", true);
        return tr;
      }

      // Spec 4.2: "INT." or "EXT." at the start of a line -> becomes Scene heading
      if (
        currentType !== "scene" &&
        /^(INT\.|EXT\.|INT\.\/EXT\.)$/i.test(textBefore.trim())
      ) {
        const tr = newState.tr
          .setNodeMarkup(blockPos, undefined, {
            ...blockNode.attrs,
            elementType: "scene",
          })
          .setMeta("banglishAutoElement", true);
        const nextLang = ctrl.defaultLanguageByElement.scene;
        ctrl.language = nextLang;
        ctrl.onLanguageAutoSwitch(nextLang);
        return tr;
      }

      if (textBefore.length < 1) return null;
      // Check old doc length vs new doc length to verify text grew (not a deletion!)
      if (newState.doc.content.size <= oldState.doc.content.size) return null;

      const smartPunct = ctrl.smartBengaliPunctuation !== false;
      const autoDashesEllipsis = ctrl.autoDashesAndEllipsis !== false;
      const lastChar = textBefore[textBefore.length - 1];

      // Smart ellipsis (`...` -> `…` and `।.` -> `..`) & em-dash (`--` -> `—`)
      if (autoDashesEllipsis && currentType !== "scene" && currentType !== "transition") {
        if (lastChar === "." && textBefore.endsWith("।.")) {
          return newState.tr
            .replaceWith($from.pos - 2, $from.pos, newState.schema.text(".."))
            .setMeta("banglishConverted", true);
        }
        if (lastChar === "." && textBefore.endsWith("...")) {
          return newState.tr
            .replaceWith($from.pos - 3, $from.pos, newState.schema.text("…"))
            .setMeta("banglishConverted", true);
        }
        if (lastChar === "-" && textBefore.endsWith("--")) {
          return newState.tr
            .replaceWith($from.pos - 2, $from.pos, newState.schema.text("—"))
            .setMeta("banglishConverted", true);
        }
      }

      // Compute smart quote character if enabled on prose blocks
      let mappedBoundaryChar = lastChar;
      if (
        smartPunct &&
        (lastChar === '"' || lastChar === "'") &&
        currentType !== "scene" &&
        currentType !== "character" &&
        currentType !== "transition"
      ) {
        const charBefore = textBefore.length >= 2 ? textBefore[textBefore.length - 2] : "";
        const isOpening = charBefore === "" || /[\s(\[{—–“‘]/.test(charBefore);
        mappedBoundaryChar =
          lastChar === '"' ? (isOpening ? "“" : "”") : isOpening ? "‘" : "’";
      }

      // In বাং mode, convert Roman word on space or punctuation
      if (ctrl.language === "bn" && textBefore.length >= 2 && isSpaceOrPunctDelimiter(lastChar)) {
        const prefixWithoutDelim = textBefore.slice(0, -1);
        const match = prefixWithoutDelim.match(ROMAN_WORD_RE);
        if (match) {
          const romanWord = match[1];
          // Do not convert INT. or EXT. into Bengali when triggering scene heading
          if (!(lastChar === "." && /^(INT|EXT)$/i.test(romanWord))) {
            const wordFrom = $from.pos - 1 - romanWord.length;
            const wordTo = $from.pos - 1;

            if (!newState.doc.rangeHasMark(wordFrom, wordTo, newState.schema.marks.romanOrigin)) {
              const candidates = convert(romanWord, ctrl.dictionary);
              const chosen = candidates[0]?.bengali;
              if (chosen) {
                const mark = newState.schema.marks.romanOrigin.create({ roman: romanWord });
                const replacementDelim =
                  lastChar === "." && smartPunct ? "।" : mappedBoundaryChar;

                const tr = newState.tr.replaceWith(wordFrom, wordTo + 1, [
                  newState.schema.text(chosen, [mark]),
                  newState.schema.text(replacementDelim),
                ]);
                const convertedTo = wordFrom + chosen.length;
                tr.setMeta("banglishConverted", true);
                tr.setMeta(translitPluginKey, {
                  justConverted: true,
                  lastRoman: romanWord,
                  lastFrom: wordFrom,
                  lastTo: convertedTo,
                  lastDelimitersLength: replacementDelim.length,
                });

                // Notify React suggestion strip asynchronously after transaction applies
                queueMicrotask(() => {
                  ctrl.onSuggestionChange({
                    active: true,
                    roman: romanWord,
                    candidates,
                    from: wordFrom,
                    to: convertedTo,
                    isConverted: true,
                    justConverted: true,
                    trailingDelimitersLength: replacementDelim.length,
                  });
                });

                return tr;
              }
            }
          }
        }
      }

      // Standalone `.` in বাং mode -> `।` (after Bengali/punctuation, skip decimal digits & INT./EXT.)
      if (
        ctrl.language === "bn" &&
        smartPunct &&
        lastChar === "." &&
        currentType !== "scene" &&
        currentType !== "transition"
      ) {
        const charBefore = textBefore.length >= 2 ? textBefore[textBefore.length - 2] : "";
        if (!/[0-9০-৯.]/.test(charBefore) && !/^(INT|EXT)$/i.test(textBefore.slice(0, -1).trim())) {
          return newState.tr
            .replaceWith($from.pos - 1, $from.pos, newState.schema.text("।"))
            .setMeta("banglishConverted", true);
        }
      }

      // Standalone smart quote replacement when no Roman word preceded it
      if (mappedBoundaryChar !== lastChar) {
        return newState.tr
          .replaceWith($from.pos - 1, $from.pos, newState.schema.text(mappedBoundaryChar))
          .setMeta("banglishConverted", true);
      }

      return null;
    },

    props: {
      decorations(state) {
        const { $from } = state.selection;
        for (let d = $from.depth; d >= 0; d--) {
          const node = $from.node(d);
          if (node.type.name === "screenplayBlock") {
            const pos = $from.before(d);
            return DecorationSet.create(state.doc, [
              Decoration.node(pos, pos + node.nodeSize, { class: "sp-block--active" }),
            ]);
          }
        }
        return DecorationSet.empty;
      },
      handleDOMEvents: {
        compositionstart(view) {
          view.dispatch(
            view.state.tr.setMeta(translitPluginKey, { isComposing: true }),
          );
          return false;
        },
        compositionend(view) {
          view.dispatch(
            view.state.tr.setMeta(translitPluginKey, { isComposing: false }),
          );
          return false;
        },
        beforeinput(view, event) {
          const ctrl = controllerStore.get();
          const pState = translitPluginKey.getState(view.state);
          // Android / mobile Backspace immediately after conversion restores Roman text
          if (
            ctrl.language === "bn" &&
            event.inputType === "deleteContentBackward" &&
            pState?.justConverted
          ) {
            event.preventDefault();
            restoreRomanAfterConversion(view, pState, ctrl);
            return true;
          }
          return false;
        },
      },
      handleKeyDown(view, event) {
        const ctrl = controllerStore.get();
        const pState = translitPluginKey.getState(view.state);

        // Spec 5.1 #2: Backspace immediately after conversion restores Roman text
        if (
          event.key === "Backspace" &&
          ctrl.language === "bn" &&
          pState?.justConverted
        ) {
          event.preventDefault();
          restoreRomanAfterConversion(view, pState, ctrl);
          return true;
        }
        return false;
      },
    },

    view(editorView) {
      const updateSelectionSuggestions = () => {
        const ctrl = controllerStore.get();
        const { state } = editorView;
        const { $from, empty } = state.selection;
        if (!empty) {
          ctrl.onSuggestionChange(EMPTY_SUGGESTION);
          return;
        }

        // 1. Check if cursor is inside/touching a romanOrigin mark (tapping an already converted word)
        const marksHere = $from.marks();
        const nodeAfter = $from.nodeAfter;
        const nodeBefore = $from.nodeBefore;
        const romanMark =
          marksHere.find((m) => m.type.name === "romanOrigin") ||
          nodeAfter?.marks.find((m) => m.type.name === "romanOrigin") ||
          nodeBefore?.marks.find((m) => m.type.name === "romanOrigin");

        if (romanMark && romanMark.attrs.roman) {
          // Find contiguous span with this mark
          const parent = $from.parent;
          const parentStart = $from.start();
          let markFrom = -1;
          let markTo = -1;
          let offset = 0;

          parent.forEach((child) => {
            const childFrom = parentStart + offset;
            const childTo = childFrom + child.nodeSize;
            const hasSameMark = child.marks.some(
              (m) => m.type.name === "romanOrigin" && m.attrs.roman === romanMark.attrs.roman,
            );
            if (hasSameMark && $from.pos >= childFrom && $from.pos <= childTo) {
              markFrom = childFrom;
              markTo = childTo;
            }
            offset += child.nodeSize;
          });

          if (markFrom >= 0 && markTo > markFrom) {
            const roman = String(romanMark.attrs.roman);
            const candidates = convert(roman, ctrl.dictionary);
            const pState = translitPluginKey.getState(state);
            ctrl.onSuggestionChange({
              active: true,
              roman,
              candidates,
              from: markFrom,
              to: markTo,
              isConverted: true,
              justConverted: Boolean(pState?.justConverted),
              trailingDelimitersLength: pState?.lastDelimitersLength ?? 0,
            });
            return;
          }
        }

        // 2. Otherwise check if typing an unconverted ASCII word in bn mode
        if (ctrl.language === "bn") {
          const blockStart = $from.start();
          const textBefore = state.doc.textBetween(blockStart, $from.pos, "\n", "\0");
          const match = textBefore.match(ROMAN_WORD_RE);
          if (match) {
            const roman = match[1];
            const wordFrom = $from.pos - roman.length;
            const candidates = convert(roman, ctrl.dictionary);
            ctrl.onSuggestionChange({
              active: true,
              roman,
              candidates,
              from: wordFrom,
              to: $from.pos,
              isConverted: false,
              justConverted: false,
              trailingDelimitersLength: 0,
            });
            return;
          }
        }

        ctrl.onSuggestionChange(EMPTY_SUGGESTION);
      };

      return {
        update(view, prevState) {
          if (view.state.doc !== prevState.doc || !view.state.selection.eq(prevState.selection)) {
            updateSelectionSuggestions();
          }
        },
      };
    },
  });
}

function restoreRomanAfterConversion(
  view: EditorView,
  pState: {
    lastRoman: string;
    lastFrom: number;
    lastTo: number;
    lastDelimitersLength: number;
  },
  ctrl: TranslitControllerRef,
) {
  const { state } = view;
  const endWithDelim = Math.min(
    state.doc.content.size,
    pState.lastTo + pState.lastDelimitersLength,
  );
  if (pState.lastFrom < 0 || endWithDelim < pState.lastFrom) return;

  const tr = state.tr
    .replaceWith(pState.lastFrom, endWithDelim, state.schema.text(pState.lastRoman))
    .setMeta("banglishManualCandidate", true)
    .setMeta(translitPluginKey, { justConverted: false });

  const cursorPos = pState.lastFrom + pState.lastRoman.length;
  tr.setSelection(TextSelection.create(tr.doc, cursorPos));
  view.dispatch(tr);

  const candidates = convert(pState.lastRoman, ctrl.dictionary);
  ctrl.onSuggestionChange({
    active: true,
    roman: pState.lastRoman,
    candidates,
    from: pState.lastFrom,
    to: cursorPos,
    isConverted: false,
    justConverted: false,
    trailingDelimitersLength: 0,
  });
}

export function createScreenplayKeymapExtension(
  controllerStore: TranslitControllerStore,
) {
  return Extension.create({
    name: "screenplayKeymap",

    addProseMirrorPlugins() {
      return [createScreenplayPlugin(controllerStore)];
    },

    addKeyboardShortcuts() {
      const editor = this.editor;
      const getCtrl = () => controllerStore.get();

      return {
        Enter: () => {
          const ctrl = getCtrl();
          const { view } = editor;

          // If in bn mode and cursor is right after an unconverted Banglish word, convert it first
          if (ctrl.language === "bn") {
            convertWordBeforeCursor(view, ctrl);
          }

          const latestState = editor.state;
          const { $from } = latestState.selection;
          let currentType: ElementType = "action";
          let blockNode = null;
          let blockPos = -1;

          for (let d = $from.depth; d >= 0; d--) {
            const n = $from.node(d);
            if (n.type.name === "screenplayBlock") {
              blockNode = n;
              blockPos = $from.before(d);
              currentType = (n.attrs.elementType as ElementType) || "action";
              break;
            }
          }

          if (!blockNode || blockPos < 0) return false;

          // Spec 4.1: Enter on an empty block changes it to Action
          if (blockNode.textContent.trim().length === 0 && currentType !== "action") {
            const tr = latestState.tr.setNodeMarkup(blockPos, undefined, {
              ...blockNode.attrs,
              elementType: "action",
            });
            editor.view.dispatch(tr);
            const nextLang = ctrl.defaultLanguageByElement.action;
            ctrl.language = nextLang;
            ctrl.onLanguageAutoSwitch(nextLang);
            return true;
          }

          // Otherwise split block and set next block's type per Spec 4.1 table
          const nextType = ELEMENT_META[currentType].enterCreates;
          const splitOk = editor
            .chain()
            .splitBlock()
            .command(({ tr, state: nextState }) => {
              const { $from: nf } = nextState.selection;
              for (let d = nf.depth; d >= 0; d--) {
                const n = nf.node(d);
                if (n.type.name === "screenplayBlock") {
                  tr.setNodeMarkup(nf.before(d), undefined, {
                    id: createBlockId(),
                    elementType: nextType,
                  });
                  return true;
                }
              }
              return false;
            })
            .run();

          if (splitOk) {
            const nextLang = ctrl.defaultLanguageByElement[nextType];
            ctrl.language = nextLang;
            ctrl.onLanguageAutoSwitch(nextLang);
          }
          return splitOk;
        },

        "Shift-Enter": () => editor.commands.setHardBreak(),

        Tab: () => cycleBlockElementType(editor, 1, getCtrl()),

        "Shift-Tab": () => cycleBlockElementType(editor, -1, getCtrl()),

        "Mod-Alt-0": () => {
          getCtrl().onShortcutAction?.("switch_mode");
          return true;
        },

        "Mod-Alt-1": () => setActiveBlockElementType(editor, ELEMENT_ORDER[0], getCtrl()),
        "Mod-Alt-2": () => setActiveBlockElementType(editor, ELEMENT_ORDER[1], getCtrl()),
        "Mod-Alt-3": () => setActiveBlockElementType(editor, ELEMENT_ORDER[2], getCtrl()),
        "Mod-Alt-4": () => setActiveBlockElementType(editor, ELEMENT_ORDER[3], getCtrl()),
        "Mod-Alt-5": () => setActiveBlockElementType(editor, ELEMENT_ORDER[4], getCtrl()),
        "Mod-Alt-6": () => setActiveBlockElementType(editor, ELEMENT_ORDER[5], getCtrl()),
        "Mod-Alt-7": () => setActiveBlockElementType(editor, ELEMENT_ORDER[6], getCtrl()),

        "Mod-m": () => {
          getCtrl().onShortcutAction?.("toggle_lang");
          return true;
        },
        "Mod-f": () => {
          getCtrl().onShortcutAction?.("find");
          return true;
        },
        "Mod-s": () => {
          getCtrl().onShortcutAction?.("save");
          return true;
        },
        "Mod-p": () => {
          getCtrl().onShortcutAction?.("print");
          return true;
        },
        "Mod-k": () => {
          getCtrl().onShortcutAction?.("jump");
          return true;
        },
        "Mod-Shift-f": () => {
          getCtrl().onShortcutAction?.("focus");
          return true;
        },
        "Mod-Shift-c": () => {
          getCtrl().onShortcutAction?.("corkboard");
          return true;
        },
      };
    },
  });
}
