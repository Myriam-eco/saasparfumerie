CREATE TYPE "public"."composant_categorie" AS ENUM('jus', 'flacon', 'bouchon', 'etui', 'coffret', 'etiquette', 'autre');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('devis', 'bon_commande', 'confirmation', 'bon_livraison', 'facture', 'fiche_technique', 'certificat', 'autre');--> statement-breakpoint
CREATE TABLE "clotures" (
	"id" serial PRIMARY KEY NOT NULL,
	"lieu_id" integer NOT NULL,
	"jour" date NOT NULL,
	"nb_ventes" integer NOT NULL,
	"ca_ttc" integer NOT NULL,
	"par_paiement" jsonb NOT NULL,
	"fond_caisse" integer NOT NULL,
	"especes_comptees" integer NOT NULL,
	"ecart" integer NOT NULL,
	"remise_banque" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "composants" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"categorie" "composant_categorie" NOT NULL,
	"unite" varchar(10) DEFAULT 'pièce' NOT NULL,
	"fournisseur_id" integer,
	"cout_unitaire" integer DEFAULT 0 NOT NULL,
	"seuil_alerte" integer DEFAULT 0 NOT NULL,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "documents_fournisseurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"fournisseur_id" integer NOT NULL,
	"commande_id" integer,
	"type" "document_type" NOT NULL,
	"nom" text NOT NULL,
	"mime" text NOT NULL,
	"taille" integer NOT NULL,
	"contenu" "bytea" NOT NULL,
	"montant_ht" integer,
	"echeance" date,
	"payee" boolean DEFAULT false NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "echanges_fournisseurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"fournisseur_id" integer NOT NULL,
	"commande_id" integer,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"canal" text NOT NULL,
	"sens" text NOT NULL,
	"objet" text NOT NULL,
	"contenu" text,
	"statut" text DEFAULT 'envoye' NOT NULL,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "lots" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(30) NOT NULL,
	"variante_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"fournisseur_id" integer,
	"date_fabrication" date NOT NULL,
	"quantite" integer NOT NULL,
	"cout_unitaire" integer NOT NULL,
	"cout_facon" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lots_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "mouvements_composants" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"composant_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"quantite" integer NOT NULL,
	"type" text NOT NULL,
	"reference" text,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "recettes" (
	"variante_id" integer NOT NULL,
	"composant_id" integer NOT NULL,
	"quantite" integer NOT NULL,
	CONSTRAINT "recettes_variante_id_composant_id_pk" PRIMARY KEY("variante_id","composant_id")
);
--> statement-breakpoint
CREATE TABLE "reglages" (
	"cle" text PRIMARY KEY NOT NULL,
	"valeur" jsonb NOT NULL,
	"maj_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stocks_composants" (
	"composant_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"quantite" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "stocks_composants_composant_id_lieu_id_pk" PRIMARY KEY("composant_id","lieu_id")
);
--> statement-breakpoint
CREATE TABLE "synchronisations" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"source" text NOT NULL,
	"operation" text NOT NULL,
	"statut" text NOT NULL,
	"resume" text NOT NULL,
	"details" jsonb,
	"user_id" integer
);
--> statement-breakpoint
ALTER TABLE "commande_achat_lignes" ADD COLUMN "composant_id" integer;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "jeton_fournisseur" varchar(64);--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "envoyee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "confirmee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "date_confirmee" date;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "derniere_relance" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD COLUMN "nb_relances" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lieux" ADD COLUMN "client_id" integer;--> statement-breakpoint
ALTER TABLE "lieux" ADD COLUMN "shopify_location_id" text;--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "shopify_variant_id" text;--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "shopify_inventory_item_id" text;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "numero_facture" varchar(20);--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "echeance" date;--> statement-breakpoint
ALTER TABLE "clotures" ADD CONSTRAINT "clotures_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clotures" ADD CONSTRAINT "clotures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "composants" ADD CONSTRAINT "composants_fournisseur_id_fournisseurs_id_fk" FOREIGN KEY ("fournisseur_id") REFERENCES "public"."fournisseurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents_fournisseurs" ADD CONSTRAINT "documents_fournisseurs_fournisseur_id_fournisseurs_id_fk" FOREIGN KEY ("fournisseur_id") REFERENCES "public"."fournisseurs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents_fournisseurs" ADD CONSTRAINT "documents_fournisseurs_commande_id_commandes_achat_id_fk" FOREIGN KEY ("commande_id") REFERENCES "public"."commandes_achat"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents_fournisseurs" ADD CONSTRAINT "documents_fournisseurs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_fournisseurs" ADD CONSTRAINT "echanges_fournisseurs_fournisseur_id_fournisseurs_id_fk" FOREIGN KEY ("fournisseur_id") REFERENCES "public"."fournisseurs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_fournisseurs" ADD CONSTRAINT "echanges_fournisseurs_commande_id_commandes_achat_id_fk" FOREIGN KEY ("commande_id") REFERENCES "public"."commandes_achat"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "echanges_fournisseurs" ADD CONSTRAINT "echanges_fournisseurs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_fournisseur_id_fournisseurs_id_fk" FOREIGN KEY ("fournisseur_id") REFERENCES "public"."fournisseurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_composants" ADD CONSTRAINT "mouvements_composants_composant_id_composants_id_fk" FOREIGN KEY ("composant_id") REFERENCES "public"."composants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_composants" ADD CONSTRAINT "mouvements_composants_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements_composants" ADD CONSTRAINT "mouvements_composants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recettes" ADD CONSTRAINT "recettes_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recettes" ADD CONSTRAINT "recettes_composant_id_composants_id_fk" FOREIGN KEY ("composant_id") REFERENCES "public"."composants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocks_composants" ADD CONSTRAINT "stocks_composants_composant_id_composants_id_fk" FOREIGN KEY ("composant_id") REFERENCES "public"."composants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocks_composants" ADD CONSTRAINT "stocks_composants_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "synchronisations" ADD CONSTRAINT "synchronisations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "clotures_lieu_jour_idx" ON "clotures" USING btree ("lieu_id","jour");--> statement-breakpoint
CREATE INDEX "documents_fournisseur_idx" ON "documents_fournisseurs" USING btree ("fournisseur_id");--> statement-breakpoint
CREATE INDEX "echanges_fournisseur_idx" ON "echanges_fournisseurs" USING btree ("fournisseur_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ventes_ref_externe_idx" ON "ventes" USING btree ("ref_externe");--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD CONSTRAINT "commandes_achat_jeton_fournisseur_unique" UNIQUE("jeton_fournisseur");--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_numero_facture_unique" UNIQUE("numero_facture");