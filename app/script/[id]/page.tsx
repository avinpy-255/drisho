import React from "react";
import { ScreenplayEditor } from "@/components/ScreenplayEditor";

export default async function ScriptEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ScreenplayEditor scriptId={id} />;
}

