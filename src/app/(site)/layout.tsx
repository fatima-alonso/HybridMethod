import { SiteChrome } from "@/components/layout/SiteChrome";

/**
 * Páginas públicas (landing, contratación, pagos, legales y los enlaces privados de los correos).
 * Van en el grupo `(site)` para que el panel de Ferro (`/panel`, Fase 9) no lleve el header ni el
 * footer públicos; el grupo no cambia ninguna URL.
 */
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return <SiteChrome>{children}</SiteChrome>;
}
