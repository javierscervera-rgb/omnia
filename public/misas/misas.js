(function () {
'use strict';
var URL_API = document.querySelector('meta[name=misas-endpoint]').content.trim();
var DEMO = !URL_API;
var DS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
var $ = function (id) { return document.getElementById(id); };
var S = { lit: {}, aj: null, ints: [], misas: [], lunes: '', vista: 'misas', filtro: 'todas', cal: '', hasta: '' };
var B = { aj: null, ints: [], misas: [], lunes: '' }; // lo último que ha dicho Google; S es eso más los cambios sin guardar
var HOY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short' }).format(new Date());

/* ---------- utilidades ---------- */
function el(tag, at) {
  var e = document.createElement(tag);
  Object.keys(at || {}).forEach(function (k) {
    var v = at[k];
    if (v == null || v === false) return;
    if (k === 'on') Object.keys(v).forEach(function (x) { e.addEventListener(x, v[x]); });
    else if (k === 'class') e.className = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = v;
    else e.setAttribute(k, v === true ? '' : v);
  });
  for (var i = 2; i < arguments.length; i++) [].concat(arguments[i]).forEach(function (h) { if (h != null && h !== false) e.append(h); });
  return e;
}
var tA;
function aviso(t) {
  var a = $('aviso'); a.textContent = t;
  try { a.hidePopover(); } catch (e) {} try { a.showPopover(); } catch (e) {}
  clearTimeout(tA); tA = setTimeout(function () { try { a.hidePopover(); } catch (e) {} }, 4500);
}
function lunesDe(f) { return sumaDias(f, -((diaSemana(f) + 6) % 7)); }
function fechaLarga(f) { return mayus(DS[diaSemana(f)]) + ' ' + Number(f.slice(8)) + ' de ' + MESES[Number(f.slice(5, 7)) - 1]; }
/* color de cada sacerdote */
function nombre(n) { return punto(n) + mayus(n); }
function clon(o) { return JSON.parse(JSON.stringify(o)); }

/* ---------- datos ---------- */
function api(accion, d) {
  if (DEMO) return new Promise(function (ok, no) { setTimeout(function () { try { ok(clon(demo[accion](d || {}))); } catch (e) { no(e); } }, 120); });
  return fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ accion: accion }, d)), keepalive: true })
    .then(function (r) { if (r.status === 401) { location.href = '/'; return new Promise(function () {}); } return r.json(); }, function () { throw new Error('No hay conexión.'); })
    .then(function (r) { if (!r.ok) throw new Error(r.error || 'No se ha podido guardar.'); return r; });
}
/* Versión de prueba: mismas reglas, datos inventados, todo en memoria */
var demo = (function () {
  var aj = clon(AJUSTES_INICIALES), n = 0, ms = null, ints = [
    [1, 'M', 'difuntos', 'Dftos. Ramón y Elvira', ''], [2, 'T', 'familia', 'Dftos. de la familia Ejemplo', '2027-06'], [3, 'M', 'difuntos', 'Dfta. Consuelo', '2026-05'],
    [4, 'M', 'difuntos', 'Dfto. Agapito', ''], [5, 'T', 'otras', 'Acción de gracias de un matrimonio', '2027-02'], [7, 'T', 'difuntos', 'Dftos. Leoncio y Marcela', ''],
    [8, 'M', 'otras', 'Por los enfermos de la parroquia', ''], [10, 'T', 'difuntos', 'Dfto. Fermín', '2026-11'], [31, 'T', 'familia', 'Dftos. de la familia Muestra', '']
  ].map(function (x, i) { return { id: 'i' + i, dia: x[0], turno: x[1], tipo: x[2], texto: x[3], hasta: x[4], nota: '' }; });
  function dia(f, a) {
    var p = planDia(f, a);
    return p.map(function (x) { return { id: 'm' + (++n), f: f, h: x.h, dur: x.dur, celebra: x.celebra, liturgia: liturgiaDe(f, x.h, a, S.lit), mensual: mensualDe(f, turnoDe(x.h, p, a), ints), puntual: '', nota: '', conf: true, confiesa: confesorDe(x.celebra) }; });
  }
  function todas() { if (!ms) { ms = []; for (var i = 0; i <= 90; i++) ms = ms.concat(dia(sumaDias(HOY, i), aj)); } return ms; }
  return {
    pon: function (l) { ints = l; },
    estado: function () { todas(); return { ajustes: aj, intenciones: ints, hasta: sumaDias(HOY, 90), cal: '' }; },
    misas: function (d) { return { misas: todas().filter(function (m) { return m.f >= d.desde && m.f <= d.hasta; }) }; },
    guardar: function (d) {
      var m = clon(d.misa); m.id = m.id || 'm' + (++n); m.celebra = normSacerdote(m.celebra);
      m.confiesa = m.conf === false ? '' : m.confiesa || confesorDe(m.celebra);
      ms = todas().filter(function (x) { return x.id !== m.id; }).concat(m); return { id: m.id };
    },
    borrar: function (d) { ms = todas().filter(function (x) { return x.id !== d.id; }); return {}; },
    dia: function (d) { if (d.tipo) aj.dias[d.fecha] = d.tipo; else delete aj.dias[d.fecha]; ms = todas().filter(function (x) { return x.f !== d.fecha; }).concat(dia(d.fecha, aj)); return {}; },
    intencion: function (d) {
      var antes = clon(ints), x = d.item;
      if (d.borrar) ints = ints.filter(function (i) { return i.id !== x.id; });
      else ints = ponInt(ints, clon(x));
      todas().forEach(function (m) { var p = planDia(m.f, aj), t = turnoDe(m.h, p, aj); if (t && m.mensual === mensualDe(m.f, t, antes)) m.mensual = mensualDe(m.f, t, ints); });
      return { intenciones: ints };
    },
    ajustes: function (d) { Object.assign(aj, clon(d.ajustes)); ms = null; return { ajustes: aj }; }
  };
})();

