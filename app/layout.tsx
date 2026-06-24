import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CaptionPilot — AI Social Agent",
  description:
    "Upload a reel, post, carousel or story. The agent writes an engaging caption with emojis, 5 hashtags and 10 keywords, then publishes to every platform.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
