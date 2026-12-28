import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import {
  EMPTY_SUGGESTION,
  RomanOriginMark,
  type SuggestionState,
} from "@/lib/editor/extensions";
import { convert } from "@/lib/translit";
import type {
  DialogueQuoteStyle,
  DictionaryEntry,
  SceneMeta,
  ScriptDocument,
  StoryBlock,
  StoryBlockType,
  TypingLanguage,
} from "@/lib/types";
import { createStoryBlockId } from "./helpers";

export const StoryDocumentNode = Node.create({
  name: "doc",
  topNode: true,
  content: "storyBlock+",
});

export const ChapterNode = Node.create({
  name: "chapter",
  group: "storyBlock",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createStoryBlockId(),
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || createStoryBlockId() }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'h1[data-type="chapter"]' }, { tag: "h1" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "h1",
      mergeAttributes(HTMLAttributes, {
        "data-type": "chapter",
        class: "story-block story-block--chapter",
      }),
      0,
    ];
  },
});

export const StoryParagraphNode = Node.create({
  name: "storyParagraph",
  group: "storyBlock",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createStoryBlockId(),
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || createStoryBlockId() }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'p[data-type="paragraph"]' }, { tag: "p" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "p",
      mergeAttributes(HTMLAttributes, {
        "data-type": "paragraph",
        class: "story-block story-block--paragraph",
      }),
      0,
    ];
  },
});

export const StoryQuoteNode = Node.create({
  name: "storyQuote",
  group: "storyBlock",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createStoryBlockId(),
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || createStoryBlockId() }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'blockquote[data-type="blockquote"]' }, { tag: "blockquote" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "blockquote",
      mergeAttributes(HTMLAttributes, {
        "data-type": "blockquote",
        class: "story-block story-block--quote",
      }),
      0,
    ];
  },
});

export const StoryNoteNode = Node.create({
  name: "storyNote",
  group: "storyBlock",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createStoryBlockId(),
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || createStoryBlockId() }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="note"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "note",
        class: "story-block story-block--note",
      }),
      0,
    ];
  },
});

export const SceneBreakNode = Node.create({
  name: "sceneBreak",
  group: "storyBlock",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-block-id") || createStoryBlockId(),
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || createStoryBlockId() }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="scene-break"]' }, { tag: "hr" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-type": "scene-break",
        class: "story-block story-block--break",
        contenteditable: "false",
        role: "separator",
        "aria-label": "Scene break",
      }),
      ["span", { class: "story-block--break-glyph" }, "* * *"],
    ];
  },
});

