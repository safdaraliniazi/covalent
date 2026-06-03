import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// metadataBase is needed for Next to resolve relative og:image URLs against
// the deployed origin. Falls back to localhost in dev so resolution doesn't
// throw and emit a console warning on every render.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

const title = "Covalent — Visual API workflow testing";
const description =
  "Build, chain, and test API workflows on a visual canvas. Capture sessions, template request fields with upstream responses, and replay runs without writing glue code.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: "%s · Covalent",
  },
  description,
  applicationName: "Covalent",
  // favicon.ico is auto-detected from src/app/favicon.ico via the file
  // convention, but declaring it explicitly here makes the asset visible to
  // tools that don't introspect the route tree (link previews, scrapers).
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    type: "website",
    siteName: "Covalent",
    title,
    description,
    url: "/",
  },
  twitter: {
    card: "summary",
    title,
    description,
  },
  robots: {
    // Public pre-launch landing page — let search engines index it so the
    // waitlist is discoverable. Tighten this again if the app itself ever
    // becomes the root once WAITLIST_ONLY is turned off.
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
