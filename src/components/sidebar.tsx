"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard, Receipt, Users, Sparkles, Boxes, ArrowLeftRight, ShoppingBag, Truck, Settings, LogOut, Menu, X,
  Landmark, Wallet, Store, FlaskConical, Plug, Gauge, CalendarRange, ClipboardList, ScanLine, ShieldCheck, Hotel, Handshake, CalendarDays,
} from "lucide-react";
import type { NavItem } from "./nav";
import { logout } from "@/actions/auth";
import { RechercheGlobale, type Raccourci } from "./recherche-globale";

const ICONS = { LayoutDashboard, Receipt, Users, Sparkles, Boxes, ArrowLeftRight, ShoppingBag, Truck, Settings, Landmark, Wallet, Store, FlaskConical, Plug, Gauge, CalendarRange, ClipboardList, ScanLine, ShieldCheck, Hotel, Handshake, CalendarDays } as const;

type Props = {
  sections: { titre: string; items: NavItem[] }[];
  user: { nom: string; roleLabel: string };
  raccourcis: Raccourci[];
};

export function Sidebar({ sections, user, raccourcis }: Props) {
  const pathname = usePathname();
  const [ouvert, setOuvert] = useState(false);
  const actif = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const contenu = (principal: boolean) => (
    <div className="flex h-full flex-col">
      <div className="px-6 pb-8 pt-7">
        <Link href="/" className="block" onClick={() => setOuvert(false)}>
          <p className="font-display text-[22px] tracking-[0.32em] text-ivoire">GAMALION</p>
          <p className="mt-0.5 text-[9px] tracking-[0.55em] text-or-clair">PARIS · GESTION</p>
        </Link>
      </div>
      <RechercheGlobale raccourcis={raccourcis} clavier={principal} />
      <nav className="flex-1 space-y-6 overflow-y-auto px-3" aria-label="Navigation principale">
        {sections.map((s) => (
          <div key={s.titre}>
            <p className="px-3 pb-2 text-[10px] font-medium uppercase tracking-[0.2em] text-gris">{s.titre}</p>
            <ul className="space-y-0.5">
              {s.items.map((item) => {
                const Icon = ICONS[item.icon as keyof typeof ICONS];
                const on = actif(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOuvert(false)}
                      aria-current={on ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${
                        on ? "bg-white/10 text-ivoire" : "text-gris-clair hover:bg-white/5 hover:text-ivoire"
                      }`}
                    >
                      <Icon size={17} strokeWidth={1.6} className={on ? "text-or-clair" : ""} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-full bg-or/25 font-display text-lg text-or-clair">
            {user.nom.charAt(0)}
          </div>
          <Link href="/mon-compte" onClick={() => setOuvert(false)} className="min-w-0 flex-1 rounded-lg hover:bg-white/5" title="Mon compte : mot de passe, déconnexion des appareils">
            <p className="truncate text-sm text-ivoire">{user.nom}</p>
            <p className="truncate text-xs text-gris-clair">{user.roleLabel} · mon compte</p>
          </Link>
          <form action={logout}>
            <button type="submit" className="rounded-lg p-2.5 text-gris-clair hover:bg-white/10 hover:text-ivoire" title="Se déconnecter" aria-label="Se déconnecter">
              <LogOut size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between bg-encre px-4 py-3 lg:hidden">
        <p className="font-display text-lg tracking-[0.3em] text-ivoire">GAMALION</p>
        <button onClick={() => setOuvert(true)} className="rounded-lg p-2 text-ivoire" aria-label="Ouvrir le menu">
          <Menu size={20} />
        </button>
      </header>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-encre lg:block">{contenu(true)}</aside>
      {ouvert && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-encre/50" onClick={() => setOuvert(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-encre">
            <button onClick={() => setOuvert(false)} className="absolute right-3 top-6 rounded-lg p-2 text-ivoire" aria-label="Fermer le menu">
              <X size={20} />
            </button>
            {contenu(false)}
          </aside>
        </div>
      )}
    </>
  );
}
