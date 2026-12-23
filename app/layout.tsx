import type { Metadata } from "next";
import { Geist, Source_Serif_4 } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Analytics } from "@/components/analytics";
import { UtmCapture } from "@/components/utm-capture";
import { SITE } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  // Relative canonical and og:image URLs resolve against the public domain, never against a
  // per-deployment vercel.app host (behind Vercel login, so link previews and canonicals broke).
  metadataBase: new URL(SITE.url),
  // Every page title ends with the site name; a page sets only its own part.
  title: { default: "De Webshopgids", template: "%s | De Webshopgids" },
  description:
    "Unieke en betrouwbare Nederlandse webshops, onafhankelijk beoordeeld.",
};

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
    <html lang="nl" suppressHydrationWarning>
      <body className={`${geistSans.className} ${serif.variable} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
        <Analytics />
        <UtmCapture />
      </body>
    </html>
  );
}
