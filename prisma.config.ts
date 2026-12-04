import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

// Carga .env / .env.local igual que Next.js (Prisma 7 no lee .env por sí mismo).
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // Opcional: `prisma generate` (postinstall, CI, build) no necesita base de datos.
  // `migrate`, `db seed` y `studio` sí la exigen.
  // `SHADOW_DATABASE_URL` solo hace falta para `prisma migrate diff --from-migrations` (CI).
  // `DIRECT_DATABASE_URL` (opcional, Fase 8): conexión directa de Neon para las migraciones del
  // deploy, que no funcionan a través del pooler; la app sigue usando `DATABASE_URL`.
  datasource: {
    url: process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL,
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
