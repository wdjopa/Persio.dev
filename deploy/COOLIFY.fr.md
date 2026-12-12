# Déployer Persio.dev sur Coolify

[English documentation](COOLIFY.md)

Utiliser une **application Git avec Docker Compose**. Le [fichier pour Coolify](../compose.coolify.yaml) démarre l’application et PostgreSQL 17. Le proxy de Coolify gère le domaine et HTTPS. Le fichier `compose.yaml` sert aux installations autonomes avec leur propre proxy Caddy.

## 1. Créer la ressource

Dans le projet et l’environnement de destination, choisir **New Resource**, puis le dépôt Git public. Appliquer les réglages ci-dessous et charger la définition Compose. [Guide officiel de Coolify](https://coolify.io/docs/applications/builds/docker-compose).

| Champ | Valeur |
| --- | --- |
| Repository | `https://github.com/wdjopa/Persio.dev` |
| Branch | `main` |
| Build Pack | `Docker Compose` |
| Base Directory | `/` |
| Docker Compose Location | `/compose.coolify.yaml` |
| Raw deployment | Désactivé |
| Connect to predefined network | Désactivé |
| Service recevant le domaine | `app` |
| Domaine du service | `https://persio.dev:4317` si le domaine retenu est `persio.dev` |

Remplacer le nom d’hôte par le domaine réellement contrôlé. Faire pointer ses enregistrements DNS vers le serveur du proxy. Le suffixe `:4317` indique le port HTTP **interne** de l’application à Coolify. Les utilisateurs, les agents et Stripe utilisent l’adresse HTTPS sans ce suffixe. N’attribuer aucun domaine à `db`. Garder les ports 4317 et 5432 privés. [Routage des domaines](https://coolify.io/docs/core/networking/domains).

## 2. Définir les variables dans Coolify

Trois valeurs sont à renseigner pour lancer le service gratuit. Elles sont utilisées à l’exécution. Conserver les secrets dans Coolify et le gestionnaire de secrets de l’opérateur. Ne pas les mettre dans les arguments de construction ou le dépôt Git.

| Variable | Valeur à saisir |
| --- | --- |
| `DOMAIN` | Le même nom d’hôte que dans le routage, par exemple `persio.dev`, sans protocole, port ou barre finale |
| `SMTP_URL` | URL SMTP du fournisseur, par exemple `smtps://utilisateur:mot-de-passe@smtp.example.org:465`. Encoder les caractères spéciaux des identifiants dans l’URL. |
| `EMAIL_FROM` | Expéditeur vérifié par le service de messagerie, par exemple `Persio <connexion@persio.dev>` si cette adresse est configurée |

Coolify génère deux valeurs indépendantes de 64 caractères. Vérifier leur présence après le chargement du fichier. Si la version de Coolify ne les génère pas, renseigner chacune avec une valeur distincte produite par `openssl rand -hex 32`.

- `SERVICE_PASSWORD_64_POSTGRES` est utilisé par le rôle PostgreSQL et l’URL de connexion. Conserver cette valeur lors des redéploiements. Pour changer le mot de passe d’une base existante, mettre à jour le rôle PostgreSQL et la configuration ensemble.
- `SERVICE_PASSWORD_64_SESSION` signe les sessions et codes. Une rotation déconnecte les utilisateurs.

Le fichier déduit `PUBLIC_URL` de `DOMAIN` et construit `DATABASE_URL` sur le réseau de la ressource. Il configure un seul proxy de confiance. Pour autoriser des applications web tierces à utiliser des clés limitées, préciser leurs origines HTTPS dans `APP_ORIGINS`, séparées par des virgules sans espaces. Laisser cette variable vide pour commencer.

## 3. Déployer et vérifier

Lancer **Deploy**. Dans les journaux de déploiement, vérifier que les deux services passent à l’état sain. Le [Dockerfile](../Dockerfile) vérifie `/healthz` avec Node et l’application exécute une requête PostgreSQL. Aucun client HTTP supplémentaire à installer dans l’image. [Contrôles de santé](https://coolify.io/docs/applications/configuration/health-checks).

Depuis un poste avec Node.js 22.13+ et une copie du dépôt, remplacer le domaine d’exemple et exécuter le contrôle suivant.

```sh
node deploy/check-origin.mjs https://persio.dev
```

Le contrôle lit les pages publiques, vérifie le domaine canonique, le sitemap, OpenAPI, les fichiers de découverte, les en-têtes de la console et les outils MCP. Il ne crée ni compte ni base. Vérifier ensuite une connexion réelle à `/app` et le transfert d’une base créée par un agent sur un environnement de recette.

Pour reproduire localement la partie Docker avant de disposer de Coolify, exécuter les commandes suivantes. Le test ajoute temporairement un proxy HTTPS local et une boîte Mailpit. Les ports 14438 et 14326 sont réservés à cette simulation. Les certificats et secrets de test sont ignorés par Git.

```sh
node deploy/check-coolify.mjs
sh deploy/preview.sh coolify
sh deploy/preview.sh coolify down
```

## 4. Activer les paiements

Laisser toutes les variables Stripe vides en mode gratuit. Préparer d’abord un environnement de recette avec son propre domaine, son propre volume PostgreSQL et des clés Stripe de test.

Dans une copie locale privée du projet, suivre la [procédure Stripe](README.md#stripe-subscriptions) jusqu’à `npm run stripe:setup`. L’outil lit `DOMAIN` et `STRIPE_SECRET_KEY` dans le fichier local `.env`. Il prépare les tarifs Personal à 5 USD et Developer à 19 USD par mois, un portail dédié et le webhook `https://<domaine>/stripe/webhook`. Reporter les cinq variables suivantes dans Coolify et relancer **Deploy** depuis la ressource.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_PERSONAL`
- `STRIPE_PRICE_DEVELOPER`
- `STRIPE_PORTAL_CONFIGURATION`

Tester la souscription, le changement de formule, le paiement refusé, les factures et la résiliation. Vérifier les livraisons du webhook. Le mode réel nécessite les identifiants de production et l’option explicite `npm run stripe:setup -- --live` dans la copie privée correspondant à la production.

## 5. Relier GitHub Actions à Coolify

Cette étape facultative est désactivée par défaut. La [CI](../.github/workflows/ci.yml) teste les deux variantes Docker à chaque push ou pull request. Pour demander un déploiement après la réussite des tests sur `main` uniquement, procéder ainsi.

1. Désactiver le déploiement automatique natif sur push dans Coolify pour éviter un double déclenchement. Activer l’accès API si nécessaire.
2. Sur la ressource de production, copier **Webhooks → Deploy Webhook (auth required)**. Utiliser une URL HTTPS pour une seule application, avec son UUID. Créer dans Coolify un jeton limité à la permission `deploy`. [Documentation des webhooks](https://coolify.io/docs/core/automation/deploy-webhooks).
3. Dans les paramètres GitHub du dépôt, créer l’environnement `production`, limiter les déploiements à `main` et ajouter les secrets d’environnement `COOLIFY_DEPLOY_WEBHOOK` et `COOLIFY_TOKEN`.
4. Dans **Settings → Secrets and variables → Actions → Variables**, créer la variable de **dépôt** `COOLIFY_AUTO_DEPLOY` avec la valeur `true`. Pour suspendre les demandes, supprimer la variable ou la mettre à `false`.

Le job contrôle que le commit testé est encore en tête de `main`, puis envoie une demande de déploiement. Sa réussite confirme la mise en file d’attente. Contrôler le commit et le résultat final dans **Deployments** sur Coolify, puis relancer le contrôle public. Si l’API de l’instance est privée, utiliser un runner de confiance ayant accès au réseau ou garder le déclenchement manuel.

## 6. Exploitation et sauvegardes

- Le volume PostgreSQL `postgres` persiste entre les versions d’une même ressource. Éviter de supprimer la ressource ou son volume lors d’une mise à jour. Une nouvelle ressource démarre avec un stockage distinct. La base locale PGlite reste sur la machine de développement.
- Planifier des sauvegardes hors serveur de la base `persio`. Si la ressource propose [les sauvegardes PostgreSQL de Coolify](https://coolify.io/docs/databases/backups), les activer et tester une restauration. Sinon, programmer une sauvegarde externe. Exemple à exécuter depuis l’hôte Docker, avec `DB_CONTAINER` égal au nom réel du conteneur PostgreSQL de cette ressource.

```sh
umask 077
mkdir -p backups
dump="backups/persio-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker exec "$DB_CONTAINER" pg_dump -U persio -d persio -Fc > "$dump"
docker exec -i "$DB_CONTAINER" pg_restore --list < "$dump" > /dev/null
```

- Chiffrer et copier les sauvegardes hors serveur. Tester régulièrement la restauration sur une base isolée. Vérifier les migrations et la sauvegarde avant une mise à jour ou un retour à une version précédente.
- Conserver une seule réplique de l’application pour les notifications en temps réel et les limites de débit en mémoire. Surveiller les volumes, la disponibilité, les livraisons SMTP et les événements Stripe.
- Avant l’ouverture commerciale, finaliser les mentions légales, la politique de conservation et les coordonnées de l’opérateur. Vérifier le domaine public dans les outils des moteurs de recherche et y déclarer le sitemap.
