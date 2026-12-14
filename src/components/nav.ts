import type { Permission } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: string; permission: Permission };

export const NAV: { titre: string; items: NavItem[] }[] = [
  {
    titre: "Pilotage",
    items: [{ href: "/", label: "Tableau de bord", icon: "LayoutDashboard", permission: "dashboard" }],
  },
  {
    titre: "Commerce",
    items: [
      { href: "/ventes", label: "Ventes", icon: "Receipt", permission: "ventes_voir" },
      { href: "/clients", label: "Clients", icon: "Users", permission: "clients" },
      { href: "/catalogue", label: "Catalogue", icon: "Sparkles", permission: "catalogue_voir" },
    ],
  },
  {
    titre: "Logistique",
    items: [
      { href: "/stocks", label: "Stocks", icon: "Boxes", permission: "stocks_voir" },
      { href: "/transferts", label: "Transferts", icon: "ArrowLeftRight", permission: "transferts" },
      { href: "/achats", label: "Achats", icon: "ShoppingBag", permission: "achats" },
      { href: "/fournisseurs", label: "Fournisseurs", icon: "Truck", permission: "fournisseurs" },
    ],
  },
  {
    titre: "Maison",
    items: [{ href: "/parametres", label: "Paramètres", icon: "Settings", permission: "parametres" }],
  },
];
