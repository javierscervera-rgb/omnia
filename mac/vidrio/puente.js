// Se carga antes que cada web. Le da el aspecto de cristal y conecta con el Mac lo que
// una ventana de la app no hace sola: imprimir, abrir PDF y entrar en Google.
// No cambia ninguna función de la web. AJUSTES lo rellena la app.
(() => {
  const A = AJUSTES;
  if (window.top !== window) return;
  const avisar = (m) => window.webkit.messageHandlers.omnia.postMessage(m);
  const sitio = A.sitios.find((s) => location.origin === s.origen && location.pathname.startsWith(s.ruta));
  if (!sitio) {
    // Páginas de entrada ajenas: sin cristal y con su fondo claro, para que se lean.
    const hoja = new CSSStyleSheet();
    hoja.replaceSync(':root { background: #fff; color-scheme: light; }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
    return;
  }
  const raiz = document.documentElement;

  /* ---------- Cristal ---------- */
  if (sitio.css) {
    const hoja = new CSSStyleSheet();
    hoja.replaceSync(A.comun + sitio.css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, hoja];
    const noche = matchMedia('(prefers-color-scheme: dark)');
    let ultimo;
    const tema = () => {
      const t = raiz.dataset.tema;
      const v = t === 'claro' || t === 'dia' ? 'claro' : t === 'oscuro' || t === 'noche' || noche.matches ? 'oscuro' : 'claro';
      if (v !== ultimo) { ultimo = raiz.dataset.vidrio = v; avisar({ tipo: 'tema', valor: v }); }
    };
    tema();
    new MutationObserver(tema).observe(raiz, { attributes: true, attributeFilter: ['data-tema'] });
    noche.addEventListener('change', tema);
    document.addEventListener('DOMContentLoaded', () => {
      const clave = !!document.querySelector('form[action="/entrar"]');
      if (clave) hoja.replaceSync(A.comun + A.entrada);
      if (sitio.clave) avisar({ tipo: 'clave', falta: clave });
    });
  }

  /* ---------- Cámaras: una sola, a toda la ventana ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    const lista = document.getElementById('lista-camaras');
    if (!lista) return;
    const ampliar = (caja, si) => {
      for (const c of lista.children) {
        const esta = si && c === caja, b = c.querySelector('.ampliar');
        c.classList.toggle('entera', esta);
        if (!b) continue;
        b.textContent = esta ? 'Reducir' : 'Ampliar';
        b.setAttribute('aria-label', `${b.textContent} ${c.querySelector('h3').textContent}`);
      }
      raiz.classList.toggle('una-camara', si);
      if (!si && caja.querySelector('.ampliar') === document.activeElement) caja.scrollIntoView({ block: 'nearest' });
    };
    const poner = () => {
      for (const c of lista.children) {
        if (c.querySelector('.ampliar')) continue;
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'ampliar'; b.title = 'También con doble clic en la imagen. Esc para volver';
        b.onclick = () => ampliar(c, !c.classList.contains('entera'));
        c.querySelector('.botones').append(b);
        c.addEventListener('dblclick', (e) => { if (e.target.tagName === 'VIDEO') { e.preventDefault(); b.click(); } });
        ampliar(c, false);
      }
    };
    poner();
    new MutationObserver(poner).observe(lista, { childList: true });
    addEventListener('keydown', (e) => {
      const c = lista.querySelector('.entera');
      if (c && e.key === 'Escape') { e.preventDefault(); ampliar(c, false); c.querySelector('.ampliar').focus(); }
    });
  });

  /* ---------- Imprimir ---------- */
  window.print = () => { dispatchEvent(new Event('beforeprint')); avisar({ tipo: 'imprimir', titulo: document.title }); };
  const pdfs = new Map();
  const crear = URL.createObjectURL;
  URL.createObjectURL = function (b) {
    const u = crear.call(URL, b);
    if (b instanceof Blob && b.type === 'application/pdf') pdfs.set(u, b);
    return u;
  };
  const enviarPDF = (tipo, b) => {
    const l = new FileReader();
    l.onload = () => avisar({ tipo, datos: l.result.slice(l.result.indexOf(',') + 1), nombre: b.name || document.title });
    l.readAsDataURL(b);
  };
  // Las webs imprimen un PDF metiéndolo en un marco invisible: aquí va directo a la impresora del Mac.
  const src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
  Object.defineProperty(HTMLIFrameElement.prototype, 'src', { ...src, set(v) {
    if (pdfs.has(v) && (this.style.opacity === '0' || this.getAttribute('aria-hidden') === 'true')) { this.onload = null; enviarPDF('imprimirPDF', pdfs.get(v)); return; }
    src.set.call(this, v);
  } });
  const abrir = window.open;
  window.open = function (u, ...r) {
    if (pdfs.has(String(u))) { enviarPDF('verPDF', pdfs.get(String(u))); return { closed: false, close() {}, focus() {} }; }
    return abrir.call(window, u, ...r);
  };

  /* ---------- Google: la cuenta se elige en el navegador del Mac, nunca dentro de la app ---------- */
  if (sitio.google) {
    const esperas = new Map();
    let n = 0;
    window.__omniaGoogle = (id, r) => { const f = esperas.get(id); esperas.delete(id); if (f) f(r); };
    const oauth2 = Object.freeze({
      initTokenClient: (o) => ({ requestAccessToken(extra = {}) {
        const c = { ...o, ...extra }, id = ++n;
        esperas.set(id, (r) => (r.fallo ? (c.error_callback || (() => {}))({ type: r.fallo, message: r.mensaje }) : c.callback(r)));
        avisar({ tipo: 'google', id, scope: c.scope, correo: c.login_hint || '', silencio: c.prompt === '' || c.prompt === 'none' });
      } }),
      revoke(token, hecho) { avisar({ tipo: 'googleSalir' }); if (hecho) setTimeout(hecho, 0); },
      hasGrantedAllScopes: (r, ...s) => s.every((x) => (r.scope || '').split(' ').includes(x)),
    });
    Object.defineProperty(window, 'google', { value: Object.freeze({ accounts: Object.freeze({ oauth2 }) }), writable: false });
  }
})();
