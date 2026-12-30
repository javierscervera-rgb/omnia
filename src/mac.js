// Cámaras a través del Mac mini de la parroquia, donde go2rtc las lee por la red local.
// Se llega a él por un túnel privado de Cloudflare (enlace MAC), sin dirección pública.
// Por aquí solo pasa el saludo de WebRTC; el vídeo va cifrado del Mac al navegador.
export class MacApagado extends Error {}

const ESPERA = 12000;

async function mac(env, ruta, opciones = {}) {
  let r;
  try {
    r = await env.MAC.fetch(`http://localhost${ruta}`, { ...opciones, signal: AbortSignal.timeout(ESPERA) });
  } catch (e) {
    throw new MacApagado(e.message);
  }
  // 502, 503 y 530: el túnel contesta, pero go2rtc no.
  if ([502, 503, 530].includes(r.status)) throw new MacApagado(`HTTP ${r.status}`);
  return r;
}

// Sin ":" ni "/": go2rtc aceptaría una dirección como origen nuevo.
export const nombreValido = (n) => typeof n === "string" && /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u.test(n);

export async function listarCamaras(env) {
  const r = await mac(env, "/api/streams");
  if (!r.ok) throw new Error(`go2rtc HTTP ${r.status}`);
  // La respuesta incluye las direcciones con su clave: solo salen de aquí los nombres.
  return Object.keys(await r.json()).filter(nombreValido);
}

export async function conectar(env, nombre, oferta) {
  const r = await mac(env, `/api/webrtc?src=${encodeURIComponent(nombre)}`, {
    method: "POST", headers: { "Content-Type": "application/sdp" }, body: oferta,
  });
  if (!r.ok) throw new Error(`go2rtc HTTP ${r.status}`);
  return r.text();
}

// Servidores para que navegador y Mac se encuentren. Con las claves TURN también funciona
// en redes móviles que no permiten la conexión directa.
export async function servidoresIce(env) {
  const basico = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return { iceServers: basico, turn: "falta" };
  try {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID.trim()}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: 7200 }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    // Los navegadores bloquean el puerto 53 y esperarían en balde.
    const iceServers = (await r.json()).iceServers
      .map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }))
      .filter((s) => s.urls.length);
    return { iceServers, turn: "ok" };
  } catch (e) {
    console.error("TURN", e.message);
    return { iceServers: basico, turn: /^HTTP \d+$/.test(e.message) ? e.message : "sin respuesta" };
  }
}
