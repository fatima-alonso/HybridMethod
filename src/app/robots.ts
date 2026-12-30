import type { MetadataRoute } from "next";

import { getAppUrl } from "@/lib/config";

/**
 * `robots.txt` (Fase 8). No se rastrean la API ni las páginas que solo tienen sentido dentro de un
 * flujo (pago, suscripción), con un token (confirmación de transferencia, entrega del plan, pruebas iniciales,
 * recordatorios,
 * lugar apartado) o con la sesión de Ferro (panel, Fase 9). Esas páginas además llevan `noindex`; esto no es un control de acceso.
 */
export const DISALLOWED_PATHS = [
  "/api/",
  "/pago/",
  "/suscripcion",
  "/transfer/",
  "/plan/",
  "/pruebas/",
  "/recordatorios/",
  "/lugar/",
  "/panel",
] as const;

export default function robots(): MetadataRoute.Robots {
  const appUrl = getAppUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...DISALLOWED_PATHS] },
    sitemap: `${appUrl}/sitemap.xml`,
  };
}
