// Sesión: una cookie firmada. Al cambiar la contraseña, todas las sesiones dejan de valer.
const DIAS = 30;
const COOKIE = "__Host-omnia";
const enc = new TextEncoder();

async function hmac(secreto, texto) {
  const clave = await crypto.subtle.importKey("raw", enc.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const firma = new Uint8Array(await crypto.subtle.sign("HMAC", clave, enc.encode(texto)));
  return [...firma].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const firmar = (env, caduca) => hmac(env.SECRETO_SESION, `sesion|${caduca}|${env.CLAVE_OMNIA}`);

export const configurada = (env) => Boolean(env.CLAVE_OMNIA && env.SECRETO_SESION);

export async function claveCorrecta(env, clave) {
  const [a, b] = await Promise.all([hmac(env.SECRETO_SESION, `clave|${clave}`), hmac(env.SECRETO_SESION, `clave|${env.CLAVE_OMNIA}`)]);
  return iguales(a, b);
}

export async function cookieNueva(env, ahora = Date.now()) {
  const caduca = Math.floor(ahora / 1000) + DIAS * 86400;
  return `${COOKIE}=${caduca}.${await firmar(env, caduca)}; Path=/; Max-Age=${DIAS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

export const cookieBorrada = `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export async function sesionValida(env, request, ahora = Date.now()) {
  const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)__Host-omnia=(\d{1,12})\.([0-9a-f]{64})(?:;|$)/);
  if (!m || Number(m[1]) * 1000 <= ahora) return false;
  return iguales(m[2], await firmar(env, m[1]));
}
