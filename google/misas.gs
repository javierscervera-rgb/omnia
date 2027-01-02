/**
 * MISAS Y CONFESIONES · Parroquia San Sebastián Mártir
 * Crea y mantiene el calendario de Google «Misas y confesiones» y atiende a la página
 * https://omnia.sansebastianmartir.es/misas/ (Omnia hace de intermediaria).
 *
 * Instalación (una sola vez): ver README.md, apartado «Misas».
 */
var TZ = 'Europe/Madrid';
var NOMBRE_CAL = 'Misas y confesiones';
var MESES_VISTA = 12;                      // las misas se crean por meses completos, contando el actual
var URL_LITURGIA = 'https://raw.githubusercontent.com/javierscervera-rgb/omnia/main/public/misas/liturgia.json';
var COLS_INT = ['id', 'dia', 'turno', 'tipo', 'texto', 'hasta', 'nota'];
var MAX_MS = 270000;                       // Google corta a los 6 minutos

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

/* ------------------------------------------------------------------ util */
function props_() { return PropertiesService.getScriptProperties(); }
function hoy_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function fecha_(f, h) { return Utilities.parseDate(f + ' ' + h, TZ, 'yyyy-MM-dd HH:mm'); }
function diaDe_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function horaDe_(d) { return Utilities.formatDate(d, TZ, 'HH:mm'); }
function cal_() {
  var c = CalendarApp.getCalendarById(props_().getProperty('CAL_ID'));
  if (!c) throw new Error('No encuentro el calendario. Ejecuta «configurar».');
  return c;
}
function ajustes_() {
  var s = props_().getProperty('AJUSTES'), aj = JSON.parse(JSON.stringify(AJUSTES_INICIALES));
  if (s) { var g = JSON.parse(s); Object.keys(g).forEach(function (k) { aj[k] = g[k]; }); }
  return aj;
}
function guardaAjustes_(aj) { props_().setProperty('AJUSTES', JSON.stringify(aj)); }
var LIT_ = null;
function liturgia_() {
  if (LIT_) return LIT_;
  // si no se puede leer, mejor parar y reintentar luego que crear misas sin su liturgia
  LIT_ = reintenta_(function () { return JSON.parse(UrlFetchApp.fetch(URL_LITURGIA).getContentText()); });
  return LIT_;
}
function reintenta_(fn) {
  for (var i = 0; ; i++) {
    try { return fn(); } catch (e) { if (i >= 4) throw e; Utilities.sleep(1000 * Math.pow(2, i)); }
  }
}
function etiqueta_(ev) { try { return JSON.parse(ev.getTag('misas') || 'null'); } catch (e) { return null; } }
function ponEtiqueta_(ev, o) { reintenta_(function () { ev.setTag('misas', JSON.stringify(o)); }); }
function limpia_(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, max || 300); }

/* ------------------------------------------------------------------ hoja de cálculo */
function libro_() { return SpreadsheetApp.openById(props_().getProperty('HOJA_ID')); }
function intenciones_() {
  var h = libro_().getSheetByName('Intenciones'), n = h.getLastRow() - 1;
  if (n < 1) return [];
  return h.getRange(2, 1, n, COLS_INT.length).getDisplayValues().map(function (f, i) {
    var r = { fila: i + 2 };
    COLS_INT.forEach(function (c, j) { r[c] = f[j]; });
    r.dia = Number(r.dia);
    return r;
  }).filter(function (r) { return r.id && r.texto; });
}
function escribeIntenciones_(lista) {
  var h = libro_().getSheetByName('Intenciones');
  if (!lista.length) return;
  var de = h.getLastRow() + 1;
  h.getRange(de, 1, lista.length, COLS_INT.length).setNumberFormat('@').setValues(lista.map(function (x) {
    return COLS_INT.map(function (c) { return x[c] == null ? '' : String(x[c]); });
  }));
}

