import { z } from "zod";

/**
 * Configuración del servidor (SDD §9.1).
 *
 * Lee y valida las variables de entorno con Zod. Solo debe importarse desde código de servidor
 * (Route Handlers, Server Components, `services/`): contiene secretos.
 *
 * Política (DECISIONS A9):
 * - En producción (`NODE_ENV=production`) todas las variables de §9.1 son obligatorias.
 * - En desarrollo y pruebas, las claves de servicios externos son opcionales para que la app
 *   arranque sin claves reales; cada servicio decide su modo de desarrollo (p. ej. el correo
 *   se registra en consola si falta `RESEND_API_KEY`).
 * - Si una variable está definida, siempre se valida su formato, en cualquier entorno.
 *
 * La validación es perezosa (al primer `getConfig()`) para que `next build` no exija secretos;
 * `src/instrumentation.ts` la ejecuta al arrancar el servidor para fallar pronto.
 */

/** Trata las cadenas vacías (`VAR=` en `.env`) como no definidas. */
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const required = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(emptyToUndefined, schema);
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(emptyToUndefined, schema.optional());

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "debe ser una URL de PostgreSQL (postgres:// o postgresql://)");

const prefixed = (prefix: string) => z.string().startsWith(prefix, `debe empezar con "${prefix}"`);

/** Número de WhatsApp en formato internacional sin "+", espacios ni guiones (formato de wa.me). */
const whatsappNumber = z
  .string()
  .regex(
    /^\d{8,15}$/,
    "debe tener solo dígitos en formato internacional, sin + (ej. 5215512345678)",
  );

/**
 * Enlace de invitación al grupo de WhatsApp de la comunidad HM (DECISIONS A42). Solo se aceptan
 * invitaciones de WhatsApp (`https://chat.whatsapp.com/…`): el enlace va en un correo a clientes.
 */
const whatsappCommunityUrl = z
  .url({ protocol: /^https$/, hostname: /^chat\.whatsapp\.com$/ })
  .refine((url) => new URL(url).pathname.length > 1, "debe incluir el código de invitación");

/** Hash bcrypt ($2a$/$2b$/$2y$) generado con `npm run hash-pin` (DECISIONS A23). */
const pinHash = z
  .string()
  .regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/, "debe ser un hash bcrypt (npm run hash-pin)");

const fields = {
  DATABASE_URL: postgresUrl,

  /** Clave secreta (`sk_…`) o restringida (`rk_…`, la de Vercel en producción, DECISIONS A37). */
  STRIPE_SECRET_KEY: z
    .string()
    .regex(/^(sk|rk)_/, 'debe empezar con "sk_" (secreta) o "rk_" (restringida)'),
  STRIPE_WEBHOOK_SECRET: prefixed("whsec_"),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: prefixed("pk_"),

  RESEND_API_KEY: prefixed("re_"),
  RESEND_FROM_EMAIL: z.string().min(3),
  FERRO_NOTIFICATION_EMAIL: z.email(),
  /** Fuera de producción, el único correo que recibe algo (DECISIONS A52). En producción se ignora. */
  STAGING_EMAIL_TO: z.email(),
  FERRO_WHATSAPP_NUMBER: whatsappNumber,
  WHATSAPP_COMMUNITY_URL: whatsappCommunityUrl,

  APP_URL: z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, "")),
  FERRO_APPROVAL_PIN_HASH: pinHash,
  OTP_SESSION_SECRET: z.string().min(32, "debe tener al menos 32 caracteres"),
  /** Secreto que Vercel Cron envía como `Authorization: Bearer …` (SDD §7.8). */
  CRON_SECRET: z.string().min(16, "debe tener al menos 16 caracteres"),
  /**
   * Único correo que puede iniciar sesión en el panel (Fase 9, DECISIONS A43). Se normaliza como
   * los correos de los clientes (minúsculas, sin espacios).
   */
  PANEL_LOGIN_EMAIL: z.email().transform((email) => email.trim().toLowerCase()),
};

/** Días sin actividad tras los que vence un contrato pendiente (DECISIONS A20). */
const pendingContractTtlDays = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(60).default(7),
);

/** Días hábiles antes del fin de un plan en que el cliente vuelve a "Pendientes de plan" (A44, A49). */
const planNoticeBusinessDays = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(10).default(3),
);

const defaults = {
  PENDING_CONTRACT_TTL_DAYS: pendingContractTtlDays,
  PLAN_NOTICE_BUSINESS_DAYS: planNoticeBusinessDays,
};

