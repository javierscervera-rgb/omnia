// Cámaras de la iglesia, por WebRTC desde el Mac mini. El servidor solo contesta con la sesión abierta.
(() => {
  // Cada vídeo se para solo, para no ocupar la conexión de la parroquia si alguien lo deja abierto.
  const MINUTOS = 30;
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

  const enviar = (ruta, datos) => api(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });

  // Espera a tener los caminos de conexión, como mucho 3 segundos.
  const caminos = (pc) => new Promise((ok) => {
    if (pc.iceGatheringState === "complete") return ok();
    setTimeout(ok, 3000);
    pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && ok());
  });

  // Resumen técnico del fallo, sin direcciones: qué caminos ofrecía cada lado y hasta dónde se llegó.
  const tipos = (d) => [...new Set([...(d?.sdp || "").matchAll(/ typ (\w+)/g)].map((m) => m[1]))].join("+") || "nada";
  const detalle = (con, turn) => con ? ` (TURN ${turn} · aquí ${tipos(con.localDescription)} · Mac ${tipos(con.remoteDescription)} · ${con.iceConnectionState}/${con.connectionState})` : "";

  function tarjeta(nombre) {
    const caja = document.createElement("article");
    caja.className = "vista";
    caja.innerHTML = '<div class="barra"><h3></h3><div class="botones"><button type="button" class="parar" hidden>Parar</button></div></div><div class="imagen"><button type="button" class="ver"></button></div>';
    const marco = caja.querySelector(".imagen"), ver = caja.querySelector(".ver"), boton = caja.querySelector(".parar");
    caja.querySelector("h3").textContent = nombre;
    boton.setAttribute("aria-label", `Parar ${nombre}`);
    const texto = (t) => { ver.textContent = t; ver.setAttribute("aria-label", `${nombre}: ${t}`); };
    texto("▶ Ver en directo");

    let video, pc, turn, reloj, espera;
    const cerrar = (motivo) => {
      clearTimeout(reloj); clearTimeout(espera);
      pc?.close();
      if (video) { video.srcObject = null; video.remove(); }
      video = pc = null;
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
      v.setAttribute("aria-label", nombre);
      parar.add(cerrar);
      reloj = setTimeout(() => cerrar(`Parada a los ${MINUTOS} minutos. ▶ Seguir viendo`), MINUTOS * 60000);
      const fallo = () => { if (video === v) cerrar(`No se ha podido ver la cámara. ▶ Reintentar${detalle(pc, turn)}`); };
      espera = setTimeout(fallo, 30000);
      try {
        const { iceServers, turn: t } = await enviar("/api/camaras/ice", {});
        if (video !== v) return;
        turn = t;
        const con = pc = new RTCPeerConnection({ iceServers });
        con.addTransceiver("video", { direction: "recvonly" });
        con.ontrack = (e) => { v.srcObject = e.streams[0] || new MediaStream([e.track]); v.play().catch(() => {}); };
        con.onconnectionstatechange = () => { if (con.connectionState === "failed") fallo(); };
        v.onplaying = () => { clearTimeout(espera); ver.hidden = true; boton.hidden = false; };
        marco.prepend(v);
        await con.setLocalDescription(await con.createOffer());
        await caminos(con);
        if (video !== v) return;
        const { respuesta } = await enviar("/api/camaras/ver", { camara: nombre, oferta: con.localDescription.sdp });
        if (video !== v) return;
        await con.setRemoteDescription({ type: "answer", sdp: respuesta });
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
    if (pendiente) nota.textContent = "Próximamente: falta conectar el Mac mini.";
    else if (!camaras.length) nota.textContent = "El Mac mini no tiene cámaras configuradas.";
    else nota.textContent = `Pulsa una cámara para verla. Se para sola a los ${MINUTOS} minutos.`;
    lista.append(...camaras.map(tarjeta));
  }).catch((e) => { seccion.hidden = false; nota.textContent = e.message; });
})();
