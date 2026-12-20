import {
  pgTable, pgEnum, serial, integer, text, varchar, boolean, timestamp, primaryKey, index, uniqueIndex, jsonb, date, customType,
} from "drizzle-orm/pg-core";

// ---------- Énumérations ----------
export const roleEnum = pgEnum("role", ["dirigeant", "responsable", "conseiller", "logistique", "comptable"]);
export const lieuTypeEnum = pgEnum("lieu_type", ["boutique", "atelier", "reserve", "eshop", "depot_revendeur", "salon"]);
export const produitTypeEnum = pgEnum("produit_type", ["parfum", "coffret", "maison", "voiture", "accessoire"]);
export const canalEnum = pgEnum("canal", ["boutique", "eshop", "revendeur", "salon", "hotel"]);
export const venteStatutEnum = pgEnum("vente_statut", ["payee", "a_payer", "annulee"]);
export const mouvementTypeEnum = pgEnum("mouvement_type", [
  "vente", "retour", "achat", "transfert_sortie", "transfert_entree", "ajustement", "echantillon", "production", "inventaire",
]);
export const commandeStatutEnum = pgEnum("commande_statut", ["brouillon", "envoyee", "partielle", "recue", "annulee"]);
export const provenanceEnum = pgEnum("provenance", ["fabrication", "negoce", "depot_recu"]);
export const typeClientEnum = pgEnum("type_client", ["particulier", "revendeur", "hotel", "entreprise"]);
export const pipelineEnum = pgEnum("pipeline_statut", ["prospect", "contacte", "qualifie", "negociation", "signe", "actif", "perdu"]);
export const transfertStatutEnum = pgEnum("transfert_statut", ["en_cours", "recu", "annule"]);

// ---------- Organisation ----------
export const societes = pgTable("societes", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  siren: varchar("siren", { length: 14 }),
  adresse: text("adresse"),
  /** Numéro de TVA intracommunautaire (mention obligatoire des factures entre professionnels) */
  numeroTva: varchar("numero_tva", { length: 20 }),
  /** Préfixe de la numérotation des factures et avoirs : une séquence continue par société */
  prefixeFacture: varchar("prefixe_facture", { length: 6 }),
});

export const lieux = pgTable("lieux", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  type: lieuTypeEnum("type").notNull(),
  societeId: integer("societe_id").references(() => societes.id),
  adresse: text("adresse"),
  ville: text("ville"),
  actif: boolean("actif").notNull().default(true),
  /** Zone commerciale (Île-de-France, France, Europe, Afrique de l'Ouest, Golfe…) */
  zone: text("zone"),
  pays: text("pays").default("France"),
  /** Revendeur chez qui le stock est en dépôt (lieux de type depot_revendeur) */
  clientId: integer("client_id"),
  /** Emplacement Shopify correspondant (boutique en Shopify POS, ou entrepôt de l'e-shop) */
  shopifyLocationId: text("shopify_location_id"),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: roleEnum("role").notNull(),
  actif: boolean("actif").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** Incrémentée à chaque changement de mot de passe ou « déconnecter partout » : invalide les anciennes sessions */
  versionSession: integer("version_session").notNull().default(0),
  /** Mot de passe provisoire : la personne doit le changer à la prochaine connexion */
  doitChangerMdp: boolean("doit_changer_mdp").notNull().default(false),
  derniereConnexion: timestamp("derniere_connexion", { withTimezone: true }),
});

export const userLieux = pgTable("user_lieux", {
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.userId, t.lieuId] })]);

// ---------- Catalogue ----------
export const gammes = pgTable("gammes", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  description: text("description"),
  ordre: integer("ordre").notNull().default(0),
});

export const produits = pgTable("produits", {
  id: serial("id").primaryKey(),
  gammeId: integer("gamme_id").references(() => gammes.id),
  nom: text("nom").notNull(),
  type: produitTypeEnum("type").notNull(),
  nez: text("nez"),
  notesTete: text("notes_tete"),
  notesCoeur: text("notes_coeur"),
  notesFond: text("notes_fond"),
  description: text("description"),
  actif: boolean("actif").notNull().default(true),
});

