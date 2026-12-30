import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/index.js";

const U = "https://omnia.sansebastianmartir.es";
let permitido, app = 0;
const env = (extra = {}) => ({
  CLAVE_OMNIA: "clave de prueba", SECRETO_SESION: "s3creto", IMOU_HOST: "openapi-fk.easy4ip.com",
  INTENTOS: { limit: async () => ({ success: permitido }) },
  ASSETS: { fetch: async (r) => new Response("ARCHIVO " + new URL(r.url).pathname) }, ...extra,
});
const conImou = () => env({ IMOU_APP_ID: `app${++app}`, IMOU_APP_SECRET: "sss" });
const pide = (e, ruta, o) => worker.fetch(new Request(U + ruta, o), e);
const entra = (e, clave) => pide(e, "/entrar", { method: "POST", body: new URLSearchParams({ clave }) });
const cookie = async (e) => (await entra(e, "clave de prueba")).headers.get("Set-Cookie").split(";")[0];
const ver = (e, c, id) => pide(e, "/api/camaras/ver", { method: "POST", headers: { Cookie: c }, body: JSON.stringify({ id }) });

let llamadas;
function imou(respuestas) {
  llamadas = [];
  globalThis.fetch = async (url, o) => {
    const ruta = String(url).split("/openapi/")[1], b = JSON.parse(o.body);
    llamadas.push({ url: String(url), ruta, b });
    const r = ruta === "accessToken" && !respuestas.accessToken ? { accessToken: "T" } : respuestas[ruta];
    const v = Array.isArray(r) ? r.shift() : r;
    return Response.json({ result: typeof v === "string" ? { code: v, msg: "x" } : { code: "0", data: v } });
  };
}
beforeEach(() => { permitido = true; imou({}); });

test("sin sesión no se sirve ningún archivo ni dato", async () => {
  for (const r of ["/", "/index.html", "/camaras.js", "/no-existe"]) {
    const x = await pide(env(), r); assert.equal(x.status, 401); assert.doesNotMatch(await x.text(), /ARCHIVO/);
  }
  const e = conImou();
  assert.equal((await pide(e, "/api/camaras")).status, 401);
  assert.equal((await ver(e, "x=1", "A:0")).status, 401);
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
test("sin claves de IMOU avisa de que está pendiente", async () => {
  const r = await pide(env(), "/api/camaras", { headers: { Cookie: await cookie(env()) } });
  assert.deepEqual(await r.json(), { pendiente: true, camaras: [] });
});
test("lista cámaras, firma bien y respeta el servidor que indica IMOU", async () => {
  const e = conImou(); const c = await cookie(e);
  imou({ accessToken: { accessToken: "T", currentDomain: "https://openapi-sg.easy4ip.com:443" }, "v2/device.detail.page": { deviceList: [
    { deviceId: "A1", deviceName: "Altar", deviceStatus: "online", channelList: [{ channelId: "0", channelStatus: "online" }] },
    { deviceId: "B2", deviceName: "Puerta", deviceStatus: "offline", channelList: [{ channelId: "0" }] },
    { deviceId: "S", deviceName: "Sensor", channelList: [] }] } });
  const t = await (await pide(e, "/api/camaras", { headers: { Cookie: c } })).text();
  assert.deepEqual(JSON.parse(t).camaras, [{ id: "A1:0", nombre: "Altar", conectada: true }, { id: "B2:0", nombre: "Puerta", conectada: false }]);
  assert.doesNotMatch(t, /sss/);
  assert.match(llamadas[1].url, /^https:\/\/openapi-sg\.easy4ip\.com\//);
  const { sign, time, nonce } = llamadas[0].b.system;
  assert.equal(sign, createHash("md5").update(`time:${time},nonce:${nonce},appSecret:sss`).digest("hex"));
});
test("crea la emisión si no existe y elige https en calidad normal", async () => {
  const e = conImou(); const c = await cookie(e);
  imou({ getLiveStreamInfo: "LV1002", bindDeviceLive: { streams: [
    { streamId: 1, hls: "http://x/1" }, { streamId: 0, hls: "https://x/0" }, { streamId: 1, hls: "https://x/1" }] } });
  assert.deepEqual(await (await ver(e, c, "A1:0")).json(), { video: "https://x/1" });
});
test("renueva el pase caducado una vez", async () => {
  const e = conImou(); const c = await cookie(e);
  imou({ getLiveStreamInfo: ["TK1002", { streams: [{ streamId: 1, hls: "https://x/1" }] }] });
  assert.equal((await ver(e, c, "A1:0")).status, 200);
  assert.equal(llamadas.filter((l) => l.ruta === "accessToken").length, 2);
});
test("errores en castellano e identificadores no válidos", async () => {
  const e = conImou(); const c = await cookie(e);
  imou({ getLiveStreamInfo: "DV1007" });
  const r = await ver(e, c, "A1:0"); assert.equal(r.status, 502); assert.match((await r.json()).error, /desconectada/);
  assert.equal((await ver(e, c, "../x")).status, 400);
});
