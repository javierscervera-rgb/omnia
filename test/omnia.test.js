import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const U = "https://omnia.sansebastianmartir.es";
let permitido, llamadas;
const env = (extra = {}) => ({
  CLAVE_OMNIA: "clave de prueba", SECRETO_SESION: "s3creto",
  INTENTOS: { limit: async () => ({ success: permitido }) },
  ASSETS: { fetch: async (r) => new Response("ARCHIVO " + new URL(r.url).pathname) }, ...extra,
});
const conMac = (responder, extra) => env({ MAC: { fetch: async (url, o) => { llamadas.push({ url, o }); return responder(url, o); } }, ...extra });
const pide = (e, ruta, o) => worker.fetch(new Request(U + ruta, o), e);
const entra = (e, clave) => pide(e, "/entrar", { method: "POST", body: new URLSearchParams({ clave }) });
const cookie = async (e) => (await entra(e, "clave de prueba")).headers.get("Set-Cookie").split(";")[0];
const ver = (e, c, camara, oferta = "v=0") => pide(e, "/api/camaras/ver", { method: "POST", headers: { Cookie: c }, body: JSON.stringify({ camara, oferta }) });

beforeEach(() => { permitido = true; llamadas = []; });

test("sin sesión no se sirve ningún archivo ni dato", async () => {
  for (const r of ["/", "/index.html", "/camaras.js", "/no-existe"]) {
    const x = await pide(env(), r); assert.equal(x.status, 401); assert.doesNotMatch(await x.text(), /ARCHIVO/);
  }
  const e = conMac(() => new Response("x"));
  assert.equal((await pide(e, "/api/camaras")).status, 401);
  assert.equal((await ver(e, "x=1", "Altar")).status, 401);
  assert.equal(llamadas.length, 0);
});
test("sin contraseña configurada queda cerrada", async () => {
  for (const x of [{ CLAVE_OMNIA: "" }, { SECRETO_SESION: undefined }]) {
    assert.equal((await pide(env(x), "/")).status, 503);
    assert.equal((await entra(env(x), "")).status, 503);
  }
});
test("la contraseña correcta abre y la incorrecta no", async () => {
  const mal = await entra(env(), "otra"); assert.equal(mal.status, 401); assert.equal(mal.headers.get("Set-Cookie"), null);
  const bien = await entra(env(), "clave de prueba"); assert.equal(bien.status, 303);
  assert.match(bien.headers.get("Set-Cookie"), /HttpOnly; Secure; SameSite=Lax/);
  const r = await pide(env(), "/", { headers: { Cookie: await cookie(env()) } });
  assert.equal(await r.text(), "ARCHIVO /"); assert.match(r.headers.get("Cache-Control"), /no-store/);
});
test("límite de intentos", async () => { permitido = false; assert.equal((await entra(env(), "clave de prueba")).status, 429); });
test("cookie falsa, caducada o de otra contraseña no vale", async () => {
  const c = await cookie(env());
  const otra = c.replace(/=(\d+)/, (_, n) => `=${+n + 1}`);
  const con = (e, k) => pide(e, "/", { headers: { Cookie: k } }).then((r) => r.status);
  assert.equal(await con(env(), otra), 401);
  assert.equal(await con(env({ CLAVE_OMNIA: "nueva" }), c), 401);
  const real = Date.now; Date.now = () => real() + 31 * 86400e3;
  try { assert.equal(await con(env(), c), 401); } finally { Date.now = real; }
});
test("sin túnel al Mac avisa de que está pendiente", async () => {
  const r = await pide(env(), "/api/camaras", { headers: { Cookie: await cookie(env()) } });
  assert.deepEqual(await r.json(), { pendiente: true, camaras: [] });
});
test("lista solo los nombres, nunca las direcciones con clave", async () => {
  const e = conMac(() => Response.json({ Altar: { producers: [{ url: "rtsp://admin:SECRETA@10.0.0.5" }] }, "Capilla del Santísimo": {}, "rtsp://x": {} }));
  const t = await (await pide(e, "/api/camaras", { headers: { Cookie: await cookie(e) } })).text();
  assert.deepEqual(JSON.parse(t), { camaras: ["Altar", "Capilla del Santísimo"] }); assert.doesNotMatch(t, /SECRETA/);
});
test("Mac apagado: lo dice", async () => {
  for (const f of [() => { throw new Error("sin túnel"); }, () => new Response("", { status: 502 })]) {
    const e = conMac(f); const r = await pide(e, "/api/camaras", { headers: { Cookie: await cookie(e) } });
    assert.equal(r.status, 503); const d = await r.json(); assert.equal(d.apagado, true); assert.match(d.error, /apagado/);
  }
});
test("ver pasa la oferta al Mac y devuelve la respuesta", async () => {
  const e = conMac(() => new Response("respuesta-sdp", { status: 201 }));
  assert.deepEqual(await (await ver(e, await cookie(e), "Capilla del Santísimo", "oferta-sdp")).json(), { respuesta: "respuesta-sdp" });
  assert.equal(new URL(llamadas[0].url).searchParams.get("src"), "Capilla del Santísimo");
  assert.equal(llamadas[0].o.body, "oferta-sdp"); assert.equal(llamadas[0].o.headers["Content-Type"], "application/sdp");
});
test("no deja pasar orígenes inventados", async () => {
  const e = conMac(() => new Response("x")); const c = await cookie(e);
  for (const n of ["rtsp://1.2.3.4/x", "exec:ls", "../api", "", null, "a".repeat(41)]) assert.equal((await ver(e, c, n)).status, 400);
  assert.equal(llamadas.length, 0);
});
test("cámara que no responde", async () => {
  const e = conMac(() => new Response("", { status: 500 }));
  const r = await ver(e, await cookie(e), "Altar"); assert.equal(r.status, 502); assert.match((await r.json()).error, /no responde/);
});
test("servidores de conexión con y sin TURN", async () => {
  const ice = async (e) => (await (await pide(e, "/api/camaras/ice", { method: "POST", headers: { Cookie: await cookie(e) } })).json());
  assert.match((await ice(conMac(() => 0))).iceServers[0].urls[0], /^stun:/);
  const real = globalThis.fetch;
  try {
    const claves = { TURN_KEY_ID: "k", TURN_KEY_API_TOKEN: "t" };
    globalThis.fetch = async () => Response.json({ iceServers: [{ urls: ["turn:x:53?transport=udp", "turn:x:3478"], username: "u", credential: "c" }] }, { status: 201 });
    assert.equal((await ice(conMac(() => 0, claves))).iceServers[0].urls[0], "turn:x:3478");
    globalThis.fetch = async () => new Response("", { status: 401 });
    assert.equal((await ice(conMac(() => 0, claves))).turn, "HTTP 401");
    assert.match((await ice(conMac(() => 0, claves))).iceServers[0].urls[0], /^stun:/);
  } finally { globalThis.fetch = real; }
});

