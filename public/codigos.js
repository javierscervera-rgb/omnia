// Cifra los códigos con la clave pública del Mac mini (RSA-OAEP, SHA-256). Solo el Mac tiene la privada.
const f = document.getElementById("f"), r = document.getElementById("r"), estado = document.getElementById("estado");
const clave = fetch("clave-mac.json").then((x) => { if (!x.ok) throw 0; return x.json(); })
  .then((jwk) => crypto.subtle.importKey("jwk", jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]));
clave.catch(() => { estado.textContent = "No se ha podido preparar el cifrado. Recarga la página."; });
f.onsubmit = async (e) => {
  e.preventDefault();
  try {
    const codigos = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, v.trim()]));
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, await clave, new TextEncoder().encode(JSON.stringify(codigos))));
    r.value = "OMNIA1:" + btoa(String.fromCharCode(...c));
    r.hidden = false;
    f.reset();
    try { await navigator.clipboard.writeText(r.value); estado.textContent = "Copiado. Pégalo en el chat."; }
    catch { r.focus(); r.select(); estado.textContent = "Copia este texto y pégalo en el chat."; }
  } catch { estado.textContent = "No se ha podido cifrar. Recarga la página."; }
};