export const StoryBoldMark = Mark.create({
  name: "bold",
  parseHTML() {
    return [{ tag: "strong" }, { tag: "b" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["strong", mergeAttributes(HTMLAttributes), 0];
  },
});

export const StoryItalicMark = Mark.create({
  name: "italic",
  parseHTML() {
    return [{ tag: "em" }, { tag: "i" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["em", mergeAttributes(HTMLAttributes), 0];
  },
});

export { RomanOriginMark };

export interface StoryControllerRef {
  language: TypingLanguage;
  dictionary: DictionaryEntry[];
  onSuggestionChange: (state: SuggestionState) => void;
  dialogueQuoteStyle: DialogueQuoteStyle;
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
      | "cards"
      | "switch_mode",
  ) => void;
}

export interface StoryControllerStore {
  get: () => StoryControllerRef;
}

const WORD_BOUNDARY_CHAR_RE = /^[\s,.;:!?)\]}"'\-—–“”‘’]$/;
const ROMAN_WORD_RE = /([A-Za-z][A-Za-z0-9^`']*)$/;

export const storyTranslitPluginKey = new PluginKey<{
  justConverted: boolean;
  lastRoman: string;
  lastFrom: number;
  lastTo: number;
  lastDelimitersLength: number;
  isComposing: boolean;
}>("storyBanglishTranslit");

function nodeNameToStoryType(name: string): StoryBlockType {
  switch (name) {
    case "chapter":
      return "chapter";
    case "storyQuote":
      return "blockquote";
    case "storyNote":
      return "note";
    case "sceneBreak":
      return "sceneBreak";
    default:
      return "paragraph";
  }
}

export function getActiveStoryBlockType(editor: Editor): StoryBlockType {
  const { $from } = editor.state.selection;
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d);
    if (node.type.spec.group === "storyBlock") {
      return nodeNameToStoryType(node.type.name);
    }
  }
  return "paragraph";
}

export function setActiveStoryBlockType(editor: Editor, type: StoryBlockType): boolean {
  const { state, view } = editor;
  if (type === "sceneBreak") {
    const { $from } = state.selection;
    let insertPos = $from.after(1);
    for (let d = $from.depth; d >= 0; d--) {
      if ($from.node(d).type.spec.group === "storyBlock") {
        insertPos = $from.after(d);
        break;
      }
    }
    const breakNode = state.schema.nodes.sceneBreak.create({ id: createStoryBlockId() });
    const paraNode = state.schema.nodes.storyParagraph.create({ id: createStoryBlockId() });
    const tr = state.tr.insert(insertPos, [breakNode, paraNode]);
    tr.setSelection(TextSelection.create(tr.doc, insertPos + breakNode.nodeSize + 1));
    view.dispatch(tr.scrollIntoView());
    return true;
  }

  const targetName =
    type === "chapter"
      ? "chapter"
      : type === "blockquote"
        ? "storyQuote"
        : type === "note"
          ? "storyNote"
          : "storyParagraph";
  const targetNodeType = state.schema.nodes[targetName];
  if (!targetNodeType) return false;

  const { $from } = state.selection;
  for (let d = $from.depth; d >= 0; d--) {
    const node = $from.node(d);
    if (node.type.spec.group === "storyBlock" && node.type.name !== "sceneBreak") {
      const pos = $from.before(d);
      const tr = state.tr.setNodeMarkup(pos, targetNodeType, {
        id: node.attrs.id || createStoryBlockId(),
      });
      view.dispatch(tr);
      return true;
    }
  }
  return false;
}

export function toggleStoryMark(editor: Editor, markName: "bold" | "italic"): boolean {
  const { state, view } = editor;
  const markType = state.schema.marks[markName];
  if (!markType) return false;
  const { from, to, empty } = state.selection;
  if (empty) {
    const active = Boolean(markType.isInSet(state.storedMarks || state.selection.$from.marks()));
    if (active) {
      view.dispatch(state.tr.removeStoredMark(markType));
    } else {
      view.dispatch(state.tr.addStoredMark(markType.create()));
    }
    return true;
  }
  const hasMark = state.doc.rangeHasMark(from, to, markType);
  if (hasMark) {
    view.dispatch(state.tr.removeMark(from, to, markType));
  } else {
    view.dispatch(state.tr.addMark(from, to, markType.create()));
  }
  return true;
}

function convertQuoteChar(
  ch: string,
  charBefore: string,
  style: DialogueQuoteStyle,
): string {
  if (style === "none" || (ch !== '"' && ch !== "'")) return ch;
  const isOpening = charBefore === "" || /[\s(\[{—–“‘]/.test(charBefore);
  if (ch === '"') {
    if (style === "single") return isOpening ? "‘" : "’";
    return isOpening ? "“" : "”";
  }
  return isOpening ? "‘" : "’";
}

function convertStoryWordBeforeCursor(view: EditorView, ctrl: StoryControllerRef): boolean {
  if (ctrl.language !== "bn") return false;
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
  if (state.doc.rangeHasMark(wordFrom, wordTo, state.schema.marks.romanOrigin)) {
    return false;
  }
  const chosen = convert(romanWord, ctrl.dictionary)[0]?.bengali;
  if (!chosen) return false;
  const mark = state.schema.marks.romanOrigin.create({ roman: romanWord });
  view.dispatch(
    state.tr
      .replaceWith(wordFrom, wordTo, state.schema.text(chosen, [mark]))
      .setMeta("banglishConverted", true),
  );
  return true;
}

function restoreRomanInStory(
  view: EditorView,
  pState: {
    lastRoman: string;
    lastFrom: number;
    lastTo: number;
    lastDelimitersLength: number;
  },
  ctrl: StoryControllerRef,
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
    .setMeta(storyTranslitPluginKey, { justConverted: false });
  const cursorPos = pState.lastFrom + pState.lastRoman.length;
  tr.setSelection(TextSelection.create(tr.doc, cursorPos));
  view.dispatch(tr);
  ctrl.onSuggestionChange({
    active: true,
    roman: pState.lastRoman,
    candidates: convert(pState.lastRoman, ctrl.dictionary),
    from: pState.lastFrom,
    to: cursorPos,
    isConverted: false,
    justConverted: false,
    trailingDelimitersLength: 0,
  });
}

function createStoryTranslitPlugin(controllerStore: StoryControllerStore) {
  return new Plugin({
    key: storyTranslitPluginKey,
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
        const meta = tr.getMeta(storyTranslitPluginKey);
        if (meta) return { ...prev, ...meta };
        if (tr.docChanged || tr.selectionSet) {
          if (tr.getMeta("banglishConverted")) return prev;
          return { ...prev, justConverted: false };
        }
        return prev;
      },
    },
    appendTransaction(transactions, oldState, newState) {
      const ctrl = controllerStore.get();
      const pluginState = storyTranslitPluginKey.getState(newState);
      if (pluginState?.isComposing) return null;
      if (transactions.some((t) => t.getMeta("paste") || t.getMeta("uiEvent") === "paste")) {
        return null;
      }
      if (!transactions.some((t) => t.docChanged)) return null;
      if (
        transactions.some(
          (t) =>
            t.getMeta("banglishConverted") ||
            t.getMeta("banglishManualCandidate") ||
            t.getMeta("history$"),
        )
      ) {
        return null;
      }
      const { $from, empty } = newState.selection;
      if (!empty) return null;
      if (newState.doc.content.size <= oldState.doc.content.size) return null;

      let parentBlock = null;
      for (let d = $from.depth; d >= 0; d--) {
        if ($from.node(d).type.spec.group === "storyBlock") {
          parentBlock = $from.node(d);
          break;
        }
      }
      if (!parentBlock || parentBlock.type.name === "sceneBreak") return null;

      const blockStart = $from.start();
      const textBefore = newState.doc.textBetween(blockStart, $from.pos, "\n", "\0");
      if (!textBefore) return null;

      const lastChar = textBefore[textBefore.length - 1];
      const smartPunct = ctrl.smartBengaliPunctuation !== false;
      const autoDashes = ctrl.autoDashesAndEllipsis !== false;

      if (autoDashes) {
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

      const charBefore = textBefore.length >= 2 ? textBefore[textBefore.length - 2] : "";
      const mappedBoundaryChar = smartPunct
        ? convertQuoteChar(lastChar, charBefore, ctrl.dialogueQuoteStyle)
        : lastChar;

      if (ctrl.language === "bn" && textBefore.length >= 2 && WORD_BOUNDARY_CHAR_RE.test(lastChar)) {
        const prefix = textBefore.slice(0, -1);
        const match = prefix.match(ROMAN_WORD_RE);
        if (match) {
          const romanWord = match[1];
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
              tr.setMeta(storyTranslitPluginKey, {
                justConverted: true,
                lastRoman: romanWord,
                lastFrom: wordFrom,
                lastTo: convertedTo,
                lastDelimitersLength: replacementDelim.length,
              });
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

      if (ctrl.language === "bn" && smartPunct && lastChar === ".") {
        if (!/[0-9০-৯.]/.test(charBefore)) {
          return newState.tr
            .replaceWith($from.pos - 1, $from.pos, newState.schema.text("।"))
            .setMeta("banglishConverted", true);
        }
      }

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
          if (node.type.spec.group === "storyBlock") {
            const pos = $from.before(d);
            return DecorationSet.create(state.doc, [
              Decoration.node(pos, pos + node.nodeSize, { class: "story-block--active" }),
            ]);
          }
        }
        return DecorationSet.empty;
      },
      handleDOMEvents: {
        compositionstart(view) {
          view.dispatch(view.state.tr.setMeta(storyTranslitPluginKey, { isComposing: true }));
          return false;
        },
        compositionend(view) {
          view.dispatch(view.state.tr.setMeta(storyTranslitPluginKey, { isComposing: false }));
          return false;
        },
        beforeinput(view, event) {
          const ctrl = controllerStore.get();
          const pState = storyTranslitPluginKey.getState(view.state);
          if (
            ctrl.language === "bn" &&
            event.inputType === "deleteContentBackward" &&
            pState?.justConverted
          ) {
            event.preventDefault();
            restoreRomanInStory(view, pState, ctrl);
            return true;
          }
          return false;
        },
      },
      handleKeyDown(view, event) {
        const ctrl = controllerStore.get();
        const pState = storyTranslitPluginKey.getState(view.state);
        if (event.key === "Backspace" && ctrl.language === "bn" && pState?.justConverted) {
          event.preventDefault();
          restoreRomanInStory(view, pState, ctrl);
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

        const romanMark =
          $from.marks().find((m) => m.type.name === "romanOrigin") ||
          $from.nodeAfter?.marks.find((m) => m.type.name === "romanOrigin") ||
          $from.nodeBefore?.marks.find((m) => m.type.name === "romanOrigin");

        if (romanMark?.attrs.roman) {
          const parent = $from.parent;
          const parentStart = $from.start();
          let markFrom = -1;
          let markTo = -1;
          let offset = 0;
          parent.forEach((child) => {
            const cFrom = parentStart + offset;
            const cTo = cFrom + child.nodeSize;
            const same = child.marks.some(
              (m) => m.type.name === "romanOrigin" && m.attrs.roman === romanMark.attrs.roman,
            );
            if (same && $from.pos >= cFrom && $from.pos <= cTo) {
              markFrom = cFrom;
              markTo = cTo;
            }
            offset += child.nodeSize;
          });
          if (markFrom >= 0 && markTo > markFrom) {
            const roman = String(romanMark.attrs.roman);
            const pState = storyTranslitPluginKey.getState(state);
            ctrl.onSuggestionChange({
              active: true,
              roman,
              candidates: convert(roman, ctrl.dictionary),
              from: markFrom,
              to: markTo,
              isConverted: true,
              justConverted: Boolean(pState?.justConverted),
              trailingDelimitersLength: pState?.lastDelimitersLength ?? 0,
            });
            return;
          }
        }

        if (ctrl.language === "bn" && $from.parent.type.spec.group === "storyBlock") {
          const textBefore = state.doc.textBetween($from.start(), $from.pos, "\n", "\0");
          const match = textBefore.match(ROMAN_WORD_RE);
          if (match) {
            const roman = match[1];
            ctrl.onSuggestionChange({
              active: true,
              roman,
              candidates: convert(roman, ctrl.dictionary),
              from: $from.pos - roman.length,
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

export function createStoryKeymapExtension(controllerStore: StoryControllerStore) {
  return Extension.create({
    name: "storyKeymap",
    addProseMirrorPlugins() {
      return [createStoryTranslitPlugin(controllerStore)];
    },
    addKeyboardShortcuts() {
      const editor = this.editor;
      const getCtrl = () => controllerStore.get();

      return {
        Enter: () => {
          const ctrl = getCtrl();
          if (ctrl.language === "bn") {
            convertStoryWordBeforeCursor(editor.view, ctrl);
          }
          const { state } = editor;
          const { $from } = state.selection;
          let blockNode = null;
          let blockPos = -1;
          for (let d = $from.depth; d >= 0; d--) {
            const n = $from.node(d);
            if (n.type.spec.group === "storyBlock") {
              blockNode = n;
              blockPos = $from.before(d);
              break;
            }
          }
          if (!blockNode || blockPos < 0) return false;

          // After Enter on chapter/quote/note (or empty non-paragraph), create a paragraph
          if (blockNode.type.name === "sceneBreak") {
            const para = state.schema.nodes.storyParagraph.create({ id: createStoryBlockId() });
            const pos = blockPos + blockNode.nodeSize;
            const tr = state.tr.insert(pos, para);
            tr.setSelection(TextSelection.create(tr.doc, pos + 1));
            editor.view.dispatch(tr);
            return true;
          }

          if (
            blockNode.textContent.trim().length === 0 &&
            blockNode.type.name !== "storyParagraph"
          ) {
            const tr = state.tr.setNodeMarkup(blockPos, state.schema.nodes.storyParagraph, {
              id: blockNode.attrs.id || createStoryBlockId(),
            });
            editor.view.dispatch(tr);
            return true;
          }

          return editor
            .chain()
            .splitBlock()
            .command(({ tr, state: nextState }) => {
              const { $from: nf } = nextState.selection;
              for (let d = nf.depth; d >= 0; d--) {
                const n = nf.node(d);
                if (n.type.spec.group === "storyBlock") {
                  tr.setNodeMarkup(nf.before(d), nextState.schema.nodes.storyParagraph, {
                    id: createStoryBlockId(),
                  });
                  return true;
                }
              }
              return false;
            })
            .run();
        },

        "Shift-Enter": () => editor.commands.setHardBreak(),
        "Mod-b": () => toggleStoryMark(editor, "bold"),
        "Mod-i": () => toggleStoryMark(editor, "italic"),
        "Mod-Alt-0": () => {
          getCtrl().onShortcutAction?.("switch_mode");
          return true;
        },
        "Mod-Alt-1": () => setActiveStoryBlockType(editor, "chapter"),
        "Mod-Alt-2": () => setActiveStoryBlockType(editor, "sceneBreak"),
        "Mod-Alt-3": () => setActiveStoryBlockType(editor, "blockquote"),
        "Mod-Alt-4": () => setActiveStoryBlockType(editor, "note"),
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
          getCtrl().onShortcutAction?.("cards");
          return true;
        },
      };
    },
  });
}

export function extractStoryDocument(
  editor: Editor,
  existingChapterMeta?: Record<string, SceneMeta>,
): ScriptDocument {
  const storyBlocks: StoryBlock[] = [];
  const chapterIds = new Set<string>();

  editor.state.doc.forEach((node) => {
    const id = (node.attrs.id as string) || createStoryBlockId();
    const type = nodeNameToStoryType(node.type.name);
    if (type === "chapter") chapterIds.add(id);

    if (type === "sceneBreak") {
      storyBlocks.push({ id, type: "sceneBreak", text: "" });
      return;
    }

    const runs: NonNullable<StoryBlock["runs"]> = [];
    node.forEach((child) => {
      if (child.isText && child.text) {
        const bold = child.marks.some((m) => m.type.name === "bold");
        const italic = child.marks.some((m) => m.type.name === "italic");
        const romanMark = child.marks.find((m) => m.type.name === "romanOrigin");
        const roman = romanMark?.attrs.roman ? String(romanMark.attrs.roman) : undefined;
        runs.push({
          text: child.text.normalize("NFC"),
          ...(bold ? { bold: true } : {}),
          ...(italic ? { italic: true } : {}),
          ...(roman ? { roman } : {}),
        });
      } else if (child.type.name === "hardBreak") {
        runs.push({ text: "\n" });
      }
    });

    const text = node.textBetween(0, node.content.size, "\n", "\0").normalize("NFC");
    storyBlocks.push({
      id,
      type,
      text,
      ...(runs.some((r) => r.bold || r.italic || r.roman) ? { runs } : {}),
    });
  });

  let prunedMeta: Record<string, SceneMeta> | undefined;
  if (existingChapterMeta) {
    const kept: Record<string, SceneMeta> = {};
    for (const [id, meta] of Object.entries(existingChapterMeta)) {
      if (chapterIds.has(id) && meta) kept[id] = meta;
    }
    if (Object.keys(kept).length > 0) prunedMeta = kept;
  }

  return {
    schema: 1,
    kind: "story",
    blocks: [],
    storyBlocks,
    tiptap: editor.getJSON(),
    ...(prunedMeta ? { chapterMeta: prunedMeta } : {}),
  };
}
