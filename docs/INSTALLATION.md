# Installation et mise en service

Ce guide installe le logiciel de gestion de Maison Gamalion sur un hébergeur, avec une base PostgreSQL située dans l'Union européenne (RGPD).

## 1. Prérequis

| Élément | Version / remarque |
| --- | --- |
| Node.js | 22 ou plus |
| PostgreSQL | 16 (managé, région UE : Francfort ou Paris) |
| Nom de domaine | ex. `gestion.maisongamalion.fr`, en HTTPS |
| Messagerie SMTP | pour envoyer bons de commande, devis, factures et relances |
| Shopify | une application personnalisée (facultatif, pour l'e-shop) |

## 2. Variables d'environnement

| Variable | Obligatoire | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | oui | Connexion PostgreSQL, ex. `postgres://user:mdp@hote:5432/gamalion?sslmode=require` |
| `SESSION_SECRET` | oui | 32 caractères aléatoires minimum (`openssl rand -base64 48`). Le changer déconnecte tout le monde. |
| `APP_URL` | oui | Adresse publique, ex. `https://gestion.maisongamalion.fr`. Sert aux liens envoyés aux fournisseurs : sans elle, l'adresse est déduite de la requête, ce qui est moins sûr. |
| `CRON_SECRET` | oui | Secret des tâches automatiques (32 caractères aléatoires) |
| `ADMIN_EMAIL` | non | E-mail du premier compte dirigeant (défaut `direction@gamalion.fr`) |
| `ADMIN_PASSWORD` | non | Mot de passe provisoire du premier compte ; sinon un mot de passe aléatoire est généré et affiché une fois dans les journaux |
| `SMTP_URL` | conseillé | ex. `smtps://utilisateur:motdepasse@smtp.fournisseur.fr:465`. Sans elle, les e-mails sont **simulés** (enregistrés mais pas envoyés). |
| `MAIL_FROM`, `MAIL_REPLY_TO` | conseillé | Expéditeur et adresse de réponse |
| `SHOPIFY_SHOP`, `SHOPIFY_ADMIN_TOKEN`, `SHOPIFY_WEBHOOK_SECRET` | non | Connexion Shopify (voir § 6) |
| `DEMO` | **jamais en production** | `DEMO=1` affiche les comptes de démonstration et peut remettre la base à zéro au démarrage. Réservé à la démo. |

Ne mettez jamais ces valeurs dans le dépôt Git : uniquement dans le tableau de bord de l'hébergeur.

## 3. Déploiement (Render, région Francfort)

1. Render > **New > Blueprint** > choisir le dépôt. Le fichier `render.yaml` crée l'application et la base.
2. **Supprimez la variable `DEMO`** du service (elle est prévue pour la démo).
3. Renseignez `APP_URL`, `SMTP_URL`, `MAIL_FROM` et, si besoin, Shopify.
4. Passez la base et le service en offre payante : l'offre gratuite de Render supprime la base au bout de 30 jours et met l'application en veille.
5. Au premier démarrage, `npm run start:prod` applique les migrations puis, si la base est vide, crée la base vierge (lieux, catalogue du site) et **un seul compte dirigeant**. Le mot de passe provisoire s'affiche dans les journaux (« Premier compte : … »). Connectez-vous et changez-le immédiatement.
6. Dans **Paramètres** : complétez les sociétés (SIREN, TVA intracommunautaire, adresse), les lieux, puis créez les comptes de l'équipe (mot de passe provisoire, changé à la première connexion).

Autre hébergeur (Scalingo, Clever Cloud, VPS) : même principe.

```bash
npm ci && npm run build          # construction
npm run start:prod               # migrations + première installation + démarrage
```

## 4. Tâches automatiques (cron)

Une fois par jour, vers 6 h (heure de Paris) :

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://gestion.maisongamalion.fr/api/cron/quotidien
```

Sur Render : **New > Cron Job**, commande ci-dessus, planning `0 5 * * *` (UTC). La tâche relance les fournisseurs, passe les devis échus en « expiré », génère les réassorts automatiques, relance les factures échues, rattrape les commandes Shopify manquées et envoie la synthèse du mois le 1er. Chaque tâche peut être rejouée sans créer de doublon. Le bilan est visible dans **Paramètres > Automatismes** (bouton « Lancer maintenant »).

## 5. Surveillance

- Sonde de disponibilité : `GET /api/sante` répond 200 si l'application et la base répondent, 503 sinon. Branchez-la sur l'hébergeur (déjà fait dans `render.yaml`) ou un service type UptimeRobot.
- **Imports et connexions > Journal des synchronisations** : toute erreur Shopify, caisse ou relevé y apparaît, et remonte dans les alertes de l'accueil.

## 6. Shopify

1. Shopify > Paramètres > Applications > **Développer des applications** > créer une application.
2. Portées : `read_orders`, `read_products`, `read_inventory`, `write_inventory`, `read_locations`.
3. Copier le jeton d'accès dans `SHOPIFY_ADMIN_TOKEN`, la boutique (`xxx.myshopify.com`) dans `SHOPIFY_SHOP`.
4. Webhooks (Paramètres > Notifications > Webhooks), format JSON, vers `https://…/api/webhooks/shopify` : `orders/create`, `orders/paid`, `orders/updated`, `orders/cancelled`, `refunds/create`. Copier la clé de signature dans `SHOPIFY_WEBHOOK_SECRET`.
5. Dans le logiciel : **Imports et connexions > Relier le catalogue** (par SKU), puis renseigner l'identifiant d'emplacement Shopify du lieu e-shop (Paramètres > Lieux).

## 7. Caisse certifiée

Le logiciel n'encaisse pas (obligation NF525 depuis le 1er septembre 2026). Chaque soir, exportez les tickets de la caisse en CSV et importez-les dans **Imports et connexions**. Un modèle de fichier y est téléchargeable. Réimporter le même fichier ne crée pas de doublon ; un ticket dont un article est inconnu est mis de côté en entier et s'importe dès que le SKU est ajouté au catalogue.

## 8. Mise à jour

```bash
git pull && npm ci && npm run build && npm run start:prod
```

Les migrations s'appliquent au démarrage. Elles n'effacent jamais de données ; faites tout de même une sauvegarde avant (voir [EXPLOITATION.md](EXPLOITATION.md)).
