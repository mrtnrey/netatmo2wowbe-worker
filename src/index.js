/**
 * netatmo2wowbe: a Cloudflare Worker that sends the observations of your Netatmo
 * weather station to WOW-BE (https://wow.meteo.be) every 5 minutes.
 * Setup: see README.md. Based on https://github.com/ekkelenkamp/netatmo2wow.
 *
 * Settings (Worker → Settings → Variables and Secrets, all of type Secret):
 *   NETATMO_CLIENT_ID, NETATMO_CLIENT_SECRET, NETATMO_REFRESH_TOKEN,
 *   WOWBE_SITE_ID, WOWBE_AUTH_KEY,
 *   RUN_KEY (optional: lets you start a run by opening /run?key=...)
 * Binding: a KV namespace with the variable name STATE.
 */

const SOFTWARE_TYPE = "Netatmo2WowBE Worker 1.2";
const NETATMO_API = "https://api.netatmo.com";
const WOWBE_URL = "https://wow.meteo.be/api/v2/send/wow";

const HOUR_MS = 60 * 60 * 1000;
const READ_WINDOW_MS = 2 * HOUR_MS; // read 2 hours, so "rain last hour" can be calculated
const MAX_UPLOADS_PER_RUN = 15; // WOW-BE accepts at most 20 uploads per minute per site
const SAME_TIME_MS = 2 * 60 * 1000; // module readings less than 2 minutes apart belong together
const STATE_KEY = "state"; // KV key holding { refreshToken, lastUpload, lastRun }

const REQUIRED_SETTINGS = [
  "NETATMO_CLIENT_ID",
  "NETATMO_CLIENT_SECRET",
  "NETATMO_REFRESH_TOKEN",
  "WOWBE_SITE_ID",
  "WOWBE_AUTH_KEY",
];

// The Netatmo modules we read and what we read from them. Indoor modules are skipped.
const MODULE_MEASURES = {
  NAModule1: ["Temperature", "Humidity"], // outdoor module
  NAModule2: ["WindStrength", "WindAngle", "GustStrength", "GustAngle"], // wind gauge
  NAModule3: ["Rain"], // rain gauge
};

// Extra advice added to WOW-BE error messages.
const WOWBE_HINTS = {
  403: " → Check the WOWBE_AUTH_KEY setting.",
  422: " → Check the WOWBE_SITE_ID setting.",
  429: " → Too many uploads; the rest is sent on the next run.",
};

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env).then((result) => console.log(JSON.stringify(result))));
  },

  async fetch(request, env) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === "/status") return Response.json(await status(env));
    if (pathname === "/run") {
      if (!env.RUN_KEY || searchParams.get("key") !== env.RUN_KEY) {
        return new Response("Forbidden", { status: 403 });
      }
      try {
        return Response.json(await run(env));
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    }
    return new Response("netatmo2wowbe is running. Open /status to see the last run.");
  },
};

export async function run(env) {
  const missing = missingSettings(env);
  if (missing.length) throw new Error(`Missing settings: ${missing.join(", ")}`);

  const state = (await env.STATE.get(STATE_KEY, "json")) || {};
  state.lastRun = { at: new Date().toISOString() };
  try {
    const token = await getAccessToken(env, state);
    const measures = await downloadMeasures(token);
    Object.assign(state.lastRun, await uploadToWowBe(env, measures, state));
  } catch (e) {
    state.lastRun.error = e.message;
    throw e;
  } finally {
    // Always save: Netatmo may have given us a new refresh token.
    await env.STATE.put(STATE_KEY, JSON.stringify(state));
  }
  return { ...state.lastRun, lastUploadedObservation: isoTime(state.lastUpload) };
}

async function status(env) {
  const state = (env.STATE && (await env.STATE.get(STATE_KEY, "json"))) || {};
  return {
    missingSettings: missingSettings(env),
    lastRun: state.lastRun || null,
    lastUploadedObservation: isoTime(state.lastUpload),
  };
}

function missingSettings(env) {
  const missing = REQUIRED_SETTINGS.filter((name) => !env[name]);
  if (!env.STATE) missing.push("STATE (KV namespace binding)");
  return missing;
}

// ---------------------------------------------------------------------------
// Netatmo
// ---------------------------------------------------------------------------

/**
 * Netatmo gives a new refresh token on every refresh; the newest one is kept in
 * state. NETATMO_REFRESH_TOKEN is the first one, and is also tried when the
 * stored one stops working (so pasting a fresh token in the settings is enough).
 */
