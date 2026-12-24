"use client";

import React from "react";
import { computeSceneNumbers } from "@/lib/export/utils";
import type { PaperSize, ScriptDocument } from "@/lib/types";

interface PrintViewProps {
  title: string;
  author?: string;
  document: ScriptDocument;
  paperSize: PaperSize;
  fontSize: number;
  showSceneNumbers: boolean;
  showTitlePage: boolean;
  showBrandHeader?: boolean;
  forceVisible?: boolean;
}

export function PrintView({
  title,
  author,
  document: doc,
  paperSize,
  fontSize,
  showSceneNumbers,
  showTitlePage,
  showBrandHeader = true,
  forceVisible = false,
}: PrintViewProps) {
  const sceneNumbers = computeSceneNumbers(doc.blocks);
  const pageSizeCss = paperSize === "letter" ? "letter" : "A4";

  return (
    <div
      className={
        forceVisible
          ? "sp-print-root bg-white text-black mx-auto max-w-[8.5in] p-[1in] pl-[1.5in] shadow print:shadow-none print:p-0 print:max-w-none"
          : "hidden print:block print-only sp-print-root"
      }
      style={{ fontSize: `${fontSize}pt` }}
    >
      <style>{`
        @page {
          size: ${pageSizeCss};
          margin: 1in 1in 1in 1.5in;
          ${
            showBrandHeader
              ? `@top-left {
            content: "DRISHO";
            font-family: "JetBrains Mono", "Courier Prime", monospace;
            font-size: 8.5pt;
            letter-spacing: 0.14em;
            color: #555555;
          }`
              : ""
          }
          @top-right {
            content: counter(page) ".";
            font-family: "Courier Prime", "Noto Sans Bengali", monospace;
            font-size: 10pt;
          }
        }
        @page :first {
          ${
            showBrandHeader
              ? `@top-left {
            content: "";
          }`
              : ""
          }
          @top-right {
            content: "";
          }
        }
      `}</style>

      {showTitlePage && (
        <div className="sp-print-title-page">
          <h1 className="text-2xl font-bold uppercase tracking-wide mb-4">{title || "Untitled"}</h1>
          {author ? <p className="text-base mt-2">Written by {author}</p> : null}
          {showBrandHeader && (
            <p className="mt-10 text-xs font-mono tracking-[0.2em] uppercase text-neutral-600">
              DRISHO · দৃশ্য
            </p>
          )}
        </div>
      )}

      {showBrandHeader && !showTitlePage && (
        <div className="sp-print-brand-header" data-testid="print-brand-header">
          <span>DRISHO · দৃশ্য</span>
          <span>{title || "Untitled"}</span>
        </div>
      )}

      {doc.blocks.map((block) => {
        if (block.type === "note") return null;
        const text = block.text.normalize("NFC");
        if (!text.trim()) return null;

        if (block.type === "scene") {
          const num = showSceneNumbers ? sceneNumbers.get(block.id) : undefined;
          return (
            <div key={block.id} className="sp-print-block sp-print-scene">
              {num ? `${num}. ` : ""}
              {text}
            </div>
          );
        }

        if (block.type === "character") {
          return (
            <div key={block.id} className="sp-print-block sp-print-character">
              {text}
            </div>
          );
        }

        if (block.type === "parenthetical") {
          const wrapped =
            text.trim().startsWith("(") && text.trim().endsWith(")")
              ? text.trim()
              : `(${text.trim()})`;
          return (
            <div key={block.id} className="sp-print-block sp-print-parenthetical">
              {wrapped}
            </div>
          );
        }

        if (block.type === "dialogue") {
          return (
            <div key={block.id} className="sp-print-block sp-print-dialogue">
              {text}
            </div>
          );
        }

        if (block.type === "transition") {
          return (
            <div key={block.id} className="sp-print-block sp-print-transition">
              {text}
            </div>
          );
        }

        return (
          <div key={block.id} className="sp-print-block sp-print-action">
            {text}
          </div>
        );
      })}
    </div>
  );
}
