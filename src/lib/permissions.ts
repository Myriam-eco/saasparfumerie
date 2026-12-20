export type Role = "dirigeant" | "responsable" | "conseiller" | "logistique" | "comptable";

export const ROLE_LABELS: Record<Role, string> = {
  dirigeant: "Dirigeant",
  responsable: "Responsable de boutique",
  conseiller: "Conseiller de vente",
  logistique: "Logistique et achats",
  comptable: "Comptable",
};

export type Permission =
  | "dashboard"
  | "voir_marges"
  | "ventes_voir"
  | "ventes_creer"
  | "ventes_annuler"
  | "catalogue_voir"
  | "catalogue_modifier"
  | "stocks_voir"
  | "stocks_ajuster"
  | "transferts"
  | "fournisseurs"
  | "achats"
  | "clients"
  | "parametres"
  | "integrations"
  | "caisse"
  | "production"
  | "depots"
  | "finance"
  | "pilotage"
  | "b2b"
  | "developpement";

const MATRICE: Record<Role, Permission[]> = {
  dirigeant: [
    "dashboard", "voir_marges", "ventes_voir", "ventes_creer", "ventes_annuler", "catalogue_voir", "catalogue_modifier",
    "stocks_voir", "stocks_ajuster", "transferts", "fournisseurs", "achats", "clients", "parametres",
    "integrations", "caisse", "production", "depots", "finance", "pilotage", "b2b", "developpement",
  ],
  responsable: [
    "dashboard", "ventes_voir", "ventes_creer", "ventes_annuler", "catalogue_voir", "stocks_voir", "stocks_ajuster",
    "transferts", "clients", "caisse", "b2b", "developpement",
  ],
  conseiller: ["ventes_voir", "ventes_creer", "catalogue_voir", "stocks_voir", "clients"],
  logistique: ["catalogue_voir", "stocks_voir", "stocks_ajuster", "transferts", "fournisseurs", "achats", "production", "depots", "pilotage"],
  comptable: ["dashboard", "voir_marges", "ventes_voir", "fournisseurs", "achats", "finance", "pilotage"],
};

export function can(role: Role, permission: Permission): boolean {
  return MATRICE[role].includes(permission);
}

/** Le rôle voit-il tous les lieux, ou seulement ceux qui lui sont rattachés ? */
export function voitTousLesLieux(role: Role): boolean {
  return role === "dirigeant" || role === "comptable" || role === "logistique";
}

/** L'utilisateur peut-il agir sur ce lieu (vendre, compter, envoyer, réceptionner) ? */
export function accesLieu(user: { role: Role; lieuIds: number[] }, lieuId: number): boolean {
  return voitTousLesLieux(user.role) || user.lieuIds.includes(lieuId);
}
