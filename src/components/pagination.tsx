import Link from "next/link";

export function Pagination({ page, pages, params }: { page: number; pages: number; params: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const lien = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p));
    return `?${q.toString()}`;
  };
  return (
    <div className="flex items-center justify-between border-t border-ivoire-2 px-5 py-3 text-sm text-gris">
      <span>Page {page} sur {pages}</span>
      <div className="flex gap-2">
        {page > 1 && <Link className="btn-secondaire py-1.5" href={lien(page - 1)}>Précédente</Link>}
        {page < pages && <Link className="btn-secondaire py-1.5" href={lien(page + 1)}>Suivante</Link>}
      </div>
    </div>
  );
}
