import type { Permission } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: string; permission: Permission };

export const NAV: { titre: string; items: NavItem[] }[] = [
  {
    titre: "Pilotage",
    items: [
      { href: "/", label: "Tableau de bord", icon: "LayoutDashboard", permission: "dashboard" },
      { href: "/finance", label: "Finance", icon: "Landmark", permission: "finance" },
    ],
  },
  {
    titre: "Commerce",
    items: [
      { href: "/ventes", label: "Ventes", icon: "Receipt", permission: "ventes_voir" },
      { href: "/caisse", label: "Clôture de caisse", icon: "Wallet", permission: "caisse" },
      { href: "/depots", label: "Revendeurs et dépôts", icon: "Store", permission: "depots" },
      { href: "/clients", label: "Clients", icon: "Users", permission: "clients" },
      { href: "/catalogue", label: "Catalogue", icon: "Sparkles", permission: "catalogue_voir" },
    ],
  },
  {
    titre: "Logistique",
    items: [
      { href: "/stocks", label: "Stocks", icon: "Boxes", permission: "stocks_voir" },
      { href: "/transferts", label: "Transferts", icon: "ArrowLeftRight", permission: "transferts" },
      { href: "/production", label: "Production et lots", icon: "FlaskConical", permission: "production" },
      { href: "/achats", label: "Achats", icon: "ShoppingBag", permission: "achats" },
      { href: "/fournisseurs", label: "Fournisseurs", icon: "Truck", permission: "fournisseurs" },
    ],
  },
  {
    titre: "Maison",
    items: [
      { href: "/connexions", label: "Shopify et caisse", icon: "Plug", permission: "integrations" },
      { href: "/parametres", label: "Paramètres", icon: "Settings", permission: "parametres" },
    ],
  },
];
