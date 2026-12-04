/**
 * Encabezados de seguridad de todo el sitio (Fase 7C, DECISIONS A36, SDD §9.5). Los usa
 * `next.config.ts`, así que este módulo no importa nada con el alias `@/`.
 *
 * - HSTS: solo HTTPS durante dos años. Sin `includeSubDomains` ni `preload`: el dominio está en
 *   GoDaddy y otros subdominios (p. ej. el correo) podrían no tener HTTPS.
 * - Nadie puede meter el sitio en un iframe (`X-Frame-Options` y `frame-ancestors`).
 * - La CSP va en modo **Report-Only** (DECISIONS A36): el formulario de pago de Stripe carga
 *   scripts, iframes y conexiones de varios dominios de Stripe, y una CSP que bloqueara alguno
 *   rompería los pagos. Se revisa la consola del navegador en staging y se pasa a obligatoria en
 *   la Fase 8.
 */

export type Header = { key: string; value: string };

/** Dominios de Stripe.js y del formulario de pago incrustado (Checkout Studio, DECISIONS A29). */
const STRIPE = {
  script: ["https://js.stripe.com", "https://*.js.stripe.com"],
  frame: [
    "https://js.stripe.com",
    "https://*.js.stripe.com",
    "https://hooks.stripe.com",
    "https://checkout.stripe.com",
  ],
  connect: ["https://api.stripe.com", "https://*.stripe.com"],
  img: ["https://*.stripe.com"],
};

/** Política de contenido. En desarrollo Next.js necesita `unsafe-eval` (recarga en caliente). */
export function contentSecurityPolicy(isDevelopment: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js inserta scripts en línea para hidratar la página (sin nonces, que obligarían a
    // renderizar todo en cada solicitud).
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
      ...STRIPE.script,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", ...STRIPE.img],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...STRIPE.connect],
    "frame-src": STRIPE.frame,
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

/** Encabezados para todas las rutas. */
export function securityHeaders(isDevelopment = process.env.NODE_ENV === "development"): Header[] {
  return [
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Sin `payment`: Apple Pay y Google Pay dentro del formulario de Stripe lo necesitan.
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
    },
    {
      key: "Content-Security-Policy-Report-Only",
      value: contentSecurityPolicy(isDevelopment),
    },
  ];
}