/* ------------------------------------------------------------------ instalación */
function configurar() {
  var p = props_();
  liturgia_(); // comprueba que se puede leer
  if (!p.getProperty('CAL_ID') || !CalendarApp.getCalendarById(p.getProperty('CAL_ID'))) {
    var c = CalendarApp.createCalendar(NOMBRE_CAL, { timeZone: TZ, summary: 'Misas y confesiones de la parroquia San Sebastián Mártir' });
    p.setProperty('CAL_ID', c.getId());
    p.deleteProperty('HASTA');
  }
  if (!p.getProperty('HOJA_ID')) {
    var ss = SpreadsheetApp.create('Misas · intenciones mensuales y clave');
    p.setProperty('HOJA_ID', ss.getId());
    var h = ss.getSheets()[0].setName('Intenciones');
    h.getRange(1, 1, 1, COLS_INT.length).setValues([COLS_INT]).setFontWeight('bold');
    h.setFrozenRows(1);
    var k = ss.insertSheet('Panel');
    var abc = 'abcdefghijkmnpqrstuvwxyz23456789', clave = '', azar = Utilities.getUuid() + Utilities.getUuid();
    azar = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, azar);
    for (var i = 0; i < 24; i++) clave += abc.charAt((azar[i] + 256) % abc.length);
    k.getRange('A1:B3').setNumberFormat('@').setValues([
      ['Página', 'https://omnia.sansebastianmartir.es/misas/'],
      ['Clave (para Cloudflare, MISAS_CLAVE)', clave],
      ['Para cambiarla', 'escribe otra en B2 (mínimo 8 caracteres) y vuelve a ejecutar «configurar»; cámbiala también en Cloudflare']
    ]);
    k.setColumnWidth(1, 140); k.setColumnWidth(2, 520);
    importarIntenciones_();
  }
  var cl = String(libro_().getSheetByName('Panel').getRange('B2').getDisplayValue()).trim();
  if (cl.length < 8) throw new Error('La clave de la pestaña Panel (B2) debe tener al menos 8 caracteres.');
  p.setProperty('CLAVE', cl);
  ponDisparador_('cadaNoche', function (t) { t.timeBased().atHour(3).everyDays(1).inTimezone(TZ).create(); });
  ponDisparador_('cadaHora', function (t) { t.timeBased().everyHours(1).create(); });
  continuar();
  Logger.log('LISTO. Hoja con la clave (pestaña Panel): ' + libro_().getUrl());
}
function ponDisparador_(nombre, crea) { quitaDisparador_(nombre); crea(ScriptApp.newTrigger(nombre)); }
function quitaDisparador_(nombre) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === nombre) ScriptApp.deleteTrigger(t); });
}
/* Copia las citas «INTENCIONES n» del calendario principal. No las modifica. */
function importarIntenciones_() {
  var c = CalendarApp.getDefaultCalendar(), vistos = {}, r = [];
  // un año entero: así entran también los días 29, 30 y 31; manda la cita más próxima
  c.getEvents(fecha_(hoy_(), '00:00'), fecha_(sumaDias(hoy_(), 366), '00:00'), { search: 'INTENCIONES' }).forEach(function (ev) {
    var m = /^\s*intenciones\s+(\d{1,2})\s*$/i.exec(ev.getTitle());
    if (!m || vistos[m[1]]) return;
    vistos[m[1]] = 1;
    leerIntenciones(Number(m[1]), ev.getDescription()).forEach(function (x) { x.id = Utilities.getUuid().slice(0, 8); r.push(x); });
  });
  r.sort(function (a, b) { return a.dia - b.dia || (a.turno < b.turno ? -1 : a.turno > b.turno ? 1 : 0); });
  escribeIntenciones_(r);
}

