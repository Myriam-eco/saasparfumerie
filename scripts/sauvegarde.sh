#!/usr/bin/env bash
# Sauvegarde complète de la base (format personnalisé pg_dump, compressé).
# Usage : DATABASE_URL=postgres://… bash scripts/sauvegarde.sh [dossier]   (défaut : ./sauvegardes)
# Garde les 30 dernières sauvegardes quotidiennes. À lancer chaque nuit (cron) et à copier hors de l'hébergeur.
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL manquante}"
DOSSIER="${1:-./sauvegardes}"
GARDER="${GARDER:-30}"
mkdir -p "$DOSSIER"
FICHIER="$DOSSIER/gamalion-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --file="$FICHIER" "$DATABASE_URL"
# Vérifie que l'archive est lisible (liste des tables) avant de supprimer les anciennes
pg_restore --list "$FICHIER" > /dev/null
echo "Sauvegarde : $FICHIER ($(du -h "$FICHIER" | cut -f1))"
ls -1t "$DOSSIER"/gamalion-*.dump 2>/dev/null | tail -n +"$((GARDER + 1))" | xargs -r rm --
