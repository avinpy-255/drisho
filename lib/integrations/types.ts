export type IntegrationId = "google-docs" | "google-drive";

export interface IntegrationStatus {
  connected: boolean;
  accountLabel?: string;
  detail?: string;
}

export interface IntegrationRunResult {
  ok: boolean;
  message: string;
  url?: string;
  queued?: boolean;
}

/**
 * Small plugin interface for third-party integrations (v3 Section 3).
 */
export interface DrishoIntegrationPlugin<TRunInput = unknown> {
  id: IntegrationId;
  name: string;
  description: string;
  connect: () => Promise<IntegrationStatus>;
  status: () => Promise<IntegrationStatus>;
  run: (input: TRunInput) => Promise<IntegrationRunResult>;
  disconnect: () => Promise<void>;
}
