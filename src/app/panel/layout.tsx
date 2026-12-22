import type { Metadata } from "next";

import { PANEL_META } from "@/content/panel";

/**
 * Todo `/panel` (Fase 9, DECISIONS A43): solo Ferro, nunca se indexa ni se guarda en caché (también
 * en los encabezados de `next.config.ts`) y no envía la URL como Referer.
 */
export const metadata: Metadata = {
  title: { default: PANEL_META.title, template: `%s · ${PANEL_META.title}` },
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function PanelRootLayout({ children }: LayoutProps<"/panel">) {
  return children;
}
