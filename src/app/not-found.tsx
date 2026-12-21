import type { Metadata } from "next";
import Link from "next/link";

import { SiteChrome } from "@/components/layout/SiteChrome";
import { Container } from "@/components/shared/Container";
import { buttonPrimary, buttonSecondary } from "@/components/shared/styles";
import { SECTION_IDS } from "@/content/landing";
import { NOT_FOUND_PAGE } from "@/content/not-found";

export const metadata: Metadata = {
  title: NOT_FOUND_PAGE.metaTitle,
  robots: { index: false, follow: false },
};

/** Página 404 (Fase 8), con el marco de las páginas públicas. */
export default function NotFound() {
  return (
    <SiteChrome>
      <Container className="max-w-3xl py-16 sm:py-24">
        <div className="space-y-6">
          <p className="font-display text-sm font-bold tracking-widest text-volt uppercase">
            {NOT_FOUND_PAGE.eyebrow}
          </p>
          <h1 className="text-5xl sm:text-6xl">{NOT_FOUND_PAGE.title}</h1>
          <p className="text-lg text-bone/85">{NOT_FOUND_PAGE.lead}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/" className={buttonPrimary}>
              {NOT_FOUND_PAGE.home}
            </Link>
            <Link href={`/#${SECTION_IDS.programs}`} className={buttonSecondary}>
              {NOT_FOUND_PAGE.programs}
            </Link>
          </div>
        </div>
      </Container>
    </SiteChrome>
  );
}