// Prix et coûts en centimes d'euro.
export const variantes = pgTable("variantes", {
  id: serial("id").primaryKey(),
  produitId: integer("produit_id").notNull().references(() => produits.id, { onDelete: "cascade" }),
  format: text("format").notNull(),
  contenanceMl: integer("contenance_ml"),
  sku: varchar("sku", { length: 40 }).notNull().unique(),
  ean: varchar("ean", { length: 14 }),
  prixTtc: integer("prix_ttc").notNull(),
  prixRevendeurHt: integer("prix_revendeur_ht"),
  coutRevient: integer("cout_revient").notNull().default(0),
  seuilAlerte: integer("seuil_alerte").notNull().default(3),
  actif: boolean("actif").notNull().default(true),
  shopifyVariantId: text("shopify_variant_id"),
  shopifyInventoryItemId: text("shopify_inventory_item_id"),
  /** fabrication = stock propre (fabriqué par la Maison) ; negoce = produit acheté fini et revendu ; depot_recu = produit d'un tiers confié en dépôt */
  provenance: provenanceEnum("provenance").notNull().default("fabrication"),
  /** Fait partie des 10 références du pilote de fiabilisation des données */
  pilote: boolean("pilote").notNull().default(false),
  /** Couverture de stock visée, en jours de ventes (sert au calcul du besoin de réapprovisionnement) */
  couvertureCibleJours: integer("couverture_cible_jours").notNull().default(60),
  /** Fournisseur habituel d'un produit acheté fini (négoce) : sert à préparer les bons de commande */
  fournisseurId: integer("fournisseur_id"),
});

// Composition d'un coffret ou d'un kit.
export const nomenclatures = pgTable("nomenclatures", {
  kitVarianteId: integer("kit_variante_id").notNull().references(() => variantes.id, { onDelete: "cascade" }),
  composantVarianteId: integer("composant_variante_id").notNull().references(() => variantes.id),
  quantite: integer("quantite").notNull().default(1),
}, (t) => [primaryKey({ columns: [t.kitVarianteId, t.composantVarianteId] })]);

// ---------- Stocks ----------
export const stocks = pgTable("stocks", {
  varianteId: integer("variante_id").notNull().references(() => variantes.id, { onDelete: "cascade" }),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id, { onDelete: "cascade" }),
  quantite: integer("quantite").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.varianteId, t.lieuId] })]);

export const mouvements = pgTable("mouvements", {
  id: serial("id").primaryKey(),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  quantite: integer("quantite").notNull(),
  type: mouvementTypeEnum("type").notNull(),
  reference: text("reference"),
  motif: text("motif"),
  userId: integer("user_id").references(() => users.id),
}, (t) => [
  index("mouvements_date_idx").on(t.date), index("mouvements_variante_idx").on(t.varianteId),
  index("mouvements_lieu_variante_idx").on(t.lieuId, t.varianteId), index("mouvements_reference_idx").on(t.reference),
]);

export const transferts = pgTable("transferts", {
  id: serial("id").primaryKey(),
  numero: varchar("numero", { length: 20 }).notNull().unique(),
  sourceLieuId: integer("source_lieu_id").notNull().references(() => lieux.id),
  destLieuId: integer("dest_lieu_id").notNull().references(() => lieux.id),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  recuLe: timestamp("recu_le", { withTimezone: true }),
  statut: transfertStatutEnum("statut").notNull().default("en_cours"),
  userId: integer("user_id").references(() => users.id),
  notes: text("notes"),
});

