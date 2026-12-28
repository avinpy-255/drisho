"use client";

import React from "react";
import type { ScriptDocument } from "@/lib/types";

interface StoryPrintViewProps {
  title: string;
  author?: string;
  document: ScriptDocument;
  showTitlePage?: boolean;
  showBrandHeader?: boolean;
}

export function StoryPrintView({
  title,
  author,
  document: doc,
  showTitlePage = true,
  showBrandHeader = true,
}: StoryPrintViewProps) {
  const blocks = doc.storyBlocks ?? [];
  const firstChapterId = blocks.find((b) => b.type === "chapter")?.id;

  return (
    <div className="story-print-root">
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
              {block.text}
            </h1>
          );
        }
        if (block.type === "blockquote") {
          return (
            <blockquote key={block.id} className="story-print-quote">
              {block.text}
            </blockquote>
          );
        }
        if (!block.text.trim()) return null;
        return (
          <p key={block.id} className="story-print-paragraph">
            {block.runs && block.runs.length > 0
              ? block.runs.map((run, idx) => {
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
                })
              : block.text}
          </p>
        );
      })}
    </div>
  );
}

