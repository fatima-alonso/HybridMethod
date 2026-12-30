import type { NextConfig } from "next";

import { securityHeaders } from "./src/lib/security-headers";

/** Encabezados de las páginas privadas: sin Referer, sin indexar y sin caché. */
const PRIVATE_HEADERS = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "no-store" },
];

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
        // Formulario de pruebas iniciales (Fase 12, DECISIONS A47): el token del cliente va en la URL.
        source: "/pruebas/:token*",
        headers: PRIVATE_HEADERS,
      },
      {
        // Dejar de recibir los recordatorios de renovación (Fase 16, DECISIONS A51): token en la URL.
        source: "/recordatorios/:token*",
        headers: PRIVATE_HEADERS,
      },
      {
        // Lugar apartado de la lista de espera (Fase 17, DECISIONS A53): token en la URL.
        source: "/lugar/:token*",
        headers: PRIVATE_HEADERS,
      },
      {
        // Panel de Ferro y su API (Fase 9, DECISIONS A43): exigen sesión, nunca se indexan ni se
        // guardan en caché, y no envían la URL como Referer.
        source: "/panel/:path*",
        headers: PRIVATE_HEADERS,
      },
      {
        source: "/panel",
        headers: PRIVATE_HEADERS,
      },
      {
        source: "/api/panel/:path*",
        headers: PRIVATE_HEADERS,
      },
    ];
  },
  // Las guías de pruebas se leen del disco al mandar los correos (Fase 13, DECISIONS A48).
  outputFileTracingIncludes: { "/api/**/*": ["./assets/guias/*.pdf"] },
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
