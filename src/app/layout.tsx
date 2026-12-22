import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Self-hosted so builds never fetch Google Fonts (a failed fetch broke deploys).
// Latin subset of each variable font (covers French); all SIL Open Font License.

// Warm vintage soft-serif display face pairing with the SUNDEW wordmark (has the SOFT axis).
const fraunces = localFont({
  src: "./fonts/fraunces-latin.woff2",
  variable: "--font-fraunces",
  weight: "100 900",
  adjustFontFallback: "Times New Roman",
});

// Clean humanist sans for UI controls, labels, and TCF options.
const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  variable: "--font-jakarta",
  weight: "200 800",
});

const sourceSerif = localFont({
  src: [
    { path: "./fonts/source-serif-4-latin.woff2", weight: "200 900", style: "normal" },
    { path: "./fonts/source-serif-4-italic-latin.woff2", weight: "200 900", style: "italic" },
  ],
  variable: "--font-source-serif",
  adjustFontFallback: "Times New Roman",
});

const sourceCodePro = localFont({
  src: "./fonts/source-code-pro-latin.woff2",
  variable: "--font-source-code",
  weight: "200 900",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Pages export a short title ("Today"); the tab reads "Today · Sundew".
  title: { default: "Sundew — French learning, output-first", template: "%s · Sundew" },
  openGraph: { siteName: "Sundew", type: "website" },
  description:
    "Read French, write French, see your blind spots fade. A personal training ground for output-driven French learning.",
  icons: {
    icon: "/assets/sundew-logo-assets/sundew-app-icon-512.png",
    apple: { url: "/assets/sundew-logo-assets/sundew-app-icon-180.png", sizes: "180x180" },
  },
  // Opened from an iPhone home screen; "default" keeps the page below the status bar.
  appleWebApp: { capable: true, title: "Sundew", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#fcfbf8",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${fraunces.variable} ${jakarta.variable} ${sourceSerif.variable} ${sourceCodePro.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