export const transfertLignes = pgTable("transfert_lignes", {
  id: serial("id").primaryKey(),
  transfertId: integer("transfert_id").notNull().references(() => transferts.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  quantite: integer("quantite").notNull(),
}, (t) => [index("transfert_lignes_transfert_idx").on(t.transfertId)]);

// ---------- Clients et ventes ----------
export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  email: text("email"),
  telephone: text("telephone"),
  ville: text("ville"),
  estRevendeur: boolean("est_revendeur").notNull().default(false),
  consentementMarketing: boolean("consentement_marketing").notNull().default(false),
  /** Date du recueil (ou du retrait) du consentement, preuve RGPD */
  consentementLe: timestamp("consentement_le", { withTimezone: true }),
  /** Données personnelles effacées (droit à l'effacement ou durée de conservation dépassée) ; les ventes restent pour la comptabilité */
  anonymiseLe: timestamp("anonymise_le", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // ---------- Développement B2B (hôtels, revendeurs, partenaires) ----------
  type: typeClientEnum("type").notNull().default("particulier"),
  pays: text("pays"),
  adresse: text("adresse"),
  contact: text("contact"),
  pipelineStatut: pipelineEnum("pipeline_statut"),
  dateSignature: date("date_signature"),
  /** Origine du contact : salon, site, boutique, recommandation, prospection… */
  origine: text("origine"),
  evenementId: integer("evenement_id"),
  notesB2b: text("notes_b2b"),
});

export const ventes = pgTable("ventes", {
  id: serial("id").primaryKey(),
  numero: varchar("numero", { length: 20 }).notNull().unique(),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  canal: canalEnum("canal").notNull(),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  clientId: integer("client_id").references(() => clients.id),
  userId: integer("user_id").references(() => users.id),
  totalTtc: integer("total_ttc").notNull(),
  totalHt: integer("total_ht").notNull(),
  coutTotal: integer("cout_total").notNull().default(0),
  statut: venteStatutEnum("statut").notNull().default("payee"),
  moyenPaiement: text("moyen_paiement"),
  source: text("source").notNull().default("manuel"),
  refExterne: text("ref_externe"),
  numeroFacture: varchar("numero_facture", { length: 20 }).unique(),
  echeance: date("echeance"),
  notes: text("notes"),
  /** Relances automatiques des factures échues */
  nbRelances: integer("nb_relances").notNull().default(0),
  derniereRelance: timestamp("derniere_relance", { withTimezone: true }),
  /** Annulation : date, motif et, pour une vente facturée, numéro de l'avoir émis (une facture ne se supprime pas) */
  annuleeLe: timestamp("annulee_le", { withTimezone: true }),
  motifAnnulation: text("motif_annulation"),
  numeroAvoir: varchar("numero_avoir", { length: 20 }).unique(),
}, (t) => [
  index("ventes_date_idx").on(t.date), uniqueIndex("ventes_ref_externe_idx").on(t.refExterne),
  index("ventes_lieu_date_idx").on(t.lieuId, t.date), index("ventes_client_idx").on(t.clientId),
]);

export const venteLignes = pgTable("vente_lignes", {
  id: serial("id").primaryKey(),
  venteId: integer("vente_id").notNull().references(() => ventes.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  quantite: integer("quantite").notNull(),
  prixUnitaireTtc: integer("prix_unitaire_ttc").notNull(),
  remisePct: integer("remise_pct").notNull().default(0),
  coutUnitaire: integer("cout_unitaire").notNull().default(0),
}, (t) => [index("vente_lignes_vente_idx").on(t.venteId), index("vente_lignes_variante_idx").on(t.varianteId)]);

// ---------- Fournisseurs et achats ----------
export const fournisseurs = pgTable("fournisseurs", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  categorie: text("categorie").notNull(),
  contact: text("contact"),
  email: text("email"),
  telephone: text("telephone"),
  ville: text("ville"),
  delaiJours: integer("delai_jours"),
  conditionsPaiement: text("conditions_paiement"),
  notes: text("notes"),
  actif: boolean("actif").notNull().default(true),
});

