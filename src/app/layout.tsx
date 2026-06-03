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

const title = "Covalent — The open-source way to test API workflows";
const description =
  "Build, chain, and replay multi-step API calls on a visual canvas. Pass data from one response straight into the next request — no glue code. Free and open source. Join the waitlist.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: title,
    template: "%s · Covalent",
  },
  description,
  applicationName: "Covalent",
  keywords: [
    "API testing",
    "API workflows",
    "open source",
    "visual API client",
    "request chaining",
    "Covalent",
  ],
  // The favicon and Open Graph / Twitter share image are picked up from the
  // file conventions (src/app/icon.svg and src/app/opengraph-image.tsx), so
  // there's no need to declare them here.
  openGraph: {
    type: "website",
    siteName: "Covalent",
    title,
    description,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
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