/* ------------------------------------------------------------------ crear misas */
/* Intención puntual habitual: la misa por el pueblo, los domingos a las 12:30 */
function puntualDe_(f, h) { return diaSemana(f) === 0 && h === '12:30' ? 'PRO POPULO' : ''; }
function datosDefecto_(f, x, plan, aj, ints) {
  return { celebra: x.celebra, liturgia: liturgiaDe(f, x.h, aj, liturgia_()), mensual: mensualDe(f, turnoDe(x.h, plan, aj, x.lugar), ints), puntual: x.lugar ? '' : puntualDe_(f, x.h), nota: '', lugar: x.lugar || '' };
}
function creaMisa_(f, h, dur, d) {
  var ini = fecha_(f, h), fin = new Date(ini.getTime() + dur * 60000);
  var ev = reintenta_(function () { return cal_().createEvent(tituloMisa(d), ini, fin, { description: descMisa(d) }); });
  etiquetaMisa_(ev, d, null);
  if (!d.lugar) creaConf_(ev, d);
  return ev;
}
function etiquetaMisa_(ev, d, conf) {
  var et = etiqueta_(ev) || {};
  ponEtiqueta_(ev, { k: 'misa', i: ev.getId(), t: tituloMisa(d), a: ev.getStartTime().getTime(), b: ev.getEndTime().getTime(), c: conf || et.c || '', l: d.lugar || undefined });
}
function creaConf_(ev, d, quien) {
  var auto = confesorDe(d.celebra), q = quien || auto;
  var ini = new Date(ev.getStartTime().getTime() - 1800000), fin = ev.getEndTime();
  var c = reintenta_(function () { return cal_().createEvent(tituloConf(q), ini, fin, { description: 'Confiesa: ' + q }); });
  ponEtiqueta_(c, { k: 'conf', m: ev.getId(), q: q, u: auto });
  etiquetaMisa_(ev, d, c.getId());
  return c;
}
function creaDia_(f, aj, ints) {
  var plan = planDia(f, aj), hay = {};
  if (!plan.length) return;
  misasEntre_(f, f).forEach(function (m) { hay[claveMisa(m)] = 1; });
  plan.forEach(function (x) { if (!hay[claveMisa(x)]) creaMisa_(f, x.h, x.dur, datosDefecto_(f, x, plan, aj, ints)); });
}
/* Último día que debe estar creado: al empezar cada mes se añade uno más */
function metaHasta_() {
  var h = hoy_(), i = Number(h.slice(0, 4)) * 12 + Number(h.slice(5, 7)) - 1 + MESES_VISTA;
  return sumaDias(Math.floor(i / 12) + '-' + dosCifras(i % 12 + 1) + '-01', -1);
}
/* Cada poco suelta el calendario para que quien esté guardando en la página no tenga que esperar */
function respira_(lock, t) {
  if (Date.now() - t.ms < 15000) return true;
  lock.releaseLock(); Utilities.sleep(1500);
  t.ms = Date.now();
  return lock.tryLock(30000);
}
/* Avanza lo que quede pendiente (crear días nuevos, aplicar ajustes). Si no le da tiempo, sigue en un minuto. */
function continuar() {
  var t0 = Date.now(), lock = LockService.getScriptLock(), p = props_(), falta = false, t = { ms: t0 };
  quitaDisparador_('continuar');
  if (!lock.tryLock(30000)) { ScriptApp.newTrigger('continuar').timeBased().after(60000).create(); return; }
  try {
    if (!p.getProperty('FIJAS') && !p.getProperty('REHACER')) { // una sola vez: añade las misas fijas a los días ya creados
      var sin = ajustes_(); sin.fijas = [];
      p.setProperty('REHACER', JSON.stringify({ desde: hoy_(), aj: sin }));
      p.setProperty('FIJAS', '1');
    }
    var aj = ajustes_(), ints = intenciones_(), pend = JSON.parse(p.getProperty('REHACER') || 'null');
    var hasta = p.getProperty('HASTA') || sumaDias(hoy_(), -1);
    if (pend) {
      for (var g = pend.desde < hoy_() ? hoy_() : pend.desde; g <= hasta; g = sumaDias(g, 1)) {
        if (Date.now() - t0 > MAX_MS || !respira_(lock, t)) { falta = true; break; }
        aj = ajustes_(); ints = intenciones_();
        rehaceDia_(g, pend.aj, aj, ints);
        pend.desde = sumaDias(g, 1);
        if (Number(g.slice(8)) % 5 === 0) p.setProperty('REHACER', JSON.stringify(pend));
      }
      if (falta) p.setProperty('REHACER', JSON.stringify(pend)); else p.deleteProperty('REHACER');
    }
    var fin = metaHasta_(), f = sumaDias(hasta, 1);
    if (f < hoy_()) f = hoy_();
    for (; !falta && f <= fin; f = sumaDias(f, 1)) {
      if (Date.now() - t0 > MAX_MS || !respira_(lock, t)) { falta = true; break; }
      creaDia_(f, ajustes_(), intenciones_());
      p.setProperty('HASTA', f);
    }
  } finally { lock.releaseLock(); }
  if (falta) ScriptApp.newTrigger('continuar').timeBased().after(60000).create();
  else if (!p.getProperty('AVISO_CAL')) {
    try { // aviso inmediato de Google; si no se pudiera crear, queda la pasada de cada hora
      ponDisparador_('alCambiar', function (t) { t.forUserCalendar(p.getProperty('CAL_ID')).onEventUpdated().create(); });
      p.setProperty('AVISO_CAL', '1');
    } catch (e) { Logger.log(e); }
  }
}
/* Pasa un día de las reglas viejas a las nuevas respetando lo que se haya cambiado a mano. */
function rehaceDia_(f, aj0, aj1, ints) {
  var p0 = planDia(f, aj0), p1 = planDia(f, aj1);
  var i0 = p0.map(function (x) { return datosDefecto_(f, x, p0, aj0, ints); });
  var i1 = p1.map(function (x) { return datosDefecto_(f, x, p1, aj1, ints); });
  if (JSON.stringify([p0, i0]) === JSON.stringify([p1, i1])) return;
  var ms = misasEntre_(f, f), usadas = {};
  // primero casa por hora; las que sobran se emparejan por orden solo si hay el mismo número de misas
  function destino(i) {
    for (var j = 0; j < p1.length; j++) if (claveMisa(p1[j]) === claveMisa(p0[i])) return j;
    return p0.length === p1.length && (p0[i].lugar || '') === (p1[i].lugar || '') ? i : -1;
  }
  p0.forEach(function (o, i) {
    var m = ms.filter(function (x) { return claveMisa(x) === claveMisa(o); })[0], j = destino(i), n = p1[j];
    if (j >= 0) usadas[j] = 1;
    if (!m) return; // la quitaron o la movieron a mano
    var intacta = m.celebra === i0[i].celebra && m.liturgia === i0[i].liturgia && m.mensual === i0[i].mensual && m.puntual === i0[i].puntual && !m.nota && !m.funeral;
    if (!n) { if (intacta) borraMisa_(m.ev); return; }
    var d = { funeral: m.funeral, lugar: m.lugar };
    ['celebra', 'liturgia', 'mensual', 'puntual', 'nota'].forEach(function (k) { d[k] = m[k] === i0[i][k] ? i1[j][k] : m[k]; });
    guardaMisa_(m.ev, f, n.h, m.dur === o.dur ? n.dur : m.dur, d);
  });
  p1.forEach(function (n, j) {
    if (!usadas[j] && !ms.some(function (x) { return claveMisa(x) === claveMisa(n); })) creaMisa_(f, n.h, n.dur, i1[j]);
  });
}

