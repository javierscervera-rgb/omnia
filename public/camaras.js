// Cámaras de IMOU. La lista y las direcciones de vídeo las da el servidor, solo con la sesión abierta.
(() => {
  // Cada vídeo se para solo: IMOU regala 2 GB al mes y después cobra.
  const MINUTOS = 5;
  const seccion = document.getElementById("camaras");
  const nota = document.getElementById("nota-camaras");
  const lista = document.getElementById("lista-camaras");
  const parar = new Set();

  async function api(ruta, opciones) {
    const r = await fetch(ruta, opciones);
    if (r.status === 401) { location.reload(); throw new Error("Hay que volver a entrar."); }
    const datos = await r.json();
    if (!r.ok) throw new Error(datos.error);
    return datos;
  }

  let hls;
  const cargarHls = () => hls ||= new Promise((ok, mal) => {
    const s = document.createElement("script");
    s.src = "hls.min.js";
    s.onload = () => ok(window.Hls);
    s.onerror = () => { hls = null; mal(new Error("No se ha podido cargar el reproductor.")); };
    document.head.appendChild(s);
  });

  function tarjeta(c) {
    const caja = document.createElement("article");
    caja.className = "vista";
    caja.innerHTML = '<div class="barra"><h3></h3><div class="botones"><button type="button" class="parar" hidden>Parar</button></div></div><div class="imagen"><button type="button" class="ver"></button></div>';
    const marco = caja.querySelector(".imagen"), ver = caja.querySelector(".ver"), boton = caja.querySelector(".parar");
    caja.querySelector("h3").textContent = c.nombre;
    boton.setAttribute("aria-label", `Parar ${c.nombre}`);
    const texto = (t) => { ver.textContent = t; ver.setAttribute("aria-label", `${c.nombre}: ${t}`); };
    texto(c.conectada ? "▶ Ver en directo" : "Desconectada");
    ver.disabled = !c.conectada;

    let video, motor, reloj;
    const cerrar = (motivo) => {
      clearTimeout(reloj);
      motor?.destroy();
      if (video) { video.onerror = null; video.pause(); video.removeAttribute("src"); video.load(); video.remove(); }
      video = motor = null;
      ver.hidden = false; ver.disabled = false; boton.hidden = true;
      parar.delete(cerrar);
      texto(motivo);
    };
    boton.onclick = () => { cerrar("▶ Ver en directo"); ver.focus(); };

    ver.onclick = async () => {
      ver.disabled = true;
      texto("Conectando… puede tardar unos segundos");
      const v = video = document.createElement("video");
      Object.assign(v, { controls: true, muted: true, autoplay: true, playsInline: true });
      v.setAttribute("aria-label", c.nombre);
      parar.add(cerrar);
      reloj = setTimeout(() => cerrar(`Parada a los ${MINUTOS} minutos. ▶ Seguir viendo`), MINUTOS * 60000);
      const fallo = () => { if (video === v) cerrar("No se ha podido ver la cámara. ▶ Reintentar"); };
      try {
        const { video: url } = await api("/api/camaras/ver", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id }),
        });
        if (video !== v) return;
        v.onplaying = () => { ver.hidden = true; boton.hidden = false; };
        if (v.canPlayType("application/vnd.apple.mpegurl")) {
          v.onerror = fallo;
          v.src = url;
        } else {
          const Hls = await cargarHls();
          if (video !== v) return;
          if (!Hls.isSupported()) throw new Error("Este navegador no puede reproducir el vídeo.");
          motor = new Hls();
          motor.on(Hls.Events.ERROR, (_, e) => { if (e.fatal) fallo(); });
          motor.loadSource(url);
          motor.attachMedia(v);
        }
        marco.prepend(v);
        v.play().catch(() => {});
      } catch (e) {
        if (video === v) cerrar(`${e.message} ▶ Reintentar`);
      }
    };
    return caja;
  }

  // Al cambiar de pestaña o bloquear el móvil se paran todas.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const f of [...parar]) f("En pausa. ▶ Seguir viendo");
  });

  api("/api/camaras").then(({ pendiente, camaras }) => {
    seccion.hidden = false;
    if (pendiente) nota.textContent = "Próximamente: falta conectar la cuenta de IMOU.";
    else if (!camaras.length) nota.textContent = "La cuenta de IMOU conectada no tiene cámaras.";
    else nota.textContent = `Pulsa una cámara para verla. Se para sola a los ${MINUTOS} minutos.`;
    lista.append(...camaras.map(tarjeta));
  }).catch((e) => { seccion.hidden = false; nota.textContent = e.message; });
})();
