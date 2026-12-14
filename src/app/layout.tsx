import type { Metadata, Viewport } from "next";
import { MotionPreference } from "@/components/MotionPreference";
import { Playmat } from "@/components/site/Playmat";
import { SiteFooter } from "@/components/site/SiteFooter";
import { siteUrl } from "@/lib/site-url";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  // Makes the share image's address absolute (/t/[code]/opengraph-image).
  metadataBase: siteUrl({
    APP_ORIGIN: process.env.APP_ORIGIN,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  }),
  title: "Wishdeck",
  description: "Swipe through Steam games like a deck of cards.",
};

export const viewport: Viewport = {
  themeColor: "#0f1a2e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full antialiased ${fontVariables}`}>
      <body className="flex min-h-full flex-col">
        <Playmat />
        <MotionPreference>{children}</MotionPreference>
        <SiteFooter />
      </body>
    </html>
  );
}
