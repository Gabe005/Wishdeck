import type { Metadata } from "next";
import "./globals.css";

// Typefaces are chosen in Milestone 2 (see docs/decisions/0009). Until then: the system stack.
export const metadata: Metadata = {
  title: "Wishdeck",
  description: "Swipe through Steam games like a deck of cards.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
