import type { NextConfig } from "next";

import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // No anunciar el framework (`X-Powered-By: Next.js`).
  poweredByHeader: false,
  async headers() {
    return [
      {
        // Encabezados de seguridad de todo el sitio (Fase 7C, DECISIONS A36). Van primero: si una
        // regla posterior repite un encabezado (p. ej. `Referrer-Policy`), gana la posterior.
        source: "/:path*",
        headers: securityHeaders(),
      },
      {
        // Enlace privado de confirmación de transferencias (SDD §7.6, DECISIONS A7): el token va en
        // la URL, así que no se envía como Referer, no se indexa y no se guarda en caché.
        source: "/transfer/confirm/:token*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
      {
        // Botón "Registrar entrega del plan" (SDD §7.8): mismo trato que el enlace de confirmación.
        source: "/plan/entrega/:token*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
