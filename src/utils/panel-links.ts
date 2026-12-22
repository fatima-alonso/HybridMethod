import { z } from "zod";

/**
 * Enlaces a la ficha de un cliente en el panel (SDD §7.9, DECISIONS A46). El id no da acceso a
 * nada: la ficha exige la sesión del panel.
 */

const LOGIN_PATH = "/panel/entrar";
const customerIdSchema = z.uuid();

export function panelCustomerPath(customerId: string): string {
  return `/panel/clientes/${customerId}`;
}

/**
 * "Entrar al panel". Con un cliente, al entrar se abre su ficha. Solo viaja el id, nunca una ruta
 * ni una URL: así el parámetro no puede mandar a Ferro a otro sitio.
 */
export function panelLoginPath(customerId?: string): string {
  const id = customerIdSchema.safeParse(customerId);
  return id.success ? `${LOGIN_PATH}?cliente=${id.data}` : LOGIN_PATH;
}

/** A dónde ir después de entrar, según `?cliente=`. Cualquier valor que no sea un id se ignora. */
export function pathAfterLogin(customerId: unknown, fallback: string): string {
  const id = customerIdSchema.safeParse(customerId);
  return id.success ? panelCustomerPath(id.data) : fallback;
}