/* ---------- cambios que se guardan en segundo plano ----------
   Cada cambio se ve al momento y espera su turno en «cola». Lo que falla se queda a la vista hasta reintentarlo o descartarlo. */
var cola = [], activo = null, ids = {}, rev = 0, tCola;
function idNuevo(p) { return p + Math.random().toString(16).slice(2, 10); }
function ponInt(l, x) { var i = l.findIndex(function (y) { return y.id === x.id; }); return i < 0 ? l.concat(x) : l.map(function (y, j) { return j === i ? x : y; }); }
var APLICA = {
  guardar: function (st, op) {
    var m = st.misas.filter(function (x) { return x.id === op.id; })[0];
    if (m) Object.assign(m, op.cambia); else st.misas.push(clon(op.m));
  },
  borrar: function (st, op) { st.misas = st.misas.filter(function (x) { return x.id !== op.id; }); },
  dia: function (st, op) { if (op.d.tipo) st.aj.dias[op.d.fecha] = op.d.tipo; else delete st.aj.dias[op.d.fecha]; },
  intencion: function (st, op) {
    var antes = st.ints, x = op.d.item;
    st.ints = op.d.borrar ? antes.filter(function (i) { return i.id !== x.id; }) : ponInt(antes, clon(x));
    st.misas.forEach(function (m) {
      var t = m.f >= HOY && turnoDe(m.h, planDia(m.f, st.aj), st.aj);
      if (t && m.mensual === mensualDe(m.f, t, antes)) m.mensual = mensualDe(m.f, t, st.ints);
    });
  },
  ajustes: function (st, op) { Object.assign(st.aj, clon(op.d.ajustes)); }
};
/* Vuelve a calcular lo que se ve y repinta solo lo que haya cambiado */
function rehaz() {
  var st = clon(B), ints = JSON.stringify(S.ints);
  cola.forEach(function (op) { APLICA[op.accion](st, op); });
  S.aj = st.aj; S.ints = st.ints; S.misas = st.misas;
  pintaDias(); pintaCola();
  if (S.vista === 'int' && JSON.stringify(S.ints) !== ints) pintaInts();
}
function encola(op) { op.estado = 'espera'; op.n = 0; cola.push(op); rehaz(); corre(); }
function guardaMisa(m, cambia) {
  if (!Object.keys(cambia).length) return;
  var id = ids[m.id] || m.id, op = id && cola.filter(function (o) { return o.accion === 'guardar' && o.id === id && o.estado !== 'envia'; })[0];
  if (op) { Object.assign(op.m, cambia); Object.assign(op.cambia, cambia); op.estado = 'espera'; op.n = 0; rehaz(); return corre(); }
  m = Object.assign(clon(S.misas.filter(function (x) { return x.id === id; })[0] || m), cambia);
  var nueva = !id; m.id = id || idNuevo('nueva');
  encola({ accion: 'guardar', id: m.id, m: m, cambia: clon(cambia), nueva: nueva });
}
function quitaMisa(m) {
  var id = ids[m.id] || m.id, esta = function (o) { return o.id === id && o.estado !== 'envia'; }, sinCrear = cola.some(function (o) { return esta(o) && o.nueva; });
  cola = cola.filter(function (o) { return !esta(o); });
  if (sinCrear) { rehaz(); return cargaSemana(true); }
  encola({ accion: 'borrar', id: id });
}
function envia(op) {
  if (op.accion === 'borrar') return /^nueva/.test(op.id) ? Promise.reject(new Error('Esa misa no se llegó a crear.')) : api('borrar', { id: op.id });
  if (op.accion !== 'guardar') return api(op.accion, op.d);
  var d = clon(op.m);
  if (op.nueva) delete d.id;
  if (!d.conf || d.confiesa === confesorDe(d.celebra)) d.confiesa = ''; // vacío: el automático
  function va() { op.dudosa = true; return api('guardar', { misa: d }); }
  if (!op.nueva || !op.dudosa) return va();
  // un intento anterior pudo llegar a Google aunque no contestara: se mira antes de crearla otra vez
  return api('misas', { desde: d.f, hasta: d.f }).then(function (r) {
    return r.misas.filter(function (x) { return x.h === d.h && x.celebra === d.celebra && x.puntual === d.puntual; })[0] || va();
  });
}
function corre() {
  if (activo) return;
  var op = activo = cola.filter(function (o) { return o.estado === 'espera'; })[0];
  if (!op) return;
  op.estado = 'envia'; pintaCola();
  envia(op).then(function (r) {
    if (op.nueva) {
      ids[op.id] = r.id;
      cola.forEach(function (o) { if (o !== op && o.id === op.id) { o.id = r.id; if (o.m) o.m.id = r.id; } });
      op.id = op.m.id = r.id;
    }
    APLICA[op.accion](B, op);
    if (r.intenciones) B.ints = r.intenciones;
    if (r.ajustes) { B.aj = r.ajustes; B.aj.dias = B.aj.dias || {}; }
    cola.splice(cola.indexOf(op), 1);
    if (op.hecho) aviso(op.hecho);
  }, function (e) {
    // Google ocupado o sin conexión: se insiste solo
    if (op.n < 6 && /No hay conexión|no responde|se está actualizando/.test(e.message)) { op.n++; op.estado = 'espera'; pintaCola(); return new Promise(function (ok) { setTimeout(ok, 3000); }); }
    op.estado = 'error'; op.error = e.message;
  }).then(function () {
    rev++; activo = null; rehaz(); corre();
    if (!activo) cargaSemana(true);
  });
}
function pintaCola() {
  var c = $('cola'), mal = cola.filter(function (o) { return o.estado === 'error'; }), n = cola.length - mal.length, antes = c.dataset.e;
  var e = mal.length ? 'mal' : n ? 'va' : antes === 'va' || antes === 'mal' ? 'ya' : antes || '';
  c.dataset.e = e; clearTimeout(tCola);
  if (e === 'mal') c.replaceChildren(el('span', {}, (mal.length > 1 ? mal.length + ' cambios sin guardar. ' : 'Un cambio sin guardar. ') + mal[0].error),
    el('button', { type: 'button', class: 'b', on: { click: function () { mal.forEach(function (o) { o.estado = 'espera'; o.n = 0; }); pintaCola(); corre(); } } }, 'Reintentar'),
    el('button', { type: 'button', class: 'b', on: { click: function () { cola = cola.filter(function (o) { return o.estado !== 'error'; }); rehaz(); cargaSemana(true); } } }, 'Descartar'));
  else c.textContent = e === 'va' ? (n > 1 ? 'Guardando ' + n + ' cambios…' : 'Guardando…') : e === 'ya' ? 'Guardado' : '';
  c.hidden = !e;
  if (e === 'ya') tCola = setTimeout(function () { c.dataset.e = ''; c.hidden = true; }, 2500);
}
window.addEventListener('beforeunload', function (e) { if (cola.length) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- misas ---------- */
var pide = 0;
function cargaSemana(callado) {
  var a = S.lunes, b = sumaDias(a, 6), k = ++pide, r0 = rev;
  $('rango').textContent = rango(a, b);
  if (!callado) $('dias').classList.add('carga');
  return api('misas', { desde: a, hasta: b }).then(function (r) {
    if (k !== pide) return;
    if (rev !== r0) return cargaSemana(callado); // se ha guardado algo mientras tanto
    B.misas = r.misas; B.lunes = a; rehaz();
  }).catch(function (e) { if (k === pide && !callado) aviso(e.message); }).finally(function () { if (k === pide) $('dias').classList.remove('carga'); });
}
function rango(a, b) {
  var m = function (f) { return MESES[Number(f.slice(5, 7)) - 1].slice(0, 3); };
  return Number(a.slice(8)) + (a.slice(5, 7) === b.slice(5, 7) ? '' : ' ' + m(a)) + ' – ' + Number(b.slice(8)) + ' ' + m(b) + ' ' + b.slice(0, 4);
}
function pintaDias() {
  if (!B.lunes) return;
  var c = $('dias'), act = document.activeElement, k = act && c.contains(act) && act.dataset.k;
  for (var i = 0; i < 7; i++) {
    var f = sumaDias(B.lunes, i), ms = S.misas.filter(function (m) { return m.f === f; }).sort(function (a, b) { return a.h < b.h ? -1 : 1; });
    var cambiando = cola.some(function (o) { return o.accion === 'dia' && o.d.fecha === f && o.estado !== 'error'; });
    var firma = JSON.stringify([f, ms, tipoDia(f, S.aj), cambiando, S.hasta]), viejo = c.children[i];
    if (viejo && viejo.dataset.firma === firma) continue;
    var n = pintaDia(f, ms, cambiando); n.dataset.firma = firma;
    if (viejo) viejo.replaceWith(n); else c.append(n);
  }
  if (k && !c.contains(act)) { var otra = [].filter.call(c.querySelectorAll('[data-k]'), function (x) { return x.dataset.k === k; })[0]; if (otra) otra.focus({ preventScroll: true }); }
}
function pintaDia(f, ms, cambiando) {
  var l = S.lit[f], t = tipoDia(f, S.aj);
  var ul = el('ul', { class: 'lista' }, ms.map(function (m) { return el('li', {}, pintaMisa(m)); }));
  if (!ms.length) ul.append(el('li', { class: 'nada' }, f < HOY ? 'Sin misas guardadas.' : S.hasta && f > S.hasta ? 'Las misas se crean solas con 90 días de antelación.' : esTriduo(f) ? 'Triduo Pascual: añade aquí las celebraciones.' : 'No hay misas este día.'));
  var d = el('article', { class: 'dia' + (f === HOY ? ' hoy' : ''), id: 'd' + f },
    el('div', {}, el('div', { class: 't' },
      el('h2', {}, el('span', {}, fechaLarga(f)), f === HOY && el('span', { class: 'etq' }, 'Hoy'), t === 'festivo' && diaSemana(f) !== 0 && el('span', { class: 'etq' }, 'Festivo'), cambiando && el('span', { class: 'etq' }, 'Cambiando horario…'),
        l && el('small', {}, l[0] + (l[2] && l[2] !== 'domingo' ? ' · ' + l[2] : '')))),
      f >= HOY && el('button', { class: 'b txt', 'aria-label': 'Opciones del ' + fechaLarga(f), on: { click: function () { abreDia(f); } } }, 'Cambiar día')), ul);
  d.style.setProperty('--lit', 'var(--l-' + (l ? l[1] : 'w') + ')');
  return d;
}
/* Al cambiar quien celebra, el confesor automático cambia con él */
function conCelebra(m, c) {
  var r = { celebra: c };
  if (m.conf && (m.confiesa === confesorDe(m.celebra) || m.confiesa === c) && m.confiesa !== confesorDe(c)) r.confiesa = confesorDe(c);
  return r;
}
function pintaMisa(m) {
  function abrir() { abreMisa(m); }
  function desple(campo, et, v, extra, elige) {
    var s = selSacerdote(v, null, extra.concat([['otro', 'Otro nombre…']]));
    s.className = campo; s.dataset.k = m.id + campo; s.setAttribute('aria-label', et + ', misa de las ' + m.h + ' del ' + fechaLarga(m.f));
    s.addEventListener('change', function () { var x = s.value; if (x !== 'otro') return elige(x); s.value = v; pideNombre(et, elige); });
    return s;
  }
  var li = [];
  if (m.funeral) li.push(el('li', {}, el('span', { class: 'etq', style: 'margin:0' }, 'Funeral')));
  if (m.puntual) li.push(el('li', { class: 'pun' }, m.puntual.split('\n').join(', ')));
  (m.mensual ? m.mensual.split('\n') : []).forEach(function (x) { li.push(el('li', { class: /\(revisar: /.test(x) ? 'ven' : '' }, x)); });
  if (m.nota) li.push(el('li', {}, 'Nota: ' + m.nota));
  return el('div', { class: 'misa' },
    el('span', { class: 'h' }, m.h, el('small', {}, m.dur + ' min')),
    el('div', { class: 'q' },
      desple('cel', 'Celebra', m.celebra, [], function (x) { guardaMisa(m, conCelebra(m, x)); }),
      el('div', { class: 'c' }, el('span', { 'aria-hidden': 'true' }, 'Confiesa'), desple('con', 'Confiesa', m.conf ? m.confiesa : '-', [['-', 'Sin confesiones']], function (x) { guardaMisa(m, x === '-' ? { conf: false, confiesa: '' } : { conf: true, confiesa: x }); }))),
    el('button', { type: 'button', class: 'b txt', 'data-k': m.id + 'ed', 'aria-label': 'Editar la misa de las ' + m.h + ' del ' + fechaLarga(m.f), on: { click: abrir } }, 'Editar'),
    li.length ? el('ul', { on: { click: abrir } }, li) : null);
}

/* ---------- formularios ---------- */
var alGuardar;
function abre(titulo, cuerpo, pie, guardar) {
  $('dT').textContent = titulo; $('dC').replaceChildren.apply($('dC'), cuerpo.filter(Boolean)); $('dP').replaceChildren.apply($('dP'), pie.filter(Boolean));
  $('dP').hidden = !pie.filter(Boolean).length; alGuardar = guardar;
  if (!$('dlg').open) $('dlg').showModal();
  $('dC').scrollTop = 0;
}
function cierra() { $('dlg').close(); }
function campo(et, input, ayuda) {
  var id = input.id || (input.id = 'c' + Math.random().toString(36).slice(2, 8));
  return el('div', { class: 'campo' }, el('label', { for: id }, et), input, ayuda && el('p', { class: 'ayuda' }, ayuda));
}
/* grupo de opciones: devuelve {n: nodo, v: fn} */
function opciones(et, ops, val, cambia) {
  var act = val, caja = el('div', { class: 'chips' });
  function pinta() { [].forEach.call(caja.children, function (b, i) { b.setAttribute('aria-pressed', String(ops[i][0] === act)); }); }
  ops.forEach(function (o) { caja.append(el('button', { type: 'button', class: 'chip', on: { click: function () { act = o[0]; pinta(); if (cambia) cambia(act); } } }, o[1])); });
  pinta();
  return { n: el('fieldset', { class: 'campo' }, el('legend', {}, et), caja), v: function () { return act; }, pon: function (x) { act = x; pinta(); } };
}
function dosPasos(texto, seguro, fn) {
  var ya = false, b = el('button', { type: 'button', class: 'b txt', on: { click: function () { if (ya) return fn(); ya = true; b.textContent = seguro; setTimeout(function () { ya = false; b.textContent = texto; }, 4000); } } }, texto);
  return b;
}
var TIPOS = [['difuntos', 'Difuntos'], ['familia', 'Difuntos de familia'], ['otras', 'Otra']];
var PREF = { difuntos: 'Dftos. ', familia: 'Dftos. de la familia ', otras: '' };
function ponPrefijo(inp, tipo) {
  var t = inp.value.replace(/^pro populo$/i, '').replace(/^dft[oa]s?\.\s*(de la familia\s*|familia\s*|fam\.\s*)?/i, '');
  inp.value = PREF[tipo] + t; inp.focus();
}
function selSacerdote(v, antes, despues) {
  var ops = (antes || []).concat(SACERDOTES.map(function (s) { return [s, nombre(s)]; }), [[POR_DET, 'Por determinar']], despues || []);
  if (v && !ops.some(function (o) { return o[0] === v; })) ops.splice((antes || []).length + SACERDOTES.length, 0, [v, nombre(v)]);
  return el('select', {}, ops.map(function (o) { return el('option', { value: o[0], selected: o[0] === v }, o[1]); }));
}
function pideNombre(et, elige) {
  var n = el('input', { placeholder: 'Ej.: don Antonio' });
  abre(et, [campo('Nombre', n)], [el('button', { class: 'b pri' }, 'Guardar')], function () {
    if (!n.value.trim()) return aviso('Escribe el nombre.');
    cierra(); elige(normSacerdote(n.value));
  });
  n.focus();
}

function abreMisa(m) {
  var nueva = !m.id, otro = m.celebra && SACERDOTES.indexOf(m.celebra) < 0 && m.celebra !== POR_DET;
  var hora = el('input', { type: 'time', value: m.h, required: true }), fecha = el('input', { type: 'date', value: m.f, required: true });
  var durs = [30, 45, 60, 75, 90]; if (durs.indexOf(m.dur) < 0) durs.push(m.dur);
  var dur = el('select', {}, durs.sort(function (a, b) { return a - b; }).map(function (d) { return el('option', { value: d, selected: d === m.dur }, d + ' minutos'); }));
  var nom = el('input', { value: otro ? m.celebra : '', placeholder: 'Nombre (opcional)', 'aria-label': 'Nombre de quien celebra' }); nom.hidden = !otro;
  var cel = opciones('Celebra', SACERDOTES.map(function (s) { return [s, nombre(s)]; }).concat([['otro', '🔵 Otro']]), otro || m.celebra === POR_DET ? 'otro' : m.celebra, function (v) { nom.hidden = v !== 'otro'; if (v === 'otro') { nom.focus(); } autoTxt(); });
  if (m.celebra === POR_DET) nom.hidden = false;
  cel.n.append(nom); nom.style.marginTop = '8px';
  function celebra() { return cel.v() === 'otro' ? normSacerdote(nom.value) : cel.v(); }
  var autoAntes = confesorDe(m.celebra), con = selSacerdote(!m.conf && !nueva ? '-' : m.confiesa === autoAntes || nueva ? '' : m.confiesa, [['', ''], ['-', 'No hay confesiones']]);
  function autoTxt() { con.options[0].textContent = 'Automático: ' + nombre(confesorDe(celebra())); }
  autoTxt();
  var lit = el('input', { value: m.liturgia }), prop = [];
  [liturgiaDe(m.f, m.h, S.aj, S.lit), 'Del día'].concat((S.lit[m.f] || [])[3] || []).forEach(function (x) { if (prop.indexOf(x) < 0) prop.push(x); });
  var litC = campo('Liturgia', lit, m.f < '2028' ? 'Según la Epacta 2027, con el propio de Madrid.' : 'Calculada: compruébala cuando salga la Epacta de este año.');
  litC.append(el('div', { class: 'chips' }, prop.map(function (x) { return el('button', { type: 'button', class: 'chip', on: { click: function () { lit.value = x; } } }, x); })));
  litC.lastChild.style.marginTop = '8px';
  var pun = el('input', { value: m.puntual.split('\n').join(', '), placeholder: 'Ej.: Dfto. Antonio' });
  var punC = campo('Intención puntual', pun, 'Solo para esta misa. Sale también en el título de la cita. Con «Funeral», el título empieza por «Funeral» en vez de «Sta. Misa».');
  var fun = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(!!m.funeral), on: { click: function () { fun.setAttribute('aria-pressed', String(!esFun())); } } }, 'Funeral');
  function ponPueblo() { // lo añade o, si ya está, lo quita
    var l = pun.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean), r = l.filter(function (x) { return !/^pro populo$/i.test(x); });
    pun.value = (r.length < l.length ? r : ['PRO POPULO'].concat(l)).join(', ');
  }
  function esFun() { return fun.getAttribute('aria-pressed') === 'true'; }
  punC.insertBefore(el('div', { class: 'chips' }, TIPOS.map(function (t) { return el('button', { type: 'button', class: 'chip', on: { click: function () { ponPrefijo(pun, t[0]); } } }, t[1]); }), fun, el('button', { type: 'button', class: 'chip', on: { click: ponPueblo } }, 'PRO POPULO')), pun);
  var men = el('textarea', { value: m.mensual }), nota = el('textarea', { value: m.nota });
  abre(nueva ? 'Nueva misa' : fechaLarga(m.f), [
    campo("Día", fecha),
    el('div', { class: 'dos' }, campo('Hora', hora), campo('Duración', dur)),
    cel.n, campo('Confiesa', con, 'Desde 30 minutos antes y durante la misa.'),
    punC, campo('Intención mensual', men, 'Si la cambias aquí, solo cambia en esta misa. Para todos los meses, usa la pestaña Intenciones.'),
    litC, campo('Nota', nota)
  ], [
    !nueva && dosPasos('Quitar misa', '¿Seguro? Toca otra vez', function () { cierra(); quitaMisa(m); }),
    el('button', { class: 'b pri' }, 'Guardar')
  ], function () {
    if (!hora.value || !fecha.value) return aviso('Falta el día o la hora.');
    var c = celebra(), d = { f: fecha.value, h: hora.value.slice(0, 5), dur: Number(dur.value), celebra: c, liturgia: lit.value.trim(), mensual: men.value.trim(), puntual: pun.value.trim(), nota: nota.value.trim(), funeral: esFun(), conf: con.value !== '-', confiesa: con.value === '-' ? '' : con.value || confesorDe(c) };
    // si se cambia de día u hora y la liturgia era la automática, se recalcula
    if ((d.f !== m.f || d.h !== m.h) && d.liturgia === liturgiaDe(m.f, m.h, S.aj, S.lit)) d.liturgia = liturgiaDe(d.f, d.h, S.aj, S.lit);
    var cambia = {};
    Object.keys(d).forEach(function (k) { if (nueva || d[k] !== (k === 'puntual' ? m[k].split('\n').join(', ') : k === 'funeral' ? !!m[k] : m[k])) cambia[k] = d[k]; });
    cierra(); guardaMisa(m, cambia);
    if (lunesDe(d.f) !== S.lunes) { S.lunes = lunesDe(d.f); cargaSemana(); }
  });
}
function abreDia(f) {
  var man = (S.aj.dias || {})[f] || '';
  var nat = clon(S.aj); delete nat.dias[f]; var t = tipoDia(f, nat);
  var op = opciones('Horario de misas', [['', 'El habitual (' + ({ ninguna: 'sin misas', festivo: 'de festivo', laborable: 'de diario' }[t]) + ')'], ['festivo', 'De festivo'], ['laborable', 'De diario'], ['ninguna', 'Sin misas']], man);
  abre(fechaLarga(f), [
    el('div', { class: 'campo' }, el('button', { type: 'button', class: 'b pri', on: { click: function () { abreMisa({ f: f, h: '12:00', dur: t === 'festivo' ? S.aj.durFestivo : S.aj.durLaborable, celebra: SACERDOTES[0], confiesa: '', conf: true, liturgia: liturgiaDe(f, '12:00', S.aj, S.lit), mensual: '', puntual: '', nota: '' }); } } }, 'Añadir una misa')),
    op.n, el('p', { class: 'ayuda' }, 'Al cambiar el horario se conservan las misas que tengan una intención puntual, una nota u otro cambio hecho a mano.')
  ], [el('button', { class: 'b pri' }, 'Cambiar horario')], function () {
    if (op.v() === man) return cierra();
    cierra(); encola({ accion: 'dia', d: { fecha: f, tipo: op.v() } });
  });
}

