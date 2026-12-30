"use client";

import React from "react";
import type { PaperSize, ScriptDocument, StoryBlock } from "@/lib/types";

interface StoryPrintViewProps {
  title: string;
  author?: string;
  document: ScriptDocument;
  paperSize?: PaperSize;
  showTitlePage?: boolean;
  showBrandHeader?: boolean;
}

function renderStoryBlockContent(block: StoryBlock): React.ReactNode {
  if (!block.runs || block.runs.length === 0) {
    return block.text;
  }
  return block.runs.map((run, idx) => {
    if (run.text === "\n") return <br key={idx} />;
    if (run.bold && run.italic) {
      return (
        <strong key={idx}>
          <em>{run.text}</em>
        </strong>
      );
    }
    if (run.bold) return <strong key={idx}>{run.text}</strong>;
    if (run.italic) return <em key={idx}>{run.text}</em>;
    return <React.Fragment key={idx}>{run.text}</React.Fragment>;
  });
}

export function StoryPrintView({
  title,
  author,
  document: doc,
  paperSize = "a4",
  showTitlePage = true,
  showBrandHeader = true,
}: StoryPrintViewProps) {
  const blocks = doc.storyBlocks ?? [];
  const firstChapterId = blocks.find((b) => b.type === "chapter")?.id;
  const pageSizeCss = paperSize === "letter" ? "letter" : "A4";

  return (
    <div className="story-print-root">
      <style>{`
        @page {
          size: ${pageSizeCss};
          margin: 0.9in 0.85in;
          @bottom-center {
            content: counter(page);
            font-family: "Lora", Georgia, serif;
            font-size: 9pt;
            color: #555555;
          }
        }
        ${
          showTitlePage
            ? `@page :first {
          @bottom-center {
            content: "";
          }
        }`
            : ""
        }
      `}</style>
      {showTitlePage && (
        <div className="story-print-title-page">
          <h1 style={{ fontSize: "26pt", fontWeight: 700, marginBottom: "0.4in" }}>
            {title || "Untitled Story"}
          </h1>
          {author?.trim() && (
            <p style={{ fontSize: "13pt", color: "#444444" }}>{author.trim()}</p>
          )}
          {showBrandHeader && (
            <p
              style={{
                marginTop: "2in",
                fontFamily: "var(--font-ui-mono)",
                fontSize: "8.5pt",
                letterSpacing: "0.14em",
                color: "#777777",
              }}
            >
              DRISHO · দৃশ্য
            </p>
          )}
        </div>
      )}

      {blocks.map((block) => {
        if (block.type === "note") return null;
        if (block.type === "sceneBreak") {
          return (
            <div key={block.id} className="story-print-break">
              * * *
            </div>
          );
        }
        if (block.type === "chapter") {
          const isFirst = block.id === firstChapterId;
          return (
            <h1
              key={block.id}
              className={`story-print-chapter ${isFirst ? "story-print-chapter--first" : ""}`}
            >
              {renderStoryBlockContent(block)}
            </h1>
          );
        }
        if (block.type === "blockquote") {
          return (
            <blockquote key={block.id} className="story-print-quote">
              {renderStoryBlockContent(block)}
            </blockquote>
          );
        }
        if (!block.text.trim()) return null;
        return (
          <p key={block.id} className="story-print-paragraph">
            {renderStoryBlockContent(block)}
          </p>
        );
      })}
    </div>
  );
}

