# netatmo2wowbe

[English](README.md) · [Nederlands](README.nl.md) · **Français**

Envoyez automatiquement, toutes les 5 minutes, les mesures de votre **station météo Netatmo** vers
**[WOW-BE](https://wow.meteo.be)**, le site d'observations météorologiques de l'Institut royal météorologique
(IRM).

Cela fonctionne gratuitement chez Cloudflare : inutile de laisser un ordinateur allumé. Sont envoyées la
température, l'humidité et la pression atmosphérique, ainsi que la pluie et le vent si vous avez ces modules.

> **Pas encore testé sur une vraie station.** Jusqu'ici, l'outil n'a été testé qu'avec des données simulées.
> Après l'installation, vérifiez la page de votre station sur <https://wow.meteo.be> et la page de statut
> (étape 6).

> **Sans lien avec Netatmo.** Ceci est un projet indépendant. Il n'est ni réalisé, ni approuvé, ni soutenu par
> Netatmo. « Netatmo » est une marque de Netatmo et n'est utilisée ici que pour indiquer avec quelles stations
> météo cet outil fonctionne.

## Ce qu'il vous faut

- Une station météo Netatmo et le compte que vous utilisez dans l'application Netatmo
- Une station enregistrée sur <https://wow.meteo.be>
- Un compte Cloudflare gratuit : inscrivez-vous sur <https://dash.cloudflare.com/sign-up>
- Environ 20 minutes

Aux étapes 1 et 2, vous allez rassembler **5 valeurs**. Collez-les au fur et à mesure dans un fichier texte :
le *client ID*, le *client secret* et le *refresh token* Netatmo, ainsi que l'*ID du site* et la
*clé d'authentification* WOW-BE.

## Étape 1 : clés Netatmo

1. Allez sur <https://dev.netatmo.com/apps> et connectez-vous avec votre compte Netatmo habituel.
2. Cliquez sur **Create** pour créer une nouvelle « app ». N'importe quel nom et description conviennent (par
   exemple `netatmo2wowbe`). Remplissez les champs obligatoires et enregistrez.
