CREATE TYPE "public"."canal" AS ENUM('boutique', 'eshop', 'revendeur', 'salon');--> statement-breakpoint
CREATE TYPE "public"."commande_statut" AS ENUM('brouillon', 'envoyee', 'partielle', 'recue', 'annulee');--> statement-breakpoint
CREATE TYPE "public"."lieu_type" AS ENUM('boutique', 'atelier', 'reserve', 'eshop', 'depot_revendeur', 'salon');--> statement-breakpoint
CREATE TYPE "public"."mouvement_type" AS ENUM('vente', 'retour', 'achat', 'transfert_sortie', 'transfert_entree', 'ajustement', 'echantillon', 'production', 'inventaire');--> statement-breakpoint
CREATE TYPE "public"."produit_type" AS ENUM('parfum', 'coffret', 'maison', 'voiture', 'accessoire');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('dirigeant', 'responsable', 'conseiller', 'logistique', 'comptable');--> statement-breakpoint
CREATE TYPE "public"."transfert_statut" AS ENUM('en_cours', 'recu', 'annule');--> statement-breakpoint
CREATE TYPE "public"."vente_statut" AS ENUM('payee', 'a_payer', 'annulee');--> statement-breakpoint
CREATE TABLE "clients" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"email" text,
	"telephone" text,
	"ville" text,
	"est_revendeur" boolean DEFAULT false NOT NULL,
	"consentement_marketing" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commande_achat_lignes" (
	"id" serial PRIMARY KEY NOT NULL,
	"commande_id" integer NOT NULL,
	"variante_id" integer,
	"designation" text NOT NULL,
	"quantite" integer NOT NULL,
	"quantite_recue" integer DEFAULT 0 NOT NULL,
	"prix_unitaire_ht" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commandes_achat" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(20) NOT NULL,
	"fournisseur_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"date_prevue" date,
	"statut" "commande_statut" DEFAULT 'brouillon' NOT NULL,
	"total_ht" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"user_id" integer,
	CONSTRAINT "commandes_achat_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "fournisseurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"categorie" text NOT NULL,
	"contact" text,
	"email" text,
	"telephone" text,
	"ville" text,
	"delai_jours" integer,
	"conditions_paiement" text,
	"notes" text,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gammes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"description" text,
	"ordre" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "journal" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" integer,
	"action" text NOT NULL,
	"details" jsonb
);
--> statement-breakpoint
CREATE TABLE "lieux" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"type" "lieu_type" NOT NULL,
	"societe_id" integer,
	"adresse" text,
	"ville" text,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mouvements" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"variante_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"quantite" integer NOT NULL,
	"type" "mouvement_type" NOT NULL,
	"reference" text,
	"motif" text,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "nomenclatures" (
	"kit_variante_id" integer NOT NULL,
	"composant_variante_id" integer NOT NULL,
	"quantite" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "nomenclatures_kit_variante_id_composant_variante_id_pk" PRIMARY KEY("kit_variante_id","composant_variante_id")
);
--> statement-breakpoint
CREATE TABLE "produits" (
	"id" serial PRIMARY KEY NOT NULL,
	"gamme_id" integer,
	"nom" text NOT NULL,
	"type" "produit_type" NOT NULL,
	"nez" text,
	"notes_tete" text,
	"notes_coeur" text,
	"notes_fond" text,
	"description" text,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "societes" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"siren" varchar(14),
	"adresse" text
);
--> statement-breakpoint
CREATE TABLE "stocks" (
	"variante_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	"quantite" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "stocks_variante_id_lieu_id_pk" PRIMARY KEY("variante_id","lieu_id")
);
--> statement-breakpoint
CREATE TABLE "transfert_lignes" (
	"id" serial PRIMARY KEY NOT NULL,
	"transfert_id" integer NOT NULL,
	"variante_id" integer NOT NULL,
	"quantite" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transferts" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(20) NOT NULL,
	"source_lieu_id" integer NOT NULL,
	"dest_lieu_id" integer NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"recu_le" timestamp with time zone,
	"statut" "transfert_statut" DEFAULT 'en_cours' NOT NULL,
	"user_id" integer,
	"notes" text,
	CONSTRAINT "transferts_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "user_lieux" (
	"user_id" integer NOT NULL,
	"lieu_id" integer NOT NULL,
	CONSTRAINT "user_lieux_user_id_lieu_id_pk" PRIMARY KEY("user_id","lieu_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "role" NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "variantes" (
	"id" serial PRIMARY KEY NOT NULL,
	"produit_id" integer NOT NULL,
	"format" text NOT NULL,
	"contenance_ml" integer,
	"sku" varchar(40) NOT NULL,
	"ean" varchar(14),
	"prix_ttc" integer NOT NULL,
	"prix_revendeur_ht" integer,
	"cout_revient" integer DEFAULT 0 NOT NULL,
	"seuil_alerte" integer DEFAULT 3 NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	CONSTRAINT "variantes_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "vente_lignes" (
	"id" serial PRIMARY KEY NOT NULL,
	"vente_id" integer NOT NULL,
	"variante_id" integer NOT NULL,
	"quantite" integer NOT NULL,
	"prix_unitaire_ttc" integer NOT NULL,
	"remise_pct" integer DEFAULT 0 NOT NULL,
	"cout_unitaire" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ventes" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(20) NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"canal" "canal" NOT NULL,
	"lieu_id" integer NOT NULL,
	"client_id" integer,
	"user_id" integer,
	"total_ttc" integer NOT NULL,
	"total_ht" integer NOT NULL,
	"cout_total" integer DEFAULT 0 NOT NULL,
	"statut" "vente_statut" DEFAULT 'payee' NOT NULL,
	"moyen_paiement" text,
	"source" text DEFAULT 'manuel' NOT NULL,
	"ref_externe" text,
	"notes" text,
	CONSTRAINT "ventes_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
ALTER TABLE "commande_achat_lignes" ADD CONSTRAINT "commande_achat_lignes_commande_id_commandes_achat_id_fk" FOREIGN KEY ("commande_id") REFERENCES "public"."commandes_achat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commande_achat_lignes" ADD CONSTRAINT "commande_achat_lignes_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD CONSTRAINT "commandes_achat_fournisseur_id_fournisseurs_id_fk" FOREIGN KEY ("fournisseur_id") REFERENCES "public"."fournisseurs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD CONSTRAINT "commandes_achat_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commandes_achat" ADD CONSTRAINT "commandes_achat_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal" ADD CONSTRAINT "journal_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lieux" ADD CONSTRAINT "lieux_societe_id_societes_id_fk" FOREIGN KEY ("societe_id") REFERENCES "public"."societes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nomenclatures" ADD CONSTRAINT "nomenclatures_kit_variante_id_variantes_id_fk" FOREIGN KEY ("kit_variante_id") REFERENCES "public"."variantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nomenclatures" ADD CONSTRAINT "nomenclatures_composant_variante_id_variantes_id_fk" FOREIGN KEY ("composant_variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "produits" ADD CONSTRAINT "produits_gamme_id_gammes_id_fk" FOREIGN KEY ("gamme_id") REFERENCES "public"."gammes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stocks" ADD CONSTRAINT "stocks_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfert_lignes" ADD CONSTRAINT "transfert_lignes_transfert_id_transferts_id_fk" FOREIGN KEY ("transfert_id") REFERENCES "public"."transferts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transfert_lignes" ADD CONSTRAINT "transfert_lignes_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferts" ADD CONSTRAINT "transferts_source_lieu_id_lieux_id_fk" FOREIGN KEY ("source_lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferts" ADD CONSTRAINT "transferts_dest_lieu_id_lieux_id_fk" FOREIGN KEY ("dest_lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferts" ADD CONSTRAINT "transferts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_lieux" ADD CONSTRAINT "user_lieux_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_lieux" ADD CONSTRAINT "user_lieux_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_produit_id_produits_id_fk" FOREIGN KEY ("produit_id") REFERENCES "public"."produits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vente_lignes" ADD CONSTRAINT "vente_lignes_vente_id_ventes_id_fk" FOREIGN KEY ("vente_id") REFERENCES "public"."ventes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vente_lignes" ADD CONSTRAINT "vente_lignes_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_lieu_id_lieux_id_fk" FOREIGN KEY ("lieu_id") REFERENCES "public"."lieux"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mouvements_date_idx" ON "mouvements" USING btree ("date");--> statement-breakpoint
CREATE INDEX "mouvements_variante_idx" ON "mouvements" USING btree ("variante_id");--> statement-breakpoint
CREATE INDEX "ventes_date_idx" ON "ventes" USING btree ("date");