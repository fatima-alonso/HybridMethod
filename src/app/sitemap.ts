import type { MetadataRoute } from "next";

import { getAppUrl } from "@/lib/config";

/** Páginas públicas que se indexan (Fase 8). Las de pago, suscripción y enlaces privados no. */
export const PUBLIC_PATHS = ["/", "/privacidad", "/condiciones"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const appUrl = getAppUrl();
  return PUBLIC_PATHS.map((path) => ({
    url: `${appUrl}${path === "/" ? "" : path}`,
    changeFrequency: "monthly",
    priority: path === "/" ? 1 : 0.3,
  }));
}
