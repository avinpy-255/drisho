import {
  getGoogleAuthStatus,
  sendScriptToGoogleDocs,
  signInGoogle,
  signOutGoogle,
  type SendToDocsOptions,
} from "@/lib/google";
import type { ScriptRecord } from "@/lib/types";
import type { DrishoIntegrationPlugin } from "./types";

export interface GoogleDocsPluginRunInput {
  script: ScriptRecord;
  options: SendToDocsOptions;
}

export const googleDocsPlugin: DrishoIntegrationPlugin<GoogleDocsPluginRunInput> = {
  id: "google-docs",
  name: "Google Docs (One-way)",
  description:
    "Send a formatted screenplay to Drisho/Docs in your Google Drive. Edits in Docs are not brought back.",
  async connect() {
    const session = await signInGoogle({ interactive: true });
    return {
      connected: true,
      accountLabel: session.email,
      detail: `Connected (${session.provider})`,
    };
  },
  async status() {
    const st = await getGoogleAuthStatus();
    return {
      connected: st.connected,
      accountLabel: st.email,
      detail: st.connected ? "Ready to export to Drisho/Docs" : "Not connected",
    };
  },
  async run(input) {
    const res = await sendScriptToGoogleDocs(input.script, input.options);
    return {
      ok: res.ok,
      message: res.message,
      url: res.url,
      queued: res.queued,
    };
  },
  async disconnect() {
    await signOutGoogle();
  },
};
