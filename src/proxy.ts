import { NextResponse, type NextRequest } from "next/server";

/**
 * Verificación optimista del panel (Fase 9, DECISIONS A43): si una página del panel llega **sin**
 * la cookie de sesión, redirige a "Entrar al panel" con un 307 antes de renderizar. No es el
 * control de acceso: una cookie presente pero vencida, cerrada o alterada la rechaza cada página
 * (`requirePanelPageSession`) y cada ruta de `/api/panel` (`requirePanelSession`) contra la BD.
 *
 * El proxy no comparte módulos con la app (recomendación de Next.js), así que el nombre de la
 * cookie se repite aquí: el mismo de `src/lib/panel-cookie.ts`.
 */
export function proxy(request: NextRequest) {
  const cookieName = process.env.NODE_ENV === "production" ? "__Host-hm_panel" : "hm_panel";
  if (request.cookies.get(cookieName)?.value) return NextResponse.next();
  return NextResponse.redirect(new URL("/panel/entrar", request.url));
}

export const config = {
  matcher: ["/panel/clientes", "/panel/clientes/:path*"],
};