3. Sur la page de l'app, copiez le **client ID** et le **client secret**.
4. Plus bas sur la même page se trouve le **Token generator**. Choisissez le scope **`read_station`**, cliquez
   sur **Generate Token** et acceptez. Copiez le **refresh token** (pas l'access token).

N'utilisez cette app que pour cet outil. Si un autre programme utilise la même app, ils invalident sans cesse la
connexion l'un de l'autre.

## Étape 2 : clés WOW-BE

Connectez-vous sur <https://wow.meteo.be>, ouvrez la page des paramètres de votre station et copiez l'**ID du
site** et la **clé d'authentification**.

## Étape 3 : créer le Worker chez Cloudflare

1. Connectez-vous sur <https://dash.cloudflare.com>.
2. Allez dans **Compute → Workers & Pages** et cliquez sur **Create** → **Start with Hello World!**.
3. Nommez-le `netatmo2wowbe` et cliquez sur **Deploy**.
4. Cliquez sur **Edit code**. Effacez tout le code de `worker.js` et collez à la place le contenu de
   [`src/index.js`](src/index.js) de ce projet. Cliquez sur **Deploy**.

## Étape 4 : lui donner un endroit pour retenir les choses

Le Worker a besoin d'un petit espace de stockage (un « KV ») pour retenir ce qu'il a déjà envoyé.

1. Allez dans **Storage & databases → Workers KV** et cliquez sur **Create instance** (ou
   **Create namespace**). Nommez-le `netatmo2wowbe-state`.
2. Revenez à votre Worker (**Compute → Workers & Pages → netatmo2wowbe**). Ouvrez **Bindings** (ou
   **Settings → Bindings**) et cliquez sur **Add binding → KV namespace**.
3. **Variable name** : `STATE` (exactement ainsi, en majuscules). **KV namespace** : `netatmo2wowbe-state`.
   Enregistrez.

## Étape 5 : saisir vos clés et la planification

1. Dans votre Worker, ouvrez **Settings → Variables and Secrets** et cliquez sur **Add**. Ajoutez ces 5
   valeurs, chacune de type **Secret**. Tapez les noms exactement comme ci-dessous :

   | Nom | Valeur |
   |---|---|
   | `NETATMO_CLIENT_ID` | client ID Netatmo (étape 1) |
   | `NETATMO_CLIENT_SECRET` | client secret Netatmo (étape 1) |
   | `NETATMO_REFRESH_TOKEN` | refresh token Netatmo (étape 1) |
   | `WOWBE_SITE_ID` | ID du site WOW-BE (étape 2) |
   | `WOWBE_AUTH_KEY` | clé d'authentification WOW-BE (étape 2) |

   Cliquez sur **Deploy** pour les enregistrer.
2. Ouvrez **Settings → Trigger events** (dans certaines versions : **Triggers → Cron Triggers**), cliquez sur
   **Add → Cron Triggers**, choisissez **Custom** et saisissez `*/5 * * * *`. Cela signifie « toutes les
   5 minutes ». Enregistrez.

## Étape 6 : vérifier que tout fonctionne

Attendez 5 minutes, puis ouvrez la page de statut de votre Worker dans votre navigateur :

`https://netatmo2wowbe.<your-subdomain>.workers.dev/status`

(L'adresse exacte se trouve sur la page d'aperçu du Worker chez Cloudflare ; ajoutez-y `/status`.)

Si tout fonctionne, vous voyez quelque chose comme ceci :

```json
{
  "missingSettings": [],
  "lastRun": { "at": "2026-11-30T10:05:00.000Z", "measurementsRead": 24, "uploaded": 15, "failed": 0 },
  "lastUploadedObservation": "2026-11-30T09:55:00.000Z"
}
```

Vos mesures devraient maintenant apparaître sur la page de votre station sur <https://wow.meteo.be>. La première
fois, les mesures plus anciennes sont envoyées par lots de 15 ; il peut donc falloir quelques passages avant que
la dernière mesure apparaisse. C'est tout : désormais, tout fonctionne tout seul.

## En cas de problème

Ouvrez la page de statut (étape 6) et regardez `missingSettings` et `lastRun.error`. Les messages eux-mêmes sont
en anglais.

| Ce que vous voyez | Ce qu'il faut faire |
|---|---|
| `missingSettings` contient un nom | Ce paramètre manque ou est mal orthographié. Vérifiez l'étape 5 (ou l'étape 4 pour `STATE`). |
| `lastRun` vaut encore `null` après 10 minutes | La planification manque. Vérifiez l'étape 5.2. |
| `Netatmo login failed` avec `invalid_grant` | Le refresh token Netatmo ne fonctionne plus. Créez-en un nouveau (étape 1.4) et remplacez la valeur de `NETATMO_REFRESH_TOKEN` (étape 5.1). |
| `Netatmo login failed` avec `invalid_client` | Vérifiez `NETATMO_CLIENT_ID` et `NETATMO_CLIENT_SECRET`. |
| `WOW-BE refused ... (HTTP 403)` | Vérifiez `WOWBE_AUTH_KEY`. |
| `WOW-BE refused ... (HTTP 422)` | Vérifiez `WOWBE_SITE_ID`. Le message indique quelle valeur WOW-BE n'accepte pas. |
| `HTTP 429` | Rien à faire : WOW-BE limite la vitesse d'envoi. Le reste suit au passage suivant. |
| `No Netatmo weather station found` | L'app Netatmo de l'étape 1 a été créée avec un compte sans station météo. |

Pour modifier un paramètre : **Settings → Variables and Secrets**, modifiez la valeur, **Deploy**.

## Bon à savoir

- **Gardez la planification à toutes les 5 minutes.** Netatmo ne mesure que toutes les 5 minutes, et le plan
  gratuit de Cloudflare autorise 1 000 écritures dans le stockage par jour. Toutes les minutes, il en faudrait
  1 440 et le Worker cesserait de fonctionner.
- **Passer à une nouvelle version :** ouvrez le Worker, **Edit code**, collez le nouveau `src/index.js`,
  **Deploy**. Vos paramètres, le stockage et la planification restent inchangés.
- **Lancer tout de suite** (facultatif) : ajoutez un secret supplémentaire `RUN_KEY` avec un mot de passe de
  votre choix. L'adresse `https://netatmo2wowbe.<your-subdomain>.workers.dev/run?key=<your RUN_KEY>` lance
  alors un passage immédiatement. Ne le faites pas plus de quelques fois par minute.
- **Logs :** sous **Settings → Observability**, activez **Workers Logs** pour voir chaque passage dans l'onglet
  **Observability** (ou **Logs**).
- **Coût :** tout tient dans le plan gratuit de Cloudflare.

---

## Pour les développeurs

### Fonctionnement

Toutes les 5 minutes, un Cron Trigger démarre le Worker. Celui-ci :

