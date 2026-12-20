#!/usr/bin/env bash
# Restaure une sauvegarde dans une base. ÉCRASE le contenu de la base cible.
# Usage : DATABASE_URL=postgres://… bash scripts/restauration.sh gamalion-AAAAMMJJ-HHMMSS.dump
# Conseil : restaurez d'abord dans une base de test pour vérifier la sauvegarde.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL manquante}"
FICHIER="${1:?Indiquez le fichier .dump à restaurer}"
[ -f "$FICHIER" ] || { echo "Fichier introuvable : $FICHIER"; exit 1; }
echo "La base cible va être remplacée par $FICHIER."
if [ "${CONFIRMER:-}" != "oui" ]; then
  read -r -p "Tapez RESTAURER pour confirmer : " r
  [ "$r" = "RESTAURER" ] || { echo "Annulé."; exit 1; }
fi
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$DATABASE_URL" "$FICHIER"
echo "Restauration terminée. Lancez « node scripts/migrate.mjs » si la sauvegarde est antérieure à la version installée."
