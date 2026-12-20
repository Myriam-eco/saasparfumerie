# Maison Gamalion · Logiciel de gestion

Logiciel de gestion interne de la [Maison Gamalion](https://maisongamalion.fr/) : ventes, stocks multi-lieux, fournisseurs, achats et chiffre d'affaires de tous les points de vente, au même endroit. Il remplace WhatsApp et le papier.

Cahier des charges : [Claude Doc](https://claude.ai/artifact/46TCVegH8EdY9je5bKXxMz).

**Documentation de livraison** : [installation](docs/INSTALLATION.md) · [exploitation, sauvegardes, sécurité](docs/EXPLOITATION.md) · [guide utilisateur](docs/GUIDE-UTILISATEUR.md) · [état avant livraison](docs/ETAT-LIVRAISON.md).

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

## Ce qu'ajoutent les lots 2 et 3

| Module | Contenu |
| --- | --- |
| Production et lots | Composants achetés aux fournisseurs (jus au ml, flacons, bouchons, étuis, étiquettes) avec stock et alertes ; recette de chaque produit fini ; ordre de fabrication qui consomme les composants, fait entrer les flacons en stock, crée un numéro de lot et calcule le coût de revient (matière + façon) ; fiche de lot avec les ventes concernées (traçabilité en cas de rappel) |
| Fournisseurs sans papier | Bon de commande PDF envoyé par e-mail depuis l'outil ; lien personnel où le fournisseur confirme la commande et la date de livraison sans compte ; relances en un clic ou automatiques ; historique des échanges (e-mails, appels, notes) et documents (devis, BL, factures, fiches IFRA) par fournisseur et par commande ; factures fournisseurs à payer |
| Shopify et caisse | Commandes Shopify en temps réel (webhooks signés) et rattrapage manuel, liaison du catalogue par SKU, envoi du stock vers l'e-shop ; import CSV des tickets de la caisse certifiée, sans doublon ; journal des synchronisations |
| Clôture de caisse | Encaissements du jour par moyen de paiement, fond de caisse, espèces comptées, écart, remise en banque, historique |
| Revendeurs et dépôts | CA par revendeur, stock en dépôt-vente, relevé des ventes du dépôt transformé en facture, factures PDF avec mentions légales, envoi et relance des impayés |
| Finance | CA et TVA collectée par société, marge, créances et dettes, CA par mois et canal, exports CSV des ventes et des achats, FEC par société |
| Fidélité | Segments clients (fidèles, nouveaux, à relancer, occasionnels), export des e-mails des clients ayant consenti |

## Pilotage, hôtels et développement commercial

| Module | Contenu |
| --- | --- |
| Pilotage des références | Pour chaque référence : ventes, CA, marge, stock propre et stock en dépôt, commandes fournisseurs en cours, ventes déclarées par les revendeurs, couverture en jours et quantité à commander (couverture visée réglable par référence). Filtres par période, gamme, zone, point de vente, provenance (fabriqué, revendu, reçu en dépôt) et statut (rupture, à réapprovisionner, surstock, sans vente). Synthèses par point de vente, zone, gamme et canal ; rotation du stock ; export CSV |
| Synthèse du mois | Le mois en une page : CA et marge par canal comparés au mois précédent et à N-1, meilleures ventes, besoins de réapprovisionnement, devis, partenaires, salons. Envoi automatique par e-mail aux dirigeants le 1er du mois (`/api/cron/synthese`) |
| Alertes | Calculées en continu et affichées sur le tableau de bord selon le rôle : ruptures, réassorts à livrer, devis expirés, factures échues, fournisseurs à relancer, composants sous le seuil, actions commerciales en retard, salons à confirmer, synchronisations en erreur, clôture oubliée |
| Fiabilité des données | Contrôle par référence (EAN, coût de revient, prix revendeur, liaison Shopify, stock négatif, stock rapproché de l'historique des mouvements, dernier inventaire) avec un score, d'abord sur les références en suivi rapproché puis sur tout le catalogue ; rapprochements généraux ; règles de mise à jour (qui met à jour quoi, à quelle fréquence, et date de la dernière mise à jour) |
| Hôtels et devis | Devis PDF envoyés par e-mail, relance programmée, transformation en commande facturée avec sortie de stock ; réassorts récurrents (recharges de diffuseurs) générés en un clic ; suivi par hôtel |
| Partenaires | Hôtels, revendeurs et entreprises en tableau de suivi (prospect, contacté, qualifié, négociation, signé, client actif, perdu), origine du contact, journal des échanges et prochaine action, commandes, devis et ventes déclarées |
| Relevés des revendeurs | Import CSV ou Excel (.xlsx) des ventes et du stock restant des revendeurs sans connexion directe ; pour un dépôt-vente, facturation et sortie du stock du dépôt, avec signalement des écarts de stock |
| Salons et événements | Calendrier, budget et coût réel, contacts pris sur place (ils rejoignent les clients ou le suivi des partenaires), conversion, coût par client acquis, ventes sur place et commandes des contacts ensuite |

## Automatismes et saisie rapide

| Module | Contenu |
| --- | --- |
| Accueil | Chiffres du jour, du mois et de l'année, filtre par point de vente, actions rapides selon le rôle, points à traiter, « À lancer » (bons de commande et fabrications proposés, réassorts dus sous 7 jours avec lancement en un clic), « En attente » (devis envoyés, bons à envoyer, commandes fournisseurs en cours, factures à encaisser, transferts), derniers mouvements de stock |
| À commander et à fabriquer | Propositions calculées à partir des ventes des 90 derniers jours, des stocks, des seuils et des commandes déjà passées (brouillons compris, donc jamais de doublon) : un bon de commande par fournisseur habituel, prêt à vérifier et envoyer ; fabrications à lancer avec contrôle des composants, formulaire de fabrication prérempli |
| Tâches automatiques | Chaque jour (`GET /api/cron/quotidien`, ou « Lancer maintenant » dans Paramètres > Automatismes) : relances fournisseurs, devis échus passés en expirés, réassorts marqués « automatique » commandés, facturés et sortis du stock, relance des factures clients échues (3 au plus, tous les 7 jours), rattrapage des commandes Shopify, synthèse du mois le 1er. Chaque tâche est indépendante et rejouable sans doublon |
| Saisie rapide | Recherche globale Ctrl+K (articles, codes-barres, clients, factures, devis, fournisseurs, commandes, lots, et actions) ; scan de code-barres ou SKU dans la vente (un scan = +1) ; inventaire en lot par lieu, gamme ou références suivies, au scan ou à la saisie, appliqué en une transaction ; import des relevés revendeurs avec aperçu et choix des colonnes |
| Cohérence | Toute écriture de stock passe par un mouvement dans la même transaction que la vente, la réception, la fabrication, le transfert ou le relevé ; la réception d'un produit revendu met à jour son coût de revient au coût moyen pondéré. Les tests de bout en bout vérifient qu'à la fin du parcours chaque stock est égal à la somme de ses mouvements |

### Configuration des connexions (variables d'environnement)

| Variable | Rôle |
| --- | --- |
| `SHOPIFY_SHOP`, `SHOPIFY_ADMIN_TOKEN` | Boutique Shopify (`xxx.myshopify.com`) et jeton d'une application personnalisée (accès commandes, produits, stocks, emplacements) |
| `SHOPIFY_WEBHOOK_SECRET` | Secret de signature des webhooks de commandes, à déclarer vers `/api/webhooks/shopify` |
| `SMTP_URL`, `MAIL_FROM`, `MAIL_REPLY_TO` | Envoi des bons de commande, relances et factures (ex. `smtps://utilisateur:motdepasse@smtp.exemple.fr:465`). Sans SMTP, l'envoi est simulé et tracé (démo) |
| `APP_URL` | Adresse publique de l'application, pour les liens envoyés aux fournisseurs |
| `CRON_SECRET` | Active les tâches automatiques, appelées avec `Authorization: Bearer <CRON_SECRET>` : toutes les tâches quotidiennes (`GET /api/cron/quotidien`, à appeler une fois par jour ; il remplace `/api/cron/relances`) et synthèse du mois aux dirigeants le 1er du mois (`GET /api/cron/synthese`) |

Règles métier intégrées : 2 échantillons de 2 ml sortent du stock à chaque parfum vendu ; un coffret à composer consomme ses flacons ; une remise de plus de 10 % par un conseiller est refusée ; chaque annulation, ajustement ou changement de prix est journalisé.

### Rôles

| Rôle | Accès |
| --- | --- |
| Dirigeant | Tout, toutes sociétés et tous lieux |
| Responsable de boutique | Ventes, stocks, transferts, clients de ses lieux, devis hôtels, partenaires et salons ; pas de marges |
| Conseiller de vente | Ventes et stock de sa boutique ; pas de prix d'achat ni de marges |
| Logistique et achats | Catalogue, stocks, transferts, achats, fournisseurs, pilotage des références |
| Comptable | Lecture du CA, des marges, des ventes, des achats et du pilotage |

### Caisse : pourquoi le logiciel n'encaisse pas

Depuis le 1er septembre 2026, tout logiciel qui encaisse des particuliers doit être certifié par l'AFNOR ou le LNE (NF525), sous peine de 7 500 € d'amende par caisse. Les ventes boutique sont donc encaissées sur une caisse certifiée puis importées ; les commandes e-shop viennent de Shopify. Ces deux connecteurs forment le lot 2.

## Données de départ et de démonstration

**Démarrage à zéro (par défaut en ligne)** : `npm run db:vierge` vide la base et ne garde que les sociétés, les trois lieux (boutique, atelier, e-shop), les comptes d'accès et le catalogue du site avec ses prix de vente. Aucun stock, vente, client, fournisseur, coût de revient ni seuil : tous les compteurs sont à 0 et l'accueil affiche un guide « Pour bien démarrer ». Au démarrage sur Render (`DEMO=1`), une base qui contient encore les anciennes données d'exemple est remise à zéro une seule fois ; ensuite les saisies sont toujours conservées.

**Démonstration complète** : `npm run db:seed` remplit la base avec le catalogue réel du site (prix de décembre 2026) et des données **simulées** : ventes depuis février 2025, stocks, clients, fournisseurs et coûts de revient. Les noms suivis de « (exemple) » sont fictifs.

Comptes de démonstration (mot de passe `Gamalion2026!`), créés **uniquement** par `npm run db:seed`, `npm run db:vierge` ou la démo (`DEMO=1`). Une installation réelle (`npm run db:installation`, ou premier démarrage sans `DEMO`) ne crée qu'un compte dirigeant au mot de passe provisoire aléatoire :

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

Tests de bout en bout (base fraîchement remplie, application construite et lancée, Chrome ou Chromium installé) :

```bash
npm run db:seed && BASE_URL=http://localhost:3000 CHROME_PATH=/chemin/chrome npm run test:e2e   # 98 contrôles
npm run test:unit                                                                               # sans base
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

- **Fait** : lot 1 (socle), lot 2 (Shopify, caisse, clôture), lot 3 (production et lots, fournisseurs sans papier, dépôt-vente, factures, finance, fidélité), pilotage des références, hôtels et devis, partenaires, relevés des revendeurs, salons, alertes et synthèse mensuelle.
- **Ensuite** : branchement sur une plateforme agréée de facturation électronique (réception obligatoire depuis septembre 2026, émission en septembre 2027 pour les PME), connecteur direct avec la caisse choisie si elle propose une API, application mobile d'inventaire par code-barres.