/* ---------- intenciones ---------- */
function dudosa(x) { return !x.hasta && /\(\?\)/.test(x.nota); }
function pintaInts() {
  var fs = [['todas', 'Todas', function () { return true; }], ['vencidas', 'Vencidas', function (x) { return vencida(x, HOY); }], ['dudosas', 'Con interrogación', dudosa]];
  $('filtros').replaceChildren.apply($('filtros'), fs.filter(function (f) { return f[0] !== 'dudosas' || S.filtro === f[0] || S.ints.some(dudosa); }).map(function (f) { return el('button', { class: 'chip', 'aria-pressed': String(S.filtro === f[0]), on: { click: function () { S.filtro = f[0]; pintaInts(); } } }, f[1] + ' ' + S.ints.filter(f[2]).length); }));
  var fn = fs.filter(function (f) { return f[0] === S.filtro; })[0][2], c = $('ints'); c.textContent = '';
  for (var d = 1; d <= 31; d++) {
    var xs = S.ints.filter(function (x) { return Number(x.dia) === d && fn(x); });
    if (!xs.length && S.filtro !== 'todas') continue;
    var caja = el('div', { class: 'lista' });
    [['M', 'Mañana'], ['T', 'Tarde']].forEach(function (t) {
      var ys = xs.filter(function (x) { return x.turno === t[0]; });
      if (!ys.length) return;
      caja.append(el('div', { class: 'sub' }, t[1]));
      ys.forEach(function (x) {
        caja.append(el('button', { class: 'int', on: { click: function () { abreInt(x); } } }, x.texto,
          vencida(x, HOY) ? el('small', { class: 'ven' }, 'Venció en ' + mesLargo(x.hasta)) : x.hasta ? el('small', {}, 'Hasta ' + mesLargo(x.hasta)) : dudosa(x) ? el('small', { class: 'ven' }, 'Apuntada con interrogación') : el('small', {}, 'Sin fecha de fin')));
      });
    });
    if (!xs.length) caja.append(el('div', { class: 'nada' }, 'Libre'));
    c.append(el('div', { class: 'dia' }, (function (dd) { return el('div', {}, el('h2', { style: 'flex:1' }, 'Día ' + dd, dd > 28 && el('small', {}, 'Los meses que no tienen día ' + dd + ', no se aplica.')), el('button', { class: 'b txt', 'aria-label': 'Añadir intención el día ' + dd, on: { click: function () { abreInt({ dia: dd, turno: 'M', tipo: 'difuntos', texto: '', hasta: '', nota: '' }); } } }, 'Añadir')); })(d), caja));
  }
  if (!c.children.length) c.append(el('p', { class: 'nada' }, 'No hay ninguna.'));
}
function abreInt(x) {
  var tx = el('input', { value: x.texto || PREF[x.tipo] });
  var tipo = opciones('Tipo', TIPOS, x.tipo, function (v) { ponPrefijo(tx, v); });
  var turno = opciones('Misa', [['M', 'De mañana'], ['T', 'De tarde']], x.turno);
  var dia = el('select', {}, Array.from({ length: 31 }, function (_, i) { return el('option', { value: i + 1, selected: i + 1 === Number(x.dia) }, 'Día ' + (i + 1)); }));
  var h = x.hasta || '', mes = el('select', {}, [el('option', { value: '' }, 'Siempre')].concat(MESES.map(function (m, i) { return el('option', { value: dosCifras(i + 1), selected: h.slice(5) === dosCifras(i + 1) }, mayus(m)); })));
  var a0 = Number(HOY.slice(0, 4)), as = []; for (var a = Math.min(a0, Number(h.slice(0, 4)) || a0); a <= a0 + 5; a++) as.push(a);
  var anio = el('select', {}, as.map(function (a) { return el('option', { value: a, selected: h ? String(a) === h.slice(0, 4) : a === a0 }, a); }));
  function ve() { anio.parentNode.hidden = !mes.value; } mes.addEventListener('change', ve);
  var cA = campo('Año', anio), nota = el('input', { value: x.nota });
  abre(x.id ? 'Intención mensual' : 'Nueva intención mensual', [
    tipo.n, campo('Intención', tx), el('div', { class: 'dos' }, campo('Se repite el', dia), turno.n),
    el('div', { class: 'dos' }, campo('Hasta (incluido)', mes), cA), campo('Nota interna', nota, 'No sale en el calendario. Las importadas conservan aquí el apunte original.')
  ], [
    x.id && dosPasos('Borrar', '¿Seguro? Toca otra vez', function () { cierra(); encola({ accion: 'intencion', d: { borrar: true, item: { id: x.id } } }); }),
    el('button', { class: 'b pri' }, 'Guardar')
  ], function () {
    if (!tx.value.replace(/^dftos\.\s*(de la familia\s*)?$/i, '').trim()) return aviso('Escribe la intención.');
    cierra(); encola({ accion: 'intencion', d: { item: { id: x.id || idNuevo(''), dia: Number(dia.value), turno: turno.v(), tipo: tipo.v(), texto: tx.value.trim(), hasta: mes.value ? anio.value + '-' + mes.value : '', nota: nota.value.trim() } } });
  });
  ve();
}

