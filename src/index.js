import { claveCorrecta, configurada, cookieBorrada, cookieNueva, sesionValida } from "./sesion.js";
import { listarCamaras, videoDe } from "./imou.js";
import { paginaEntrada } from "./entrada.js";

const PUBLICOS = new Set(["/logo.png", "/favicon.png", "/apple-touch-icon.png"]);

const MENSAJES = {
  OP1013: "Se han agotado las consultas gratuitas de IMOU de este mes.",
  DV1007: "La cámara está desconectada.",
  DV1030: "La cámara está en reposo.",
  SN1001: "Las claves de IMOU no son correctas.",
  SN1004: "Las claves de IMOU no son correctas.",
  OP1009: "La cuenta de IMOU no tiene permiso sobre esta cámara.",
};

function proteger(r) {
  const s = new Response(r.body, r);
  s.headers.set("Cache-Control", "private, no-store");
  s.headers.set("X-Frame-Options", "DENY");
  s.headers.set("X-Content-Type-Options", "nosniff");
  s.headers.set("Referrer-Policy", "same-origin");
  s.headers.set("Strict-Transport-Security", "max-age=31536000");
  return s;
}

const json = (datos, status = 200) => Response.json(datos, { status });
const entrada = (status, aviso) => new Response(paginaEntrada(aviso), { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const irA = (cookie) => new Response(null, { status: 303, headers: { Location: "/", "Set-Cookie": cookie } });

async function camaras(request, env, ruta) {
  if (!env.IMOU_APP_ID || !env.IMOU_APP_SECRET) return json({ pendiente: true, camaras: [] });
  try {
    if (ruta === "/api/camaras" && request.method === "GET") return json({ camaras: await listarCamaras(env) });
    if (ruta === "/api/camaras/ver" && request.method === "POST") {
      const { id } = await request.json().catch(() => ({}));
      if (!/^[\w-]{1,64}:[\w-]{1,16}$/.test(id || "")) return json({ error: "Cámara no válida." }, 400);
      return json({ video: await videoDe(env, id) });
    }
  } catch (e) {
    console.error("IMOU", e.message);
    return json({ error: MENSAJES[e.codigo] || "IMOU no responde ahora. Prueba dentro de un momento.", codigo: e.codigo }, 502);
  }
  return json({ error: "No existe." }, 404);
}

async function atender(request, env) {
  const ruta = new URL(request.url).pathname;
  if (PUBLICOS.has(ruta)) return env.ASSETS.fetch(request);
  // Sin contraseña configurada no se enseña nada.
  if (!configurada(env)) return entrada(503, "Omnia todavía no tiene contraseña configurada.");

  if (ruta === "/entrar" && request.method === "POST") {
    const { success } = await env.INTENTOS.limit({ key: request.headers.get("CF-Connecting-IP") || "sin-ip" });
    if (!success) return entrada(429, "Demasiados intentos. Espera un minuto y vuelve a probar.");
    const datos = await request.formData().catch(() => null);
    if (!(await claveCorrecta(env, String(datos?.get("clave") ?? "")))) return entrada(401, "La contraseña no es correcta.");
    return irA(await cookieNueva(env));
  }
  if (ruta === "/salir" && request.method === "POST") return irA(cookieBorrada);

  if (!(await sesionValida(env, request))) {
    return ruta.startsWith("/api/") ? json({ error: "Hay que entrar con la contraseña." }, 401) : entrada(401);
  }
  if (ruta.startsWith("/api/")) return camaras(request, env, ruta);
  return env.ASSETS.fetch(request);
}

export default { fetch: async (request, env) => proteger(await atender(request, env)) };