/* ------------------------------------------------------------------ leer y guardar */
function esMisa_(ev, et) { return !ev.isAllDayEvent() && (et ? et.k === 'misa' : !!leerTitulo(ev.getTitle())); }
function leeMisa_(ev) {
  var et = etiqueta_(ev), d = leerDesc(ev.getDescription()), de = et && et.l || '', t = leerTitulo(ev.getTitle(), de);
  var funeral = !!(t || et && leerTitulo(et.t, de) || {}).funeral; // solo se apunta en el título
  // si en el móvil han cambiado el título, manda el título
  if (t && (!et || ev.getTitle() !== et.t)) {
    var a = et && leerTitulo(et.t, de);
    if (t.celebra && (!a || t.celebra !== a.celebra)) d.celebra = t.celebra;
    if (!a ? t.puntual : t.puntual !== a.puntual) d.puntual = t.puntual;
  }
  var ini = ev.getStartTime(), f = diaDe_(ini), h = horaDe_(ini);
  return {
    ev: ev, et: et, id: ev.getId(), f: f, h: h, dur: Math.round((ev.getEndTime() - ini) / 60000),
    celebra: normSacerdote(d.celebra), liturgia: d.liturgia == null ? liturgiaDe(f, h, ajustes_(), liturgia_()) : d.liturgia,
    mensual: d.mensual || '', puntual: d.puntual || '', nota: d.nota || '', funeral: funeral, lugar: de || (t ? t.lugar : '')
  };
}
function eventos_(de, a) { return cal_().getEvents(fecha_(de, '00:00'), fecha_(sumaDias(a, 1), '00:00')); }
function misasEntre_(de, a) {
  return eventos_(de, a).filter(function (ev) { return esMisa_(ev, etiqueta_(ev)); }).map(leeMisa_).filter(function (m) { return m.f >= de && m.f <= a; });
}
/* getEventById puede devolver citas ya borradas: se comprueba que siga en el calendario */
function vivo_(id) {
  if (!id) return null;
  var ev = null;
  try { ev = cal_().getEventById(id); } catch (e) { return null; }
  if (!ev) return null;
  return cal_().getEvents(ev.getStartTime(), ev.getEndTime()).filter(function (x) { return x.getId() === id; })[0] || null;
}
function guardaMisa_(ev, f, h, dur, d) {
  var ini = fecha_(f, h), fin = new Date(ini.getTime() + dur * 60000);
  if (ini.getTime() !== ev.getStartTime().getTime() || fin.getTime() !== ev.getEndTime().getTime()) reintenta_(function () { ev.setTime(ini, fin); });
  sincMisa_(ev, d, vivo_((etiqueta_(ev) || {}).c));
}
function borraMisa_(ev) {
  var c = vivo_((etiqueta_(ev) || {}).c);
  if (c) c.deleteEvent();
  ev.deleteEvent();
}
/* Deja título, descripción y confesiones de una misa de acuerdo con sus datos. */
function sincMisa_(ev, d, conf) {
  var et = etiqueta_(ev), id = ev.getId(), t = tituloMisa(d), s = descMisa(d);
  if (ev.getTitle() !== t) reintenta_(function () { ev.setTitle(t); });
  if (textoPlano(ev.getDescription()).trim() !== textoPlano(s).trim()) reintenta_(function () { ev.setDescription(s); });
  var a = ev.getStartTime().getTime(), b = ev.getEndTime().getTime();
  var l = d.lugar || undefined;
  if (!et || et.i !== id) { ponEtiqueta_(ev, { k: 'misa', i: id, t: t, a: a, b: b, c: '', l: l }); if (!l) creaConf_(ev, d); return; } // misa añadida desde el móvil
  if (conf) {
    var ec = etiqueta_(conf) || {}, auto = confesorDe(d.celebra);
    var q = confesorEn_(conf);
    if (q === ec.u && q === ec.q || ec.u !== auto) q = auto; // era el automático, o ha cambiado el celebrante
    ponConf_(conf, id, q, auto);
    if (et.a !== a || et.b !== b) reintenta_(function () { conf.setTime(new Date(a - 1800000), new Date(b)); });
  } // si no está, es que la han borrado a propósito
  if (et.t !== t || et.a !== a || et.b !== b || et.l !== l) ponEtiqueta_(ev, { k: 'misa', i: id, t: t, a: a, b: b, c: et.c, l: l });
}
/* Escribe quién confiesa en el título, la descripción y la etiqueta */
function ponConf_(conf, id, q, auto) {
  var ec = etiqueta_(conf) || {}, t = tituloConf(q);
  if (textoPlano(conf.getDescription()).trim() !== 'Confiesa: ' + q) reintenta_(function () { conf.setDescription('Confiesa: ' + q); });
  if (conf.getTitle() !== t) reintenta_(function () { conf.setTitle(t); });
  if (ec.q !== q || ec.u !== auto) ponEtiqueta_(conf, { k: 'conf', m: id, q: q, u: auto });
}
function confesorEn_(conf) {
  var ec = etiqueta_(conf) || {}, t = leerConf(conf.getTitle());
  if (t && ec.q && t !== ec.q) return t; // lo han cambiado en el título
  var l = textoPlano(conf.getDescription()).split('\n').filter(function (x) { return x.trim(); })[0] || '';
  return normSacerdote(l.replace(/^\s*confiesa\s*:/i, ''));
}
/* Recoge lo que se haya cambiado desde el móvil, empezando por «desde». Si no le da tiempo devuelve por dónde va; si termina, 0. */
function sincronizar_(ms, desde) {
  var t0 = Date.now(), p = props_(), de = hoy_(), a = p.getProperty('HASTA') || de, evs = eventos_(sumaDias(de, -1), sumaDias(a, 30)), confs = {}, ids = {};
  var aj = ajustes_(), alarga = !p.getProperty('VISPERAS'); // una sola vez: las vísperas creadas con la duración de diario
  var pueblo = !p.getProperty('PRO_POPULO'); // una sola vez: las misas creadas antes de tener intención puntual habitual
  evs.forEach(function (ev) { ids[ev.getId()] = 1; });
  evs.forEach(function (ev) { var et = etiqueta_(ev); if (et && et.k === 'conf') confs[ev.getId()] = { ev: ev, m: et.m }; });
  for (var i = 0; i < evs.length; i++) {
    var ev = evs[i], ini = ev.getStartTime().getTime();
    if (desde && ini < desde) continue;
    if (ms && Date.now() - t0 > ms) return ini;
    var et = etiqueta_(ev);
    if (!esMisa_(ev, et) || diaDe_(ev.getStartTime()) < de) continue;
    var c = et && et.i === ev.getId() && et.c ? (confs[et.c] ? confs[et.c].ev : vivo_(et.c)) : null, m = leeMisa_(ev);
    if (alarga) alargaVispera_(m, aj);
    if (pueblo && !m.puntual && !m.funeral && !m.lugar) m.puntual = puntualDe_(m.f, m.h);
    sincMisa_(ev, m, c);
  }
  if (alarga) p.setProperty('VISPERAS', '1');
  if (pueblo) p.setProperty('PRO_POPULO', '1');
  Object.keys(confs).forEach(function (k) { // confesiones cuya misa se ha borrado
    var c = confs[k];
    if (diaDe_(c.ev.getStartTime()) >= de && !ids[c.m] && !vivo_(c.m)) c.ev.deleteEvent();
  });
  return 0;
}
function alargaVispera_(m, aj) {
  if (m.lugar) return;
  var x = planDia(m.f, aj).filter(function (y) { return y.h === m.h; })[0];
  if (!x || tipoDia(m.f, aj) !== 'laborable' || x.dur === aj.durLaborable || m.dur !== aj.durLaborable) return;
  var ini = m.ev.getStartTime(), fin = new Date(ini.getTime() + x.dur * 60000);
  reintenta_(function () { m.ev.setTime(ini, fin); });
}
/* Va por tramos de un minuto y suelta el calendario entre ellos, para no bloquear a quien esté guardando en la página. */
function alCambiar() { repasa_(0); }
function seguir() { quitaDisparador_('seguir'); repasa_(Number(props_().getProperty('SIGUE')) || 0); }
function repasa_(desde) {
  var t0 = Date.now(), falta = true;
  while (falta && Date.now() - t0 < 200000) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) return; // lo recogerá la pasada de cada hora
    try { falta = desde = sincronizar_(40000, desde); } finally { lock.releaseLock(); }
    if (falta) Utilities.sleep(1500);
  }
  if (falta) { props_().setProperty('SIGUE', String(desde)); ponDisparador_('seguir', function (t) { t.timeBased().after(60000).create(); }); }
}
function cadaHora() { if (props_().getProperty('HASTA')) alCambiar(); }
function cadaNoche() { alCambiar(); continuar(); }

