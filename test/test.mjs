// Offline test: mocks Netatmo + WOW-BE + KV and runs one full cycle.
import assert from "node:assert/strict";
import worker, { run } from "../src/index.js";

const now = Math.floor(Date.now() / 1000);
const t = (minAgo) => String(now - minAgo * 60);

const kv = new Map();
const env = {
  STATE: {
    get: async (k, type) => {
      const v = kv.get(k) ?? null;
      return type === "json" && v ? JSON.parse(v) : v;
    },
    put: async (k, v) => void kv.set(k, v),
  },
  NETATMO_CLIENT_ID: "cid",
  NETATMO_CLIENT_SECRET: "secret",
  NETATMO_REFRESH_TOKEN: "rt-seed",
  WOWBE_SITE_ID: "abc123",
  WOWBE_AUTH_KEY: "999999",
  RUN_KEY: "k",
};

const state = () => JSON.parse(kv.get("state") ?? "{}");
const wowCalls = [];
let rateLimited = false;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
  if (url.pathname === "/oauth2/token") {
    const body = new URLSearchParams(init.body);
    assert.equal(body.get("grant_type"), "refresh_token");
    return json({ access_token: "at", refresh_token: "rt-rotated-" + body.get("refresh_token") });
  }
  if (url.pathname === "/api/getstationsdata") {
    return json({
      body: {
        devices: [
          {
            _id: "dev1",
            modules: [
              { _id: "out", type: "NAModule1", data_type: ["Temperature", "Humidity"] },
              { _id: "rain", type: "NAModule3", data_type: ["Rain"] },
              { _id: "wind", type: "NAModule2", data_type: ["Wind"] },
              { _id: "indoor", type: "NAModule4", data_type: ["Temperature", "CO2", "Humidity"] },
            ],
          },
        ],
      },
    });
  }
  if (url.pathname === "/api/getmeasure") {
    const type = url.searchParams.get("type");
    const mins = [90, 85, 80, 60, 55, 30, 25, 5, 0];
    const body = {};
    if (type === "sum_rain") return json({ body: { [t(0)]: [4.2] } });
    for (const m of mins) {
      const ts = String(Number(t(m)) + (type === "Pressure" ? 0 : 30)); // modules 30s offset
      if (type === "Pressure") body[ts] = [1013.2];
      if (type === "Temperature,Humidity") body[ts] = [12.5, 80];
      if (type === "Rain") body[ts] = [0.101];
      if (type.startsWith("Wind")) body[ts] = [10, 200, 18, 210];
    }
    return json({ body });
  }
  if (url.hostname === "wow.meteo.be" && url.pathname === "/api/v2/send/wow") {
    assert.equal(init.method, "POST");
    wowCalls.push(new URLSearchParams(init.body));
    return new Response("{}", { status: rateLimited ? 429 : 200 });
  }
  throw new Error("Unexpected fetch " + url);
};

const r1 = await run(env);
console.log("run 1:", r1);
assert.equal(r1.measurementsRead, 9);
assert.equal(r1.uploaded, 9);
assert.equal(state().refreshToken, "rt-rotated-rt-seed");

const last = wowCalls.at(-1);
console.log("last WOW-BE upload:", Object.fromEntries(last));
assert.equal(last.get("siteid"), "abc123");
assert.equal(last.get("siteAuthenticationKey"), "999999");
assert.equal(last.get("tempf"), "54.5");
assert.equal(last.get("humidity"), "80");
assert.equal(last.get("baromin"), "29.92");
assert.equal(last.get("windspeedmph"), "6.22");
assert.equal(last.get("winddir"), "200");
assert.equal(last.get("windgustmph"), "11.19");
assert.equal(last.get("dailyrainin"), "0.17");
assert.equal(last.get("rainin"), "0.02"); // 5 x 0.101 mm in the last hour
assert.equal(wowCalls[0].get("rainin"), null); // oldest observation: no full hour of data
assert.match(last.get("dateutc"), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);

// Second run: nothing new -> no uploads, and the rotated token from KV is used.
wowCalls.length = 0;
const r2 = await run(env);
console.log("run 2:", r2);
assert.equal(r2.uploaded, 0);
assert.equal(state().refreshToken, "rt-rotated-rt-rotated-rt-seed");

// Rate limit: a 429 stops the run and does not advance lastUpload.
kv.set("state", JSON.stringify({ ...state(), lastUpload: undefined }));
rateLimited = true;
wowCalls.length = 0;
const r3 = await run(env);
console.log("run 3 (429):", r3);
assert.equal(wowCalls.length, 1);
assert.equal(r3.uploaded, 0);
assert.equal(r3.failed, 1);
assert.equal(state().lastUpload, undefined);
assert.match(state().lastRun.error, /HTTP 429/);
rateLimited = false;

// /status shows the last run and missing settings
const status = await (await worker.fetch(new Request("https://x/status"), env)).json();
console.log("status:", status);
assert.deepEqual(status.missingSettings, []);
assert.equal(status.lastRun.failed, 1);
const noKey = await (await worker.fetch(new Request("https://x/status"), { ...env, WOWBE_AUTH_KEY: "" })).json();
assert.deepEqual(noKey.missingSettings, ["WOWBE_AUTH_KEY"]);

// Manual endpoint is protected
const forbidden = await worker.fetch(new Request("https://x/run?key=wrong"), env);
assert.equal(forbidden.status, 403);

console.log("All tests passed");
