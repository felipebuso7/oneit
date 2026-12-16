"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { logout } from "@/app/(auth)/login/actions";
import { OneitNavIcon, navIconName } from "@/components/oneit-nav-icon";

import { activeNavigationHref } from "@/lib/navigation/active-link";
import { normalizeNavigationHref } from "@/lib/navigation/normalize-href";
import type { BuildInfo } from "@/lib/runtime/build-info";

type Group = { title: string; links: readonly (readonly [string, string])[] };

export function PortalSidebarLight({ navigation, buildInfo }: { navigation: readonly Group[]; buildInfo: BuildInfo }) {
  const pathname = usePathname();
  const navigationHrefs = useMemo(() => navigation.flatMap((group) => group.links.map(([, href]) => normalizeNavigationHref(href))), [navigation]);
  const activeHref = activeNavigationHref(pathname, navigationHrefs);
  const builtAtLabel = useMemo(() => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(buildInfo.builtAt)), [buildInfo.builtAt]);
  const [open, setOpen] = useState<Record<string, boolean>>({ Operação: true });
  return <aside aria-label="Navegação principal" data-oneit-sidebar className="oneit-portal-sidebar-light fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-slate-200 bg-white px-3 text-slate-800 shadow-sm">
    <Link href="/portal" aria-label="OneIT · início" className="oneit-sidebar-logo flex h-24 items-center justify-center border-b border-slate-200"><Image src="/oneit-logo-cropped.png" alt="OneIT" width={220} height={95} priority className="h-20 w-[220px] object-contain" /></Link>
    <nav className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pb-4">{navigation.map((group) => {
      const activeGroup = group.links.some(([, href]) => normalizeNavigationHref(href) === activeHref);
      const expanded = open[group.title] ?? activeGroup;
      return <section key={group.title} className="border-b border-slate-100 pb-2"><button type="button" aria-label={group.title} aria-expanded={expanded} onClick={() => setOpen((old) => ({ ...old, [group.title]: !expanded }))} className={`oneit-sidebar-group flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-colors duration-150 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${activeGroup ? "text-sky-950" : "text-slate-800"}`}><span className="flex items-center gap-2"><span aria-hidden className={`h-1.5 w-1.5 rounded-full ${activeGroup ? "bg-orange-500" : "bg-transparent"}`} />{group.title}</span><strong aria-hidden className="text-xs font-semibold md:hidden">{group.title === "Configurações" ? "Config." : group.title === "Financeiro" ? "Finan." : group.title}</strong><span aria-hidden className={`text-slate-500 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`}>›</span></button>{expanded && <div className="oneit-sidebar-links ml-2 space-y-0.5 border-l border-slate-200 pl-2">{group.links.map(([label, href]) => { const safeHref = normalizeNavigationHref(href); const active = safeHref === activeHref; return <Link key={safeHref} href={safeHref} title={label} aria-label={label} data-oneit-label={label} aria-current={active ? "page" : undefined} className={`flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600 ${active ? "bg-sky-100 font-semibold text-sky-950 shadow-[inset_3px_0_0_#075985]" : "text-slate-700 hover:bg-slate-100"}`}><OneitNavIcon name={navIconName(label)} className="h-[18px] w-[18px] shrink-0" /><span>{label}</span></Link>; })}</div>}</section>;
    })}</nav>
    <div className="border-t border-slate-200 md:px-3 pt-2 pb-1" aria-label="Versão da aplicação">
      <div className="flex min-h-7 items-center max-md:justify-center max-md:[&>span]:sr-only gap-1.5 whitespace-nowrap text-[10px] leading-4 text-slate-500" title={`ONEIT · v${buildInfo.version} · Build ${buildInfo.commit} · ${builtAtLabel}`}>
        <span className="font-semibold tracking-wide text-slate-600">ONEIT · v{buildInfo.version}</span><span aria-hidden>·</span>
        <button type="button" aria-label="Copiar identificador da versão" className="min-h-7 max-md:min-h-11 text-left hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600" title="Copiar identificador completo do commit" onClick={() => void navigator.clipboard?.writeText(buildInfo.commit)}>{buildInfo.commit.slice(0, 7)}</button>
        <span aria-hidden>·</span><span className={buildInfo.environment === "production" ? "text-emerald-700" : "text-amber-700"}>{buildInfo.environment === "production" ? "Produção" : buildInfo.environment === "preview" ? "Homologação" : "Desenvolvimento"}</span>
      </div>
      <span className="sr-only">Build realizado em {builtAtLabel}</span>
      <form action={logout} className="border-t border-slate-100 py-3"><button type="submit" title="Sair" aria-label="Sair" className="oneit-sidebar-logout flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"><OneitNavIcon name="logout" className="h-[18px] w-[18px]" /><span>Sair</span></button></form>
    </div>
  </aside>;
}
