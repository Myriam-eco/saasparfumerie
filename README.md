# Maison Gamalion · Logiciel de gestion

Logiciel de gestion interne de la [Maison Gamalion](https://maisongamalion.fr/) : ventes, stocks multi-lieux, fournisseurs, achats et chiffre d'affaires de tous les points de vente, au même endroit. Il remplace WhatsApp et le papier.

Cahier des charges : [Claude Doc](https://claude.ai/artifact/46TCVegH8EdY9je5bKXxMz).

## Ce que fait le lot 1

| Module | Contenu |
| --- | --- |
| Tableau de bord | CA du jour, du mois et de l'année avec comparaison N-1, marge brute, panier moyen, CA mensuel par canal, CA par lieu, meilleures ventes, alertes de stock, achats et transferts en attente |
| Ventes | Liste filtrable (canal, statut, mois, lieu), détail, saisie des ventes revendeurs et hors caisse, annulation avec retour en stock, encaissement des factures revendeurs |
| Catalogue | Gammes, produits, déclinaisons (format, SKU, EAN), prix public, prix revendeur, coût de revient, marge, seuil d'alerte, coffrets composés (nomenclature) |
| Stocks | Stock par déclinaison et par lieu, valeur au coût de revient, alertes, inventaire et ajustements motivés, historique complet des mouvements |
| Transferts | Atelier → boutique, dépôt chez un revendeur : sortie à l'envoi, entrée à la réception |
| Achats et fournisseurs | Fiches fournisseurs, commandes, réception partielle ou totale avec entrée en stock automatique, retards |
| Clients | Fiche unique boutique + e-shop + revendeurs, CA par client, consentement RGPD |
| Paramètres | Équipe et rôles, lieux et sociétés, journal des actions sensibles |

Règles métier intégrées : 2 échantillons de 2 ml sortent du stock à chaque parfum vendu ; un coffret à composer consomme ses flacons ; une remise de plus de 10 % par un conseiller est refusée ; chaque annulation, ajustement ou changement de prix est journalisé.

### Rôles

| Rôle | Accès |
| --- | --- |
| Dirigeant | Tout, toutes sociétés et tous lieux |
| Responsable de boutique | Ventes, stocks, transferts, clients de ses lieux ; pas de marges |
| Conseiller de vente | Ventes et stock de sa boutique ; pas de prix d'achat ni de marges |
| Logistique et achats | Catalogue, stocks, transferts, achats, fournisseurs |
| Comptable | Lecture du CA, des marges, des ventes et des achats |

### Caisse : pourquoi le logiciel n'encaisse pas

Depuis le 1er septembre 2026, tout logiciel qui encaisse des particuliers doit être certifié par l'AFNOR ou le LNE (NF525), sous peine de 7 500 € d'amende par caisse. Les ventes boutique sont donc encaissées sur une caisse certifiée puis importées ; les commandes e-shop viennent de Shopify. Ces deux connecteurs forment le lot 2.

## Données de démonstration

`npm run db:seed` remplit la base avec le catalogue réel du site (prix de décembre 2026) et des données **simulées** : ventes depuis février 2025, stocks, clients, fournisseurs et coûts de revient. Les noms suivis de « (exemple) » sont fictifs.

Comptes de démonstration (mot de passe `Gamalion2026!`, à changer avant toute mise en service) :

| E-mail | Rôle |
| --- | --- |
| direction@gamalion.fr | Dirigeant |
| montreuil@gamalion.fr | Responsable de boutique |
| conseil@gamalion.fr | Conseiller de vente |
| logistique@gamalion.fr | Logistique et achats |
| compta@gamalion.fr | Comptable |

## Lancer le projet

Prérequis : Node.js 22, PostgreSQL 16.

```bash
cp .env.example .env.local        # puis renseigner DATABASE_URL et SESSION_SECRET
npm install
npm run db:migrate                # crée les tables
npm run db:seed                   # données de démonstration
npm run dev                       # http://localhost:3000
```

Tests de bout en bout (base fraîchement remplie, application lancée, Chrome installé) :

```bash
npm run db:seed && BASE_URL=http://localhost:3000 npm run test:e2e
```

## Stack

Next.js 16 (App Router, Server Actions), React 19, TypeScript, Tailwind CSS 4, PostgreSQL avec Drizzle ORM, sessions signées (jose) et mots de passe hachés (bcrypt). Montants stockés en centimes. Hébergement prévu en Europe (Vercel région Paris ou Francfort, PostgreSQL managé UE).

```
src/
  app/(app)/       écrans protégés (tableau de bord, ventes, catalogue, stocks…)
  app/connexion/   page de connexion
  actions/         actions serveur (écritures, contrôle des droits)
  db/              schéma Drizzle
  lib/             sessions, permissions, mouvements de stock, requêtes, formats
  components/      interface
scripts/seed.ts    données de démonstration
drizzle/           migrations SQL
tests/             parcours de bout en bout
```

## Feuille de route

- **Lot 2, connexions** : import automatique des commandes, clients et stock Shopify ; import des ventes de la caisse certifiée ; clôture de caisse.
- **Lot 3, croissance** : ordres de conditionnement et numéros de lot (traçabilité cosmétique), dépôt-vente avec relevés mensuels, fidélité, exports comptables (FEC), facturation électronique.
