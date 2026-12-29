import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ConfigError,
  getAppUrl,
  getConfig,
  getDatabaseUrl,
  getWhatsAppNumber,
  parseConfig,
  resetConfigCache,
} from "./config";

const validProductionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@host.neon.tech/db?sslmode=verify-full",
  STRIPE_SECRET_KEY: "sk_test_123",
  STRIPE_WEBHOOK_SECRET: "whsec_123",
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_123",
  RESEND_API_KEY: "re_123",
  RESEND_FROM_EMAIL: "THE HYBRID METHOD <hola@example.com>",
  FERRO_NOTIFICATION_EMAIL: "ferro@example.com",
  FERRO_WHATSAPP_NUMBER: "5215512345678",
  APP_URL: "https://thehybridmethod.example/",
  FERRO_APPROVAL_PIN_HASH: "$2b$12$" + "a".repeat(53),
  OTP_SESSION_SECRET: "x".repeat(32),
  PLAN_NOTICE_BUSINESS_DAYS: "3",
  CRON_SECRET: "c".repeat(32),
};

function issuesOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof ConfigError) return error.issues;
    throw error;
  }
  throw new Error("se esperaba un ConfigError");
}

describe("parseConfig en desarrollo", () => {
  it("arranca sin ninguna variable y aplica valores por defecto", () => {
    const config = parseConfig({ NODE_ENV: "development" });

    expect(config.environment).toBe("development");
    expect(config.isProduction).toBe(false);
    expect(config.APP_URL).toBe("http://localhost:3000");
    expect(config.PLAN_NOTICE_BUSINESS_DAYS).toBe(3);
    expect(config.PENDING_CONTRACT_TTL_DAYS).toBe(7);
    expect(config.PANEL_LOGIN_EMAIL).toBeUndefined();
    expect(config.CRON_SECRET).toBeUndefined();
    expect(config.RESEND_API_KEY).toBeUndefined();
    expect(config.STRIPE_SECRET_KEY).toBeUndefined();
  });

  it("normaliza el correo del panel y rechaza uno inválido (DECISIONS A43)", () => {
    expect(
      parseConfig({ NODE_ENV: "development", PANEL_LOGIN_EMAIL: "Ferro@Example.COM" })
        .PANEL_LOGIN_EMAIL,
    ).toBe("ferro@example.com");
    expect(() =>
      parseConfig({ NODE_ENV: "development", PANEL_LOGIN_EMAIL: "no-es-correo" }),
    ).toThrow(/PANEL_LOGIN_EMAIL/);
  });

  it("trata las variables vacías como no definidas (como en .env.example)", () => {
    const config = parseConfig({
      NODE_ENV: "development",
      RESEND_API_KEY: "",
      APP_URL: "",
      PLAN_NOTICE_BUSINESS_DAYS: "",
    });

    expect(config.RESEND_API_KEY).toBeUndefined();
    expect(config.APP_URL).toBe("http://localhost:3000");
    expect(config.PLAN_NOTICE_BUSINESS_DAYS).toBe(3);
  });

  it("trata un NODE_ENV desconocido o ausente como desarrollo", () => {
    expect(parseConfig({}).environment).toBe("development");
    expect(parseConfig({ NODE_ENV: "staging" }).environment).toBe("development");
    expect(parseConfig({ NODE_ENV: "test" }).environment).toBe("test");
  });

  it("valida el formato de las variables que sí están definidas", () => {
    const issues = issuesOf(() =>
      parseConfig({
        NODE_ENV: "development",
        STRIPE_SECRET_KEY: "pk_test_equivocada",
        FERRO_WHATSAPP_NUMBER: "+52 55 1234 5678",
        OTP_SESSION_SECRET: "corto",
      }),
    );

    expect(issues).toHaveLength(3);
    expect(issues.join("\n")).toMatch(/STRIPE_SECRET_KEY/);
    expect(issues.join("\n")).toMatch(/FERRO_WHATSAPP_NUMBER/);
    expect(issues.join("\n")).toMatch(/OTP_SESSION_SECRET/);
  });
});

