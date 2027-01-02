/* ===== NÚCLEO: reglas de las misas (idéntico en public/misas/nucleo.js y google/misas.gs) ===== */
var SACERDOTES = ['don Santiago', 'don Gonzalo', 'don Javier'];
var POR_DET = 'por determinar';
var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// quien: un nombre, o una lista [lunes … sábado]
var AJUSTES_INICIALES = {
  laborable: [
    { h: '09:00', quien: ['don Gonzalo', 'don Gonzalo', 'don Gonzalo', 'don Santiago', 'don Santiago', 'don Santiago'] },
    { h: '19:30', quien: ['don Javier', 'don Javier', 'don Javier', 'don Javier', 'don Javier', 'don Javier'] }
  ],
  festivo: [
    { h: '09:30', quien: 'don Santiago' }, { h: '11:00', quien: 'don Javier' },
    { h: '12:30', quien: 'don Gonzalo' }, { h: '19:30', quien: 'don Gonzalo' }
  ],
  laborableVerano: [
    { h: '09:00', quien: ['don Gonzalo', 'don Gonzalo', 'don Gonzalo', 'don Santiago', 'don Santiago', 'don Santiago'] },
    { h: '20:00', quien: ['don Javier', 'don Javier', 'don Javier', 'don Javier', 'don Javier', 'don Javier'] }
  ],
  festivoVerano: [
    { h: '09:30', quien: 'don Santiago' }, { h: '11:00', quien: 'don Javier' }, { h: '20:00', quien: 'don Gonzalo' }
  ],
  // misas de cada semana fuera de la parroquia, sin confesiones (ds: 0 = domingo)
  fijas: [{ ds: 6, h: '11:00', quien: 'don Gonzalo', lugar: 'Residencia', dur: 30 }],
  durLaborable: 30,
  durFestivo: 45,
  mananaFestivo: '09:30', // a qué misa van las intenciones «de mañana» en domingos y festivos
  festivos: [ // los que llevan cruz en la Epacta (días de precepto)
    { f: '01-01', n: 'Santa María, Madre de Dios', sin: ['09:30'] },
    { f: '01-06', n: 'Epifanía del Señor' },
    { f: '03-19', n: 'San José' },
    { f: '07-25', n: 'Santiago apóstol' },
    { f: '08-15', n: 'Asunción de la Virgen' },
    { f: '11-01', n: 'Todos los Santos' },
    { f: '12-08', n: 'Inmaculada Concepción' },
    { f: '12-25', n: 'Natividad del Señor', sin: ['09:30'] }
  ],
  dias: {} // excepciones: { '2027-05-03': 'festivo' | 'laborable' | 'ninguna' }
};

function dosCifras(n) { return (n < 10 ? '0' : '') + n; }
function sumaDias(f, n) { var d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function diaSemana(f) { return new Date(f + 'T12:00:00Z').getUTCDay(); } // 0 = domingo
function aMinutos(h) { var p = String(h).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
function aHora(m) { m = (m + 1440) % 1440; return dosCifras(Math.floor(m / 60)) + ':' + dosCifras(m % 60); }

function pascua(a) {
  var b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25),
    h = Math.floor((c - g + 1) / 3), i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4,
    m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451), x = i + m - 7 * n + 114;
  return a + '-' + dosCifras(Math.floor(x / 31)) + '-' + dosCifras(x % 31 + 1);
}
function esTriduo(f) { var p = pascua(Number(f.slice(0, 4))); return f < p && f >= sumaDias(p, -3); }

