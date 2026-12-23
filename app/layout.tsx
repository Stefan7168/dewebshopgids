import type { Metadata } from "next";
import { Geist, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@/components/analytics";
import { UtmCapture } from "@/components/utm-capture";
import { robotsFor, staticIndexable } from "@/lib/seo/index-gate";
import { getIndexStage } from "@/lib/seo/index-stage";
import { SITE } from "@/lib/site";
import "./globals.css";

const BASE_METADATA: Metadata = {
  // Relative canonical and og:image URLs resolve against the public domain, never against a
  // per-deployment vercel.app host (behind Vercel login, so link previews and canonicals broke).
  metadataBase: new URL(SITE.url),
  // Every page title ends with the site name; a page sets only its own part.
  title: { default: "De Webshopgids", template: "%s | De Webshopgids" },
  description:
    "Unieke en betrouwbare Nederlandse webshops, onafhankelijk beoordeeld.",
};

// Index stage 0 (the default) keeps every page out of Google; pages add their own rules on top.
export async function generateMetadata(): Promise<Metadata> {
  return { ...BASE_METADATA, robots: robotsFor(staticIndexable(await getIndexStage())) };
}

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

const serif = Source_Serif_4({
  variable: "--font-serif",
  display: "swap",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="nl">
      <body className={`${geistSans.className} ${serif.variable} antialiased`}>
        {children}
        <Analytics />
        <UtmCapture />
      </body>
    </html>
  );
}