describe("parseConfig en producción", () => {
  it("acepta una configuración completa y normaliza APP_URL", () => {
    const config = parseConfig(validProductionEnv);

    expect(config.isProduction).toBe(true);
    expect(config.APP_URL).toBe("https://thehybridmethod.example");
    expect(config.PLAN_NOTICE_BUSINESS_DAYS).toBe(3);
  });

  it("acepta una clave restringida de Stripe (rk_live_…, DECISIONS A37)", () => {
    const config = parseConfig({ ...validProductionEnv, STRIPE_SECRET_KEY: "rk_live_123" });
    expect(config.STRIPE_SECRET_KEY).toBe("rk_live_123");
  });

  it("aplica PLAN_NOTICE_BUSINESS_DAYS=3 por defecto y respeta un valor configurado", () => {
    const { PLAN_NOTICE_BUSINESS_DAYS: _omit, ...withoutNotice } = validProductionEnv;
    expect(parseConfig(withoutNotice).PLAN_NOTICE_BUSINESS_DAYS).toBe(3);
    expect(
      parseConfig({ ...validProductionEnv, PLAN_NOTICE_BUSINESS_DAYS: "5" })
        .PLAN_NOTICE_BUSINESS_DAYS,
    ).toBe(5);
  });

  it("exige todas las variables obligatorias", () => {
    const issues = issuesOf(() => parseConfig({ NODE_ENV: "production" }));
    const required = Object.keys(validProductionEnv).filter(
      (key) => key !== "NODE_ENV" && key !== "PLAN_NOTICE_BUSINESS_DAYS",
    );

    expect(issues).toHaveLength(required.length);
    for (const key of required) {
      expect(issues).toContain(`${key}: es obligatoria`);
    }
  });

  it("WHATSAPP_COMMUNITY_URL es opcional y solo acepta invitaciones de WhatsApp (DECISIONS A42)", () => {
    expect(parseConfig(validProductionEnv).WHATSAPP_COMMUNITY_URL).toBeUndefined();
    const url = "https://chat.whatsapp.com/AbCdEf123456";
    expect(
      parseConfig({ ...validProductionEnv, WHATSAPP_COMMUNITY_URL: url }).WHATSAPP_COMMUNITY_URL,
    ).toBe(url);
    for (const bad of [
      "http://chat.whatsapp.com/AbCdEf123456",
      "https://chat.whatsapp.com/",
      "https://wa.me/5215512345678",
      "https://example.com/chat.whatsapp.com/AbCdEf123456",
    ]) {
      const issues = issuesOf(() =>
        parseConfig({ ...validProductionEnv, WHATSAPP_COMMUNITY_URL: bad }),
      );
      expect(issues.join("\n")).toMatch(/WHATSAPP_COMMUNITY_URL/);
    }
  });

  it("considera faltante una variable vacía", () => {
    const issues = issuesOf(() => parseConfig({ ...validProductionEnv, OTP_SESSION_SECRET: "" }));
    expect(issues).toEqual(["OTP_SESSION_SECRET: es obligatoria"]);
  });

  it.each([
    ["DATABASE_URL", "mysql://localhost/db"],
    ["STRIPE_WEBHOOK_SECRET", "sk_test_123"],
    ["NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY", "sk_test_123"],
    ["FERRO_NOTIFICATION_EMAIL", "no-es-un-correo"],
    ["APP_URL", "ftp://example.com"],
    ["FERRO_APPROVAL_PIN_HASH", "123456"],
    ["PLAN_NOTICE_BUSINESS_DAYS", "0"],
    ["PLAN_NOTICE_BUSINESS_DAYS", "tres"],
  ])("rechaza %s con un formato inválido", (key, value) => {
    const issues = issuesOf(() => parseConfig({ ...validProductionEnv, [key]: value }));
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(new RegExp(`^${key}:`));
  });

  it("rechaza un hash argon2 como FERRO_APPROVAL_PIN_HASH (solo se verifica bcrypt, A23)", () => {
    const issues = issuesOf(() =>
      parseConfig({
        ...validProductionEnv,
        FERRO_APPROVAL_PIN_HASH: "$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$aGFzaA",
      }),
    );
    expect(issues).toEqual([expect.stringMatching(/^FERRO_APPROVAL_PIN_HASH:/)]);
  });

  it("nunca incluye valores secretos en el mensaje de error", () => {
    const secret = "pk_live_valor_secreto";
    try {
      parseConfig({ ...validProductionEnv, STRIPE_SECRET_KEY: secret });
      throw new Error("se esperaba un ConfigError");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).not.toContain(secret);
    }
  });
});

