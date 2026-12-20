import { can, type Permission, type Role } from "@/lib/permissions";

/** Actions fréquentes, filtrées selon le rôle : accueil et recherche globale. */
const RACCOURCIS: { titre: string; href: string; permission: Permission; icone: string }[] = [
  { titre: "Nouvelle vente", href: "/ventes/nouvelle", permission: "ventes_creer", icone: "Receipt" },
  { titre: "Nouveau devis hôtel", href: "/hotels/devis/nouveau", permission: "b2b", icone: "Hotel" },
  { titre: "Inventaire rapide", href: "/stocks/inventaire", permission: "stocks_ajuster", icone: "ScanLine" },
  { titre: "Réceptionner une livraison", href: "/achats", permission: "achats", icone: "Truck" },
  { titre: "Commander et fabriquer", href: "/approvisionnement", permission: "achats", icone: "ClipboardList" },
  { titre: "Lancer une fabrication", href: "/production", permission: "production", icone: "FlaskConical" },
  { titre: "Importer un relevé revendeur", href: "/connexions#revendeurs", permission: "integrations", icone: "Upload" },
  { titre: "Importer la caisse", href: "/connexions", permission: "integrations", icone: "Upload" },
  { titre: "Ajouter un partenaire", href: "/partenaires", permission: "developpement", icone: "Handshake" },
  { titre: "Clôturer la caisse", href: "/caisse", permission: "caisse", icone: "Wallet" },
  { titre: "Transférer du stock", href: "/transferts/nouveau", permission: "transferts", icone: "ArrowLeftRight" },
];

export const raccourcisPour = (role: Role) => RACCOURCIS.filter((r) => can(role, r.permission)).map(({ titre, href, icone }) => ({ titre, href, icone }));
