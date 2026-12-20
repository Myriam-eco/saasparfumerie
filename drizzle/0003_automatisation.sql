ALTER TABLE "reassorts" ADD COLUMN "automatique" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "variantes" ADD COLUMN "fournisseur_id" integer;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "nb_relances" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "derniere_relance" timestamp with time zone;