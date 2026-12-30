// Cliente mínimo de la plataforma abierta de IMOU. Se ejecuta solo en el servidor.
import { createHash, randomUUID } from "node:crypto";

export class ErrorImou extends Error {
  constructor(codigo, mensaje) { super(`${codigo}: ${mensaje}`); this.codigo = codigo; }
}

let pase = null; // { token, host, app }: IMOU lo da por unos 3 días

async function llamar(env, host, ruta, params) {
  const time = Math.round(Date.now() / 1000);
  const nonce = randomUUID();
  const sign = createHash("md5").update(`time:${time},nonce:${nonce},appSecret:${env.IMOU_APP_SECRET}`).digest("hex");
  const r = await fetch(`https://${host}/openapi/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system: { ver: "1.0", sign, appId: env.IMOU_APP_ID, time, nonce }, params, id: randomUUID() }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new ErrorImou(`HTTP${r.status}`, "IMOU no responde");
  const { result } = await r.json();
  if (String(result?.code) !== "0") throw new ErrorImou(String(result?.code), result?.msg || "");
  return result.data || {};
}

async function obtenerPase(env) {
  if (pase?.app === env.IMOU_APP_ID) return pase;
  const d = await llamar(env, env.IMOU_HOST, "accessToken", {});
  let host = env.IMOU_HOST;
  if (d.currentDomain) {
    // IMOU puede indicar otro servidor suyo según la región de la cuenta.
    const otro = new URL(d.currentDomain.includes("://") ? d.currentDomain : `https://${d.currentDomain}`).host;
    if (/\.easy4ip\.com(:\d+)?$/.test(otro)) host = otro;
  }
  return (pase = { token: d.accessToken, host, app: env.IMOU_APP_ID });
}

async function pedir(env, ruta, params) {
  for (let intento = 0; ; intento++) {
    const p = await obtenerPase(env);
    try {
      return await llamar(env, p.host, ruta, { ...params, token: p.token });
    } catch (e) {
      if (e.codigo !== "TK1002" || intento) throw e;
      if (pase === p) pase = null;
    }
  }
}

export async function listarCamaras(env) {
  const camaras = [];
  for (let page = 1; page <= 10; page++) {
    const { deviceList = [] } = await pedir(env, "v2/device.detail.page", { page, pageSize: 50 });
    for (const d of deviceList) {
      const canales = d.channelList || [];
      for (const c of canales) {
        camaras.push({
          id: `${d.deviceId}:${c.channelId}`,
          nombre: (canales.length > 1 && c.channelName) || d.deviceName || c.channelName || d.deviceId,
          conectada: ![d.deviceStatus, c.channelStatus].includes("offline"),
        });
      }
    }
    if (deviceList.length < 50) break;
  }
  return camaras;
}

export function elegirVideo(datos) {
  const seguros = (datos.streams || []).filter((s) => typeof s.hls === "string" && s.hls.startsWith("https:"));
  // streamId 1 es la calidad normal, que gasta mucho menos que la alta.
  const s = seguros.find((x) => Number(x.streamId) === 1) || seguros[0];
  if (!s) throw new ErrorImou("SINVIDEO", "IMOU no ha dado una dirección de vídeo");
  return s.hls;
}

export async function videoDe(env, id) {
  const [deviceId, channelId] = id.split(":");
  const camara = { deviceId, channelId };
  const existente = () => pedir(env, "getLiveStreamInfo", camara);
  let datos;
  try {
    datos = await existente();
  } catch (e) {
    if (e.codigo !== "LV1002") throw e; // LV1002: aún no hay emisión creada
    try {
      datos = await pedir(env, "bindDeviceLive", { ...camara, streamId: 1 });
    } catch (e2) {
      if (e2.codigo !== "LV1001") throw e2; // LV1001: la acaba de crear otra persona
      datos = await existente();
    }
  }
  return elegirVideo(datos);
}
