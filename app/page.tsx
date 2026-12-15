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

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }} />
      <Timer />
    </>
  );
}
