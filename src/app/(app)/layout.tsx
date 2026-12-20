import { requireUser } from "@/lib/session";
import { can, ROLE_LABELS } from "@/lib/permissions";
import { NAV } from "@/components/nav";
import { Sidebar } from "@/components/sidebar";
import { raccourcisPour } from "@/lib/raccourcis";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const sections = NAV.map((s) => ({ ...s, items: s.items.filter((i) => can(user.role, i.permission)) })).filter((s) => s.items.length);
  return (
    <div className="min-h-screen">
      <Sidebar sections={sections} user={{ nom: user.nom, roleLabel: ROLE_LABELS[user.role] }} raccourcis={raccourcisPour(user.role).map(({ titre, href }) => ({ titre, href }))} />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-10">{children}</main>
      </div>
    </div>
  );
}
