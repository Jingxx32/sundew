import type { Metadata, Viewport } from "next";
import { Fraunces, Plus_Jakarta_Sans, Source_Serif_4, Source_Code_Pro } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// Warm vintage soft-serif display face pairing with the SUNDEW wordmark.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  axes: ["SOFT"],
});

// Clean humanist sans for UI controls, labels, and TCF options.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin", "latin-ext"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "600"],
  style: ["normal", "italic"],
});

const sourceCodePro = Source_Code_Pro({
  variable: "--font-source-code",
  subsets: ["latin"],
  weight: ["500", "600"],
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
    apple: "/assets/sundew-logo-assets/sundew-app-icon-512.png",
  },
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