/* ---------- ajustes ---------- */
function pintaAj() {
  var a = clon(S.aj), v = $('v-aj'); v.textContent = '';
  function rejilla(k) {
    var lab = /^lab/.test(k), tb = el('tbody');
    function pinta() {
      tb.textContent = '';
      a[k].forEach(function (x, i) {
        var tr = el('tr', {}, el('th', {}, el('input', { type: 'time', value: x.h, 'aria-label': 'Hora', on: { change: function (e) { if (e.target.value) x.h = e.target.value.slice(0, 5); } } })));
        (lab ? x.quien : [x.quien]).forEach(function (q, j) {
          var s = selSacerdote(q); s.setAttribute('aria-label', (lab ? DS[j + 1] : 'Domingos y festivos') + ' ' + x.h);
          s.addEventListener('change', function () { if (lab) x.quien[j] = s.value; else x.quien = s.value; });
          tr.append(el('td', {}, s));
        });
        tr.append(el('td', { style: 'min-width:0' }, el('button', { type: 'button', class: 'b txt', 'aria-label': 'Quitar la misa de las ' + x.h, on: { click: function () { a[k].splice(i, 1); pinta(); } } }, 'Quitar')));
        tb.append(tr);
      });
    }
    pinta();
    return el('div', {}, el('div', { class: 'rej' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Hora'), (lab ? DS.slice(1).map(mayus) : ['Celebra']).map(function (d) { return el('th', {}, d); }), el('th', { style: 'min-width:0' }))), tb)),
      el('button', { type: 'button', class: 'b txt', on: { click: function () { a[k].push({ h: '12:00', quien: lab ? [0, 0, 0, 0, 0, 0].map(function () { return POR_DET; }) : POR_DET }); pinta(); } } }, 'Añadir hora'));
  }
  function num(k) { return el('input', { type: 'number', min: 10, max: 240, step: 5, value: a[k], on: { input: function (e) { a[k] = Number(e.target.value); } } }); }
  var mf = el('select', { on: { change: function (e) { a.mananaFestivo = e.target.value; } } }, a.festivo.map(function (x) { return x.h; }).filter(function (h) { return h < '14:00'; }).map(function (h) { return el('option', { value: h, selected: h === a.mananaFestivo }, 'La de las ' + h); }));
  var lf = el('div', { class: 'lista' });
  function pintaF() {
    lf.textContent = '';
    a.festivos.sort(function (x, y) { return x.f.slice(-5) < y.f.slice(-5) ? -1 : 1; }).forEach(function (x, i) {
      var p = x.f.split('-').reverse();
      lf.append(el('div', { class: 'fila' }, el('span', {}, Number(p[0]) + ' de ' + MESES[Number(p[1]) - 1] + (p[2] ? ' de ' + p[2] : ''), el('small', { style: 'display:block;color:var(--gris)' }, x.n + (x.sin ? ' · sin misa de ' + x.sin.join(', ') : ''))),
        el('button', { type: 'button', class: 'b txt', on: { click: function () { a.festivos.splice(i, 1); pintaF(); } } }, 'Quitar')));
    });
  }
  pintaF();
  var ff = el('input', { type: 'date' }), fn = el('input', { placeholder: 'Nombre de la fiesta' }), fr = el('input', { type: 'checkbox', checked: true });
  var g = el('button', { type: 'button', class: 'b pri', on: { click: function () {
    cola = cola.filter(function (o) { return o.accion !== 'ajustes' || o.estado === 'envia'; });
    encola({ accion: 'ajustes', hecho: 'Ajustes guardados. Las misas ya creadas se irán actualizando en unos minutos.',
      d: { ajustes: clon({ laborable: a.laborable, festivo: a.festivo, laborableVerano: a.laborableVerano, festivoVerano: a.festivoVerano, durLaborable: a.durLaborable, durFestivo: a.durFestivo, mananaFestivo: a.mananaFestivo, festivos: a.festivos }) } });
  } } }, 'Guardar ajustes');
  v.append(el('p', {}, 'Estos son los valores por defecto. Lo que hayas cambiado a mano en una misa se respeta.'),
    el('h2', { class: 'sec' }, 'De lunes a sábado'), rejilla('laborable'),
    el('h2', { class: 'sec' }, 'Domingos y festivos'), rejilla('festivo'),
    el('h2', { class: 'sec' }, 'Julio y agosto, de lunes a sábado'), rejilla('laborableVerano'),
    el('h2', { class: 'sec' }, 'Julio y agosto, domingos y festivos'), rejilla('festivoVerano'),
    el('h2', { class: 'sec' }, 'Duración e intenciones'),
    el('div', { class: 'dos' }, campo('Diario (minutos)', num('durLaborable')), campo('Festivo (minutos)', num('durFestivo'))),
    el('p', { class: 'ayuda' }, 'La de festivo vale también para la misa de la tarde de los sábados y vísperas de fiesta.'),
    campo('En domingos y festivos, la intención mensual de mañana va a', mf, 'La de tarde va siempre a la última misa.'),
    el('h2', { class: 'sec' }, 'Días con horario de festivo (los que llevan cruz en la Epacta)'), lf,
    el('div', { class: 'dos' }, campo('Fecha', ff), campo('Fiesta', fn)), el('label', { class: 'chk' }, fr, 'Todos los años'),
    el('button', { type: 'button', class: 'b', on: { click: function () { if (!ff.value) return aviso('Elige la fecha.'); a.festivos.push({ f: fr.checked ? ff.value.slice(5) : ff.value, n: fn.value.trim() || 'Festivo' }); ff.value = fn.value = ''; pintaF(); } } }, 'Añadir día'),
    el('div', { class: 'campo' }, g));
}

/* ---------- suscripción ---------- */
function abreSus() {
  var u = S.cal ? 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(S.cal) : '';
  function p(t) { return el('li', { style: 'margin:0 0 9px' }, t); }
  abre('Verlo en mi móvil', [
    el('div', { class: 'campo' }, el('p', {}, 'El calendario se llama «Misas y confesiones» y es privado. Para verlo y cambiarlo desde un móvil hay que entrar con una cuenta de Google que tenga permiso.'),
      el('h2', { class: 'sec' }, 'Dar permiso a alguien'),
      el('ol', { style: 'padding-left:22px;margin:0' }, p('En un ordenador, abre Google Calendar con la cuenta de la parroquia.'), p('Junto a «Misas y confesiones», pulsa los tres puntos y «Configurar y compartir».'), p('En «Compartido con», añade su correo y elige «Hacer cambios en los eventos».')),
      el('h2', { class: 'sec' }, 'En iPhone'),
      el('ol', { style: 'padding-left:22px;margin:0' }, p('En Ajustes, añade la cuenta de Google en las cuentas de Calendario.'), p(el('span', {}, 'Si no aparece «Misas y confesiones», abre ', el('a', { href: 'https://calendar.google.com/calendar/syncselect', target: '_blank', rel: 'noopener' }, 'esta página de Google'), ' y márcalo.'))),
      el('h2', { class: 'sec' }, 'En Android'), el('p', {}, 'Abre Google Calendar y marca «Misas y confesiones» en el menú lateral.'),
      u && el('p', {}, el('a', { href: u, target: '_blank', rel: 'noopener' }, 'Abrir el calendario en Google')),
      el('h2', { class: 'sec' }, 'Cambiar algo desde el calendario'), el('p', {}, 'Puedes mover o borrar una misa, cambiar el nombre en el título, poner «Funeral» en vez de «Sta. Misa» o escribir detrás de «Celebra:», «Intención puntual:», etc. Las confesiones se ajustan solas al poco rato.'))
  ], [], null);
}

/* ---------- arranque ---------- */
function ve(v) {
  S.vista = v;
  [['misas', 'Misas'], ['int', 'Intenciones'], ['aj', 'Ajustes']].forEach(function (x) { $('v-' + x[0]).hidden = x[0] !== v; if (x[0] === v) $('tit').textContent = x[1]; });
  document.querySelectorAll('nav button').forEach(function (b) { if (b.dataset.v === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (v === 'int') pintaInts();
  if (v === 'aj') pintaAj();
  window.scrollTo(0, 0);
}
function irA(f) { S.lunes = lunesDe(f); return cargaSemana().then(function () { var d = $('d' + f); if (d && f !== S.lunes) d.scrollIntoView(); }); }
function entra() {
  return api('estado').then(function (r) {
    B.aj = r.ajustes; B.aj.dias = B.aj.dias || {}; B.ints = r.intenciones; S.aj = clon(B.aj); S.ints = clon(B.ints); S.cal = r.cal; S.hasta = r.hasta;
    $('entrar').hidden = true; $('app').hidden = false; ve('misas');
    return irA(HOY);
  });
}
$('ant').onclick = function () { S.lunes = sumaDias(S.lunes, -7); cargaSemana(); window.scrollTo(0, 0); };
$('sig').onclick = function () { S.lunes = sumaDias(S.lunes, 7); cargaSemana(); window.scrollTo(0, 0); };
$('bHoy').onclick = function () { irA(HOY); };
$('bSus').onclick = abreSus;
$('dX').onclick = cierra;
$('df').onsubmit = function (e) { e.preventDefault(); if (alGuardar) alGuardar(); };
document.querySelectorAll('nav button').forEach(function (b) { b.onclick = function () { ve(b.dataset.v); }; });
document.addEventListener('visibilitychange', function () { if (!document.hidden && S.aj && !$('dlg').open) cargaSemana(true); });
function arranca() {
  $('entrar').hidden = true;
  return entra().catch(function (e) { $('entrar').hidden = false; $('entErr').textContent = e.message; });
}
$('otra').onclick = arranca;
fetch('liturgia.json').then(function (r) { return r.json(); }).then(function (l) { S.lit = l; }, function () {}).then(function () {
  // en la versión de prueba privada puede haber una copia de las intenciones; en la web pública, nunca
  if (DEMO) return fetch('intenciones.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (l) { demo.pon(l); $('demo').textContent = 'Versión de prueba con las intenciones reales. Los cambios que hagas aquí no se guardan.'; }).catch(function () {});
}).then(function () {
  $('demo').hidden = !DEMO;
  return arranca();
});
})();
