import { claveCorrecta, configurada, cookieBorrada, cookieNueva, sesionValida } from "./sesion.js";
import { MacApagado, conectar, listarCamaras, nombreValido, servidoresIce } from "./mac.js";
import { misas } from "./misas.js";
import { paginaEntrada } from "./entrada.js";

const PUBLICOS = new Set(["/logo.png", "/favicon.png", "/apple-touch-icon.png"]);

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
  if (!env.MAC) return json({ pendiente: true, camaras: [] });
  try {
    if (ruta === "/api/camaras" && request.method === "GET") return json({ camaras: await listarCamaras(env) });
    if (ruta === "/api/camaras/ice" && request.method === "POST") return json(await servidoresIce(env));
    if (ruta === "/api/camaras/ver" && request.method === "POST") {
      const { camara, oferta } = await request.json().catch(() => ({}));
      if (!nombreValido(camara) || typeof oferta !== "string" || oferta.length > 50000) return json({ error: "Cámara no válida." }, 400);
      return json({ respuesta: await conectar(env, camara, oferta) });
    }
  } catch (e) {
    console.error("CAMARAS", e.message);
    if (e instanceof MacApagado) return json({ apagado: true, error: "El Mac mini de la parroquia está apagado o sin conexión." }, 503);
    return json({ error: "La cámara no responde. Comprueba que está encendida." }, 502);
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
  if (ruta === "/api/enlaces") return json({ pantalla: env.ENLACE_PANTALLA || null });
  if (ruta === "/api/misas") return misas(request, env);
  if (ruta.startsWith("/api/")) return camaras(request, env, ruta);
  return env.ASSETS.fetch(request);
}

export default { fetch: async (request, env) => proteger(await atender(request, env)) };
