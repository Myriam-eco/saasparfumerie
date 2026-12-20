ALTER TABLE "clients" ADD COLUMN "consentement_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "anonymise_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "journal" ADD COLUMN "ip" text;--> statement-breakpoint
ALTER TABLE "societes" ADD COLUMN "numero_tva" varchar(20);--> statement-breakpoint
ALTER TABLE "societes" ADD COLUMN "prefixe_facture" varchar(6);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "version_session" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "doit_changer_mdp" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "derniere_connexion" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "annulee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "motif_annulation" text;--> statement-breakpoint
ALTER TABLE "ventes" ADD COLUMN "numero_avoir" varchar(20);--> statement-breakpoint
CREATE INDEX "commande_achat_lignes_commande_idx" ON "commande_achat_lignes" USING btree ("commande_id");--> statement-breakpoint
CREATE INDEX "devis_lignes_devis_idx" ON "devis_lignes" USING btree ("devis_id");--> statement-breakpoint
CREATE INDEX "journal_date_idx" ON "journal" USING btree ("date");--> statement-breakpoint
CREATE INDEX "journal_action_date_idx" ON "journal" USING btree ("action","date");--> statement-breakpoint
CREATE INDEX "mouvements_lieu_variante_idx" ON "mouvements" USING btree ("lieu_id","variante_id");--> statement-breakpoint
CREATE INDEX "mouvements_reference_idx" ON "mouvements" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "transfert_lignes_transfert_idx" ON "transfert_lignes" USING btree ("transfert_id");--> statement-breakpoint
CREATE INDEX "vente_lignes_vente_idx" ON "vente_lignes" USING btree ("vente_id");--> statement-breakpoint
CREATE INDEX "vente_lignes_variante_idx" ON "vente_lignes" USING btree ("variante_id");--> statement-breakpoint
CREATE INDEX "ventes_lieu_date_idx" ON "ventes" USING btree ("lieu_id","date");--> statement-breakpoint
CREATE INDEX "ventes_client_idx" ON "ventes" USING btree ("client_id");--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_numero_avoir_unique" UNIQUE("numero_avoir");--> statement-breakpoint
-- Contraintes d'intégrité. NOT VALID : appliquées à toute nouvelle écriture, sans bloquer la migration
-- si une ancienne ligne ne les respecte pas (aucune donnée existante n'est modifiée ni supprimée).
ALTER TABLE "vente_lignes" ADD CONSTRAINT "vente_lignes_quantite_ck" CHECK ("quantite" > 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "vente_lignes" ADD CONSTRAINT "vente_lignes_prix_ck" CHECK ("prix_unitaire_ttc" >= 0 AND "cout_unitaire" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "vente_lignes" ADD CONSTRAINT "vente_lignes_remise_ck" CHECK ("remise_pct" BETWEEN 0 AND 100) NOT VALID;--> statement-breakpoint
ALTER TABLE "ventes" ADD CONSTRAINT "ventes_totaux_ck" CHECK ("total_ttc" >= 0 AND "total_ht" >= 0 AND "total_ht" <= "total_ttc") NOT VALID;--> statement-breakpoint
ALTER TABLE "transfert_lignes" ADD CONSTRAINT "transfert_lignes_quantite_ck" CHECK ("quantite" > 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "transferts" ADD CONSTRAINT "transferts_lieux_ck" CHECK ("source_lieu_id" <> "dest_lieu_id") NOT VALID;--> statement-breakpoint
ALTER TABLE "commande_achat_lignes" ADD CONSTRAINT "commande_achat_lignes_quantites_ck" CHECK ("quantite" > 0 AND "quantite_recue" >= 0 AND "quantite_recue" <= "quantite" AND "prix_unitaire_ht" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "devis_lignes" ADD CONSTRAINT "devis_lignes_quantite_ck" CHECK ("quantite" > 0 AND "prix_unitaire_ht" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "variantes" ADD CONSTRAINT "variantes_prix_ck" CHECK ("prix_ttc" >= 0 AND "cout_revient" >= 0 AND "seuil_alerte" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_quantite_ck" CHECK ("quantite" > 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "reassorts" ADD CONSTRAINT "reassorts_ck" CHECK ("quantite" > 0 AND "frequence_jours" > 0) NOT VALID;--> statement-breakpoint
-- Une séquence de factures par société
UPDATE "societes" SET "prefixe_facture" = 'F' || "id" WHERE "prefixe_facture" IS NULL;--> statement-breakpoint
-- Ventes déjà annulées : date d'annulation reprise du journal quand elle existe
UPDATE "ventes" v SET "annulee_le" = j."date", "motif_annulation" = j."details"->>'motif'
  FROM (SELECT DISTINCT ON ("details"->>'numero') "details", "date" FROM "journal" WHERE "action" = 'annulation_vente' ORDER BY "details"->>'numero', "date") j
  WHERE v."statut" = 'annulee' AND v."annulee_le" IS NULL AND j."details"->>'numero' = v."numero";
