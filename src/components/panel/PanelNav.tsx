"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "@/components/shared/Logo";
import { PANEL_NAV } from "@/content/panel";
import {
  PANEL_CUSTOMERS_PATH,
  PANEL_TRANSFERS_PATH,
  PANEL_WAITLIST_PATH,
} from "@/utils/panel-links";

import { LogoutButton } from "./LogoutButton";

/** Secciones del panel. */
const LINKS = [
  { href: PANEL_CUSTOMERS_PATH, label: PANEL_NAV.customers, icon: UsersIcon },
  { href: PANEL_TRANSFERS_PATH, label: PANEL_NAV.transfers, icon: TransferIcon },
  { href: PANEL_WAITLIST_PATH, label: PANEL_NAV.waitlist, icon: WaitlistIcon },
] as const;

/**
 * Navegación del panel con la sección actual resaltada. `usePathname()` solo existe al recibir la
 * solicitud, así que el layout la envuelve en `<Suspense>` con `PanelNav` sin resaltar.
 */
export function CurrentPanelNav() {
  return <PanelNav activePath={usePathname()} />;
}

/**
 * Navegación del panel (mockup de DECISIONS B20): menú lateral en escritorio; en celular, barra
 * superior con el logo y barra inferior fija con las secciones y "Cerrar sesión".
 */
export function PanelNav({ activePath }: { activePath: string | null }) {
  const isActive = (href: string) =>
    activePath === href || Boolean(activePath?.startsWith(`${href}/`));

  return (
    <>
      {/* Escritorio: menú lateral */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-bone/10 bg-ink-soft px-5 py-8 lg:flex">
        <Link href="/panel/clientes" className="block">
          <Logo variant="horizontal" className="w-full max-w-52" />
        </Link>
        <p className="mt-3 font-display text-sm font-semibold tracking-[0.3em] text-volt uppercase">
          {PANEL_NAV.label}
        </p>
        <nav aria-label={PANEL_NAV.label} className="mt-10 flex-1">
          <ul className="space-y-1">
            {LINKS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className="flex items-center gap-3 border-l-4 border-transparent px-3 py-3 font-display text-xl font-semibold tracking-wide uppercase hover:text-volt aria-[current=page]:border-volt aria-[current=page]:bg-ink aria-[current=page]:text-volt"
                >
                  <Icon />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-3 border-t border-bone/10 pt-5 text-left">
          <LogoutButton
            scope="this_device"
            className="block font-display text-lg font-semibold tracking-wide uppercase hover:text-volt disabled:opacity-60"
          />
          <LogoutButton
            scope="all"
            className="block text-sm text-bone/70 underline-offset-4 hover:text-volt hover:underline disabled:opacity-60"
          />
        </div>
      </aside>

      {/* Celular: barra superior */}
      <header className="flex items-center justify-between gap-4 border-b border-bone/10 px-5 py-4 lg:hidden">
        <Link href="/panel/clientes" className="block">
          <Logo variant="horizontal" className="w-48" />
        </Link>
        <LogoutButton
          scope="all"
          className="shrink-0 text-right text-xs text-bone/70 underline-offset-4 hover:text-volt hover:underline disabled:opacity-60"
        />
      </header>

      {/* Celular: barra inferior fija */}
      <nav
        aria-label={`${PANEL_NAV.label} (móvil)`}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-bone/15 bg-ink-soft pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="grid grid-cols-4">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                className="flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-center font-display text-sm leading-tight font-semibold tracking-wide uppercase aria-[current=page]:text-volt"
              >
                <Icon />
                {label}
              </Link>
            </li>
          ))}
          <li>
            <LogoutButton
              scope="this_device"
              className="flex min-h-16 w-full flex-col items-center justify-center px-1 font-display text-sm leading-tight font-semibold tracking-wide uppercase disabled:opacity-60"
            />
          </li>
        </ul>
      </nav>
    </>
  );
}

function UsersIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-6"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function WaitlistIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-6"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function TransferIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-6"
    >
      <path d="M17 3l4 4-4 4M21 7H7M7 21l-4-4 4-4M3 17h14" />
    </svg>
  );
}