async function getAccessToken(env, state) {
  const candidates = [...new Set([state.refreshToken, env.NETATMO_REFRESH_TOKEN])].filter(Boolean);
  let error;
  for (const refreshToken of candidates) {
    const res = await fetch(`${NETATMO_API}/oauth2/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: env.NETATMO_CLIENT_ID,
        client_secret: env.NETATMO_CLIENT_SECRET,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.access_token) {
      state.refreshToken = json.refresh_token || refreshToken;
      return json.access_token;
    }
    error = `Netatmo login failed (HTTP ${res.status}): ${JSON.stringify(json)}`;
  }
  throw new Error(
    `${error} → Generate a new refresh token on dev.netatmo.com and paste it in the ` +
      `NETATMO_REFRESH_TOKEN setting. Also check NETATMO_CLIENT_ID and NETATMO_CLIENT_SECRET.`
  );
}

async function netatmoGet(token, path, params = {}) {
  const res = await fetch(`${NETATMO_API}${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Netatmo ${path} failed (HTTP ${res.status}): ${JSON.stringify(json)}`);
  return json;
}

/** Returns [{ timestamp, temperature, humidity, ... }]: one entry per Netatmo time step. */
async function getMeasures(token, params, types) {
  const { body } = await netatmoGet(token, "/api/getmeasure", {
    ...params,
    type: types.join(","),
    optimize: "false",
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) return [];
  return Object.entries(body).map(([seconds, values]) => {
    const m = { timestamp: Number(seconds) * 1000 };
    types.forEach((type, i) => {
      // "WindStrength" -> m.windStrength
      if (values[i] != null) m[type[0].toLowerCase() + type.slice(1)] = Number(values[i]);
    });
    return m;
  });
}

export async function downloadMeasures(token) {
  const { body } = await netatmoGet(token, "/api/getstationsdata");
  const station = body?.devices?.[0];
  if (!station) throw new Error("No Netatmo weather station found on this Netatmo account");

  const base = {
    device_id: station._id,
    scale: "max",
    date_begin: Math.floor((Date.now() - READ_WINDOW_MS) / 1000),
  };
  // The base station measures pressure; the outdoor, wind and rain modules add their values.
  const measures = await getMeasures(token, base, ["Pressure"]);
  let dailyRain;
  for (const module of station.modules || []) {
    const types = MODULE_MEASURES[module.type];
    if (!types) continue;
    const params = { ...base, module_id: module._id };
    mergeMeasures(measures, await getMeasures(token, params, types));
    if (module.type === "NAModule3") {
      const daily = await getMeasures(token, { ...params, scale: "1day", date_end: "last" }, ["sum_rain"]);
      dailyRain = daily.at(-1)?.sum_rain;
    }
  }

  measures.sort((a, b) => a.timestamp - b.timestamp);
  calculateRainLastHour(measures);
  if (dailyRain !== undefined) for (const m of measures) m.dailyRain = dailyRain;
  return measures;
}

/** Adds the values of one module to the measures taken at (almost) the same time. */
export function mergeMeasures(measures, moduleMeasures) {
  for (const m of measures) {
    const match = moduleMeasures.find((n) => Math.abs(n.timestamp - m.timestamp) < SAME_TIME_MS);
    if (!match) continue;
    for (const [field, value] of Object.entries(match)) {
      if (field !== "timestamp") m[field] = value;
    }
  }
}

/** Netatmo gives rain per 5 minutes; WOW wants the total of the last hour. */
export function calculateRainLastHour(measures) {
  const firstTimestamp = measures[0]?.timestamp;
  for (const m of measures) {
    if (m.rain === undefined || m.timestamp - firstTimestamp < HOUR_MS) continue; // not a full hour of data
    m.rainLastHour = measures
      .filter((o) => o.timestamp > m.timestamp - HOUR_MS && o.timestamp <= m.timestamp)
      .reduce((sum, o) => sum + (o.rain ?? 0), 0);
  }
}

// ---------------------------------------------------------------------------
// WOW-BE (WOW protocol: same parameters and units as Met Office WOW)
// ---------------------------------------------------------------------------

const HPA_PER_INHG = 33.8639;
const MM_PER_INCH = 25.4;
const KMH_PER_MPH = 1.609344;

/**
 * Converts to WOW units. The number of decimals keeps Netatmo's resolution after
 * WOW-BE converts back: 0.01 °F ≈ 0.006 °C, 0.001 inHg ≈ 0.03 hPa (0.01 inHg would
 * be 0.34 hPa), 0.001 in ≈ 0.03 mm, 0.001 mph ≈ 0.002 km/h.
 */
export function wowParameters(m) {
  const p = { dateutc: dateUtc(m.timestamp) };
  const add = (name, value, decimals, convert = (x) => x) => {
    if (value !== undefined) p[name] = String(Number(convert(value).toFixed(decimals)));
  };
  add("tempf", m.temperature, 2, (celsius) => (celsius * 9) / 5 + 32);
  add("humidity", m.humidity, 0);
  add("baromin", m.pressure, 3, (hPa) => hPa / HPA_PER_INHG);
  add("rainin", m.rainLastHour, 3, (mm) => mm / MM_PER_INCH);
  add("dailyrainin", m.dailyRain, 3, (mm) => mm / MM_PER_INCH);
  add("windspeedmph", m.windStrength, 3, (kmh) => kmh / KMH_PER_MPH);
  add("winddir", m.windAngle, 0);
  add("windgustmph", m.gustStrength, 3, (kmh) => kmh / KMH_PER_MPH);
  add("windgustdir", m.gustAngle, 0);
  return p;
}

async function uploadToWowBe(env, measures, state) {
  const result = { measurementsRead: measures.length, uploaded: 0, failed: 0 };
  const pending = measures.filter((m) => m.timestamp > (state.lastUpload || 0) && m.temperature !== undefined);

  for (const m of pending.slice(0, MAX_UPLOADS_PER_RUN)) {
    const res = await fetch(WOWBE_URL, {
      method: "POST",
      headers: { Accept: "application/json" },
      body: new URLSearchParams({
        siteid: env.WOWBE_SITE_ID,
        siteAuthenticationKey: env.WOWBE_AUTH_KEY,
        softwaretype: SOFTWARE_TYPE,
        ...wowParameters(m),
      }),
    });
    if (res.ok) {
      result.uploaded++;
      state.lastUpload = m.timestamp;
      continue;
    }
    result.failed++;
    const text = (await res.text().catch(() => "")).slice(0, 300);
    result.error = `WOW-BE refused the observation of ${dateUtc(m.timestamp)} (HTTP ${res.status}): ${text}${WOWBE_HINTS[res.status] || ""}`;
    console.warn(result.error);
    // Wrong key or rate limited: stop now and try the same observations again next run.
    if (res.status === 403 || res.status === 429) break;
  }
  return result;
}

const dateUtc = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " "); // YYYY-MM-DD HH:MM:SS
const isoTime = (ms) => (ms ? new Date(ms).toISOString() : null);
