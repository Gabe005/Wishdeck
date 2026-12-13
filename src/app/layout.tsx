import type { Metadata, Viewport } from "next";
import { MotionPreference } from "@/components/MotionPreference";
import { Playmat } from "@/components/site/Playmat";
import { SiteFooter } from "@/components/site/SiteFooter";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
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