test("misas: pide sesión, avisa si falta conectar y no enseña la clave", async () => {
  const datos = { MISAS_URL: "https://script.google.com/macros/s/x/exec", MISAS_CLAVE: "clave-google" };
  const pideMisas = async (e, cuerpo, c) => pide(e, "/api/misas", { method: "POST", headers: { Cookie: c ?? await cookie(e) }, body: cuerpo });
  assert.equal((await pideMisas(env(datos), "{}", "x=1")).status, 401);
  const falta = await pideMisas(env(), '{"accion":"estado"}'); assert.equal(falta.status, 503); assert.match((await falta.json()).error, /Falta conectar/);
  assert.equal((await pideMisas(env({ ...datos, MISAS_URL: "https://malo.example/" }), '{"accion":"estado"}')).status, 503);
  const real = globalThis.fetch; let envio;
  try {
    globalThis.fetch = async (u, o) => { envio = JSON.parse(o.body); return Response.json({ ok: true, misas: [] }); };
    for (const mal of ["no", "null", "{}", JSON.stringify({ accion: "x".repeat(70000) })]) assert.equal((await pideMisas(env(datos), mal)).status, 400);
    const t = await (await pideMisas(env(datos), '{"accion":"misas","clave":"otra"}')).text();
    assert.equal(envio.clave, "clave-google"); assert.doesNotMatch(t, /clave-google/);
    globalThis.fetch = async () => new Response("<html>", { status: 500 });
    assert.equal((await pideMisas(env(datos), '{"accion":"misas"}')).status, 502);
  } finally { globalThis.fetch = real; }
});
test("misas: las reglas de la página y del script de Google son las mismas", async () => {
  const { readFile } = await import("node:fs/promises");
  const [n, g] = await Promise.all(["../public/misas/nucleo.js", "../google/misas.gs"].map((f) => readFile(new URL(f, import.meta.url), "utf8")));
  assert.ok(g.includes(n));
});
test("enlaces: pide sesión y no falla si falta el de la pantalla", async () => {
  assert.equal((await pide(env(), "/api/enlaces")).status, 401);
  const h = { headers: { Cookie: await cookie(env()) } };
  assert.deepEqual(await (await pide(env(), "/api/enlaces", h)).json(), { pantalla: null });
  assert.deepEqual(await (await pide(env({ ENLACE_PANTALLA: "https://ejemplo.es/" }), "/api/enlaces", h)).json(), { pantalla: "https://ejemplo.es/" });
});
