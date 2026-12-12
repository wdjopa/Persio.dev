# Persio.dev · Guide de la console et des API

[English documentation](README.md)

L’anglais est la langue par défaut. Choisir **FR** dans la console pour passer en français ou **EN** pour revenir à l’anglais.

Une base JSON par application, commune à la console web, aux agents MCP et au SDK JavaScript. Le projet est autonome et fonctionne sur la machine locale, sans inscription. Les données persistent dans PostgreSQL embarqué (PGlite) ou dans une base PostgreSQL configurée par l’opérateur.

Pour la mise en ligne, utiliser le [guide Coolify](deploy/COOLIFY.fr.md) et le [fichier Compose dédié](compose.coolify.yaml).

## Lancer la console

Utiliser Node.js 22.13 ou une version ultérieure compatible et npm. Depuis le répertoire du projet, exécuter les commandes suivantes.

```sh
npm ci
npm run build
npm start
```

Ouvrir [la console](http://127.0.0.1:4317/app). La première visite crée **Meal Planner**, une base d’exemple modifiable avec cinq collections et 84 documents. Ses événements et leurs dates sont simulés à l’import. **Nouvelle base** ouvre une base vide indépendante. Sur écran étroit, le menu en haut à gauche donne accès aux mêmes actions.

Pour le développement, arrêter le serveur puis utiliser `npm run dev`. Lancer une seule instance par dossier de données PGlite. La commande `npm test` utilise une base en mémoire, un dossier éphémère pour la persistance et des ports de test indépendants. `npm run check` vérifie les types.

## Essayer un véritable aller-retour MCP et JavaScript

Laisser le serveur tourner. Dans un deuxième terminal, exécuter la commande suivante.

```sh
node examples/agent.mjs
```

Le [script](examples/agent.mjs) crée une base via MCP, émet une clé limitée, insère une recette via MCP et la relit via le SDK. Chaque exécution crée une nouvelle base. Ouvrir le lien privé affiché dans le terminal pour en prendre possession. Vérifier la base, puis sélectionner les clés à conserver. La confirmation invalide le lien, la clé administrateur initiale et toutes les clés non sélectionnées. Pour renouveler un accès, ouvrir **Clés API**.

**Accès local à la console** — le propriétaire est identifié par un cookie HttpOnly valable un an dans le profil du navigateur. Conserver la même adresse, notamment le même nom d’hôte. Après suppression ou expiration du cookie, il n’y a pas de récupération de compte. Exporter le JSON avant de changer de navigateur. L’export contient les documents actifs et leurs métadonnées. Il exclut les clés et l’historique.

**En hébergement**, un code à usage unique envoyé par e-mail permet d’ouvrir le même compte depuis plusieurs appareils. Le lien privé de rattachement reste dans le fragment de l’URL. Le propriétaire vérifie son adresse et choisit les accès à conserver. Le [guide de déploiement](deploy/README.md) couvre Docker, la messagerie et Stripe.

## Connecter un agent

**Connecter** affiche les paramètres propres à la base ouverte. Une clé en lecture seule permet de commencer par la découverte des champs. Pour les écritures, cocher les opérations nécessaires. Donner à l’agent l’identifiant de la base et configurer le jeton dans le client.

Le serveur HTTP MCP sans état traite les requêtes à `http://127.0.0.1:4317/mcp`. Exemple de configuration pour un client acceptant ce format.

```json
{
  "mcpServers": {
    "persio": {
      "url": "http://127.0.0.1:4317/mcp",
      "headers": { "Authorization": "Bearer <CLÉ_LIMITÉE>" }
    }
  }
}
```

Le transport stdio se lance avec `npm --silent --prefix /chemin/absolu/du/projet run mcp`. Il se connecte au même serveur HTTP. Définir `PERSIO_TOKEN` et éventuellement `PERSIO_URL` dans l’environnement du processus. Conserver les clés dans un gestionnaire de secrets et hors des dépôts. Un assistant hébergé à distance ne peut pas joindre directement la boucle locale.

| Outil MCP | Paramètres principaux |
| --- | --- |
| `create_database` | `name`, `description`, `agent_key` et `first_document` facultatifs. Sans clé préalable |
| `describe_database` | `database` |
| `list_documents` | `database`, `collection`, éventuellement `filters`, `limit`, `offset` |
| `get_document` | `database`, `collection`, `id` |
| `create_document` | `database`, `collection`, `data` |
| `update_document` | `database`, `collection`, `id`, `data`, `version` facultative |
| `delete_document` | `database`, `collection`, `id`, `version` facultative |
| `document_versions` | `database`, `collection`, `id`. Administration requise |
| `restore_document` | `database`, `collection`, `id`, `snapshot`, `version` facultative. Administration requise |

Pour une base que l’agent vient de créer, l’argument facultatif `token` permet d’utiliser le secret retourné. Ce secret et le lien de transfert donnent des pouvoirs étendus. Éviter leur présence dans les conversations et les journaux. Privilégier une clé limitée configurée par en-tête ou variable d’environnement pour un usage durable.

## API REST

```sh
curl -X POST http://127.0.0.1:4317/databases \
  -H 'Content-Type: application/json' \
  -d '{"name":"Mes recettes","description":"Menus de la semaine"}'
```

La réponse contient `id`, `url`, `secret` et `claim_url`. Avec `agent_key: true`, la réponse contient aussi `agent_token`, une clé de lecture et d’écriture sans droit d’administration. Pour enregistrer un premier objet dans la même transaction, inclure `first_document` avec `collection` et `data`. L’alias `POST /new` fonctionne également sans corps. Remplacer les variables ci-dessous par l’URL complète de la base et une clé qui autorise la lecture et la création.

```sh
curl "$DB_URL/recipes" \
  -H "Authorization: Bearer $PERSIO_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Salade César","portions":4,"category":"salad"}'

curl "$DB_URL/recipes?category=salad" -H "Authorization: Bearer $PERSIO_TOKEN"
curl "$DB_URL/describe" -H "Authorization: Bearer $PERSIO_TOKEN"
```

Toutes les routes suivantes sont relatives à `url`. Les documents sont des objets JSON libres. Les champs racine `id`, `_version`, `_created_at`, `_updated_at`, `__proto__`, `constructor` et `prototype` sont réservés. La première insertion crée automatiquement la collection.

| Opération | Résultat |
| --- | --- |
| `GET /describe` | Collections visibles, volumes, types des champs de premier niveau et écritures par heure |
| `POST /:collection` | Crée un document et retourne son identifiant |
| `GET /:collection` | Tableau filtrable par égalité, recherche `_q`, pagination `offset` et `limit` (100 par défaut, 500 maximum) |
| `GET /:collection/:id` | Document et en-tête ETag |
| `PATCH /:collection/:id` | Fusion des champs de premier niveau |
| `PUT /:collection/:id` | Remplacement du contenu |
| `DELETE /:collection/:id` | Suppression logique |
| `GET /export` | JSON des collections visibles |
| `GET /events` | Flux SSE signalant les changements à relire |
| `GET /:collection/:id/versions` | Instantanés, versions les plus récentes en premier, administration requise |
| `POST /:collection/:id/restore` | Restaure un instantané avec `{"version":1}` dans une nouvelle version, administration requise |
| `GET /activity` | Journal des écritures, administration requise |
| `GET /keys`, `POST /keys`, `DELETE /keys/:id` | Liste sans secrets, émission et révocation, administration requise |
| `POST /collections`, `PATCH /settings` | Création d’une collection vide et édition de la base, administration requise |

Pour éviter d’écraser une modification concurrente, envoyer `If-Match` avec la dernière valeur de `_version` lors des modifications, suppressions et restaurations. Une réponse HTTP 412 indique que le document doit être relu.

Pour créer une clé dédiée à une collection existante, envoyer par exemple `{"name":"Agent courses","scope":"recipes","permissions":["read","create"]}` à `POST /keys`. Omettre `scope` pour autoriser toutes les collections. Les permissions disponibles sont `read`, `create`, `update` et `delete`. Le secret n’est affiché qu’une fois et seule son empreinte est conservée avec son préfixe.

## SDK JavaScript

Le [module](public/persio.js) est servi à `/persio.js`. Injecter un jeton limité au moment de l’exécution. Toute clé fournie au navigateur est visible par son utilisateur.

```js
import { Persio } from 'http://127.0.0.1:4317/persio.js'

const db = new Persio({ id: databaseId, token: userToken })
const recipe = await db.recipes.create({ name: 'Salade César', portions: 4 })
await db.recipes.update(recipe.id, { portions: 6 }, recipe._version)
const recipes = await db.recipes.findAll({ portions: 6 })
const info = await db.describe()
```

Utiliser `db.collection('nom')` pour les noms en conflit avec une méthode du SDK. La méthode `db.subscribe(callback, signal)` lit les notifications jusqu’à l’arrêt du flux. Relire les données dans le callback et se réabonner en cas de déconnexion.
