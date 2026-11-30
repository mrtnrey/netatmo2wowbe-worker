# netatmo2wowbe

**English** · [Nederlands](README.nl.md) · [Français](README.fr.md)

Send the measurements of your **Netatmo weather station** to **[WOW-BE](https://wow.meteo.be)**, the weather
observation website of the Belgian RMI (KMI/IRM), automatically, every 5 minutes.

It runs for free on Cloudflare, so you don't need to keep a computer switched on. It sends temperature,
humidity, air pressure and, if you have those modules, rain and wind.

> **Not tested on a real station yet.** So far it has only been tested with simulated data. After setting it
> up, check your station page on <https://wow.meteo.be> and the status page (step 6).

> **Not affiliated with Netatmo.** This is an independent project. It is not made, endorsed or supported by
> Netatmo. "Netatmo" is a trademark of Netatmo and is only used here to say which weather stations this tool
> works with.

## What you need

- A Netatmo weather station and the account you use in the Netatmo app
- A station registered on <https://wow.meteo.be>
- A free Cloudflare account: sign up at <https://dash.cloudflare.com/sign-up>
- About 20 minutes

You will collect **5 values** in steps 1 and 2. Paste them into a text file while you go:
Netatmo *client ID*, *client secret* and *refresh token*, and WOW-BE *site ID* and *authentication key*.

## Step 1: Netatmo keys

1. Go to <https://dev.netatmo.com/apps> and log in with your normal Netatmo account.
2. Click **Create** to make a new "app". Any name and description are fine (for example `netatmo2wowbe`).
   Fill in the required fields and save.
3. On the app page, copy the **client ID** and the **client secret**.
4. Lower on the same page, find the **Token generator**. Select the scope **`read_station`**, click
   **Generate Token** and accept. Copy the **refresh token** (not the access token).

Use this app only for this tool. If another program uses the same app, they keep breaking each other's login.

## Step 2: WOW-BE keys

Log in at <https://wow.meteo.be>, open your station's settings page and copy the **site ID** and the
**authentication key**.

## Step 3: Create the Worker on Cloudflare

1. Log in at <https://dash.cloudflare.com>.
2. Go to **Compute → Workers & Pages**, click **Create** → **Start with Hello World!**.
3. Name it `netatmo2wowbe` and click **Deploy**.
4. Click **Edit code**. Delete all the code in `worker.js` and paste the content of
   [`src/index.js`](src/index.js) from this project instead. Click **Deploy**.

## Step 4: Give it a place to remember things

The Worker needs a small storage space (called "KV") to remember what it has already sent.

1. Go to **Storage & databases → Workers KV** and click **Create instance** (or **Create namespace**).
   Name it `netatmo2wowbe-state`.
2. Go back to your Worker (**Compute → Workers & Pages → netatmo2wowbe**). Open **Bindings** (or
   **Settings → Bindings**), click **Add binding → KV namespace**.
3. **Variable name**: `STATE` (exactly like this, in capitals). **KV namespace**: `netatmo2wowbe-state`.
   Save.

## Step 5: Enter your keys and the schedule

1. In your Worker, open **Settings → Variables and Secrets** and click **Add**. Add these 5, each with type
   **Secret**. The names must be typed exactly like this:

   | Name | Value |
   |---|---|
   | `NETATMO_CLIENT_ID` | Netatmo client ID (step 1) |
   | `NETATMO_CLIENT_SECRET` | Netatmo client secret (step 1) |
   | `NETATMO_REFRESH_TOKEN` | Netatmo refresh token (step 1) |
   | `WOWBE_SITE_ID` | WOW-BE site ID (step 2) |
   | `WOWBE_AUTH_KEY` | WOW-BE authentication key (step 2) |

   Click **Deploy** to save them.
2. Open **Settings → Trigger events** (in some versions: **Triggers → Cron Triggers**), click
   **Add → Cron Triggers**, choose **Custom** and enter `*/5 * * * *`. This means "every 5 minutes". Save.

## Step 6: Check that it works

Wait 5 minutes, then open the status page of your Worker in your browser:

`https://netatmo2wowbe.<your-subdomain>.workers.dev/status`

(You can find the exact address on the Worker's overview page in Cloudflare; add `/status` to it.)

When everything works, you see something like this:

```json
{
  "missingSettings": [],
  "lastRun": { "at": "2026-11-30T10:05:00.000Z", "measurementsRead": 24, "uploaded": 15, "failed": 0 },
  "lastUploadedObservation": "2026-11-30T09:55:00.000Z"
}
```

Your measurements should now appear on your station page on <https://wow.meteo.be>. The first run sends
older measurements in batches of 15, so it can take a few runs before the latest one is there. That's all;
from now on it runs by itself.

## If something goes wrong

Open the status page (step 6) and look at `missingSettings` and `lastRun.error`.

| What you see | What to do |
|---|---|
| `missingSettings` lists a name | That setting is missing or misspelled. Check step 5 (or step 4 for `STATE`). |
| `lastRun` is `null` after 10 minutes | The schedule is missing. Check step 5.2. |
| `Netatmo login failed` with `invalid_grant` | The Netatmo refresh token no longer works. Make a new one (step 1.4) and replace the value of `NETATMO_REFRESH_TOKEN` (step 5.1). |
| `Netatmo login failed` with `invalid_client` | Check `NETATMO_CLIENT_ID` and `NETATMO_CLIENT_SECRET`. |
| `WOW-BE refused ... (HTTP 403)` | Check `WOWBE_AUTH_KEY`. |
| `WOW-BE refused ... (HTTP 422)` | Check `WOWBE_SITE_ID`. The message says which value WOW-BE does not accept. |
| `HTTP 429` | Nothing to do: WOW-BE limits how fast you can send. The rest follows on the next run. |
| `No Netatmo weather station found` | The Netatmo app from step 1 was made with an account that has no weather station. |

To change a setting: **Settings → Variables and Secrets**, edit the value, **Deploy**.

## Good to know

- **Keep the schedule at every 5 minutes.** Netatmo only measures every 5 minutes, and Cloudflare's free plan
  allows 1,000 storage writes per day. Every minute would use 1,440 and the Worker would stop working.
- **Updating to a new version:** open the Worker, **Edit code**, paste the new `src/index.js`, **Deploy**.
  Your settings, storage and schedule stay as they are.
- **Run it right now** (optional): add one more secret `RUN_KEY` with any password you choose. Then
  `https://netatmo2wowbe.<your-subdomain>.workers.dev/run?key=<your RUN_KEY>` runs it immediately.
  Don't do this more than a few times per minute.
- **Logs:** under **Settings → Observability**, turn on **Workers Logs** to see every run on the
  **Observability** (or **Logs**) tab.
- **Cost:** everything fits in Cloudflare's free plan.

---

## For developers

### How it works

Every 5 minutes a Cron Trigger starts the Worker. It:

1. gets a Netatmo access token with the refresh-token grant (Netatmo no longer accepts username/password).
   Netatmo gives a new refresh token every time; the newest one is kept in KV. If it stops working,
   the `NETATMO_REFRESH_TOKEN` secret is tried as well, so updating that secret is enough to recover;
2. reads the last 2 hours of measurements: base station (pressure), outdoor module, wind gauge, rain gauge
   (indoor modules are skipped), and today's rain total;
3. combines readings taken at the same time, and calculates the rain of the last hour;
4. sends every observation newer than the last uploaded one to WOW-BE (at most 15 per run);
5. saves everything in a single KV key `state`: `{ refreshToken, lastUpload, lastRun }`. One KV read and
   one KV write per run. `lastRun` is what `/status` shows.

To send everything of the last 2 hours again, delete `lastUpload` from that key (or delete the key and let
it fall back to the `NETATMO_REFRESH_TOKEN` secret, which then has to be a fresh token).

### WOW-BE upload

`POST https://wow.meteo.be/api/v2/send/wow` (form-encoded), the WOW protocol endpoint of the
[WOW-BE API](https://wow.meteo.be/docs/api/). Parameters: `siteid`, `siteAuthenticationKey`, `softwaretype`,
`dateutc` (`YYYY-MM-DD HH:MM:SS`, UTC) and the values in WOW units: `tempf`, `humidity`, `baromin`, `rainin`,
`dailyrainin`, `windspeedmph`, `winddir`, `windgustmph`, `windgustdir`.

Replies: `200` stored, `403` wrong authentication key (run stops), `422` validation error, `429` rate limit
of 20 requests per minute per site (run stops; the rest is retried next run).

### Command line setup (Wrangler)

Instead of steps 3 to 5:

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

Tests with simulated Netatmo and WOW-BE: `npm test`. Local cron test: `npm run dev`, then open
`http://localhost:8787/__scheduled`.

### Free plan usage

Per run: 1 KV read, 1 KV write, about 7 requests to Netatmo and at most 15 to WOW-BE (limit: 50), about
1–2 ms CPU (limit: 10 ms). Per day at 288 runs: 288 KV writes (limit: 1,000).

### Changes compared with the Java version

This started as a port of [ekkelenkamp/netatmo2wow](https://github.com/ekkelenkamp/netatmo2wow), which
uploads to Met Office WOW.

| Java CLI (netatmo2wow) | This Worker |
|---|---|
| Uploads to Met Office WOW (GET) | Uploads to WOW-BE (`POST /api/v2/send/wow`) |
| Netatmo email + password login | Refresh token, rotated token saved in KV |
| Runs from cron on your own machine | Cloudflare Cron Trigger |
| Last upload time in Java Preferences | Workers KV |
| `api.netatmo.net`, TLS checks disabled | `api.netatmo.com`, normal TLS, Bearer token |
| Picks modules by `data_type` string | Picks modules by type; indoor modules are skipped |
| An observation is dropped when one module has no reading for it | Sent with the values that are available |
| Daily rain `0` is sent when there is no rain gauge | Rain is only sent when there is a rain gauge |