/* ------------------------------------------------------------------ web */
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function compruebaClave_(clave) {
  var cache = CacheService.getScriptCache(), fallos = Number(cache.get('fallos') || 0);
  if (fallos >= 10) throw new Error('Demasiados intentos. Espera diez minutos.');
  var buena = props_().getProperty('CLAVE');
  if (!buena || clave !== buena) {
    cache.put('fallos', String(fallos + 1), 600);
    Utilities.sleep(1000);
    throw new Error('Clave incorrecta');
  }
}
function doGet() { return json_({ ok: true }); }
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var d = JSON.parse(e.postData.contents || '{}');
    compruebaClave_(String(d.clave || ''));
    if (d.accion !== 'estado' && d.accion !== 'misas' && !lock.tryLock(25000)) throw new Error('El calendario se está actualizando. Prueba otra vez en un minuto.');
    var fn = { estado: estado_, misas: wMisas_, guardar: wGuardar_, borrar: wBorrar_, dia: wDia_, intencion: wIntencion_, ajustes: wAjustes_ }[d.accion];
    if (!fn) throw new Error('Acción desconocida');
    var r = fn(d) || {};
    r.ok = true;
    return json_(r);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally { try { lock.releaseLock(); } catch (x) {} }
}
function valF_(f) { if (!/^20\d\d-\d\d-\d\d$/.test(f || '')) throw new Error('Fecha no válida'); return f; }
function valH_(h) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h || '')) throw new Error('Hora no válida'); return h; }
function estado_() {
  return {
    ajustes: ajustes_(), hasta: props_().getProperty('HASTA') || '', cal: props_().getProperty('CAL_ID'), pendiente: !!props_().getProperty('REHACER'),
    intenciones: intenciones_().map(function (x) { delete x.fila; return x; })
  };
}
function salida_(m, confs) {
  var o = {}, c = confs && confs[(m.et || {}).c];
  ['id', 'f', 'h', 'dur', 'celebra', 'liturgia', 'mensual', 'puntual', 'nota', 'funeral', 'lugar'].forEach(function (k) { o[k] = m[k]; });
  o.confiesa = c ? confesorEn_(c) : '';
  o.conf = !!c;
  return o;
}
function wMisas_(d) {
  var a = valF_(d.hasta), de = valF_(d.desde);
  if (a > sumaDias(de, 45)) a = sumaDias(de, 45);
  var confs = {}, ms = [];
  eventos_(de, a).forEach(function (ev) {
    var et = etiqueta_(ev);
    if (et && et.k === 'conf') confs[ev.getId()] = ev; else if (esMisa_(ev, et)) ms.push(leeMisa_(ev));
  });
  return { misas: ms.map(function (m) { return salida_(m, confs); }) };
}
function limpiaLugar_(s) { return limpia_(s, 40).replace(/[·\n🟡🟢🔵]/gu, ' ').replace(/\s+/g, ' ').trim(); }
function wGuardar_(d) {
  var m = d.misa || {}, f = valF_(m.f), h = valH_(m.h), dur = Math.max(10, Math.min(240, Number(m.dur) || 30));
  var x = { celebra: normSacerdote(limpia_(m.celebra, 80)), liturgia: limpia_(m.liturgia, 300).replace(/\n/g, ' '), mensual: limpia_(m.mensual, 3000), puntual: limpia_(m.puntual, 500), nota: limpia_(m.nota, 2000), funeral: !!m.funeral, lugar: limpiaLugar_(m.lugar) };
  var ev;
  if (m.id) {
    ev = vivo_(m.id);
    if (!ev) throw new Error('Esta misa ya no está en el calendario. Actualiza la página.');
    if (m.funeral === undefined) x.funeral = leeMisa_(ev).funeral;
    if (m.lugar === undefined) x.lugar = leeMisa_(ev).lugar;
    guardaMisa_(ev, f, h, dur, x);
  } else ev = creaMisa_(f, h, dur, x);
  var c = vivo_((etiqueta_(ev) || {}).c), auto = confesorDe(x.celebra);
  if (m.conf === false) { if (c) c.deleteEvent(); }
  else {
    var q = m.confiesa ? normSacerdote(limpia_(m.confiesa, 80)) : auto;
    if (!c) creaConf_(ev, x, q);
    else ponConf_(c, ev.getId(), q, auto);
  }
  return { id: ev.getId() };
}
function wBorrar_(d) {
  var ev = vivo_(d.id);
  if (ev && esMisa_(ev, etiqueta_(ev))) borraMisa_(ev);
}
function wDia_(d) {
  var f = valF_(d.fecha), aj0 = ajustes_(), aj1 = ajustes_();
  if (['', 'festivo', 'laborable', 'ninguna'].indexOf(d.tipo) < 0) throw new Error('Tipo no válido');
  if (d.tipo) aj1.dias[f] = d.tipo; else delete aj1.dias[f];
  Object.keys(aj1.dias).forEach(function (k) { if (k < sumaDias(hoy_(), -30)) delete aj1.dias[k]; });
  guardaAjustes_(aj1);
  // también la víspera, que cambia de duración
  [sumaDias(f, -1), f].forEach(function (x) { if (x >= hoy_() && x <= (props_().getProperty('HASTA') || '')) rehaceDia_(x, aj0, aj1, intenciones_()); });
}
function wIntencion_(d) {
  var antes = intenciones_(), h = libro_().getSheetByName('Intenciones'), x = d.item || {}, id = String(x.id || ''), viejo = antes.filter(function (r) { return r.id === id; })[0], dias = {};
  if (viejo) dias[viejo.dia] = 1;
  if (d.borrar) { if (viejo) h.deleteRow(viejo.fila); }
  else {
    var n = { id: id || Utilities.getUuid().slice(0, 8), dia: Math.round(Number(x.dia)), turno: x.turno === 'T' ? 'T' : 'M', tipo: ['difuntos', 'familia', 'otras'].indexOf(x.tipo) >= 0 ? x.tipo : 'otras', texto: limpia_(x.texto, 300).replace(/\n/g, ' '), hasta: /^20\d\d-(0[1-9]|1[0-2])$/.test(x.hasta || '') ? x.hasta : '', nota: limpia_(x.nota, 500).replace(/\n/g, ' ') };
    if (!(n.dia >= 1 && n.dia <= 31) || !n.texto) throw new Error('Falta el día o la intención');
    dias[n.dia] = 1;
    if (viejo) h.getRange(viejo.fila, 1, 1, COLS_INT.length).setNumberFormat('@').setValues([COLS_INT.map(function (c) { return String(n[c]); })]);
    else escribeIntenciones_([n]);
  }
  SpreadsheetApp.flush();
  var ahora = intenciones_(), aj = ajustes_(), a = props_().getProperty('HASTA') || '';
  for (var f = hoy_(); f <= a; f = sumaDias(f, 1)) {
    if (!dias[Number(f.slice(8))]) continue;
    var plan = planDia(f, aj);
    misasEntre_(f, f).forEach(function (m) {
      var t = turnoDe(m.h, plan, aj, m.lugar), v = mensualDe(f, t, antes);
      if (t && m.mensual === v && v !== mensualDe(f, t, ahora)) { m.mensual = mensualDe(f, t, ahora); guardaMisa_(m.ev, f, m.h, m.dur, m); }
    });
  }
  return { intenciones: ahora.map(function (r) { delete r.fila; return r; }) };
}
function wAjustes_(d) {
  var aj0 = ajustes_(), n = d.ajustes || {}, aj1 = ajustes_();
  ['laborable', 'festivo', 'laborableVerano', 'festivoVerano'].forEach(function (k) {
    if (!n[k]) return;
    aj1[k] = n[k].slice(0, 8).map(function (x) {
      return { h: valH_(x.h), quien: /^lab/.test(k) ? x.quien.slice(0, 6).map(function (q) { return normSacerdote(limpia_(q, 80)); }) : normSacerdote(limpia_(x.quien, 80)) };
    }).sort(function (a, b) { return a.h < b.h ? -1 : 1; });
  });
  ['durLaborable', 'durFestivo'].forEach(function (k) { if (Number(n[k]) >= 10 && Number(n[k]) <= 240) aj1[k] = Number(n[k]); });
  if (n.mananaFestivo) aj1.mananaFestivo = valH_(n.mananaFestivo);
  if (n.festivos) aj1.festivos = n.festivos.slice(0, 60).filter(function (x) { return /^(20\d\d-)?\d\d-\d\d$/.test(x.f); }).map(function (x) {
    var o = { f: x.f, n: limpia_(x.n, 80) };
    if (x.sin && x.sin.length) o.sin = x.sin.map(valH_);
    return o;
  });
  if (n.fijas) aj1.fijas = n.fijas.slice(0, 20).filter(function (x) { return x.ds >= 0 && x.ds <= 6 && limpiaLugar_(x.lugar); }).map(function (x) {
    return { ds: Math.round(Number(x.ds)), h: valH_(x.h), quien: normSacerdote(limpia_(x.quien, 80)), lugar: limpiaLugar_(x.lugar), dur: Math.max(10, Math.min(240, Number(x.dur) || 30)) };
  });
  if (props_().getProperty('REHACER')) throw new Error('Todavía se están aplicando los cambios anteriores. Prueba en unos minutos.');
  guardaAjustes_(aj1);
  props_().setProperty('REHACER', JSON.stringify({ desde: hoy_(), aj: aj0 }));
  quitaDisparador_('continuar');
  ScriptApp.newTrigger('continuar').timeBased().after(1000).create();
  return { ajustes: aj1, pendiente: true };
}