const productionSchema = z.object({
  DATABASE_URL: required(fields.DATABASE_URL),
  STRIPE_SECRET_KEY: required(fields.STRIPE_SECRET_KEY),
  STRIPE_WEBHOOK_SECRET: required(fields.STRIPE_WEBHOOK_SECRET),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: required(fields.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY),
  RESEND_API_KEY: required(fields.RESEND_API_KEY),
  RESEND_FROM_EMAIL: required(fields.RESEND_FROM_EMAIL),
  FERRO_NOTIFICATION_EMAIL: required(fields.FERRO_NOTIFICATION_EMAIL),
  STAGING_EMAIL_TO: optional(fields.STAGING_EMAIL_TO),
  FERRO_WHATSAPP_NUMBER: required(fields.FERRO_WHATSAPP_NUMBER),
  /** Opcional también en producción: sin enlace, el correo de bienvenida no muestra el botón. */
  WHATSAPP_COMMUNITY_URL: optional(fields.WHATSAPP_COMMUNITY_URL),
  APP_URL: required(fields.APP_URL),
  FERRO_APPROVAL_PIN_HASH: required(fields.FERRO_APPROVAL_PIN_HASH),
  OTP_SESSION_SECRET: required(fields.OTP_SESSION_SECRET),
  CRON_SECRET: required(fields.CRON_SECRET),
  /** Opcional también en producción: sin ella nadie puede iniciar sesión en el panel. */
  PANEL_LOGIN_EMAIL: optional(fields.PANEL_LOGIN_EMAIL),
  ...defaults,
});

const developmentSchema = z.object({
  DATABASE_URL: optional(fields.DATABASE_URL),
  STRIPE_SECRET_KEY: optional(fields.STRIPE_SECRET_KEY),
  STRIPE_WEBHOOK_SECRET: optional(fields.STRIPE_WEBHOOK_SECRET),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: optional(fields.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY),
  RESEND_API_KEY: optional(fields.RESEND_API_KEY),
  RESEND_FROM_EMAIL: optional(fields.RESEND_FROM_EMAIL),
  FERRO_NOTIFICATION_EMAIL: optional(fields.FERRO_NOTIFICATION_EMAIL),
  STAGING_EMAIL_TO: optional(fields.STAGING_EMAIL_TO),
  FERRO_WHATSAPP_NUMBER: optional(fields.FERRO_WHATSAPP_NUMBER),
  WHATSAPP_COMMUNITY_URL: optional(fields.WHATSAPP_COMMUNITY_URL),
  APP_URL: z.preprocess(
    (value) => (value === "" || value === undefined ? "http://localhost:3000" : value),
    fields.APP_URL,
  ),
  FERRO_APPROVAL_PIN_HASH: optional(fields.FERRO_APPROVAL_PIN_HASH),
  OTP_SESSION_SECRET: optional(fields.OTP_SESSION_SECRET),
  CRON_SECRET: optional(fields.CRON_SECRET),
  PANEL_LOGIN_EMAIL: optional(fields.PANEL_LOGIN_EMAIL),
  ...defaults,
});

type DevelopmentConfig = z.infer<typeof developmentSchema>;

export type AppEnvironment = "production" | "development" | "test";

/** En producción todos los campos existen; en desarrollo algunos pueden faltar. */
export type AppConfig = DevelopmentConfig & {
  environment: AppEnvironment;
  /** `NODE_ENV=production`: también es `true` en staging. Para saber si es el sitio real, `isLiveSite`. */
  isProduction: boolean;
  /** El sitio real, el único que escribe a los clientes (DECISIONS A52). */
  isLiveSite: boolean;
};

