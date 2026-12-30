import { NextResponse, type NextRequest } from "next/server";

const CUSTOMER_PAGE = /^\/panel\/clientes\/([0-9a-f-]{36})$/i;

/**
 * Verificación optimista del panel (Fase 9, DECISIONS A43): si una página del panel llega **sin**
 * la cookie de sesión, redirige a "Entrar al panel" con un 307 antes de renderizar. No es el
 * control de acceso: una cookie presente pero vencida, cerrada o alterada la rechaza cada página
 * (`requirePanelPageSession`) y cada ruta de `/api/panel` (`requirePanelSession`) contra la BD.
 *
 * El proxy no comparte módulos con la app (recomendación de Next.js), así que el nombre de la
 * cookie se repite aquí: el mismo de `src/lib/panel-cookie.ts`. Si la página era la ficha de un
 * cliente, Transferencias o Lista de espera, pasa el destino para abrirla después de entrar (DECISIONS A46, A49,
 * `src/utils/panel-links.ts`).
 */
export function proxy(request: NextRequest) {
  const cookieName = process.env.NODE_ENV === "production" ? "__Host-hm_panel" : "hm_panel";
  if (request.cookies.get(cookieName)?.value) return NextResponse.next();
  const login = new URL("/panel/entrar", request.url);
  const customerId = CUSTOMER_PAGE.exec(request.nextUrl.pathname)?.[1];
  if (customerId) login.searchParams.set("cliente", customerId);
  if (request.nextUrl.pathname === "/panel/transferencias") {
    login.searchParams.set("seccion", "transferencias");
  }
  if (request.nextUrl.pathname === "/panel/lista-de-espera") {
    login.searchParams.set("seccion", "lista");
  }
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/panel/clientes",
    "/panel/clientes/:path*",
    "/panel/transferencias",
    "/panel/lista-de-espera",
  ],
};
