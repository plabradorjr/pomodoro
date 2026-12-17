import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { DESCRIPTION, NAME, SITE_URL } from "./site";
import Timer from "./timer";

export const metadata: Metadata = {
  alternates: { canonical: SITE_URL },
};

const structuredData = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: NAME,
  description: DESCRIPTION,
  url: SITE_URL,
  applicationCategory: "ProductivityApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

// Read at build time and placed in the page once. Every tomato points to it, so none has to be downloaded,
// and one can still appear if the connection drops.
const tomato = readFileSync(join(process.cwd(), "app/tomato.svg"), "utf8");

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <div hidden dangerouslySetInnerHTML={{ __html: tomato }} />
      <Timer />
    </>
  );
}
