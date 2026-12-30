"use client";

import React, { useState } from "react";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { ChevronDown, ChevronUp, X } from "lucide-react";

interface FindReplaceBarProps {
  editor: Editor | null;
  open: boolean;
  onClose: () => void;
}

export function FindReplaceBar({ editor, open, onClose }: FindReplaceBarProps) {
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [status, setStatus] = useState("");

  if (!open || !editor) return null;

  const findAllMatches = (query: string) => {
    if (!query) return [];
    const matches: Array<{ from: number; to: number }> = [];
    const lowerQ = query.toLowerCase();

    editor.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return;
      let flat = "";
      const posMap: number[] = [];

      node.descendants((child, childOffset) => {
        if (child.isText && child.text) {
          const textStart = pos + 1 + childOffset;
          for (let i = 0; i < child.text.length; i++) {
            flat += child.text[i];
            posMap.push(textStart + i);
          }
        }
      });

      if (!flat) return false;
      const lowerT = flat.toLowerCase();
      let idx = lowerT.indexOf(lowerQ);
      while (idx !== -1) {
        const endIdx = idx + query.length - 1;
        if (posMap[idx] !== undefined && posMap[endIdx] !== undefined) {
          matches.push({ from: posMap[idx], to: posMap[endIdx] + 1 });
        }
        idx = lowerT.indexOf(lowerQ, idx + query.length);
      }
      return false;
    });

    return matches;
  };

  const jumpMatch = (direction: 1 | -1) => {
    const matches = findAllMatches(findText);
    if (matches.length === 0) {
      setStatus("0 matches");
      return;
    }
    const curPos = editor.state.selection.from;
    let target = matches[0];
    if (direction === 1) {
      target = matches.find((m) => m.from > curPos) ?? matches[0];
    } else {
      const prev = [...matches].reverse().find((m) => m.to < curPos);
      target = prev ?? matches[matches.length - 1];
    }
    const tr = editor.state.tr.setSelection(
      TextSelection.create(editor.state.doc, target.from, target.to),
    );
    editor.view.dispatch(tr.scrollIntoView());
    const idx = matches.indexOf(target) + 1;
    setStatus(`${idx} / ${matches.length}`);
  };

  const replaceCurrent = () => {
    if (!findText) return;
    const { from, to } = editor.state.selection;
    const selected = editor.state.doc.textBetween(from, to, "", "");
    if (selected.toLowerCase() === findText.toLowerCase()) {
      const tr = editor.state.tr.insertText(replaceText.normalize("NFC"), from, to);
      editor.view.dispatch(tr);
    }
    jumpMatch(1);
  };

  const replaceAll = () => {
    if (!findText) return;
    const matches = findAllMatches(findText);
    if (matches.length === 0) {
      setStatus("0 replaced");
      return;
    }
    let tr = editor.state.tr;
    for (let i = matches.length - 1; i >= 0; i--) {
      tr = tr.insertText(replaceText.normalize("NFC"), matches[i].from, matches[i].to);
    }
    editor.view.dispatch(tr);
    setStatus(`Replaced ${matches.length}`);
  };

  return (
    <div
      data-testid="find-replace-bar"
      className="sticky top-[var(--editor-header-h,61px)] z-30 mx-auto max-w-3xl bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-md p-2.5 flex flex-wrap items-center gap-2 no-print"
    >
      <input
        type="text"
        value={findText}
        onChange={(e) => setFindText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            jumpMatch(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            onClose();
          }
        }}
        placeholder="Find..."
        autoFocus
        className="px-2.5 py-1.5 text-base sm:text-sm rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] outline-none min-w-[140px] flex-1"
      />
      <input
        type="text"
        value={replaceText}
        onChange={(e) => setReplaceText(e.target.value)}
        placeholder="Replace with..."
        className="px-2.5 py-1.5 text-base sm:text-sm rounded-lg border border-[var(--border-color)] bg-[var(--bg-app)] outline-none min-w-[140px] flex-1"
      />
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => jumpMatch(-1)}
          className="min-h-[36px] px-2 rounded-lg bg-[var(--bg-subtle)] hover:opacity-80"
          aria-label="Previous match"
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => jumpMatch(1)}
          className="min-h-[36px] px-2 rounded-lg bg-[var(--bg-subtle)] hover:opacity-80"
          aria-label="Next match"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={replaceCurrent}
          className="min-h-[36px] px-2.5 text-xs font-medium rounded-lg bg-[var(--bg-subtle)]"
        >
          Replace
        </button>
        <button
          type="button"
          onClick={replaceAll}
          className="min-h-[36px] px-2.5 text-xs font-mono font-semibold rounded-lg bg-[var(--accent)] text-[var(--accent-fg)]"
        >
          All
        </button>
        {status && <span className="text-xs font-mono text-[var(--text-secondary)] px-1">{status}</span>}
        <button
          type="button"
          onClick={onClose}
          className="min-h-[36px] px-2 rounded-lg hover:bg-[var(--bg-subtle)]"
          aria-label="Close find and replace"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