1. obtient un access token Netatmo via le grant refresh token (Netatmo n'accepte plus l'identifiant et le mot
   de passe). Netatmo fournit chaque fois un nouveau refresh token ; le plus récent est conservé dans KV. S'il
   ne fonctionne plus, le secret `NETATMO_REFRESH_TOKEN` est essayé aussi : mettre ce secret à jour suffit
   donc pour rétablir le fonctionnement ;
2. lit les mesures des 2 dernières heures : station de base (pression), module extérieur, anémomètre,
   pluviomètre (les modules intérieurs sont ignorés), ainsi que le cumul de pluie du jour ;
3. combine les mesures prises au même moment et calcule la pluie de la dernière heure ;
4. envoie à WOW-BE chaque observation plus récente que la dernière envoyée (au maximum 15 par passage) ;
5. enregistre tout dans une seule clé KV `state` : `{ refreshToken, lastUpload, lastRun }`. Une lecture KV et
   une écriture KV par passage. `lastRun` est ce qu'affiche `/status`.

Pour renvoyer tout ce qui date des 2 dernières heures, supprimez `lastUpload` de cette clé (ou supprimez la clé
et laissez-la se rabattre sur le secret `NETATMO_REFRESH_TOKEN`, qui doit alors être un token récent).

### Envoi vers WOW-BE

`POST https://wow.meteo.be/api/v2/send/wow` (form-encoded), l'endpoint du protocole WOW de
l'[API WOW-BE](https://wow.meteo.be/docs/api/). Paramètres : `siteid`, `siteAuthenticationKey`,
`softwaretype`, `dateutc` (`YYYY-MM-DD HH:MM:SS`, UTC) et les valeurs dans les unités WOW : `tempf`,
`humidity`, `baromin`, `rainin`, `dailyrainin`, `windspeedmph`, `winddir`, `windgustmph`, `windgustdir`.

Réponses : `200` enregistré, `403` mauvaise clé d'authentification (le passage s'arrête), `422` erreur de
validation, `429` limite de 20 requêtes par minute et par site (le passage s'arrête ; le reste est réessayé au
passage suivant).

### Installation en ligne de commande (Wrangler)

À la place des étapes 3 à 5 :

```sh
npm install
npx wrangler login
npx wrangler kv namespace create STATE   # put the returned id in wrangler.toml
npx wrangler secret put NETATMO_CLIENT_ID
npx wrangler secret put NETATMO_CLIENT_SECRET
npx wrangler secret put NETATMO_REFRESH_TOKEN
npx wrangler secret put WOWBE_SITE_ID
npx wrangler secret put WOWBE_AUTH_KEY
npx wrangler secret put RUN_KEY          # optional
npx wrangler deploy                      # also sets the KV binding and the cron trigger
```

Tests avec Netatmo et WOW-BE simulés : `npm test`. Test local du cron : `npm run dev`, puis ouvrez
`http://localhost:8787/__scheduled`.

### Utilisation du plan gratuit

Par passage : 1 lecture KV, 1 écriture KV, environ 7 requêtes vers Netatmo et au maximum 15 vers WOW-BE
(limite : 50), environ 1–2 ms de temps CPU (limite : 10 ms). Par jour, avec 288 passages : 288 écritures KV
(limite : 1 000).

### Différences avec la version Java

Ce projet a commencé comme un portage de [ekkelenkamp/netatmo2wow](https://github.com/ekkelenkamp/netatmo2wow),
qui envoie les données vers Met Office WOW.

| CLI Java (netatmo2wow) | Ce Worker |
|---|---|
| Envoie vers Met Office WOW (GET) | Envoie vers WOW-BE (`POST /api/v2/send/wow`) |
| Connexion Netatmo par e-mail et mot de passe | Refresh token, token renouvelé conservé dans KV |
| Tourne via cron sur votre propre ordinateur | Cloudflare Cron Trigger |
| Heure du dernier envoi dans les Java Preferences | Workers KV |
| `api.netatmo.net`, vérifications TLS désactivées | `api.netatmo.com`, TLS normal, Bearer token |
| Choisit les modules d'après le texte `data_type` | Choisit les modules par type ; les modules intérieurs sont ignorés |
| Une observation est perdue si un module n'a pas de mesure pour elle | Envoyée avec les valeurs disponibles |
| Une pluie journalière de `0` est envoyée en l'absence de pluviomètre | La pluie n'est envoyée que s'il y a un pluviomètre |
