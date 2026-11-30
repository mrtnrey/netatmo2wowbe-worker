# netatmo2wowbe

[English](README.md) · **Nederlands** · [Français](README.fr.md)

Stuur de metingen van je **Netatmo-weerstation** automatisch, elke 5 minuten, naar
**[WOW-BE](https://wow.meteo.be)**, de website voor weerwaarnemingen van het Koninklijk Meteorologisch Instituut
(KMI).

Het draait gratis bij Cloudflare, dus je hoeft geen computer aan te laten staan. Het verstuurt temperatuur,
luchtvochtigheid en luchtdruk, en ook neerslag en wind als je die modules hebt.

> **Nog niet getest op een echt station.** Tot nu toe is het alleen getest met gesimuleerde gegevens. Controleer
> na de installatie je stationspagina op <https://wow.meteo.be> en de statuspagina (stap 6).

> **Niet verbonden aan Netatmo.** Dit is een onafhankelijk project. Het is niet gemaakt, goedgekeurd of
> ondersteund door Netatmo. "Netatmo" is een handelsmerk van Netatmo en wordt hier alleen gebruikt om aan te
> geven met welke weerstations deze tool werkt.

## Wat je nodig hebt

- Een Netatmo-weerstation en het account dat je in de Netatmo-app gebruikt
- Een station dat geregistreerd is op <https://wow.meteo.be>
- Een gratis Cloudflare-account: registreer je op <https://dash.cloudflare.com/sign-up>
- Ongeveer 20 minuten

In stap 1 en 2 verzamel je **5 waarden**. Plak ze onderweg in een tekstbestand:
de Netatmo *client ID*, *client secret* en *refresh token*, en de WOW-BE *site-ID* en *authenticatiesleutel*.

## Stap 1: Netatmo-sleutels

1. Ga naar <https://dev.netatmo.com/apps> en log in met je gewone Netatmo-account.
2. Klik op **Create** om een nieuwe "app" te maken. Elke naam en beschrijving is goed (bijvoorbeeld
   `netatmo2wowbe`). Vul de verplichte velden in en sla op.
3. Kopieer op de pagina van de app de **client ID** en het **client secret**.
4. Lager op dezelfde pagina staat de **Token generator**. Kies de scope **`read_station`**, klik op
   **Generate Token** en aanvaard. Kopieer de **refresh token** (niet de access token).

Gebruik deze app alleen voor deze tool. Als een ander programma dezelfde app gebruikt, maken ze telkens elkaars
login ongeldig.

## Stap 2: WOW-BE-sleutels

Log in op <https://wow.meteo.be>, open de instellingenpagina van je station en kopieer de **site-ID** en de
**authenticatiesleutel**.

## Stap 3: Maak de Worker aan bij Cloudflare

1. Log in op <https://dash.cloudflare.com>.
2. Ga naar **Compute → Workers & Pages** en klik op **Create** → **Start with Hello World!**.
3. Geef hem de naam `netatmo2wowbe` en klik op **Deploy**.
4. Klik op **Edit code**. Wis alle code in `worker.js` en plak in de plaats de inhoud van
   [`src/index.js`](src/index.js) uit dit project. Klik op **Deploy**.

## Stap 4: Geef hem een plek om dingen te onthouden

De Worker heeft een kleine opslagruimte nodig (een "KV") om te onthouden wat hij al verstuurd heeft.

1. Ga naar **Storage & databases → Workers KV** en klik op **Create instance** (of **Create namespace**).
   Geef hem de naam `netatmo2wowbe-state`.
2. Ga terug naar je Worker (**Compute → Workers & Pages → netatmo2wowbe**). Open **Bindings** (of
   **Settings → Bindings**) en klik op **Add binding → KV namespace**.
3. **Variable name**: `STATE` (precies zo, in hoofdletters). **KV namespace**: `netatmo2wowbe-state`.
   Sla op.

## Stap 5: Vul je sleutels en het schema in

1. Open in je Worker **Settings → Variables and Secrets** en klik op **Add**. Voeg deze 5 toe, elk met type
   **Secret**. Typ de namen precies zoals hieronder:

   | Naam | Waarde |
   |---|---|
   | `NETATMO_CLIENT_ID` | Netatmo client ID (stap 1) |
   | `NETATMO_CLIENT_SECRET` | Netatmo client secret (stap 1) |
   | `NETATMO_REFRESH_TOKEN` | Netatmo refresh token (stap 1) |
   | `WOWBE_SITE_ID` | WOW-BE site-ID (stap 2) |
   | `WOWBE_AUTH_KEY` | WOW-BE authenticatiesleutel (stap 2) |

   Klik op **Deploy** om ze op te slaan.
2. Open **Settings → Trigger events** (in sommige versies: **Triggers → Cron Triggers**), klik op
   **Add → Cron Triggers**, kies **Custom** en vul `*/5 * * * *` in. Dat betekent "elke 5 minuten". Sla op.

## Stap 6: Controleer of het werkt

Wacht 5 minuten en open dan de statuspagina van je Worker in je browser:

`https://netatmo2wowbe.<your-subdomain>.workers.dev/status`

(Het exacte adres vind je op de overzichtspagina van de Worker bij Cloudflare; zet er `/status` achter.)

Als alles werkt, zie je zoiets:

```json
{
  "missingSettings": [],
  "lastRun": { "at": "2026-11-30T10:05:00.000Z", "measurementsRead": 24, "uploaded": 15, "failed": 0 },
  "lastUploadedObservation": "2026-11-30T09:55:00.000Z"
}
```

Je metingen zouden nu op je stationspagina op <https://wow.meteo.be> moeten verschijnen. De eerste keer worden
oudere metingen in groepjes van 15 verstuurd, dus het kan een paar runs duren voor de laatste meting er staat.
Dat is alles: vanaf nu werkt het vanzelf.

## Als er iets misgaat

Open de statuspagina (stap 6) en kijk naar `missingSettings` en `lastRun.error`. De meldingen zelf zijn in het
Engels.

| Wat je ziet | Wat je moet doen |
|---|---|
| `missingSettings` toont een naam | Die instelling ontbreekt of is verkeerd gespeld. Controleer stap 5 (of stap 4 voor `STATE`). |
| `lastRun` is na 10 minuten nog `null` | Het schema ontbreekt. Controleer stap 5.2. |
| `Netatmo login failed` met `invalid_grant` | De Netatmo refresh token werkt niet meer. Maak een nieuwe aan (stap 1.4) en vervang de waarde van `NETATMO_REFRESH_TOKEN` (stap 5.1). |
| `Netatmo login failed` met `invalid_client` | Controleer `NETATMO_CLIENT_ID` en `NETATMO_CLIENT_SECRET`. |
| `WOW-BE refused ... (HTTP 403)` | Controleer `WOWBE_AUTH_KEY`. |
| `WOW-BE refused ... (HTTP 422)` | Controleer `WOWBE_SITE_ID`. De melding zegt welke waarde WOW-BE niet aanvaardt. |
| `HTTP 429` | Niets te doen: WOW-BE beperkt hoe snel je mag versturen. De rest volgt bij de volgende run. |
| `No Netatmo weather station found` | De Netatmo-app uit stap 1 is gemaakt met een account zonder weerstation. |

Een instelling wijzigen: **Settings → Variables and Secrets**, pas de waarde aan, **Deploy**.

## Goed om te weten

- **Laat het schema op elke 5 minuten staan.** Netatmo meet maar om de 5 minuten, en het gratis plan van
  Cloudflare laat 1.000 schrijfacties naar de opslag per dag toe. Elke minuut zou er 1.440 gebruiken, en dan
  stopt de Worker met werken.
- **Bijwerken naar een nieuwe versie:** open de Worker, **Edit code**, plak de nieuwe `src/index.js`,
  **Deploy**. Je instellingen, opslag en schema blijven zoals ze zijn.
- **Nu meteen uitvoeren** (optioneel): voeg nog een secret `RUN_KEY` toe met een wachtwoord naar keuze. Dan
  voert `https://netatmo2wowbe.<your-subdomain>.workers.dev/run?key=<your RUN_KEY>` het meteen uit.
  Doe dat niet meer dan een paar keer per minuut.
- **Logs:** zet onder **Settings → Observability** de optie **Workers Logs** aan om elke run te zien op het
  tabblad **Observability** (of **Logs**).
- **Kosten:** alles past in het gratis plan van Cloudflare.

---

## Voor ontwikkelaars

### Hoe het werkt

Elke 5 minuten start een Cron Trigger de Worker. Die:

1. haalt een Netatmo-access token op met de refresh-token-grant (Netatmo aanvaardt geen gebruikersnaam en
   wachtwoord meer). Netatmo geeft telkens een nieuwe refresh token; de nieuwste wordt in KV bewaard. Als die
   niet meer werkt, wordt ook het secret `NETATMO_REFRESH_TOKEN` geprobeerd, dus dat secret bijwerken volstaat
   om te herstellen;
2. leest de metingen van de laatste 2 uur: basisstation (luchtdruk), buitenmodule, windmeter, regenmeter
   (binnenmodules worden overgeslagen), en het neerslagtotaal van vandaag;
3. combineert metingen van hetzelfde tijdstip en berekent de neerslag van het laatste uur;
4. stuurt elke waarneming die nieuwer is dan de laatst verstuurde naar WOW-BE (maximaal 15 per run);
5. bewaart alles in één KV-sleutel `state`: `{ refreshToken, lastUpload, lastRun }`. Eén KV-leesactie en
   één KV-schrijfactie per run. `lastRun` is wat `/status` toont.

Om alles van de laatste 2 uur opnieuw te versturen, verwijder je `lastUpload` uit die sleutel (of verwijder je
de sleutel en laat je hem terugvallen op het secret `NETATMO_REFRESH_TOKEN`, dat dan een verse token moet zijn).

### Upload naar WOW-BE

`POST https://wow.meteo.be/api/v2/send/wow` (form-encoded), het WOW-protocol-endpoint van de
[WOW-BE API](https://wow.meteo.be/docs/api/). Parameters: `siteid`, `siteAuthenticationKey`, `softwaretype`,
`dateutc` (`YYYY-MM-DD HH:MM:SS`, UTC) en de waarden in WOW-eenheden: `tempf`, `humidity`, `baromin`, `rainin`,
`dailyrainin`, `windspeedmph`, `winddir`, `windgustmph`, `windgustdir`.

Antwoorden: `200` opgeslagen, `403` verkeerde authenticatiesleutel (de run stopt), `422` validatiefout, `429`
limiet van 20 verzoeken per minuut per site (de run stopt; de rest wordt bij de volgende run opnieuw geprobeerd).

### Installatie via de command line (Wrangler)

In plaats van stap 3 tot 5:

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

Tests met gesimuleerde Netatmo en WOW-BE: `npm test`. Lokale cron-test: `npm run dev`, open dan
`http://localhost:8787/__scheduled`.

### Gebruik van het gratis plan

Per run: 1 KV-leesactie, 1 KV-schrijfactie, ongeveer 7 verzoeken naar Netatmo en maximaal 15 naar WOW-BE
(limiet: 50), ongeveer 1–2 ms CPU-tijd (limiet: 10 ms). Per dag bij 288 runs: 288 KV-schrijfacties (limiet: 1.000).

### Verschillen met de Java-versie

Dit project begon als port van [ekkelenkamp/netatmo2wow](https://github.com/ekkelenkamp/netatmo2wow), dat naar
Met Office WOW uploadt.

| Java CLI (netatmo2wow) | Deze Worker |
|---|---|
| Uploadt naar Met Office WOW (GET) | Uploadt naar WOW-BE (`POST /api/v2/send/wow`) |
| Netatmo-login met e-mail en wachtwoord | Refresh token, vernieuwde token bewaard in KV |
| Draait via cron op je eigen computer | Cloudflare Cron Trigger |
| Tijdstip van laatste upload in Java Preferences | Workers KV |
| `api.netatmo.net`, TLS-controles uitgeschakeld | `api.netatmo.com`, normale TLS, Bearer token |
| Kiest modules op basis van de `data_type`-tekst | Kiest modules op type; binnenmodules worden overgeslagen |
| Een waarneming valt weg als één module er geen meting voor heeft | Verstuurd met de beschikbare waarden |
| Dagneerslag `0` wordt verstuurd als er geen regenmeter is | Neerslag wordt alleen verstuurd als er een regenmeter is |
