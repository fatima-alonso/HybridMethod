import { z } from "zod";

/**
 * Enlaces a las páginas del panel desde los correos (SDD §7.9, DECISIONS A46, A49). No dan acceso a
 * nada: cada página exige la sesión del panel.
 */

const LOGIN_PATH = "/panel/entrar";
const SECTION_PATHS = {
  transferencias: "/panel/transferencias",
  lista: "/panel/lista-de-espera",
} as const;
const customerIdSchema = z.uuid();
const sectionSchema = z.enum(["transferencias", "lista"]);

export const PANEL_CUSTOMERS_PATH = "/panel/clientes";
export const PANEL_TRANSFERS_PATH = SECTION_PATHS.transferencias;
export const PANEL_WAITLIST_PATH = SECTION_PATHS.lista;

/** Página a la que se vuelve después de entrar; sin destino, Clientes. */
export type PanelDestination = { customerId: string } | { section: keyof typeof SECTION_PATHS };

export function panelCustomerPath(customerId: string): string {
  return `${PANEL_CUSTOMERS_PATH}/${customerId}`;
}

/**
 * "Entrar al panel". Con un destino, al entrar se abre la ficha de ese cliente o esa sección. Solo
 * viaja el id o el nombre de la sección, nunca una ruta ni una URL: así el parámetro no puede mandar
 * a Ferro a otro sitio.
 */
export function panelLoginPath(destination?: PanelDestination): string {
  if (!destination) return LOGIN_PATH;
  if ("section" in destination) return `${LOGIN_PATH}?seccion=${destination.section}`;
  const id = customerIdSchema.safeParse(destination.customerId);
  return id.success ? `${LOGIN_PATH}?cliente=${id.data}` : LOGIN_PATH;
}

/** A dónde ir después de entrar, según `?cliente=` o `?seccion=`. Cualquier otro valor se ignora. */
export function pathAfterLogin(
  params: { cliente?: unknown; seccion?: unknown },
  fallback: string,
): string {
  const id = customerIdSchema.safeParse(params.cliente);
  if (id.success) return panelCustomerPath(id.data);
  const section = sectionSchema.safeParse(params.seccion);
  return section.success ? SECTION_PATHS[section.data] : fallback;
}
