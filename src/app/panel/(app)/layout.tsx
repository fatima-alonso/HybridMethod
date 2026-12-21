import { Suspense } from "react";

import { CurrentPanelNav, PanelNav } from "@/components/panel/PanelNav";

/**
 * Marco del panel con la sesión iniciada (mockup de DECISIONS B20): menú lateral en escritorio y
 * barra inferior en celular. No lee la sesión: cada página la exige por su cuenta.
 */
export default function PanelAppLayout({ children }: LayoutProps<"/panel">) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <Suspense fallback={<PanelNav activePath={null} />}>
        <CurrentPanelNav />
      </Suspense>
      <main id="main" className="px-5 pt-6 pb-28 sm:px-8 lg:px-10 lg:pt-10 lg:pb-16">
        {children}
      </main>
    </div>
  );
}
