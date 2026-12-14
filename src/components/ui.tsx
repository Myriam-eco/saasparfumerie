import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ surtitre, titre, description, actions }: { surtitre?: ReactNode; titre: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {surtitre && <div className="surtitre">{surtitre}</div>}
        <h1 className="mt-1 text-4xl leading-tight sm:text-[2.6rem]">{titre}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-gris">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Carte({ titre, action, children, className = "", padding = true }: { titre?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; padding?: boolean }) {
  return (
    <section className={`carte ${className}`}>
      {(titre || action) && (
        <div className="flex items-center justify-between gap-4 border-b border-ivoire-2 px-5 py-4">
          {titre && <h2 className="font-display text-xl">{titre}</h2>}
          {action}
        </div>
      )}
      <div className={padding ? "p-5" : ""}>{children}</div>
    </section>
  );
}

type Ton = "neutre" | "or" | "vert" | "rouge" | "ambre";
const TONS: Record<Ton, string> = {
  neutre: "bg-ivoire-2 text-encre-2",
  or: "bg-or-pale text-or",
  vert: "bg-vert-pale text-vert",
  rouge: "bg-rouge-pale text-rouge",
  ambre: "bg-ambre-pale text-ambre",
};
export function Pastille({ ton = "neutre", children }: { ton?: Ton; children: ReactNode }) {
  return <span className={`pastille ${TONS[ton]}`}>{children}</span>;
}

export function Vide({ titre, texte, action }: { titre: string; texte?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <p className="font-display text-2xl">{titre}</p>
      {texte && <p className="mt-2 max-w-sm text-sm text-gris">{texte}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Onglets({ items, actif }: { items: { href: string; label: string }[]; actif: string }) {
  return (
    <div className="mb-6 flex gap-1 overflow-x-auto rounded-full border border-sable bg-white p-1 text-sm sm:inline-flex">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={`whitespace-nowrap rounded-full px-4 py-1.5 transition-colors ${actif === i.href ? "bg-encre text-ivoire" : "text-gris hover:text-encre"}`}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function Message({ ton = "vert", children }: { ton?: "vert" | "rouge" | "ambre"; children: ReactNode }) {
  const c = ton === "vert" ? "bg-vert-pale text-vert" : ton === "rouge" ? "bg-rouge-pale text-rouge" : "bg-ambre-pale text-ambre";
  return <p role="status" className={`mb-6 rounded-xl px-4 py-3 text-sm ${c}`}>{children}</p>;
}
