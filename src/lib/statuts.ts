export const STATUT_COMMANDE = {
  brouillon: { label: "Brouillon", ton: "neutre" },
  envoyee: { label: "Envoyée", ton: "or" },
  partielle: { label: "Reçue en partie", ton: "ambre" },
  recue: { label: "Reçue", ton: "vert" },
  annulee: { label: "Annulée", ton: "rouge" },
} as const;
