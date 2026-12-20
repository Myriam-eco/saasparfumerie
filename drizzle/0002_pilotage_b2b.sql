CREATE TYPE "public"."devis_statut" AS ENUM('brouillon', 'envoye', 'accepte', 'refuse', 'expire');--> statement-breakpoint
CREATE TYPE "public"."evenement_statut" AS ENUM('envisage', 'confirme', 'termine', 'annule');--> statement-breakpoint
CREATE TYPE "public"."pipeline_statut" AS ENUM('prospect', 'contacte', 'qualifie', 'negociation', 'signe', 'actif', 'perdu');--> statement-breakpoint
CREATE TYPE "public"."provenance" AS ENUM('fabrication', 'negoce', 'depot_recu');--> statement-breakpoint
CREATE TYPE "public"."type_client" AS ENUM('particulier', 'revendeur', 'hotel', 'entreprise');--> statement-breakpoint
ALTER TYPE "public"."canal" ADD VALUE 'hotel';--> statement-breakpoint
CREATE TABLE "activites_partenaires" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"note" text NOT NULL,
	"prochaine_action" text,
	"date_prochaine_action" date,
	"user_id" integer
);
--> statement-breakpoint
CREATE TABLE "devis" (
	"id" serial PRIMARY KEY NOT NULL,
	"numero" varchar(20) NOT NULL,
	"client_id" integer NOT NULL,
	"date" timestamp with time zone DEFAULT now() NOT NULL,
	"validite_jours" integer DEFAULT 30 NOT NULL,
	"statut" "devis_statut" DEFAULT 'brouillon' NOT NULL,
	"total_ht" integer DEFAULT 0 NOT NULL,
	"objet" text,
	"notes" text,
	"vente_id" integer,
	"user_id" integer,
	CONSTRAINT "devis_numero_unique" UNIQUE("numero")
);
--> statement-breakpoint
CREATE TABLE "devis_lignes" (
	"id" serial PRIMARY KEY NOT NULL,
	"devis_id" integer NOT NULL,
	"variante_id" integer,
	"designation" text NOT NULL,
	"quantite" integer NOT NULL,
	"prix_unitaire_ht" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evenements" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"type" text NOT NULL,
	"ville" text,
	"pays" text,
	"date_debut" date NOT NULL,
	"date_fin" date,
	"statut" "evenement_statut" DEFAULT 'envisage' NOT NULL,
	"budget" integer DEFAULT 0 NOT NULL,
	"cout_reel" integer,
	"objectif_contacts" integer,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "reassorts" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"variante_id" integer NOT NULL,
	"quantite" integer NOT NULL,
	"prix_unitaire_ht" integer NOT NULL,
	"frequence_jours" integer DEFAULT 30 NOT NULL,
	"prochaine_date" date NOT NULL,
	"actif" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sellout_revendeurs" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"variante_id" integer NOT NULL,
	"periode_debut" date NOT NULL,
	"periode_fin" date NOT NULL,
	"quantite_vendue" integer NOT NULL,
	"stock_restant" integer,
	"importe_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "type" "type_client" DEFAULT 'particulier' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "pays" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "adresse" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "contact" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "pipeline_statut" "pipeline_statut";--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "date_signature" date;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "origine" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "evenement_id" integer;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "notes_b2b" text;--> statement-breakpoint
ALTER TABLE "lieux" ADD COLUMN "zone" text;--> statement-breakpoint
ALTER TABLE "lieux" ADD COLUMN "pays" text DEFAULT 'France';--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "provenance" "provenance" DEFAULT 'fabrication' NOT NULL;--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "pilote" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "couverture_cible_jours" integer DEFAULT 60 NOT NULL;--> statement-breakpoint
ALTER TABLE "activites_partenaires" ADD CONSTRAINT "activites_partenaires_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activites_partenaires" ADD CONSTRAINT "activites_partenaires_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devis" ADD CONSTRAINT "devis_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devis" ADD CONSTRAINT "devis_vente_id_ventes_id_fk" FOREIGN KEY ("vente_id") REFERENCES "public"."ventes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devis" ADD CONSTRAINT "devis_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devis_lignes" ADD CONSTRAINT "devis_lignes_devis_id_devis_id_fk" FOREIGN KEY ("devis_id") REFERENCES "public"."devis"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devis_lignes" ADD CONSTRAINT "devis_lignes_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reassorts" ADD CONSTRAINT "reassorts_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reassorts" ADD CONSTRAINT "reassorts_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellout_revendeurs" ADD CONSTRAINT "sellout_revendeurs_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellout_revendeurs" ADD CONSTRAINT "sellout_revendeurs_variante_id_variantes_id_fk" FOREIGN KEY ("variante_id") REFERENCES "public"."variantes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sellout_unique_idx" ON "sellout_revendeurs" USING btree ("client_id","variante_id","periode_debut","periode_fin");--> statement-breakpoint
UPDATE "clients" SET "type" = 'revendeur' WHERE "est_revendeur";
