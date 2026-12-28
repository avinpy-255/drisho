import type { Metadata, Viewport } from "next";
import { ThemeAndPwaBoot } from "@/components/ThemeProvider";
import { THEME_BOOT_INLINE_SCRIPT } from "@/lib/theme";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "DRISHO — Bengali Screenwriting",
    template: "%s · DRISHO",
  },
  description:
    "DRISHO (দৃশ্য) — Write Bengali screenplays in Banglish on phone or PC, with offline sync and screenplay exports.",
  applicationName: "DRISHO",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "DRISHO",
  },
  openGraph: {
    title: "DRISHO — Bengali Screenwriting",
    description:
      "Write Bengali screenplays in Banglish on phone or PC, with offline sync and screenplay exports.",
    siteName: "DRISHO",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "DRISHO — Bengali Screenwriting",
    description:
      "Write Bengali screenplays in Banglish on phone or PC, with offline sync and screenplay exports.",
  },
};

export const viewport: Viewport = {
  themeColor: "#282a36",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dracula" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_INLINE_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Courier+Prime:ital,wght@0,400;0,700;1,400&family=JetBrains+Mono:wght@400;500;600;700&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Noto+Sans+Bengali:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased">
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <ThemeAndPwaBoot>{children}</ThemeAndPwaBoot>
      </body>
    </html>
  );
}