export const commandesAchat = pgTable("commandes_achat", {
  id: serial("id").primaryKey(),
  numero: varchar("numero", { length: 20 }).notNull().unique(),
  fournisseurId: integer("fournisseur_id").notNull().references(() => fournisseurs.id),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  datePrevue: date("date_prevue"),
  statut: commandeStatutEnum("statut").notNull().default("brouillon"),
  totalHt: integer("total_ht").notNull().default(0),
  notes: text("notes"),
  userId: integer("user_id").references(() => users.id),
  /** Lien de confirmation envoyé au fournisseur (page publique sans compte) */
  jetonFournisseur: varchar("jeton_fournisseur", { length: 64 }).unique(),
  envoyeeLe: timestamp("envoyee_le", { withTimezone: true }),
  confirmeeLe: timestamp("confirmee_le", { withTimezone: true }),
  dateConfirmee: date("date_confirmee"),
  derniereRelance: timestamp("derniere_relance", { withTimezone: true }),
  nbRelances: integer("nb_relances").notNull().default(0),
});

export const commandeAchatLignes = pgTable("commande_achat_lignes", {
  id: serial("id").primaryKey(),
  commandeId: integer("commande_id").notNull().references(() => commandesAchat.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").references(() => variantes.id),
  composantId: integer("composant_id"),
  designation: text("designation").notNull(),
  quantite: integer("quantite").notNull(),
  quantiteRecue: integer("quantite_recue").notNull().default(0),
  prixUnitaireHt: integer("prix_unitaire_ht").notNull(),
}, (t) => [index("commande_achat_lignes_commande_idx").on(t.commandeId)]);

// ---------- Journal des actions sensibles ----------
export const journal = pgTable("journal", {
  id: serial("id").primaryKey(),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  userId: integer("user_id").references(() => users.id),
  action: text("action").notNull(),
  details: jsonb("details"),
  /** Adresse IP d'origine (connexions et actions sensibles) */
  ip: text("ip"),
}, (t) => [index("journal_date_idx").on(t.date), index("journal_action_date_idx").on(t.action, t.date)]);

// ---------- Lot 2 : réglages, synchronisations, clôtures de caisse ----------
export const reglages = pgTable("reglages", {
  cle: text("cle").primaryKey(),
  valeur: jsonb("valeur").notNull(),
  majLe: timestamp("maj_le", { withTimezone: true }).notNull().defaultNow(),
});

export const synchronisations = pgTable("synchronisations", {
  id: serial("id").primaryKey(),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  source: text("source").notNull(),
  operation: text("operation").notNull(),
  statut: text("statut").notNull(),
  resume: text("resume").notNull(),
  details: jsonb("details"),
  userId: integer("user_id").references(() => users.id),
});

export const clotures = pgTable("clotures", {
  id: serial("id").primaryKey(),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  jour: date("jour").notNull(),
  nbVentes: integer("nb_ventes").notNull(),
  caTtc: integer("ca_ttc").notNull(),
  parPaiement: jsonb("par_paiement").notNull(),
  fondCaisse: integer("fond_caisse").notNull(),
  especesComptees: integer("especes_comptees").notNull(),
  ecart: integer("ecart").notNull(),
  remiseBanque: integer("remise_banque").notNull().default(0),
  notes: text("notes"),
  userId: integer("user_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("clotures_lieu_jour_idx").on(t.lieuId, t.jour)]);

// ---------- Lot 3 : production et lots ----------
export const lots = pgTable("lots", {
  id: serial("id").primaryKey(),
  numero: varchar("numero", { length: 30 }).notNull().unique(),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  fournisseurId: integer("fournisseur_id").references(() => fournisseurs.id),
  dateFabrication: date("date_fabrication").notNull(),
  quantite: integer("quantite").notNull(),
  coutUnitaire: integer("cout_unitaire").notNull(),
  /** Coût de façon facturé par le sous-traitant, par unité (centimes) */
  coutFacon: integer("cout_facon").notNull().default(0),
  notes: text("notes"),
  userId: integer("user_id").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------- Fabrication : composants, recettes ----------
export const composantCategorieEnum = pgEnum("composant_categorie", ["jus", "flacon", "bouchon", "etui", "coffret", "etiquette", "autre"]);

/** Matières et composants achetés aux fournisseurs (jus, flacons, bouchons, étuis…). Quantités en unité de base (ml, g ou pièce). */
export const composants = pgTable("composants", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  categorie: composantCategorieEnum("categorie").notNull(),
  unite: varchar("unite", { length: 10 }).notNull().default("pièce"),
  fournisseurId: integer("fournisseur_id").references(() => fournisseurs.id),
  /** Coût d'une unité de base, en centièmes de centime (1 € = 10 000) pour les petites unités comme le ml */
  coutUnitaire: integer("cout_unitaire").notNull().default(0),
  seuilAlerte: integer("seuil_alerte").notNull().default(0),
  actif: boolean("actif").notNull().default(true),
});

export const stocksComposants = pgTable("stocks_composants", {
  composantId: integer("composant_id").notNull().references(() => composants.id, { onDelete: "cascade" }),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id, { onDelete: "cascade" }),
  quantite: integer("quantite").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.composantId, t.lieuId] })]);

export const mouvementsComposants = pgTable("mouvements_composants", {
  id: serial("id").primaryKey(),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  composantId: integer("composant_id").notNull().references(() => composants.id),
  lieuId: integer("lieu_id").notNull().references(() => lieux.id),
  quantite: integer("quantite").notNull(),
  type: text("type").notNull(),
  reference: text("reference"),
  userId: integer("user_id").references(() => users.id),
});

/** Recette d'un produit fini : composants consommés pour fabriquer une unité. */
export const recettes = pgTable("recettes", {
  varianteId: integer("variante_id").notNull().references(() => variantes.id, { onDelete: "cascade" }),
  composantId: integer("composant_id").notNull().references(() => composants.id),
  quantite: integer("quantite").notNull(),
}, (t) => [primaryKey({ columns: [t.varianteId, t.composantId] })]);

// ---------- Fournisseurs sans papier : documents et échanges ----------
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

export const documentTypeEnum = pgEnum("document_type", ["devis", "bon_commande", "confirmation", "bon_livraison", "facture", "fiche_technique", "certificat", "autre"]);

/** Documents d'un fournisseur (devis, factures, BL, fiches IFRA…), stockés en base. */
export const documentsFournisseurs = pgTable("documents_fournisseurs", {
  id: serial("id").primaryKey(),
  fournisseurId: integer("fournisseur_id").notNull().references(() => fournisseurs.id, { onDelete: "cascade" }),
  commandeId: integer("commande_id").references(() => commandesAchat.id, { onDelete: "set null" }),
  type: documentTypeEnum("type").notNull(),
  nom: text("nom").notNull(),
  mime: text("mime").notNull(),
  taille: integer("taille").notNull(),
  contenu: bytea("contenu").notNull(),
  montantHt: integer("montant_ht"),
  echeance: date("echeance"),
  payee: boolean("payee").notNull().default(false),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  userId: integer("user_id").references(() => users.id),
}, (t) => [index("documents_fournisseur_idx").on(t.fournisseurId)]);

/** Historique des échanges : e-mails envoyés, réponses du fournisseur via son lien, appels et notes. */
export const echangesFournisseurs = pgTable("echanges_fournisseurs", {
  id: serial("id").primaryKey(),
  fournisseurId: integer("fournisseur_id").notNull().references(() => fournisseurs.id, { onDelete: "cascade" }),
  commandeId: integer("commande_id").references(() => commandesAchat.id, { onDelete: "set null" }),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  /** email, portail (réponse via le lien), appel, note */
  canal: text("canal").notNull(),
  sens: text("sens").notNull(),
  objet: text("objet").notNull(),
  contenu: text("contenu"),
  /** envoye, echec, simule (messagerie non configurée), recu */
  statut: text("statut").notNull().default("envoye"),
  userId: integer("user_id").references(() => users.id),
}, (t) => [index("echanges_fournisseur_idx").on(t.fournisseurId)]);

// ---------- Hôtels et B2B : devis, réassorts ----------
export const devisStatutEnum = pgEnum("devis_statut", ["brouillon", "envoye", "accepte", "refuse", "expire"]);

export const devis = pgTable("devis", {
  id: serial("id").primaryKey(),
  numero: varchar("numero", { length: 20 }).notNull().unique(),
  clientId: integer("client_id").notNull().references(() => clients.id),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  validiteJours: integer("validite_jours").notNull().default(30),
  statut: devisStatutEnum("statut").notNull().default("brouillon"),
  totalHt: integer("total_ht").notNull().default(0),
  objet: text("objet"),
  notes: text("notes"),
  /** Vente (commande) créée à l'acceptation */
  venteId: integer("vente_id").references(() => ventes.id),
  userId: integer("user_id").references(() => users.id),
});

export const devisLignes = pgTable("devis_lignes", {
  id: serial("id").primaryKey(),
  devisId: integer("devis_id").notNull().references(() => devis.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").references(() => variantes.id),
  designation: text("designation").notNull(),
  quantite: integer("quantite").notNull(),
  prixUnitaireHt: integer("prix_unitaire_ht").notNull(),
}, (t) => [index("devis_lignes_devis_idx").on(t.devisId)]);

/** Contrat de réassort récurrent (recharges de diffuseurs d'un hôtel, réassort revendeur). */
export const reassorts = pgTable("reassorts", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  quantite: integer("quantite").notNull(),
  prixUnitaireHt: integer("prix_unitaire_ht").notNull(),
  frequenceJours: integer("frequence_jours").notNull().default(30),
  prochaineDate: date("prochaine_date").notNull(),
  actif: boolean("actif").notNull().default(true),
  /** Commande générée et facturée automatiquement à la date prévue (tâche quotidienne) */
  automatique: boolean("automatique").notNull().default(false),
});

/** Ventes déclarées par un revendeur sans connexion directe (sell-out), importées par fichier. */
export const selloutRevendeurs = pgTable("sellout_revendeurs", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  varianteId: integer("variante_id").notNull().references(() => variantes.id),
  periodeDebut: date("periode_debut").notNull(),
  periodeFin: date("periode_fin").notNull(),
  quantiteVendue: integer("quantite_vendue").notNull(),
  stockRestant: integer("stock_restant"),
  importeLe: timestamp("importe_le", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("sellout_unique_idx").on(t.clientId, t.varianteId, t.periodeDebut, t.periodeFin)]);

// ---------- Développement : salons, événements, suivi des partenaires ----------
export const evenementStatutEnum = pgEnum("evenement_statut", ["envisage", "confirme", "termine", "annule"]);

export const evenements = pgTable("evenements", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  /** salon, format propriétaire, pop-up, B2B */
  type: text("type").notNull(),
  ville: text("ville"),
  pays: text("pays"),
  dateDebut: date("date_debut").notNull(),
  dateFin: date("date_fin"),
  statut: evenementStatutEnum("statut").notNull().default("envisage"),
  budget: integer("budget").notNull().default(0),
  coutReel: integer("cout_reel"),
  objectifContacts: integer("objectif_contacts"),
  notes: text("notes"),
});

/** Journal commercial : rendez-vous, appels, envois d'échantillons, relances auprès d'un partenaire. */
export const activitesPartenaires = pgTable("activites_partenaires", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id").notNull().references(() => clients.id, { onDelete: "cascade" }),
  date: timestamp("date", { withTimezone: true }).notNull().defaultNow(),
  type: text("type").notNull(),
  note: text("note").notNull(),
  prochaineAction: text("prochaine_action"),
  dateProchaineAction: date("date_prochaine_action"),
  userId: integer("user_id").references(() => users.id),
});