describe("getWhatsAppNumber", () => {
  it("devuelve el número si es válido", () => {
    expect(getWhatsAppNumber({ FERRO_WHATSAPP_NUMBER: "5215512345678" })).toBe("5215512345678");
  });

  it("devuelve undefined si no está definido o está vacío", () => {
    expect(getWhatsAppNumber({})).toBeUndefined();
    expect(getWhatsAppNumber({ FERRO_WHATSAPP_NUMBER: "" })).toBeUndefined();
  });

  it("lanza ConfigError con un formato inválido, sin exigir otras variables", () => {
    expect(() =>
      getWhatsAppNumber({ NODE_ENV: "production", FERRO_WHATSAPP_NUMBER: "+52 55" }),
    ).toThrow(ConfigError);
  });
});

describe("getAppUrl (Fase 8)", () => {
  it("devuelve la URL sin la diagonal final y sin exigir los demás secretos", () => {
    expect(getAppUrl({ NODE_ENV: "production", APP_URL: "https://thehybridmethod.mx/" })).toBe(
      "https://thehybridmethod.mx",
    );
  });

  it("usa localhost si no está definida o está vacía", () => {
    expect(getAppUrl({})).toBe("http://localhost:3000");
    expect(getAppUrl({ APP_URL: "" })).toBe("http://localhost:3000");
  });

  it("lanza ConfigError con una URL inválida", () => {
    expect(() => getAppUrl({ APP_URL: "ftp://thehybridmethod.mx" })).toThrow(ConfigError);
  });
});

describe("getDatabaseUrl (DECISIONS A14)", () => {
  it("devuelve la URL sin exigir los demás secretos de producción (next build)", () => {
    expect(getDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://u:p@h/db" })).toBe(
      "postgresql://u:p@h/db",
    );
  });

  it("devuelve undefined si no está definida o está vacía", () => {
    expect(getDatabaseUrl({})).toBeUndefined();
    expect(getDatabaseUrl({ DATABASE_URL: "" })).toBeUndefined();
  });

  it("lanza ConfigError con un formato inválido, sin mostrar el valor", () => {
    expect(() => getDatabaseUrl({ DATABASE_URL: "mysql://secreto@h/db" })).toThrow(ConfigError);
    try {
      getDatabaseUrl({ DATABASE_URL: "mysql://secreto@h/db" });
    } catch (error) {
      expect((error as Error).message).not.toContain("secreto");
    }
  });
});

describe("getConfig (DECISIONS A30)", () => {
  afterEach(() => resetConfigCache());

  it("en desarrollo toma al instante un cambio de .env.local (p. ej. STRIPE_WEBHOOK_SECRET)", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_primero");
    expect(getConfig().STRIPE_WEBHOOK_SECRET).toBe("whsec_primero");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_segundo");
    expect(getConfig().STRIPE_WEBHOOK_SECRET).toBe("whsec_segundo");
  });

  it("fuera de desarrollo la guarda en memoria", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_primero");
    resetConfigCache();
    expect(getConfig().STRIPE_WEBHOOK_SECRET).toBe("whsec_primero");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_segundo");
    expect(getConfig().STRIPE_WEBHOOK_SECRET).toBe("whsec_primero");
  });
});

describe("isLiveSite (DECISIONS A52)", () => {
  const live = { ...validProductionEnv, STRIPE_SECRET_KEY: "rk_live_123" };

  it("manda VERCEL_ENV sobre la clave de Stripe", () => {
    expect(parseConfig({ ...validProductionEnv, VERCEL_ENV: "production" }).isLiveSite).toBe(true);
    expect(parseConfig({ ...live, VERCEL_ENV: "preview" }).isLiveSite).toBe(false);
  });

  it("sin VERCEL_ENV decide si la clave de Stripe es live", () => {
    expect(parseConfig(live).isLiveSite).toBe(true);
    expect(parseConfig(validProductionEnv).isLiveSite).toBe(false);
    expect(parseConfig({}).isLiveSite).toBe(false);
  });

  it("un STAGING_EMAIL_TO inválido no impide arrancar el sitio real, y sí staging", () => {
    const env = { ...validProductionEnv, STAGING_EMAIL_TO: "no-es-un-correo" };
    expect(parseConfig({ ...env, VERCEL_ENV: "production" }).STAGING_EMAIL_TO).toBeUndefined();
    expect(issuesOf(() => parseConfig({ ...env, VERCEL_ENV: "preview" })).join()).toMatch(
      /STAGING_EMAIL_TO/,
    );
  });
});
