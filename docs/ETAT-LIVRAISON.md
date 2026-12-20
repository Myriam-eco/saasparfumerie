# État du logiciel avant livraison (20 décembre 2026)

## Ce qui est solide

| Domaine | État |
| --- | --- |
| Stocks | Toute écriture passe par un mouvement dans la même transaction ; verrou par lieu (pas de double vente de la dernière pièce) ; invariant « stock = somme des mouvements » vérifié par les tests |
| Ventes et factures | Numéros sans doublon ; une série de factures continue par société ; annulation d'une vente facturée = avoir numéroté, facture conservée ; facture PDF multi-pages avec mentions légales et TVA intracommunautaire |
| Marges | Coût figé sur chaque ligne de vente ; coût moyen pondéré à la réception des produits achetés ; coût de lot à la fabrication |
| Dépôts et revendeurs | Relevé CSV/Excel avec aperçu, facture et sortie du stock du dépôt, écarts signalés |
| Sécurité | Mots de passe hachés (bcrypt), blocage après 5 échecs, sessions révocables, mot de passe provisoire à changer, droits par rôle et par point de vente contrôlés côté serveur, protection CSRF native des actions serveur et cookies SameSite, en-têtes de sécurité, webhooks signés, tâches planifiées protégées, liens fournisseurs à jeton aléatoire (192 bits), exports protégés contre l'injection de formules |
| Données | Migrations additives (jamais d'effacement), contraintes d'intégrité, index, sauvegarde et restauration scriptées, sonde de santé |
| Connecteurs | Shopify (webhooks, rattrapage, remboursements, envoi du stock), caisse CSV idempotente et stricte par ticket, journal des synchronisations et alertes |
| RGPD | Consentement daté, export des données d'un client, anonymisation, purge à 3 ans, journal des exports |
| Audit | Journal filtrable des actions sensibles, avec IP pour les connexions |
| Tests | 98 contrôles de bout en bout (parcours de chaque rôle, cas limites, sécurité, concurrence) et tests unitaires |

## À faire avant la mise en service (côté Maison Gamalion)

1. **Hébergement payant en UE** (Render Francfort ou équivalent) : l'offre gratuite supprime la base au bout de 30 jours. Ne pas définir `DEMO`.
2. Renseigner `APP_URL`, `SMTP_URL` (adresse d'envoi au nom de la maison) et planifier `/api/cron/quotidien` et la sauvegarde nocturne ([INSTALLATION.md](INSTALLATION.md), [EXPLOITATION.md](EXPLOITATION.md)).
3. Compléter les sociétés (SIREN, **numéro de TVA intracommunautaire**, adresse) : ils figurent sur les factures.
4. Saisir les vrais fournisseurs, coûts de revient et seuils d'alerte, puis faire l'inventaire de départ de chaque lieu.
5. Brancher Shopify et choisir la caisse certifiée NF525 ; vérifier que son export CSV contient date, ticket, SKU, quantité, prix.
6. Faire valider par l'expert-comptable : plan de comptes du FEC, taux de TVA (20 % partout aujourd'hui), mentions des factures.
7. Tester une restauration de sauvegarde.

## Limites connues et suites possibles

- **Facturation électronique** : réception obligatoire depuis septembre 2026 et émission en septembre 2027 pour les PME. Le logiciel produit des PDF ; il faudra se brancher sur une plateforme agréée (PA) avant septembre 2027.
- **TVA unique à 20 %** : pas de ventes export hors taxe ni d'autoliquidation intracommunautaire pour l'instant.
- **Retours partiels** : une vente s'annule en entier ; un retour d'un seul article se fait par annulation puis nouvelle vente. Les remboursements partiels Shopify sont signalés à vérifier.
- **Retours en caisse** (quantité négative dans le CSV) : refusés à l'import, à saisir comme annulation.
- **Pas de double authentification** : le blocage des essais et les mots de passe de 10 caractères minimum couvrent le risque courant ; la double authentification peut être ajoutée pour les dirigeants.
- **Stock négatif** possible pour une vente importée (elle a déjà eu lieu) : signalé dans les alertes et la fiabilité des données.
- Les documents fournisseurs sont stockés dans la base (simple à sauvegarder) ; au-delà de quelques Go, prévoir un stockage objet.