function festivoDe(f, aj) {
  for (var i = 0; i < aj.festivos.length; i++) {
    if (aj.festivos[i].f === f.slice(5) || aj.festivos[i].f === f) return aj.festivos[i];
  }
  return null;
}
/* 'festivo' | 'laborable' | 'ninguna' */
function tipoDia(f, aj) {
  if (aj.dias && aj.dias[f]) return aj.dias[f];
  if (esTriduo(f)) return 'ninguna';
  return diaSemana(f) === 0 || festivoDe(f, aj) ? 'festivo' : 'laborable';
}
/* Misas que tocan un día: [{h, dur, celebra, lugar?}]. Sin lugar es en la parroquia. */
function planDia(f, aj) {
  var t = tipoDia(f, aj);
  if (t === 'ninguna') return [];
  var mes = f.slice(5, 7), verano = mes === '07' || mes === '08', fes = t === 'festivo';
  var filas = aj[(fes ? 'festivo' : 'laborable') + (verano ? 'Verano' : '')];
  var fiesta = festivoDe(f, aj), sin = fes && fiesta && fiesta.sin || [];
  var ds = diaSemana(f), i = ds === 0 ? 5 : ds - 1;
  var vispera = ds === 6 || tipoDia(sumaDias(f, 1), aj) === 'festivo'; // la misa de la tarde ya es de domingo o de fiesta
  return filas.filter(function (x) { return sin.indexOf(x.h) < 0; }).map(function (x) {
    return { h: x.h, dur: fes || vispera && x.h >= '14:00' ? aj.durFestivo : aj.durLaborable, celebra: typeof x.quien === 'string' ? x.quien : x.quien[i] };
  }).concat((aj.fijas || []).filter(function (x) { return x.ds === ds; }).map(function (x) {
    return { h: x.h, dur: x.dur, celebra: x.quien, lugar: x.lugar };
  }));
}
/* A la misma hora puede haber una misa en la parroquia y otra fuera */
function claveMisa(x) { return x.h + '|' + (x.lugar || ''); }
/* Turno de la intención mensual que le toca a una misa: 'M', 'T' o '' */
function turnoDe(h, plan, aj, lugar) {
  if (lugar) return ''; // las intenciones mensuales son solo de la parroquia
  var hs = plan.filter(function (x) { return !x.lugar; }).map(function (x) { return x.h; });
  var man = hs.filter(function (x) { return x < '14:00'; }), tar = hs.filter(function (x) { return x >= '14:00'; });
  var m = man.indexOf(aj.mananaFestivo) >= 0 ? aj.mananaFestivo : man[0];
  if (h === m) return 'M';
  return tar.length && h === tar[tar.length - 1] ? 'T' : '';
}

/* Liturgia. lit = { 'aaaa-mm-dd': [nombre, color, grado, [memorias libres], 1 si por la tarde es misa de víspera] } */
function liturgiaDe(f, h, aj, lit) {
  var x = lit[f], m = lit[sumaDias(f, 1)];
  if (h >= '17:00' && x && x[4] && m) return m[0] + ' (misa de víspera)';
  if (!x) return 'Del día';
  return x[2] ? x[0] + (x[2] === 'domingo' ? '' : ' (' + x[2] + ')') : 'Del día · ' + x[0];
}

function confesorDe(celebra) {
  if (celebra === 'don Gonzalo') return 'don Javier';
  if (celebra === 'don Javier') return 'don Gonzalo';
  return POR_DET;
}

/* Intenciones mensuales: {id, dia, turno, tipo, texto, hasta:'aaaa-mm'|'', nota} */
function vencida(it, f) { return !!it.hasta && it.hasta < f.slice(0, 7); }
function mesLargo(am) { return MESES[Number(am.slice(5, 7)) - 1] + ' ' + am.slice(0, 4); }
function mensualDe(f, turno, items) {
  if (!turno) return '';
  var d = Number(f.slice(8, 10));
  return items.filter(function (x) { return Number(x.dia) === d && x.turno === turno; }).map(function (x) {
    return x.texto + (vencida(x, f) ? ' (revisar: venció en ' + mesLargo(x.hasta) + ')' : '');
  }).join('\n');
}

