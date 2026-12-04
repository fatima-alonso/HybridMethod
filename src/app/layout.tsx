import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";

import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { WhatsAppFloatingButton } from "@/components/shared/WhatsAppFloatingButton";
import { FAQ } from "@/content/landing";
import { getAppUrl, getWhatsAppNumber } from "@/lib/config";

import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const SITE_NAME = "THE HYBRID METHOD";
const SITE_TITLE = "THE HYBRID METHOD · by Ferro Fits";
const SITE_DESCRIPTION =
  "Entrenamiento personalizado de fuerza, running y rendimiento híbrido. Programas HM RUN, HM STRENGTH y HM COMPLETE.";

/**
 * Metadatos de todo el sitio (Fase 8). Cada página pone solo su título (`%s · THE HYBRID METHOD`).
 * La imagen para redes sociales es `opengraph-image.png` (`scripts/og-image.sh`); el favicon y el
 * ícono de Apple son `favicon.ico`, `icon.png` y `apple-icon.png` de esta carpeta.
 */
export const metadata: Metadata = {
  metadataBase: new URL(getAppUrl()),
  title: { default: SITE_TITLE, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: SITE_NAME,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#111111",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const whatsappNumber = getWhatsAppNumber();
  return (
    <html
      lang="es"
      className={`${inter.variable} ${barlowCondensed.variable} h-full scroll-smooth`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-50 bg-volt px-4 py-2 font-semibold text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Saltar al contenido
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        {whatsappNumber ? (
          <WhatsAppFloatingButton number={whatsappNumber} message={FAQ.whatsappMessage} />
        ) : null}
      </body>
    </html>
  );
}
