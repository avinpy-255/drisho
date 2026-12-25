export const GOOGLE_DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const GOOGLE_USER_EMAIL_SCOPE = "https://www.googleapis.com/auth/userinfo.email";

export const GOOGLE_OAUTH_SCOPES = [
  GOOGLE_DRIVE_FILE_SCOPE,
  GOOGLE_USER_EMAIL_SCOPE,
] as const;

export interface GoogleAuthStatus {
  connected: boolean;
  email?: string;
  provider?: "web" | "electron" | "android";
  expiresAt?: number;
  configured: boolean;
}

export interface GoogleTokenResult {
  accessToken: string;
  expiresAt: number;
  email?: string;
  provider: "web" | "electron" | "android";
}
