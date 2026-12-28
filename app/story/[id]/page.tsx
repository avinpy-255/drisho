"use client";

import { useParams } from "next/navigation";
import { StoryEditor } from "@/components/StoryEditor";

export default function StoryEditorPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";
  if (!id) return null;
  return <StoryEditor storyId={id} />;
}
