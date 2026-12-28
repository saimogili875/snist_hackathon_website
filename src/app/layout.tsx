import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "NavaSrushti'27 | Where Ideas Take Root — SNIST Hyderabad",
  description:
    "NavaSrushti'27 at SNIST Hyderabad, organised by CSE, Cyber Security and IT. Podcast & Launch (29 Jan 2027), Ideathon (19 Feb 2027), and 36-Hour National Hackathon (27-28 Feb 2027).",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading headers forces dynamic rendering so CSP nonce stays fresh per request.
  await headers();

  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-[#d4af5a]/30 selection:text-[#f2ede1]">
        <a href="#main-content" className="visually-hidden skip-link">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
