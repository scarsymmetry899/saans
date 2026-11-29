import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Fraunces, Geist, Noto_Sans_Devanagari, Noto_Sans_Telugu, Noto_Serif_Devanagari, Noto_Serif_Telugu } from "next/font/google";
import { headers } from "next/headers";
import { t } from "@/i18n";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], axes: ["opsz", "SOFT", "WONK"], variable: "--font-fraunces", display: "swap" });
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson", display: "swap" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const notoSansDev = Noto_Sans_Devanagari({ subsets: ["devanagari"], weight: ["400", "600", "700"], variable: "--font-noto-sans-dev", display: "swap", preload: false });
const notoSerifDev = Noto_Serif_Devanagari({ subsets: ["devanagari"], weight: ["600"], variable: "--font-noto-serif-dev", display: "swap", preload: false });
const notoSansTe = Noto_Sans_Telugu({ subsets: ["telugu"], weight: ["400", "600", "700"], variable: "--font-noto-sans-te", display: "swap", preload: false });
const notoSerifTe = Noto_Serif_Telugu({ subsets: ["telugu"], weight: ["600"], variable: "--font-noto-serif-te", display: "swap", preload: false });

const SITE = "https://saans-abhitejachn-8733s-projects.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: t("en", "meta.title"),
  description: t("en", "meta.description"),
  applicationName: "Saans",
  icons: { icon: "/icon.svg" },
  alternates: { canonical: "/" },
  openGraph: { title: t("en", "meta.title"), description: t("en", "meta.description"), type: "website", url: SITE },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F8F5F1" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading headers opts every page into dynamic rendering, which the per-request CSP nonce needs.
  await headers();
  const fonts = [fraunces, atkinson, geist, notoSansDev, notoSerifDev, notoSansTe, notoSerifTe].map((f) => f.variable).join(" ");
  return (
    <html lang="en-IN" className={fonts}>
      <body>
        <a className="skip" href="#main">
          {t("en", "a11y.skip")}
        </a>
        {children}
      </body>
    </html>
  );
}
