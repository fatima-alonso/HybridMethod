"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { postJson } from "@/components/checkout/api";
import { useHydrated } from "@/components/shared/useHydrated";
import { PANEL_NAV } from "@/content/panel";

type Props = {
  /** `all`: cierra la sesión en todos los dispositivos (pide confirmación). */
  scope: "this_device" | "all";
  className?: string;
};

/** Cierra la sesión del panel y vuelve a "Entrar al panel" (SDD §7.9). */
export function LogoutButton({ scope, className = "" }: Props) {
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const router = useRouter();

  async function onClick() {
    if (busy) return;
    if (scope === "all" && !window.confirm(PANEL_NAV.logoutAllConfirm)) return;
    setBusy(true);
    await postJson(scope === "all" ? "/api/panel/logout-all" : "/api/panel/logout", {});
    // Con o sin respuesta, la página de entrada vuelve a comprobar la sesión.
    router.replace("/panel/entrar");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || !hydrated}
      aria-busy={busy}
      className={className}
    >
      {busy ? PANEL_NAV.loggingOut : scope === "all" ? PANEL_NAV.logoutAll : PANEL_NAV.logout}
    </button>
  );
}