/* ---- formato de la cita ---- */
function mayus(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function punto(n) { n = normSacerdote(n); return n === POR_DET ? '' : n === 'don Javier' ? '🟡 ' : n === 'don Gonzalo' ? '🟢 ' : '🔵 '; }
function conPunto(n) { return (punto(n) || '· ') + mayus(n || POR_DET); }
function tituloConf(q) { return 'Confesiones ' + conPunto(q); }
function tituloMisa(m) {
  return (m.funeral ? 'Funeral ' : 'Sta. Misa ') + (m.lugar ? m.lugar + ' ' : '') + conPunto(m.celebra) + (m.puntual ? ' · ' + m.puntual.split('\n').join(', ') : '');
}
var ETIQUETAS = [['celebra', 'Celebra'], ['liturgia', 'Liturgia'], ['mensual', 'Intención mensual'], ['puntual', 'Intención puntual'], ['nota', 'Nota']];
function descMisa(m) {
  return ETIQUETAS.map(function (e) {
    var v = String(m[e[0]] || '').trim();
    return e[1] + ':' + (v.indexOf('\n') >= 0 || (e[0] === 'mensual' && v) ? '\n' + v.split('\n').map(function (l) { return '- ' + l; }).join('\n') : v ? ' ' + v : '');
  }).join('\n');
}
function textoPlano(s) {
  return String(s || '').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\r/g, '');
}
function sinTildes(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
function normSacerdote(s) {
  s = String(s || '').replace(/[🟡🟢🔵]/gu, '').trim(); var t = sinTildes(s);
  if (!t || /^por determinar$/.test(t)) return POR_DET;
  for (var i = 0; i < SACERDOTES.length; i++) {
    var n = sinTildes(SACERDOTES[i]).slice(4);
    if (t === n || t === 'don ' + n || t === 'd. ' + n || t === 'd ' + n || t === 'd.' + n) return SACERDOTES[i];
  }
  return s;
}
/* Lee una descripción (también si alguien la ha retocado en el móvil). Lo que no lleva etiqueta va a la nota. */
function leerDesc(s) {
  var r = { celebra: null, liturgia: null, mensual: null, puntual: null, nota: null }, act = null, suelto = [];
  textoPlano(s).split('\n').forEach(function (l) {
    var m = /^\s*(celebra|liturgia|intencion mensual|intencion puntual|nota)\s*:/.exec(l.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
    if (m) {
      act = { 'celebra': 'celebra', 'liturgia': 'liturgia', 'intencion mensual': 'mensual', 'intencion puntual': 'puntual', 'nota': 'nota' }[m[1]];
      r[act] = l.slice(l.indexOf(':') + 1).trim();
    } else {
      l = l.replace(/^\s*[-•]\s*/, '').trim();
      if (!l) return;
      if (act) r[act] = r[act] ? r[act] + '\n' + l : l; else suelto.push(l);
    }
  });
  if (suelto.length) r.nota = (r.nota ? r.nota + '\n' : '') + suelto.join('\n');
  return r;
}
/* Detrás de «Misa», «Funeral» o «Confesiones» va un separador o algo que parezca un sacerdote («Misa de Navidad» no lo es) */
var RE_QUIEN = '(?:\\s*[·:\\-–]\\s*(.*)|\\s*((?:[🟡🟢🔵]|don\\s|d\\.|p\\.|padre\\s|mons|javier|gonzalo|santiago|por determinar).*))?$';
/* «lugar»: el que ya tenía la misa. «Residencia» se reconoce siempre. */
function leerTitulo(t, lugar) {
  var sitio = '', re = new RegExp('^((?:(?:sta\\.?|santa)\\s+)?(?:misa|funeral))\\s+(' + (lugar ? lugar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '|' : '') + 'residencia)(?=\\s|$)', 'i');
  t = String(t || '').trim().replace(re, function (x, a, b) { sitio = lugar && sinTildes(b) === sinTildes(lugar) ? lugar : 'Residencia'; return a; });
  var m = new RegExp('^(?:(?:sta\\.?|santa)\\s+)?(misa|funeral)' + RE_QUIEN, 'iu').exec(t);
  if (!m) { m = /^funeral\s+(?:(?:por|de)\s+)?(.+)$/i.exec(t); return m && { celebra: null, puntual: m[1], funeral: true, lugar: sitio }; }
  var p = (m[2] || m[3] || '').split(/\s+·\s+/);
  return { celebra: p[0].trim() ? normSacerdote(p[0]) : null, puntual: p.slice(1).join(' · ').trim(), funeral: /^f/i.test(m[1]), lugar: sitio };
}
function leerConf(t) {
  var m = new RegExp('^confesi[oó]n(?:es)?' + RE_QUIEN, 'iu').exec(String(t || '').trim()), q = m && (m[1] || m[2] || '').trim();
  return q ? normSacerdote(q) : null;
}

/* ---- importar las citas «INTENCIONES n» ---- */
function leerHasta(l) {
  var t = sinTildes(l), re = /(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?\s*(?:de\s+)?(20\d\d|\d\d)(?!\d)/g, m, u = null;
  while ((m = re.exec(t))) u = m;
  if (/siempre|permanente/.test(t)) return { hasta: '', fijo: true };
  if (u) {
    var a = u[2].length === 2 ? '20' + u[2] : u[2];
    return { hasta: a + '-' + dosCifras(['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'].indexOf(u[1]) + 1) };
  }
  m = /(?:->|>)\s*(20\d\d)/.exec(t);
  return m ? { hasta: m[1] + '-12' } : { hasta: '' };
}
var RE_FECHA = '(?:ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-zé]*\\.?\\s*(?:20\\d\\d|\\d\\d)(?!\\d)';
function tipoDe(t) { t = sinTildes(t); return /^d[a-z]*t[oa]s?\b/.test(t) ? (/\bfam/.test(t) ? 'familia' : 'difuntos') : 'otras'; }
function leerIntenciones(dia, desc) {
  var turno = '', r = [];
  textoPlano(desc).split('\n').forEach(function (l) {
    var t = sinTildes(l).replace(/[:\s-]+$/, '');
    if (/^mananas?$/.test(t)) { turno = 'M'; return; }
    if (/^tardes?$/.test(t)) { turno = 'T'; return; }
    l = l.replace(/^\s*[-•]\s*/, '').trim();
    if (!l || /^d?f?tos?\.?$|^dft[oa]s?\.?$/i.test(l)) return;
    var h = leerHasta(l);
    var texto = l
      .replace(/\s*,?\s*(?:-+>?|>|:)\s*(?:siempre|permanente|20\d\d)?[^->]*$/i, function (x) {
        return /siempre|permanente|20\d\d/i.test(x) || new RegExp(RE_FECHA, 'i').test(x) ? '' : x;
      })
      .replace(new RegExp('[\\s,.]*\\(\\s*' + RE_FECHA + '\\s*\\)', 'ig'), '')
      .replace(new RegExp('[\\s,.]*' + RE_FECHA, 'ig'), '')
      .replace(/\s*\(\s*siempre\s*\)|,\s*siempre\b/ig, '')
      .replace(/\s*\(\?\)/g, '').replace(/^(dft[oa]s?\.?)\s*/i, function (x, a) { return a.replace(/\.$/, '') + '. '; })
      .replace(/^dft/i, 'Dft').replace(/^Dtos\./i, 'Dftos.').replace(/\s+/g, ' ').replace(/[\s,.]+$/, '').trim();
    if (!texto || /^dft[oa]s?\.?$/i.test(texto)) return;
    r.push({ dia: dia, turno: turno || 'M', tipo: tipoDe(texto), texto: texto, hasta: h.hasta, nota: l });
  });
  return r;
}
/* ===== FIN DEL NÚCLEO ===== */
