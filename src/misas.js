// Misas: pasa las peticiones de la página al script de Google (google/misas.gs), que guarda el calendario.
// La dirección y la clave del script son secretos; el navegador nunca las ve.
const MAXIMO = 60000;

export const conectadas = (env) => Boolean(env.MISAS_CLAVE && /^https:\/\/script\.google\.com\/macros\//.test(env.MISAS_URL || ""));

export async function misas(request, env) {
  const no = (error, status) => Response.json({ ok: false, error }, { status });
  if (request.method !== "POST") return no("No existe.", 404);
  if (!conectadas(env)) return no("Falta conectar Omnia con Google Calendar.", 503);
  const texto = await request.text();
  let datos = null;
  try { datos = texto.length <= MAXIMO ? JSON.parse(texto) : null; } catch { /* no válido */ }
  if (!datos || typeof datos.accion !== "string") return no("Petición no válida.", 400);
  try {
    const r = await fetch(env.MISAS_URL, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ...datos, clave: env.MISAS_CLAVE }) });
    const respuesta = await r.json();
    if (respuesta.error === "Clave incorrecta") return no("La clave de Google guardada en Omnia no coincide con la de la hoja.", 502);
    return Response.json(respuesta);
  } catch (e) {
    console.error("MISAS", e.message);
    return no("Google Calendar no responde. Inténtalo otra vez en un minuto.", 502);
  }
}
