import { redirect } from "next/navigation";

import { PANEL_HOME_PATH } from "../_lib/session";

/** `/panel` lleva a Clientes, que exige la sesión. */
export default function PanelIndexPage() {
  redirect(PANEL_HOME_PATH);
}