export class ConfigError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Configuración inválida en las variables de entorno:\n- ${issues.join("\n- ")}`);
    this.name = "ConfigError";
  }
}

function resolveEnvironment(nodeEnv: string | undefined): AppEnvironment {
  if (nodeEnv === "production" || nodeEnv === "test") return nodeEnv;
  return "development";
}

/**
 * Indica si es el sitio real y no staging, un preview o una computadora (DECISIONS A52).
 *
 * Manda `VERCEL_ENV`, que define Vercel. Si no está (se apagó en los ajustes de Vercel, u otro
 * hosting), decide la clave de Stripe: la live solo existe en producción (DECISIONS A37). Así un
 * ajuste perdido no deja a los clientes sin correos ni hace que staging les escriba.
 */
function resolveLiveSite(env: Record<string, string | undefined>): boolean {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "production";
  return /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY ?? "");
}

/**
 * Valida un conjunto de variables de entorno. Exportada para pruebas;
 * la aplicación debe usar `getConfig()`.
 */
export function parseConfig(env: Record<string, string | undefined>): AppConfig {
  const environment = resolveEnvironment(env.NODE_ENV);
  const isProduction = environment === "production";
  const schema = isProduction ? productionSchema : developmentSchema;
  const isLiveSite = resolveLiveSite(env);
  // En el sitio real se descarta antes de validar: ni un valor equivocado puede afectar el arranque.
  const result = schema.safeParse(isLiveSite ? { ...env, STAGING_EMAIL_TO: undefined } : env);

  if (!result.success) {
    // Solo se reportan nombres de variables y motivos, nunca sus valores (SDD §9.6).
    const issues = result.error.issues.map((issue) => {
      const name = issue.path.join(".") || "(raíz)";
      const raw = typeof issue.path[0] === "string" ? env[issue.path[0]] : undefined;
      const missing = issue.code === "invalid_type" && (raw === undefined || raw === "");
      return missing ? `${name}: es obligatoria` : `${name}: ${issue.message}`;
    });
    throw new ConfigError(issues);
  }

  return { ...result.data, environment, isProduction, isLiveSite };
}

let cached: AppConfig | undefined;

/**
 * Configuración validada del proceso actual. En producción se valida una vez y se guarda en
 * memoria. En desarrollo se vuelve a leer en cada llamada (es barato), porque `next dev` recarga
 * `.env.local` sin reiniciar: así un cambio de `STRIPE_WEBHOOK_SECRET` (`npm run stripe:listen`)
 * aplica de inmediato.
 */
export function getConfig(): AppConfig {
  if (process.env.NODE_ENV === "development") return parseConfig(process.env);
  cached ??= parseConfig(process.env);
  return cached;
}

/** Solo para pruebas: descarta la configuración guardada en memoria. */
export function resetConfigCache(): void {
  cached = undefined;
}

/**
 * Número de WhatsApp de Ferro para los enlaces `wa.me` de la landing.
 *
 * La landing se prerenderiza en `next build`, donde no se exigen los secretos de producción
 * (DECISIONS A9). Por eso esta función valida solo `FERRO_WHATSAPP_NUMBER` en lugar de llamar a
 * `getConfig()`. Devuelve `undefined` si no está definida (desarrollo); en producción el arranque
 * del servidor ya garantiza que existe. Un valor con formato inválido lanza `ConfigError`.
 */
export function getWhatsAppNumber(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const result = optional(whatsappNumber).safeParse(env.FERRO_WHATSAPP_NUMBER);
  if (!result.success) {
    throw new ConfigError([`FERRO_WHATSAPP_NUMBER: ${result.error.issues[0]?.message}`]);
  }
  return result.data;
}

/**
 * URL de PostgreSQL para el cliente de Prisma.
 *
 * Igual que `getWhatsAppNumber`, valida solo `DATABASE_URL` en lugar de llamar a `getConfig()`:
 * la landing lee los programas de la BD al prerenderizarse en `next build`, donde no se exigen los
 * demás secretos de producción (DECISIONS A9, A14). Devuelve `undefined` si no está definida; en
 * producción el arranque del servidor ya garantiza que existe. Un valor inválido lanza `ConfigError`.
 */
export function getDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const result = optional(postgresUrl).safeParse(env.DATABASE_URL);
  if (!result.success) {
    throw new ConfigError([`DATABASE_URL: ${result.error.issues[0]?.message}`]);
  }
  return result.data;
}

/**
 * URL pública de la app (sin "/" final) para los metadatos, el sitemap y `robots.txt` (Fase 8).
 *
 * Igual que `getWhatsAppNumber`, valida solo `APP_URL` en lugar de llamar a `getConfig()`: esas rutas
 * se prerenderizan en `next build`, donde no se exigen los demás secretos (DECISIONS A9). Si no está
 * definida usa `http://localhost:3000`, como en desarrollo; en producción el arranque del servidor ya
 * garantiza que existe. Un valor inválido lanza `ConfigError`.
 */
export function getAppUrl(env: Record<string, string | undefined> = process.env): string {
  const result = developmentSchema.shape.APP_URL.safeParse(env.APP_URL);
  if (!result.success) {
    throw new ConfigError([`APP_URL: ${result.error.issues[0]?.message}`]);
  }
  return result.data;
}
