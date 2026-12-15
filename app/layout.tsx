import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";
import { DESCRIPTION, NAME, SITE_URL, TITLE } from "./site";

const geist = Geist({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: SITE_URL ? new URL(SITE_URL) : undefined,
  title: TITLE,
  description: DESCRIPTION,
  applicationName: NAME,
  openGraph: { type: "website", siteName: NAME, title: TITLE, description: DESCRIPTION, url: SITE_URL },
  twitter: { card: "summary_large_image" },
  // Lets iPhones open the app full screen from the Home Screen.
  appleWebApp: { capable: true, title: "Pomodoro", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0b0c",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geist.className}>
      <body>{children}</body>
    </html>
  );
}
