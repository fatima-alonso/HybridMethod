import type { ReactNode } from "react";

import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { WhatsAppFloatingButton } from "@/components/shared/WhatsAppFloatingButton";
import { FAQ } from "@/content/landing";
import { getWhatsAppNumber } from "@/lib/config";

/**
 * Marco de las páginas públicas: header, contenido, footer y botón flotante de WhatsApp. Lo usan
 * `app/(site)/layout.tsx` y la página 404. El panel de Ferro tiene su propio marco (Fase 9).
 */
export function SiteChrome({ children }: { children: ReactNode }) {
  const whatsappNumber = getWhatsAppNumber();
  return (
    <>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      {whatsappNumber ? (
        <WhatsAppFloatingButton number={whatsappNumber} message={FAQ.whatsappMessage} />
      ) : null}
    </>
  );
}
