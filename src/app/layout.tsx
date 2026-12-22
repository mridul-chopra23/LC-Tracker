import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LC Tracker — LeetCode Practice Log",
  description:
    "Track LeetCode attempts, solve times, remarks, and difficulty progress. Built to grow with scheduled question bank syncing.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0d0f14] font-sans text-[#e6e8ee] antialiased selection:bg-[#7dd8a3]/25 selection:text-white">
        {children}
      </body>
    </html>
  );
}
