import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * En Next.js, `import foto from "…/foto.jpg"` da un objeto con `src`, `width`, `height` y
 * `blurDataURL` (lo usa `next/image`). En Vitest daría solo la ruta, así que se imita ese objeto.
 */
function nextStaticImages(): Plugin {
  return {
    name: "next-static-images",
    enforce: "pre",
    load(id) {
      if (!/\.(jpe?g|png|webp|avif)$/i.test(id)) return null;
      const src = `/_next/static/media/${id.split("/").pop()}`;
      return `export default ${JSON.stringify({
        src,
        width: 800,
        height: 1000,
        blurDataURL: "data:image/png;base64,iVBORw0KGgo=",
      })};`;
    },
  };
}

export default defineConfig({
  plugins: [nextStaticImages(), react()],
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    clearMocks: true,
    restoreMocks: true,
    unstubEnvs: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts", "prisma/**/*.test.ts"],
          exclude: ["src/**/*.db.test.ts"],
        },
      },
      {
        // Integración con PostgreSQL real. Requiere TEST_DATABASE_URL (si falta, se omiten).
        // Los archivos se ejecutan uno tras otro porque comparten la misma BD.
        extends: true,
        test: {
          name: "db",
          include: ["src/**/*.db.test.ts"],
          globalSetup: ["src/test/db-global-setup.ts"],
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
