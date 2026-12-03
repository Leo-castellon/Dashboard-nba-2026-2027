'use strict';
/* Dashboard NBA 2026-27: lee datos.json, calcula en el navegador y dibuja los gráficos en SVG. */

const C = { mejor: '#2F6BB3', peor: '#E8590C', neutro: '#6B7A90', claro: '#C3CAD5', tinta: '#14213D' };
const TOTAL_PARTIDOS = 1230;
const $ = (s, el = document) => el.querySelector(s);
const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
const F = {
  n0: (v) => nf(0).format(v), n1: (v) => nf(1).format(v),
  pct: (v) => nf(1).format(v * 100) + ' %',
  pct0: (v) => nf(0).format(v * 100) + ' %',
  sig1: (v) => (Math.abs(v) < 0.05 ? nf(1).format(0) : (v > 0 ? '+' : '−') + nf(1).format(Math.abs(v))),
  sigPct: (v) => (Math.abs(v) < 0.0005 ? '0,0 pp' : (v > 0 ? '+' : '−') + nf(1).format(Math.abs(v) * 100) + ' pp'),
  fecha: (s) => s.slice(8, 10) + '/' + s.slice(5, 7),
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let D;
const INICIAL = { conf: '', ventana: 10, ventanaEq: 0, equipo: 'SAS', jugEquipo: 'LAL', jugador: '', metricaEq: 'ortg', metricaJug: 'ppg' };
const E = { desde: '', hasta: '', ...INICIAL };

/* ---------------- carga ---------------- */
function filas(t) { return t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]]))); }

async function iniciar() {
  const j = await (await fetch('datos.json', { cache: 'no-cache' })).json();
  D = {
    equipos: j.equipos, eqInfo: Object.fromEntries(j.equipos.map((e) => [e.abrev, e])), jug: j.jugadores,
    partidos: filas(j.partidos), ep: filas(j.ep), per: filas(j.periodos), jp: filas(j.jp),
  };
  const fechas = D.partidos.map((p) => p.fecha).sort();
  D.min = fechas[0]; D.max = fechas[fechas.length - 1];
  E.desde = D.min; E.hasta = D.max;
  $('#actualizado').textContent = `Partidos hasta el ${fmtLarga(j.ultimo_partido)} · actualizado el ${F.fecha(j.actualizado)} a las ${j.actualizado.slice(11)} (hora de Colombia) · fuente: ESPN`;
  for (const id of ['f-desde', 'f-hasta']) { $('#' + id).min = D.min; $('#' + id).max = D.max; }
  $('#f-desde').onchange = (e) => { E.desde = e.target.value || D.min; if (E.desde > E.hasta) E.hasta = E.desde; dibujar(); };
  $('#f-hasta').onchange = (e) => { E.hasta = e.target.value || D.max; if (E.hasta < E.desde) E.desde = E.hasta; dibujar(); };
  $('#f-conf').onchange = (e) => { E.conf = e.target.value; dibujar(); };
  $('#f-reset').onclick = () => { Object.assign(E, INICIAL, { desde: D.min, hasta: D.max }); dibujar(); };
  window.addEventListener('hashchange', dibujar);
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(dibujar, 150); });
  document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('svg')) tip().hidden = true; });
  document.addEventListener('click', alternarTabla);
  prepararMenu();
  dibujar();
}
/* Menú desplegable de páginas: se abre con el botón y se cierra al elegir, al hacer clic fuera o con Esc. */
function prepararMenu() {
  const btn = $('#menu-btn'), nav = $('#menu');
  const abrir = (si) => { nav.hidden = !si; btn.setAttribute('aria-expanded', String(si)); if (si) (nav.querySelector('.activa') || nav.querySelector('a')).focus(); };
  btn.onclick = () => abrir(nav.hidden);
  nav.addEventListener('click', (ev) => { if (ev.target.closest('a')) abrir(false); });
  document.addEventListener('pointerdown', (ev) => { if (!nav.hidden && !ev.target.closest('.menu')) abrir(false); });
  document.addEventListener('keydown', (ev) => {
    if (nav.hidden) return;
    const links = [...nav.querySelectorAll('a')], i = links.indexOf(document.activeElement);
    if (ev.key === 'Escape') { abrir(false); btn.focus(); }
    if (ev.key === 'ArrowDown') { ev.preventDefault(); links[(i + 1) % links.length].focus(); }
    if (ev.key === 'ArrowUp') { ev.preventDefault(); links[(i - 1 + links.length) % links.length].focus(); }
  });
}
function fmtLarga(s) {
  const m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return `${+s.slice(8, 10)} de ${m[+s.slice(5, 7) - 1]}`;
}

/* ---------------- cálculos ---------------- */
const enRango = (f) => f.fecha >= E.desde && f.fecha <= E.hasta;
const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
const posesiones = (tci, ro, per, tli) => tci - ro + per + 0.44 * tli;
const restarDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

function aggEquipo(rows) {
  const n = rows.length;
  if (!n) return null;
  const s = (k) => sum(rows, k);
  const g = rows.filter((r) => r.resultado === 'G').length;
  const pos = posesiones(s('tci'), s('reb_of'), s('perdidas'), s('tli'));
  const posR = posesiones(s('r_tci'), s('r_reb_of'), s('r_perdidas'), s('r_tli'));
  const ortg = 100 * s('pts') / pos, drtg = 100 * s('pts_rival') / posR;
  return {
    pj: n, g, p: n - g, pctV: g / n, ppg: s('pts') / n, ppgR: s('pts_rival') / n, dif: (s('pts') - s('pts_rival')) / n,
    ortg, drtg, net: ortg - drtg, ritmo: (pos + posR) / 2 / n,
    efg: (s('tca') + 0.5 * s('t3a')) / s('tci'), efgR: (s('r_tca') + 0.5 * s('r_t3a')) / s('r_tci'),
    tov: s('perdidas') / pos, tovR: s('r_perdidas') / posR,
    orb: s('reb_of') / (s('reb_of') + s('r_reb_def')), drb: s('reb_def') / (s('reb_def') + s('r_reb_of')),
    ftr: s('tla') / s('tci'), p3: s('t3a') / s('t3i'), tasa3: s('t3i') / s('tci'),
  };
}
/* n = 0: todo el rango; n > 0: solo los últimos n partidos de cada equipo (la liga se calcula con esos mismos partidos). */
function equiposEnRango(n = 0) {
  let rows = D.ep.filter(enRango);
  const por = {};
  for (const r of rows) (por[r.equipo] ||= []).push(r);
  if (n) {
    for (const k in por) por[k] = por[k].sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-n);
    rows = Object.values(por).flat();
  }
  const lista = D.equipos.filter((e) => por[e.abrev])
    .map((e) => ({ ...e, ...aggEquipo(por[e.abrev]), rows: por[e.abrev].sort((a, b) => a.fecha.localeCompare(b.fecha)) }));
  return { lista, liga: aggEquipo(rows), visibles: lista.filter((e) => !E.conf || e.conferencia === E.conf) };
}
function racha(rows) {
  if (!rows.length) return '–';
  const u = rows[rows.length - 1].resultado; let n = 0;
  for (let i = rows.length - 1; i >= 0 && rows[i].resultado === u; i--) n++;
  return u + n;
}
function aggJugador(rows) {
  const n = rows.length, s = (k) => sum(rows, k), min = s('min');
  const intentos = s('tci') + 0.44 * s('tli');
  const usoNum = rows.reduce((a, r) => a + (r.tci + 0.44 * r.tli + r.perdidas) * r.eq_min / 5, 0);
  const usoDen = rows.reduce((a, r) => a + r.min * (r.eq_tci + 0.44 * r.eq_tli + r.eq_perdidas), 0);
  return {
    pj: n, mpg: min / n, ppg: s('pts') / n, rpg: s('reb') / n, apg: s('ast') / n, spg: s('rob') / n, bpg: s('tap') / n,
    t3pg: s('t3a') / n, ts: intentos ? s('pts') / (2 * intentos) : 0,
    p36: min ? 36 * s('pts') / min : 0, uso: usoDen ? usoNum / usoDen : 0,
    pts2: (s('tca') - s('t3a')) * 2 / n, pts3: s('t3a') * 3 / n, ptsTl: s('tla') / n,
  };
}
function jugadoresEnRango() {
  const por = {};
  for (const r of D.jp) if (enRango(r)) (por[r.id_jugador] ||= []).push(r);
  return Object.entries(por).map(([id, rows]) => {
    rows.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const eq = rows[rows.length - 1].equipo;
    return { id, nombre: D.jug[id][0], equipo: eq, conf: D.eqInfo[eq]?.conferencia, rows, ...aggJugador(rows) };
  });
}
/* Ventana: cada jugador se mide en los últimos n partidos de su equipo actual (n = 0: todo el rango).
   Es elegible si jugó al menos el 70 % de esa ventana (50 % si es todo el rango), así un lesionado
   reciente sale del ranking aunque sus números previos sean altos. sinJugar = partidos de su equipo después del último que jugó. */
function jugadoresVentana(n) {
  const juegosEq = {};
  for (const r of D.ep) if (enRango(r)) (juegosEq[r.equipo] ||= []).push(r);
  for (const k in juegosEq) juegosEq[k].sort((a, b) => a.fecha.localeCompare(b.fecha));
  return jugadoresEnRango().map((j) => {
    const delEq = juegosEq[j.equipo] || [];
    const vent = n ? delEq.slice(-n) : delEq;
    const ids = new Set(vent.map((x) => x.id_partido));
    const rows = n ? j.rows.filter((r) => r.equipo === j.equipo && ids.has(r.id_partido)) : j.rows;
    const ultimo = j.rows[j.rows.length - 1];
    const idx = delEq.findIndex((x) => x.id_partido === ultimo.id_partido);
    const sinJugar = idx < 0 ? 0 : delEq.length - 1 - idx;
    const minimo = Math.max(1, Math.ceil((n ? 0.7 : 0.5) * vent.length));
    if (!rows.length) return null;
    return { ...j, rows, ...aggJugador(rows), ventana: vent.length, minimo, sinJugar, ultimaFecha: ultimo.fecha, elegible: rows.length >= minimo };
  }).filter(Boolean);
}
const estadoJug = (j) => (j.sinJugar ? `No juega hace ${j.sinJugar} ${j.sinJugar === 1 ? 'partido' : 'partidos'}` : 'Jugó el último');
function tsLiga() { const r = D.jp.filter(enRango); return sum(r, 'pts') / (2 * (sum(r, 'tci') + 0.44 * sum(r, 'tli'))); }

/* ---------------- textos de apoyo ---------------- */
/** Flecha + color + texto: la dirección nunca depende solo del color. */
function delta(v, ref, fmtDif, mayorEsMejor = true) {
  const d = v - ref;
  if (Math.abs(d) < 1e-9) return '<span class="delta">= igual</span>';
  const clase = mayorEsMejor == null ? '' : ((d > 0) === mayorEsMejor ? 'pos' : 'neg');
  return `<span class="delta ${clase}">${d > 0 ? '▲' : '▼'} ${fmtDif(d)}</span>`;
}
const nombreEq = (ab) => D.eqInfo[ab]?.equipo || ab;
const apellido = (n) => n.split(' ').slice(1).join(' ') || n;

/* ---------------- tooltip (ratón y toque) ---------------- */
const tip = () => $('#tip');
function mostrarTip(ev, html) {
  const t = tip(); t.innerHTML = html; t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + w > innerWidth - 8) x = Math.max(8, ev.clientX - w - 14);
  if (y + h > innerHeight - 8) y = Math.max(8, ev.clientY - h - 14);
  t.style.left = x + 'px'; t.style.top = y + 'px';
}
function conTip(svg) {
  const mover = (ev) => { const g = ev.target.closest('[data-tip]'); if (g) mostrarTip(ev, g.dataset.tip); else tip().hidden = true; };
  svg.addEventListener('pointermove', mover);
  svg.addEventListener('pointerdown', mover);
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') tip().hidden = true; });
}

/* ---------------- vista en tabla de cada gráfico ---------------- */
function guardarTabla(el, cols, rows) { el._tabla = { cols, rows }; }
function alternarTabla(ev) {
  const b = ev.target.closest('.ver-tabla');
  if (!b) return;
  const graf = document.getElementById(b.dataset.para), vista = graf.nextElementSibling;
  const mostrar = vista.hidden;
  if (mostrar && graf._tabla) tabla(vista, graf._tabla.cols, graf._tabla.rows, { orden: null });
  vista.hidden = !mostrar; graf.hidden = mostrar;
  b.textContent = mostrar ? 'Ver gráfico' : 'Ver tabla';
  b.setAttribute('aria-pressed', String(mostrar));
}

/* ---------------- gráficos SVG ---------------- */
function svgEl(ancho, alto, contenido, etiqueta) {
  return `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img" aria-label="${esc(etiqueta || '')}">${contenido}</svg>`;
}
function ticks(min, max, n = 5) {
  const paso0 = (max - min) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0);
  const t = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) t.push(+v.toFixed(10));
  return t;
}
function barra(x, y, w, h, color, extremo) {
  // extremo de datos redondeado (4 px) y base recta
  if (w <= 0.5 || h <= 0.5) return '';
  const r = Math.min(4, w / 2, h / 2);
  const d = {
    der: `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z`,
    izq: `M${x + w},${y}h-${w - r}a${r},${r} 0 0 0 -${r},${r}v${h - 2 * r}a${r},${r} 0 0 0 ${r},${r}h${w - r}z`,
    arriba: `M${x},${y + h}v-${h - r}a${r},${r} 0 0 1 ${r},-${r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - r}z`,
    abajo: `M${x},${y}v${h - r}a${r},${r} 0 0 0 ${r},${r}h${w - 2 * r}a${r},${r} 0 0 0 ${r},-${r}v-${h - r}z`,
  }[extremo];
  return `<path class="marca" fill="${color}" d="${d}"/>`;
}
const tipDe = (it, fmt) => it.tip || `<b>${esc(it.etq)}</b><br>${fmt(it.v)}`;

/** Barras horizontales que nacen en cero (admite negativos). items: {etq, v, color, tip}. */
function barrasH(el, items, o = {}) {
  const ancho = Math.max(300, el.clientWidth), fila = o.fila || 22, grueso = Math.min(16, fila - 6);
  const izq = o.izq || 52, der = 60, arriba = 4, pieEje = o.etqEje ? 38 : 22, alto = arriba + items.length * fila + pieEje;
  const vals = items.map((i) => i.v);
  const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
  const margenNeg = mn < 0 ? 44 : 0;
  const X = (v) => izq + margenNeg + (v - mn) / (mx - mn || 1) * (ancho - izq - der - margenNeg);
  const base = arriba + items.length * fila;
  let s = '';
  for (const t of ticks(mn, mx, 5)) s += `<g class="grid"><line x1="${X(t)}" x2="${X(t)}" y1="${arriba}" y2="${base}"/></g><text x="${X(t)}" y="${base + 16}" text-anchor="middle">${(o.fmtEje || o.fmt)(t)}</text>`;
  if (o.etqEje) s += `<text x="${(izq + ancho - der) / 2}" y="${alto - 4}" text-anchor="middle" class="eje-t">${esc(o.etqEje)}</text>`;
  items.forEach((it, i) => {
    const y = arriba + i * fila, cy = y + fila / 2, x0 = X(0), x1 = X(it.v), neg = it.v < 0;
    s += `<g data-tip="${esc(tipDe(it, o.fmt))}" class="hitg"><rect class="hit" x="0" y="${y}" width="${ancho}" height="${fila}"/>`;
    s += `<text x="${izq - 8}" y="${cy + 4}" text-anchor="end" class="cat">${esc(it.etq)}</text>`;
    s += neg ? barra(x1, cy - grueso / 2, x0 - x1, grueso, it.color, 'izq') : barra(x0, cy - grueso / 2, x1 - x0, grueso, it.color, 'der');
    if (o.etiquetas !== false) s += `<text class="valor-etq" x="${neg ? x1 - 5 : x1 + 5}" y="${cy + 4}" text-anchor="${neg ? 'end' : 'start'}">${esc((o.fmtEtq || o.fmt)(it.v, it))}</text>`;
    s += '</g>';
  });
  s += `<line x1="${X(0)}" x2="${X(0)}" y1="${arriba}" y2="${base}" stroke="#9AA3B2"/>`;
  el.innerHTML = svgEl(ancho, alto, s, o.aria); conTip(el.firstChild);
  guardarTabla(el, [{ k: 'etq', t: o.colEtq || 'Elemento', izq: true }, { k: 'v', t: o.colValor || 'Valor', fmt: o.fmt }], items.map((i) => ({ etq: i.nombre || i.etq, v: i.v })));
}

/** Puntos sobre un eje con un tallo desde el promedio de la liga: no hace falta empezar en cero,
 *  porque la longitud codifica la distancia a la referencia. items: {etq, v, color, tip}. */
function puntosRef(el, items, o) {
  const ancho = Math.max(300, el.clientWidth), fila = 22, izq = 52, der = 64, arriba = 4, alto = arriba + items.length * fila + 38;
  const vals = items.map((i) => i.v).concat([o.ref]);
  let mn = Math.min(...vals), mx = Math.max(...vals);
  const pad = (mx - mn) * 0.06 || 1; mn -= pad; mx += pad;
  const hueco = 48; // espacio para la etiqueta de los valores que quedan a la izquierda
  const X = (v) => izq + hueco + (v - mn) / (mx - mn) * (ancho - izq - hueco - der);
  const base = arriba + items.length * fila;
  let s = '';
  for (const t of ticks(mn, mx, 5)) s += `<g class="grid"><line x1="${X(t)}" x2="${X(t)}" y1="${arriba}" y2="${base}"/></g><text x="${X(t)}" y="${base + 16}" text-anchor="middle">${o.fmt(t)}</text>`;
  s += `<text x="${(izq + hueco + ancho - der) / 2}" y="${alto - 4}" text-anchor="middle" class="eje-t">${esc(o.etqEje)}</text>`;
  s += `<line x1="${X(o.ref)}" x2="${X(o.ref)}" y1="${arriba}" y2="${base}" stroke="#9AA3B2"/>`;
  items.forEach((it, i) => {
    const y = arriba + i * fila, cy = y + fila / 2, xr = X(o.ref), xv = X(it.v), der2 = it.v >= o.ref;
    s += `<g data-tip="${esc(tipDe(it, o.fmt))}" class="hitg"><rect class="hit" x="0" y="${y}" width="${ancho}" height="${fila}"/>`;
    s += `<text x="${izq - 8}" y="${cy + 4}" text-anchor="end" class="cat">${esc(it.etq)}</text>`;
    s += `<line x1="${xr}" x2="${xv}" y1="${cy}" y2="${cy}" stroke="${it.color}" stroke-width="2"/>`;
    s += `<circle class="marca" cx="${xv}" cy="${cy}" r="5" fill="${it.color}" stroke="#fff" stroke-width="2"/>`;
    s += `<text class="valor-etq" x="${der2 ? xv + 9 : xv - 9}" y="${cy + 4}" text-anchor="${der2 ? 'start' : 'end'}">${esc(o.fmt(it.v))}</text></g>`;
  });
  s += `<text x="${X(o.ref)}" y="${arriba - 6}" text-anchor="middle" class="eje-t">Liga ${esc(o.fmt(o.ref))}</text>`;
  el.innerHTML = svgEl(ancho, alto, s, o.aria).replace('viewBox="0 0', 'style="margin-top:14px" viewBox="0 0'); conTip(el.firstChild);
  guardarTabla(el, [{ k: 'etq', t: 'Equipo', izq: true }, { k: 'v', t: o.colValor, fmt: o.fmt }, { k: 'd', t: 'vs liga', fmt: o.fmtDif }],
    items.map((i) => ({ etq: i.nombre || i.etq, v: i.v, d: i.v - o.ref })));
}

/** Columnas verticales que nacen en cero. items: {etq, v, color, tip}; v = null marca un hueco explícito. */
function columnas(el, items, o = {}) {
  const ancho = Math.max(300, el.clientWidth), alto = o.alto || 280, izq = o.etqEje ? 56 : 40, abajo = 26, arriba = 20;
  const vals = items.filter((i) => i.v != null).map((i) => i.v).concat(o.ref != null ? [o.ref] : []);
  const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
  const tk = ticks(mn, mx, 4), hi = Math.max(mx, tk[tk.length - 1]);
  let lo = Math.min(mn, tk[0]);
  if (mn < 0) lo -= (hi - lo) * 0.08; // aire para la etiqueta de la barra negativa más larga
  const Y = (v) => arriba + (hi - v) / (hi - lo || 1) * (alto - arriba - abajo);
  const banda = (ancho - izq - 8) / items.length, w = Math.min(24, banda - 2);
  const etiquetar = o.etiquetar || (() => false);
  let s = '';
  for (const t of tk) s += `<g class="grid"><line x1="${izq}" x2="${ancho}" y1="${Y(t)}" y2="${Y(t)}"/></g><text x="${izq - 6}" y="${Y(t) + 4}" text-anchor="end">${(o.fmtEje || o.fmt)(t)}</text>`;
  if (o.etqEje) s += `<text transform="translate(12 ${(arriba + alto - abajo) / 2}) rotate(-90)" text-anchor="middle" class="eje-t">${esc(o.etqEje)}</text>`;
  const cadaEtq = Math.max(1, Math.ceil(items.length / Math.floor((ancho - izq) / 38)));
  items.forEach((it, i) => {
    const cx = izq + 4 + banda * i + banda / 2, y0 = Y(0);
    s += `<g data-tip="${esc(it.v == null ? it.tip : tipDe(it, o.fmt))}" class="hitg"><rect class="hit" x="${cx - banda / 2}" y="${arriba}" width="${banda}" height="${alto - arriba - abajo}"/>`;
    if (it.v == null) {
      s += `<text x="${cx}" y="${y0 - 6}" text-anchor="middle" class="hueco">${esc(o.etqHueco || 'NJ')}</text>`;
    } else {
      const y1 = Y(it.v);
      s += it.v >= 0 ? barra(cx - w / 2, y1, w, y0 - y1, it.color, 'arriba') : barra(cx - w / 2, y0, w, y1 - y0, it.color, 'abajo');
      if (etiquetar(it, i)) s += `<text class="valor-etq" x="${cx}" y="${it.v >= 0 ? y1 - 5 : y1 + 14}" text-anchor="middle">${esc(o.fmt(it.v))}</text>`;
    }
    if (i % cadaEtq === 0) s += `<text x="${cx}" y="${alto - 8}" text-anchor="middle">${esc(it.etq)}</text>`;
    s += '</g>';
  });
  s += `<line x1="${izq}" x2="${ancho}" y1="${Y(0)}" y2="${Y(0)}" stroke="#9AA3B2"/>`;
  if (o.ref != null) s += `<line class="ref" x1="${izq}" x2="${ancho}" y1="${Y(o.ref)}" y2="${Y(o.ref)}"/><text x="${ancho}" y="${Y(o.ref) - 6}" text-anchor="end" class="eje-t">${esc(o.refEtq || '')} ${esc(o.fmt(o.ref))}</text>`;
  el.innerHTML = svgEl(ancho, alto, s, o.aria); conTip(el.firstChild);
  guardarTabla(el, o.tablaCols || [{ k: 'etq', t: 'Elemento', izq: true }, { k: 'v', t: 'Valor', fmt: (v) => (v == null ? 'No jugó' : o.fmt(v)) }],
    o.tablaRows || items.map((i) => ({ etq: i.etq, v: i.v })));
}

/** Dispersión. puntos: {x, y, etq, nombre, color, tip}. invertirY: valores bajos arriba. */
function dispersion(el, puntos, o = {}) {
  const ancho = Math.max(300, el.clientWidth), alto = o.alto || 380, izq = 52, abajo = 42, arriba = 12, der = 16;
  const xs = puntos.map((p) => p.x), ys = puntos.map((p) => p.y);
  const pad = (a, b) => [a - (b - a) * 0.06, b + (b - a) * 0.06];
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const X = (v) => izq + (v - x0) / (x1 - x0 || 1) * (ancho - izq - der);
  const Y = o.invertirY ? (v) => arriba + (v - y0) / (y1 - y0 || 1) * (alto - arriba - abajo) : (v) => arriba + (y1 - v) / (y1 - y0 || 1) * (alto - arriba - abajo);
  let s = '';
  for (const t of ticks(x0, x1, 6)) s += `<g class="grid"><line x1="${X(t)}" x2="${X(t)}" y1="${arriba}" y2="${alto - abajo}"/></g><text x="${X(t)}" y="${alto - abajo + 16}" text-anchor="middle">${o.fmtX(t)}</text>`;
  for (const t of ticks(y0, y1, 5)) s += `<g class="grid"><line x1="${izq}" x2="${ancho - der}" y1="${Y(t)}" y2="${Y(t)}"/></g><text x="${izq - 6}" y="${Y(t) + 4}" text-anchor="end">${o.fmtY(t)}</text>`;
  if (o.refX != null) s += `<line class="ref" x1="${X(o.refX)}" x2="${X(o.refX)}" y1="${arriba}" y2="${alto - abajo}"/>`;
  if (o.refY != null) s += `<line class="ref" x1="${izq}" x2="${ancho - der}" y1="${Y(o.refY)}" y2="${Y(o.refY)}"/>`;
  s += `<text x="${(izq + ancho) / 2}" y="${alto - 4}" text-anchor="middle" class="eje-t">${esc(o.etqX)}</text>`;
  s += `<text transform="translate(12 ${(arriba + alto - abajo) / 2}) rotate(-90)" text-anchor="middle" class="eje-t">${esc(o.etqY)}</text>`;
  if (o.cuadrante) s += `<text x="${ancho - der - 4}" y="${arriba + 14}" text-anchor="end" class="eje-t">${esc(o.cuadrante)} ↗</text>`;
  const r = o.radio || 5;
  for (const p of puntos) {
    s += `<g data-tip="${esc(p.tip)}" class="hitg"><circle class="hit" cx="${X(p.x)}" cy="${Y(p.y)}" r="${r + 6}"/>` +
      `<circle class="marca" cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" fill="${p.color}" stroke="#fff" stroke-width="2"/>`;
    if (p.etq) s += `<text x="${X(p.x) + r + 3}" y="${Y(p.y) + 4}" style="font-size:11px">${esc(p.etq)}</text>`;
    s += '</g>';
  }
  el.innerHTML = svgEl(ancho, alto, s, o.aria); conTip(el.firstChild);
  guardarTabla(el, [{ k: 'n', t: o.colN || 'Equipo', izq: true }, { k: 'x', t: o.colX, fmt: o.fmtX }, { k: 'y', t: o.colY, fmt: o.fmtY }],
    puntos.map((p) => ({ n: p.nombre || p.etq, x: p.x, y: p.y })));
}

/** Tabla ordenable. cols: {k, t, fmt, izq, clase}. */
function tabla(el, cols, rows, o = {}) {
  let k = o.orden === undefined ? cols[1].k : o.orden, desc = o.desc !== false;
  const pintar = () => {
    const ord = k == null ? rows : [...rows].sort((a, b) => {
      const va = a[k], vb = b[k];
      const c = typeof va === 'string' ? va.localeCompare(vb) : (va ?? -Infinity) - (vb ?? -Infinity);
      return desc ? -c : c;
    });
    el.innerHTML = `<div class="tabla-cont"><table><thead><tr>${cols.map((c) =>
      `<th scope="col" data-k="${c.k}" class="${c.izq ? 'izq ' : ''}${c.k === k ? 'orden' + (desc ? '' : ' asc') : ''}">${c.t}</th>`).join('')}</tr></thead><tbody>${
      ord.map((r) => `<tr>${cols.map((c) => `<td class="${c.izq ? 'izq ' : ''}${c.clase ? c.clase(r[c.k]) : ''}">${c.fmt ? c.fmt(r[c.k], r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('')
    }</tbody></table></div>`;
    el.querySelectorAll('th').forEach((th) => th.onclick = () => {
      if (th.dataset.k === k) desc = !desc; else { k = th.dataset.k; desc = typeof rows[0]?.[k] !== 'string'; }
      pintar();
    });
  };
  pintar();
}

/* ---------------- componentes de página ---------------- */
/** Tarjeta de gráfico: título informativo, subtítulo con cómo leerlo y botón para ver los datos en tabla. */
const tarjeta = (id, titulo, sub, { conTabla = true } = {}) => `<div class="tarjeta"><div class="cab-tarjeta"><div><h3 id="${id}-t">${titulo}</h3>${sub ? `<p class="sub">${sub}</p>` : ''}</div>` +
  `${conTabla ? `<button type="button" class="ver-tabla" data-para="${id}" aria-pressed="false">Ver tabla</button>` : ''}</div><div id="${id}"></div><div class="vista-tabla" hidden></div></div>`;
const dato = (etq, valor, ctx = '') => `<div class="tarjeta dato"><div class="etiqueta">${etq}</div><div class="valor">${valor}</div>${ctx ? `<div class="contexto">${ctx}</div>` : ''}</div>`;
const encabezado = (t, p) => `<div class="encabezado-pag"><h2>${t}</h2><p>${p}</p></div>`;
const colorVs = (v, ref, mayorEsMejor = true) => ((v >= ref) === mayorEsMejor ? C.mejor : C.peor);
const opciones = (lista, sel) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
const listaEquipos = () => [...D.equipos].sort((a, b) => a.equipo.localeCompare(b.equipo)).map((x) => [x.abrev, x.equipo]);
const titulo = (id, html) => { $('#' + id + '-t').innerHTML = html; };

/** Filtros de la página: van en la misma fila que los generales. */
function filtrosPagina(html, usaConf = true, usaFechas = true) {
  $('#filtros-pagina').innerHTML = html;
  $('#f-conf-et').hidden = !usaConf;
  document.querySelectorAll('.f-fecha').forEach((l) => { l.hidden = !usaFechas; });
  $('#f-desde').value = E.desde; $('#f-hasta').value = E.hasta; $('#f-conf').value = E.conf;
  const rango = E.desde === D.min && E.hasta === D.max ? 'toda la temporada' : `del ${F.fecha(E.desde)} al ${F.fecha(E.hasta)}`;
  const n = D.partidos.filter(enRango).length;
  $('.filtros').style.display = html || usaConf || usaFechas ? '' : 'none';
  $('#estado-filtros').innerHTML = usaFechas ? `Viendo <b>${rango}</b> (${F.n0(n)} partidos)${usaConf ? ` · <b>${E.conf ? 'Conferencia ' + E.conf : 'las dos conferencias'}</b>` : ''}` : '';
}

/* ---------------- páginas ---------------- */
const PAGINAS = {
  resumen() {
    filtrosPagina('');
    const { liga, visibles } = equiposEnRango();
    const ps = D.partidos.filter(enRango);
    const desde7 = restarDias(E.hasta, 6), ps7 = ps.filter((p) => p.fecha >= desde7);
    const ligaRec = aggEquipo(D.ep.filter((r) => enRango(r) && r.fecha >= desde7)) || liga;
    const loc = ps.filter((p) => p.pts_local > p.pts_visitante).length;
    const cerr = (a) => a.filter((p) => Math.abs(p.pts_local - p.pts_visitante) <= 5).length / (a.length || 1);
    const mejores = visibles.filter((e) => e.ortg >= liga.ortg && e.drtg <= liga.drtg);
    const ord = [...visibles].sort((a, b) => b.net - a.net), top = ord[0], ult = ord[ord.length - 1];
    $('#pagina').innerHTML = encabezado('Resumen de la temporada', 'Primero el panorama: cuántos partidos van, cuánto se anota y quiénes dominan. Cada punto y barra es un equipo.') +
      `<div class="fila c4">${dato('Partidos jugados', F.n0(ps.length), `${F.pct0(ps.length / TOTAL_PARTIDOS)} de los ${F.n0(TOTAL_PARTIDOS)} de la temporada regular`)}` +
      `${dato('Puntos por partido', F.n1(liga.ppg), `últimos 7 días: ${F.n1(ligaRec.ppg)} ${delta(ligaRec.ppg, liga.ppg, F.sig1, null)}`)}` +
      `${dato('Victorias del local', F.pct(loc / ps.length), `${delta(loc / ps.length, 0.5, F.sigPct, null)} frente al 50 % (sin ventaja de local)`)}` +
      `${dato('Partidos cerrados', F.pct(cerr(ps)), `decididos por 5 puntos o menos · últimos 7 días: ${F.pct(cerr(ps7))}`)}</div>` +
      `<div class="fila c2">${tarjeta('g-cuadrante', '', 'Rating ofensivo y defensivo: puntos anotados y permitidos por 100 posesiones. El eje vertical está invertido: arriba = mejor defensa. Líneas punteadas: promedio de la liga.')}` +
      `${tarjeta('g-net', '', 'Rating neto = ofensivo − defensivo, en puntos por 100 posesiones. 0 = promedio de la liga. Azul: mejor que el promedio · naranja: peor.')}</div>`;
    titulo('g-cuadrante', `${mejores.length} de ${visibles.length} equipos superan el promedio en ataque y en defensa`);
    titulo('g-net', `${esc(top.equipo)} lidera el rating neto (${F.sig1(top.net)}); ${esc(ult.equipo)} es último (${F.sig1(ult.net)})`);
    dispersion($('#g-cuadrante'), visibles.map((e) => ({
      x: e.ortg, y: e.drtg, etq: e.abrev, nombre: e.equipo, color: e.net >= 0 ? C.mejor : C.peor,
      tip: `<b>${esc(e.equipo)}</b><br>Ofensivo: ${F.n1(e.ortg)}<br>Defensivo: ${F.n1(e.drtg)}<br>Neto: ${F.sig1(e.net)}`,
    })), { fmtX: F.n0, fmtY: F.n0, refX: liga.ortg, refY: liga.drtg, invertirY: true, alto: 600, cuadrante: 'Mejor en las dos cosas',
      etqX: 'Rating ofensivo (puntos por 100 posesiones · más es mejor)', etqY: 'Rating defensivo (puntos permitidos por 100 posesiones)',
      colX: 'Rating ofensivo', colY: 'Rating defensivo', aria: 'Dispersión de rating ofensivo frente a defensivo por equipo' });
    barrasH($('#g-net'), ord.map((e) => ({
      etq: e.abrev, nombre: e.equipo, v: e.net, color: e.net >= 0 ? C.mejor : C.peor, tip: `<b>${esc(e.equipo)}</b><br>Neto: ${F.sig1(e.net)}<br>Récord: ${e.g}-${e.p}`,
    })), { fmt: F.sig1, fmtEje: F.n0, etqEje: 'Rating neto (puntos por 100 posesiones)', colEtq: 'Equipo', colValor: 'Rating neto', aria: 'Ranking de rating neto' });
  },

  clasificacion() {
    filtrosPagina('');
    const { lista } = equiposEnRango();
    const confs = E.conf ? [E.conf] : ['Este', 'Oeste'];
    const vis = lista.filter((e) => !E.conf || e.conferencia === E.conf).sort((a, b) => b.dif - a.dif);
    $('#pagina').innerHTML = encabezado('Clasificación', 'Tablas para leer el récord exacto de cada equipo; debajo, quién gana y pierde por más margen. Haz clic en una columna para ordenar.') +
      `<div class="fila ${confs.length > 1 ? 'c2' : ''}">${confs.map((c) => tarjeta('t-' + c, 'Conferencia ' + c, 'Ordenada por % de victorias. G-P = ganados-perdidos.', { conTabla: false })).join('')}</div>` +
      tarjeta('g-dif', '', 'Puntos a favor − en contra, promedio por partido. Azul: positiva · naranja: negativa. Se rotulan los tres primeros y los tres últimos; el resto, al pasar el cursor.');
    for (const c of confs) {
      const rows = lista.filter((e) => e.conferencia === c).map((e) => {
        const ult = e.rows.slice(-10), g10 = ult.filter((r) => r.resultado === 'G').length;
        const lo = e.rows.filter((r) => r.condicion === 'Local'), gl = lo.filter((r) => r.resultado === 'G').length;
        const vi = e.rows.filter((r) => r.condicion !== 'Local'), gv = vi.filter((r) => r.resultado === 'G').length;
        return { equipo: e.equipo, g: e.g, p: e.p, pctV: e.pctV, dif: e.dif, local: `${gl}-${lo.length - gl}`, visita: `${gv}-${vi.length - gv}`, ult10: `${g10}-${ult.length - g10}`, racha: racha(e.rows) };
      });
      tabla($('#t-' + c), [
        { k: 'equipo', t: 'Equipo', izq: true }, { k: 'g', t: 'G', fmt: F.n0 }, { k: 'p', t: 'P', fmt: F.n0 },
        { k: 'pctV', t: '% V', fmt: (v) => nf(3).format(v) }, { k: 'dif', t: 'Dif', fmt: F.sig1, clase: (v) => (v >= 0 ? 'pos' : 'neg') },
        { k: 'local', t: 'Local' }, { k: 'visita', t: 'Visita' }, { k: 'ult10', t: 'Últ. 10' }, { k: 'racha', t: 'Racha' },
      ], rows, { orden: 'pctV' });
    }
    const a = vis[0], z = vis[vis.length - 1];
    titulo('g-dif', `${esc(a.equipo)} gana por ${F.n1(a.dif)} puntos de media; ${esc(z.equipo)} pierde por ${F.n1(-z.dif)}`);
    columnas($('#g-dif'), vis.map((e) => ({ etq: e.abrev, v: e.dif, color: e.dif >= 0 ? C.mejor : C.peor, tip: `<b>${esc(e.equipo)}</b><br>${F.sig1(e.dif)} por partido<br>Récord: ${e.g}-${e.p}` })),
      { fmt: F.sig1, fmtEje: F.n0, alto: 300, etiquetar: (it, i) => i < 3 || i >= vis.length - 3, etqEje: 'Puntos por partido',
        tablaCols: [{ k: 'etq', t: 'Equipo', izq: true }, { k: 'v', t: 'Diferencia por partido', fmt: F.sig1 }], tablaRows: vis.map((e) => ({ etq: e.equipo, v: e.dif })), aria: 'Diferencia de puntos por equipo' });
  },

  equipos() {
    const M = {
      ortg: ['Rating ofensivo', 'puntos anotados por 100 posesiones', F.n1, true, 'Ataque', F.sig1],
      ppg: ['Puntos por partido', 'puntos anotados por partido', F.n1, true, 'Ataque', F.sig1],
      efg: ['eFG%', 'tiro efectivo: el triple vale 1,5 tiros de 2', F.pct, true, 'Ataque', F.sigPct],
      p3: ['% de triples', 'triples anotados / intentados', F.pct, true, 'Ataque', F.sigPct],
      tasa3: ['Tasa de triples', 'qué parte de los tiros de campo son triples', F.pct, null, 'Ataque', F.sigPct],
      ritmo: ['Ritmo', 'posesiones por partido', F.n1, null, 'Ataque', F.sig1],
      drtg: ['Rating defensivo', 'puntos permitidos por 100 posesiones (menos es mejor)', F.n1, false, 'Defensa', F.sig1],
      ppgR: ['Puntos permitidos', 'puntos del rival por partido (menos es mejor)', F.n1, false, 'Defensa', F.sig1],
      efgR: ['eFG% del rival', 'tiro efectivo que permite (menos es mejor)', F.pct, false, 'Defensa', F.sigPct],
      tovR: ['Pérdidas forzadas', 'pérdidas del rival por cada posesión suya', F.pct, true, 'Defensa', F.sigPct],
      tov: ['Pérdidas por posesión', 'pérdidas propias por posesión (menos es mejor)', F.pct, false, 'Cuatro factores', F.sigPct],
      orb: ['% de rebote ofensivo', 'rebotes ofensivos / rebotes disponibles en su ataque', F.pct, true, 'Cuatro factores', F.sigPct],
      drb: ['% de rebote defensivo', 'rebotes defensivos / rebotes disponibles en su defensa', F.pct, true, 'Cuatro factores', F.sigPct],
      ftr: ['Tiros libres por tiro', 'tiros libres anotados / tiros de campo intentados', (v) => nf(3).format(v), true, 'Cuatro factores', (v) => (v > 0 ? '+' : '−') + nf(3).format(Math.abs(v))],
    };
    if (!M[E.metricaEq]) E.metricaEq = INICIAL.metricaEq;
    const grupos = ['Ataque', 'Defensa', 'Cuatro factores'];
    const V = [['0', 'Todo el rango de fechas'], ['5', 'Últimos 5 de cada equipo'], ['10', 'Últimos 10 de cada equipo'], ['15', 'Últimos 15 de cada equipo']];
    filtrosPagina(`<label>Partidos que se miden <select id="sel-vent-eq">${opciones(V, String(E.ventanaEq))}</select></label>` +
      `<label>Estadística <select id="sel-met">${grupos.map((g) => `<optgroup label="${g}">${opciones(Object.entries(M).filter(([, m]) => m[4] === g).map(([k, m]) => [k, m[0]]), E.metricaEq)}</optgroup>`).join('')}</select></label>`);
    $('#sel-met').onchange = (e) => { E.metricaEq = e.target.value; dibujar(); };
    $('#sel-vent-eq').onchange = (e) => { E.ventanaEq = +e.target.value; dibujar(); };
    if (E.ventanaEq) $('#estado-filtros').insertAdjacentHTML('beforeend', ` · solo los <b>últimos ${E.ventanaEq} partidos de cada equipo</b>`);
    const { liga, visibles } = equiposEnRango(E.ventanaEq);
    const k = E.metricaEq, [nom, desc, fmt, mejor, , fmtDif] = M[k];
    const ord = [...visibles].sort((a, b) => (mejor === false ? a[k] - b[k] : b[k] - a[k]));
    const ventaja = [...visibles].sort((a, b) => (b.efg - b.efgR) - (a.efg - a.efgR))[0];
    $('#pagina').innerHTML = encabezado('Equipos', `Elige una estadística en los filtros de arriba para ver el ranking de los equipos frente al promedio de la liga. ${E.ventanaEq ? `Se miden solo los últimos ${E.ventanaEq} partidos de cada equipo, y el promedio de la liga sale de esos mismos partidos: sirve para ver quién llega en buena o mala forma.` : 'Se mide todo el rango de fechas; elige «Últimos 10» para ver la forma reciente.'}`) +
      `<div class="fila c2">${tarjeta('g-rank', '', `${nom}: ${desc}. Cada tallo mide la distancia al promedio de la liga (línea vertical). ${mejor == null ? 'Gris: sin juicio de valor.' : 'Azul: mejor que el promedio · naranja: peor.'}`)}` +
      `${tarjeta('g-tiro', '', 'eFG% del equipo y de sus rivales. El eje vertical está invertido: arriba = defiende mejor el tiro. Líneas punteadas: promedio de la liga.')}</div>`;
    titulo('g-rank', mejor == null ? `${nom}: ${esc(ord[0].equipo)} tiene el valor más alto (${fmt(ord[0][k])}); la liga promedia ${fmt(liga[k])}`
      : `${esc(ord[0].equipo)} es el mejor en ${nom.toLowerCase()} (${fmt(ord[0][k])}); la liga promedia ${fmt(liga[k])}`);
    titulo('g-tiro', `${esc(ventaja.equipo)} tiene la mayor ventaja de tiro: ${F.pct(ventaja.efg)} propio frente a ${F.pct(ventaja.efgR)} del rival`);
    puntosRef($('#g-rank'), ord.map((e) => ({
      etq: e.abrev, nombre: e.equipo, v: e[k], color: mejor == null ? C.neutro : colorVs(e[k], liga[k], mejor),
      tip: `<b>${esc(e.equipo)}</b><br>${nom}: ${fmt(e[k])}<br>Liga: ${fmt(liga[k])} (${fmtDif(e[k] - liga[k])})`,
    })), { fmt, fmtDif, ref: liga[k], etqEje: `${nom} (${desc.split(' (')[0]})`, colValor: nom, aria: 'Ranking de ' + nom });
    dispersion($('#g-tiro'), visibles.map((e) => ({
      x: e.efg, y: e.efgR, etq: e.abrev, nombre: e.equipo, color: e.efg - e.efgR >= 0 ? C.mejor : C.peor,
      tip: `<b>${esc(e.equipo)}</b><br>eFG% propio: ${F.pct(e.efg)}<br>eFG% del rival: ${F.pct(e.efgR)}`,
    })), { fmtX: F.pct0, fmtY: F.pct0, refX: liga.efg, refY: liga.efgR, invertirY: true, alto: 600, cuadrante: 'Tira y defiende mejor',
      etqX: 'eFG% propio (más es mejor)', etqY: 'eFG% del rival (menos es mejor)', colX: 'eFG% propio', colY: 'eFG% del rival', aria: 'Tiro propio frente a tiro permitido' });
  },

  'ficha-equipo'() {
    filtrosPagina(`<label>Equipo <select id="sel-eq">${opciones(listaEquipos(), E.equipo)}</select></label>`, false);
    $('#sel-eq').onchange = (ev) => { E.equipo = ev.target.value; dibujar(); };
    const { lista, liga } = equiposEnRango();
    const e = lista.find((x) => x.abrev === E.equipo);
    if (!e) { $('#pagina').innerHTML = encabezado(esc(nombreEq(E.equipo)), 'No hay partidos de este equipo en el rango de fechas elegido.'); return; }
    const conf = lista.filter((x) => x.conferencia === e.conferencia).sort((a, b) => b.pctV - a.pctV || b.dif - a.dif);
    const pos = conf.findIndex((x) => x.abrev === e.abrev) + 1;
    const puestoNet = [...lista].sort((a, b) => b.net - a.net).findIndex((x) => x.abrev === e.abrev) + 1;
    const ult = e.rows.slice(-10), g10 = ult.filter((r) => r.resultado === 'G').length;
    const per = D.per.filter(enRango), cats = ['Q1', 'Q2', 'Q3', 'Q4'];
    const prom = (rows, k) => (rows.length ? sum(rows, k) / rows.length : 0);
    const perEq = cats.map((q) => per.filter((p) => p.equipo === e.abrev && p.periodo === q));
    const perLiga = cats.map((q) => per.filter((p) => p.periodo === q));
    const dq = perEq.map((r) => prom(r, 'pts') - prom(r, 'pts_rival'));
    const jug = jugadoresEnRango().filter((j) => j.rows.some((r) => r.equipo === e.abrev)).map((j) => ({ ...j, ...aggJugador(j.rows.filter((r) => r.equipo === e.abrev)) }));
    const lider = [...jug].sort((a, b) => b.ppg - a.ppg)[0];
    const difs = e.rows.map((r) => r.pts - r.pts_rival), iMax = difs.indexOf(Math.max(...difs)), iMin = difs.indexOf(Math.min(...difs));
    $('#pagina').innerHTML = encabezado(esc(e.equipo), `Conferencia ${e.conferencia} · División ${e.division}. Arriba, cómo va; luego, cada partido; abajo, por cuartos y por jugador.`) +
      `<div class="fila c4">${dato('Récord', `${e.g}-${e.p}`, `${F.pct(e.pctV)} de victorias · últimos 10: ${g10}-${ult.length - g10}`)}` +
      `${dato('Posición', `${pos}.º`, `de ${conf.length} en el ${e.conferencia}`)}` +
      `${dato('Rating neto', F.sig1(e.net), `${puestoNet}.º de ${lista.length} · liga = 0 ${delta(e.net, 0, F.sig1)}`)}` +
      `${dato('Racha actual', racha(e.rows), 'G = victorias seguidas · P = derrotas seguidas')}</div>` +
      tarjeta('g-pp', '', 'Diferencia final de cada partido en puntos (azul y hacia arriba: victoria · naranja y hacia abajo: derrota). Rival y marcador al pasar el cursor.') +
      `<div class="fila c2">${tarjeta('g-qd', '', 'Diferencia promedio de puntos por cuarto (azul: lo gana · naranja: lo pierde). Al pasar el cursor: puntos a favor, en contra y promedio de la liga.')}` +
      `${tarjeta('t-jug', lider ? `${esc(lider.nombre)} es su máximo anotador (${F.n1(lider.ppg)} por partido)` : 'Jugadores del equipo', 'Promedios por partido con este equipo. Haz clic en una columna para ordenar.', { conTabla: false })}</div>`;
    titulo('g-pp', `Mayor victoria: ${F.sig1(difs[iMax])} ante ${esc(e.rows[iMax].rival)} (${F.fecha(e.rows[iMax].fecha)}) · peor derrota: ${F.sig1(difs[iMin])} ante ${esc(e.rows[iMin].rival)} (${F.fecha(e.rows[iMin].fecha)})`);
    const qB = dq.indexOf(Math.max(...dq)), qM = dq.indexOf(Math.min(...dq));
    titulo('g-qd', dq[qM] >= 0 ? `Gana los cuatro cuartos; su mejor cuarto es el ${cats[qB]} (${F.sig1(dq[qB])})`
      : `Su mejor cuarto es el ${cats[qB]} (${F.sig1(dq[qB])}); el peor, el ${cats[qM]} (${F.sig1(dq[qM])})`);
    columnas($('#g-pp'), e.rows.map((r, i) => ({
      etq: F.fecha(r.fecha), v: r.pts - r.pts_rival, color: r.resultado === 'G' ? C.mejor : C.peor,
      tip: `<b>${r.condicion === 'Local' ? 'vs' : 'en'} ${esc(nombreEq(r.rival))}</b><br>${F.fecha(r.fecha)} · partido ${i + 1}<br>${r.pts}-${r.pts_rival} (${r.resultado === 'G' ? 'victoria' : 'derrota'})`,
    })), { fmt: F.sig1, fmtEje: F.n0, alto: 260, etqEje: 'Diferencia final (puntos)', etiquetar: (it, i) => i === iMax || i === iMin,
      tablaCols: [{ k: 'f', t: 'Fecha', izq: true, fmt: F.fecha }, { k: 'r', t: 'Rival', izq: true }, { k: 'm', t: 'Marcador' }, { k: 'v', t: 'Diferencia', fmt: F.sig1 }],
      tablaRows: e.rows.map((r) => ({ f: r.fecha, r: (r.condicion === 'Local' ? 'vs ' : 'en ') + nombreEq(r.rival), m: `${r.pts}-${r.pts_rival}`, v: r.pts - r.pts_rival })), aria: 'Diferencia por partido' });
    columnas($('#g-qd'), cats.map((q, i) => ({
      etq: q, v: dq[i], color: dq[i] >= 0 ? C.mejor : C.peor,
      tip: `<b>${q}</b><br>A favor: ${F.n1(prom(perEq[i], 'pts'))} (liga ${F.n1(prom(perLiga[i], 'pts'))})<br>En contra: ${F.n1(prom(perEq[i], 'pts_rival'))}<br>Diferencia: ${F.sig1(dq[i])}`,
    })), { fmt: F.sig1, etiquetar: () => true, alto: 300, etqEje: 'Diferencia promedio (puntos)',
      tablaCols: [{ k: 'q', t: 'Cuarto', izq: true }, { k: 'f', t: 'A favor', fmt: F.n1 }, { k: 'c', t: 'En contra', fmt: F.n1 }, { k: 'd', t: 'Diferencia', fmt: F.sig1 }, { k: 'l', t: 'Liga a favor', fmt: F.n1 }],
      tablaRows: cats.map((q, i) => ({ q, f: prom(perEq[i], 'pts'), c: prom(perEq[i], 'pts_rival'), d: dq[i], l: prom(perLiga[i], 'pts') })), aria: 'Diferencia por cuarto' });
    tabla($('#t-jug'), [{ k: 'nombre', t: 'Jugador', izq: true }, { k: 'pj', t: 'PJ', fmt: F.n0 }, { k: 'mpg', t: 'MIN', fmt: F.n1 }, { k: 'ppg', t: 'PTS', fmt: F.n1 }, { k: 'rpg', t: 'REB', fmt: F.n1 }, { k: 'apg', t: 'AST', fmt: F.n1 }], jug, { orden: 'ppg' });
    void liga;
  },

  jugadores() {
    const M = {
      ppg: ['Puntos por partido', F.n1], rpg: ['Rebotes por partido', F.n1], apg: ['Asistencias por partido', F.n1],
      spg: ['Robos por partido', F.n1], bpg: ['Tapones por partido', F.n1], t3pg: ['Triples anotados por partido', F.n1],
      p36: ['Puntos por 36 minutos', F.n1], ts: ['TS% (tiro real)', F.pct], uso: ['Uso% (estimado)', F.pct], mpg: ['Minutos por partido', F.n1],
    };
    const V = [['5', 'Últimos 5 de su equipo'], ['10', 'Últimos 10 de su equipo'], ['15', 'Últimos 15 de su equipo'], ['0', 'Todo el rango de fechas']];
    filtrosPagina(`<label>Partidos que se miden <select id="sel-vent">${opciones(V, String(E.ventana))}</select></label>` +
      `<label>Ranking por <select id="sel-mj">${opciones(Object.entries(M).map(([k, m]) => [k, m[0]]), E.metricaJug)}</select></label>`);
    $('#sel-vent').onchange = (e) => { E.ventana = +e.target.value; dibujar(); };
    $('#sel-mj').onchange = (e) => { E.metricaJug = e.target.value; dibujar(); };
    const eleg = jugadoresVentana(E.ventana).filter((j) => j.elegible && (!E.conf || j.conf === E.conf));
    const regla = E.ventana ? `los últimos ${E.ventana} partidos de su equipo; entra quien jugó al menos ${Math.ceil(0.7 * E.ventana)} de ellos` : 'todo el rango de fechas; entra quien jugó al menos la mitad de los partidos de su equipo';
    const [nom, fmt] = M[E.metricaJug];
    const ligaTs = tsLiga(), ligaUso = 0.2;
    $('#pagina').innerHTML = encabezado('Jugadores', `Se mide ${regla} (${F.n0(eleg.length)} jugadores). Así no aparece arriba alguien que lleva varios partidos sin jugar por lesión. Primero los líderes; después, quién anota mucho y bien; al final, la tabla para buscar a cualquiera.`) +
      `<div class="fila c2">${tarjeta('g-top', '', E.metricaJug === 'ts' ? 'Top 15 de los jugadores elegibles. Con ventanas cortas este ranking se llena de pívots con pocos tiros: prueba 15 partidos o todo el rango. En naranja, quien no jugó el último partido de su equipo.' : 'Top 15 de los jugadores elegibles. En naranja, quien no jugó el último partido de su equipo.')}` +
      `${tarjeta('g-uso', '', 'Uso% = qué parte del ataque termina en sus manos; TS% = qué tan eficiente anota. Jugadores con 10 minutos o más por partido. Líneas punteadas: promedio de la liga. Se rotulan los 8 máximos anotadores.')}</div>` +
      `<div class="tarjeta"><h3>Todos los jugadores elegibles</h3><p class="sub">Para buscar valores exactos. Haz clic en una columna para ordenar.</p>` +
      `<div class="controles" style="margin-bottom:10px"><label>Buscar <input id="buscar" type="search" placeholder="Jugador o equipo…" style="min-width:260px"></label></div><div id="t-todos"></div></div>`;
    const top = [...eleg].sort((a, b) => b[E.metricaJug] - a[E.metricaJug]).slice(0, 15);
    if (top.length) titulo('g-top', `${esc(top[0].nombre)} lidera en ${nom.toLowerCase()} con ${fmt(top[0][E.metricaJug])}`);
    barrasH($('#g-top'), top.map((j) => ({ etq: `${j.nombre} (${j.equipo})${j.sinJugar ? ` · ${j.sinJugar} sin jugar` : ''}`, v: j[E.metricaJug], color: j.sinJugar ? C.peor : C.neutro,
      tip: `<b>${esc(j.nombre)}</b> · ${esc(nombreEq(j.equipo))}<br>${nom}: ${fmt(j[E.metricaJug])}<br>Jugó ${j.pj} de ${j.ventana} partidos de su equipo<br>${estadoJug(j)} (último: ${F.fecha(j.ultimaFecha)})` })),
      { fmt, izq: 240, fila: 26, etqEje: nom, colEtq: 'Jugador', colValor: nom, aria: 'Top 15 de ' + nom });
    const conMin = eleg.filter((j) => j.mpg >= 10);
    const estrellas = conMin.filter((j) => j.uso >= 0.25 && j.ts >= ligaTs).length;
    titulo('g-uso', `${estrellas} jugadores combinan mucho protagonismo (uso de 25 % o más) con eficiencia sobre el promedio`);
    const destacados = new Set([...conMin].sort((a, b) => b.ppg - a.ppg).slice(0, 8).map((j) => j.id));
    dispersion($('#g-uso'), conMin.map((j) => ({
      x: j.uso, y: j.ts, etq: destacados.has(j.id) ? apellido(j.nombre) : '', nombre: `${j.nombre} (${j.equipo})`, color: j.ts >= ligaTs ? C.mejor : C.peor, radio: 4,
      tip: `<b>${esc(j.nombre)}</b> · ${esc(j.equipo)}<br>Uso: ${F.pct(j.uso)}<br>TS%: ${F.pct(j.ts)} (liga ${F.pct(ligaTs)})<br>${F.n1(j.ppg)} puntos por partido`,
    })), { fmtX: F.pct0, fmtY: F.pct0, refX: ligaUso, refY: ligaTs, etqX: 'Uso% (más = más protagonismo en el ataque)', etqY: 'TS% (más es mejor)', alto: 26 * 15 + 40,
      colN: 'Jugador', colX: 'Uso%', colY: 'TS%', cuadrante: 'Mucho uso y eficiente', aria: 'Uso frente a eficiencia por jugador' });
    const cols = [{ k: 'nombre', t: 'Jugador', izq: true }, { k: 'equipo', t: 'Equipo', izq: true }, { k: 'pj', t: 'PJ', fmt: F.n0 }, { k: 'sinJugar', t: 'Sin jugar', fmt: (v) => (v ? F.n0(v) : '–') }, { k: 'mpg', t: 'MIN', fmt: F.n1 },
      { k: 'ppg', t: 'PTS', fmt: F.n1 }, { k: 'rpg', t: 'REB', fmt: F.n1 }, { k: 'apg', t: 'AST', fmt: F.n1 }, { k: 'spg', t: 'ROB', fmt: F.n1 },
      { k: 'bpg', t: 'TAP', fmt: F.n1 }, { k: 'ts', t: 'TS%', fmt: F.pct }, { k: 'uso', t: 'USO%', fmt: F.pct }];
    const pintarTabla = () => {
      const q = $('#buscar').value.trim().toLowerCase();
      const rows = q ? eleg.filter((j) => j.nombre.toLowerCase().includes(q) || j.equipo.toLowerCase().includes(q) || nombreEq(j.equipo).toLowerCase().includes(q)) : eleg;
      tabla($('#t-todos'), cols, rows, { orden: 'ppg' });
    };
    $('#buscar').oninput = pintarTabla; pintarTabla();
  },

  'ficha-jugador'() {
    const todos = jugadoresEnRango();
    const delEquipo = todos.filter((j) => j.equipo === E.jugEquipo).sort((a, b) => b.ppg - a.ppg);
    if (!E.jugador || !delEquipo.find((j) => j.id === E.jugador)) E.jugador = delEquipo[0]?.id || '';
    filtrosPagina(`<label>Equipo <select id="sel-je">${opciones(listaEquipos(), E.jugEquipo)}</select></label>` +
      `<label>Jugador <select id="sel-j">${opciones(delEquipo.map((x) => [x.id, `${x.nombre} · ${F.n1(x.ppg)} pts`]), E.jugador)}</select></label>`, false);
    $('#sel-je').onchange = (e) => { E.jugEquipo = e.target.value; E.jugador = ''; dibujar(); };
    $('#sel-j').onchange = (e) => { E.jugador = e.target.value; dibujar(); };
    const j = delEquipo.find((x) => x.id === E.jugador);
    if (!j) { $('#pagina').innerHTML = encabezado('Ficha de jugador', 'No hay partidos de este equipo en el rango elegido.'); return; }
    const r = j.rows, ult5 = aggJugador(r.slice(-5)), ligaTs = tsLiga();
    const lo = r.filter((x) => x.condicion === 'Local'), vi = r.filter((x) => x.condicion !== 'Local');
    const aL = lo.length ? aggJugador(lo) : null, aV = vi.length ? aggJugador(vi) : null;
    const info = D.jug[j.id];
    // Partidos de sus equipos en los que no jugó: se marcan como hueco para que no se "complete" la serie
    const juegos = new Map(r.map((x) => [x.id_partido, x]));
    const tramos = {};
    for (const x of r) { const t = (tramos[x.equipo] ||= { desde: x.fecha, hasta: x.fecha }); t.hasta = x.fecha; }
    tramos[j.equipo].hasta = E.hasta;
    const serie = D.ep.filter((x) => enRango(x) && tramos[x.equipo] && x.fecha >= tramos[x.equipo].desde && x.fecha <= tramos[x.equipo].hasta)
      .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const items = serie.map((p) => {
      const x = juegos.get(p.id_partido);
      const rival = `${p.condicion === 'Local' ? 'vs' : 'en'} ${esc(nombreEq(p.rival))}`;
      return x ? { etq: F.fecha(x.fecha), v: x.pts, color: C.neutro, x,
        tip: `<b>${rival}</b><br>${F.fecha(x.fecha)} · ${x.min} min<br>${x.pts} pts · ${x.reb} reb · ${x.ast} ast<br>Tiros: ${x.tca}/${x.tci} · triples ${x.t3a}/${x.t3i} · TL ${x.tla}/${x.tli}` }
        : { etq: F.fecha(p.fecha), v: null, tip: `<b>${rival}</b><br>${F.fecha(p.fecha)} · no jugó` };
    });
    const faltas = items.filter((i) => i.v == null).length;
    const iMax = items.reduce((m, it, i) => (it.v != null && (m < 0 || it.v > items[m].v) ? i : m), -1);
    const iUlt = items.map((it) => it.v != null).lastIndexOf(true);
    const origen = [['Tiros de 2', j.pts2], ['Triples', j.pts3], ['Tiros libres', j.ptsTl]];
    const princ = [...origen].sort((a, b) => b[1] - a[1])[0];
    $('#pagina').innerHTML = encabezado(esc(j.nombre), `${esc(nombreEq(j.equipo))}${info[2] ? ' · ' + esc(info[2]) : ''} · ${j.pj} partidos · ${F.n1(j.mpg)} minutos por partido. Las flechas comparan sus últimos 5 partidos con su promedio.`) +
      `<div class="fila c4">${dato('Puntos por partido', F.n1(j.ppg), `últimos 5: ${F.n1(ult5.ppg)} ${delta(ult5.ppg, j.ppg, F.sig1)}`)}` +
      `${dato('Rebotes por partido', F.n1(j.rpg), `últimos 5: ${F.n1(ult5.rpg)} ${delta(ult5.rpg, j.rpg, F.sig1)}`)}` +
      `${dato('Asistencias por partido', F.n1(j.apg), `últimos 5: ${F.n1(ult5.apg)} ${delta(ult5.apg, j.apg, F.sig1)}`)}` +
      `${dato('TS% (tiro real)', F.pct(j.ts), `liga: ${F.pct(ligaTs)} ${delta(j.ts, ligaTs, F.sigPct)}`)}</div>` +
      tarjeta('g-pts', '', `Puntos en cada partido de su equipo. Línea punteada: su promedio. NJ = no jugó${faltas ? ` (${faltas} partidos)` : ''}. Rival, minutos y tiros al pasar el cursor.`) +
      `<div class="fila c2">${tarjeta('g-origen', `El ${F.pct0(princ[1] / j.ppg)} de sus puntos llega con ${princ[0].toLowerCase()}`, `Puntos por partido según el tipo de tiro; entre paréntesis, su peso en el total (${F.n1(j.ppg)}).`)}` +
      `${tarjeta('g-lv', '', `Promedios como local (${lo.length} partidos) y como visitante (${vi.length}). Cada estadística tiene su propia escala.`)}</div>`;
    titulo('g-pts', iMax >= 0 ? `Su máximo: ${items[iMax].v} puntos ${items[iMax].tip.match(/<b>(.*?)<\/b>/)[1]} (${items[iMax].etq}); promedia ${F.n1(j.ppg)}` : 'Puntos partido a partido');
    columnas($('#g-pts'), items, { fmt: F.n0, ref: j.ppg, refEtq: 'Promedio', alto: 260, etqEje: 'Puntos', etiquetar: (it, i) => i === iMax || i === iUlt,
      tablaCols: [{ k: 'f', t: 'Fecha', izq: true, fmt: F.fecha }, { k: 'r', t: 'Rival', izq: true }, { k: 'min', t: 'MIN', fmt: (v) => (v == null ? 'No jugó' : F.n0(v)) },
        { k: 'pts', t: 'PTS', fmt: (v) => (v == null ? '–' : F.n0(v)) }, { k: 'reb', t: 'REB', fmt: (v) => (v == null ? '–' : F.n0(v)) }, { k: 'ast', t: 'AST', fmt: (v) => (v == null ? '–' : F.n0(v)) }],
      tablaRows: serie.map((p) => { const x = juegos.get(p.id_partido); return { f: p.fecha, r: (p.condicion === 'Local' ? 'vs ' : 'en ') + nombreEq(p.rival), min: x?.min, pts: x?.pts, reb: x?.reb, ast: x?.ast }; }).reverse(),
      aria: 'Puntos por partido' });
    barrasH($('#g-origen'), origen.map(([t, v]) => ({ etq: t, v, color: C.neutro, tip: `<b>${t}</b><br>${F.n1(v)} puntos por partido (${F.pct0(v / j.ppg)} del total)` })),
      { fmt: F.n1, fmtEtq: (v) => `${F.n1(v)} (${F.pct0(v / j.ppg)})`, izq: 90, fila: 40, etqEje: 'Puntos por partido', colEtq: 'Tipo de tiro', colValor: 'Puntos por partido', aria: 'Origen de los puntos' });
    // Casa y fuera: tres gráficos pequeños, uno por estadística, cada uno con su escala
    const met = [['Puntos', 'ppg'], ['Rebotes', 'rpg'], ['Asistencias', 'apg']];
    const difP = aL && aV ? aL.ppg - aV.ppg : 0;
    titulo('g-lv', aL && aV ? (Math.abs(difP) < 0.5 ? 'Anota casi lo mismo en casa que fuera' : `Anota ${F.n1(Math.abs(difP))} puntos más ${difP > 0 ? 'en casa' : 'fuera'}`) : 'En casa y fuera');
    $('#g-lv').innerHTML = met.map(([t], i) => `<div class="mini"><div class="mini-t">${t}</div><div id="g-lv-${i}"></div></div>`).join('');
    met.forEach(([t, k], i) => barrasH($('#g-lv-' + i), [['Local', aL], ['Visitante', aV]].map(([c, a]) => ({ etq: c, v: a ? a[k] : 0, color: C.neutro, tip: `<b>${t} · ${c}</b><br>${a ? F.n1(a[k]) : 'sin partidos'}` })),
      { fmt: F.n1, izq: 76, fila: 26 }));
    guardarTabla($('#g-lv'), [{ k: 'm', t: 'Estadística', izq: true }, { k: 'l', t: 'Local', fmt: F.n1 }, { k: 'v', t: 'Visitante', fmt: F.n1 }],
      met.map(([t, k]) => ({ m: t, l: aL ? aL[k] : 0, v: aV ? aV[k] : 0 })));
  },

  glosario() {
    filtrosPagina('', false, false);
    const g = [
      ['Posesiones (estimadas)', 'Tiros de campo intentados − rebotes ofensivos + pérdidas + 0,44 × tiros libres intentados.'],
      ['Ritmo', 'Posesiones promedio por partido.'],
      ['Rating ofensivo / defensivo', 'Puntos anotados / permitidos por cada 100 posesiones estimadas. El rating neto es la resta de los dos; 0 es el promedio de la liga.'],
      ['eFG% (tiro efectivo)', '(Tiros de campo anotados + 0,5 × triples anotados) / tiros de campo intentados. Da más peso al triple.'],
      ['TS% (tiro real)', 'Puntos / (2 × (tiros de campo intentados + 0,44 × tiros libres intentados)). Mide la eficiencia contando tiros de 2, triples y tiros libres. En la NBA, alrededor de 57-58 % es el promedio; más de 60 % es muy bueno.'],
      ['Uso% (estimado)', 'Qué parte de las jugadas de su equipo termina en un tiro, un tiro libre o una pérdida de ese jugador mientras está en la cancha. 20 % es el promedio; las estrellas pasan de 30 %.'],
      ['Cuatro factores', 'eFG%, pérdidas por posesión, % de rebote ofensivo y tiros libres por tiro de campo: las cuatro cosas que más explican ganar o perder.'],
      ['pp (puntos porcentuales)', 'Diferencia entre dos porcentajes: de 50 % a 52 % hay +2 pp.'],
      ['Colores', 'Azul = mejor que la referencia, naranja = peor, gris = sin juicio de valor. Las flechas ▲▼ repiten la dirección, para no depender solo del color.'],
      ['Partidos cerrados', 'Partidos decididos por 5 puntos o menos.'],
      ['Fuente y actualización', 'API pública de ESPN, leída cada madrugada a las 2:45 (hora de Colombia), cuando ya terminó el último partido de la jornada, con repasos a las 6:37, 9:30 y 12:30 por si algo falla o ESPN corrige algún dato. Cada partido se valida: los puntos de los jugadores y de los cuartos deben sumar el marcador. Los minutos vienen redondeados al minuto.'],
    ];
    $('#pagina').innerHTML = encabezado('Glosario', 'Cómo se calcula cada estadística del dashboard y de dónde salen los datos.') +
      `<div class="tarjeta"><dl class="glosario">${g.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl></div>`;
  },
};

function dibujar() {
  const pag = PAGINAS[location.hash.slice(1)] ? location.hash.slice(1) : 'resumen';
  document.querySelectorAll('#menu a').forEach((a) => {
    const activa = a.getAttribute('href') === '#' + pag;
    a.classList.toggle('activa', activa);
    if (activa) { a.setAttribute('aria-current', 'page'); $('#menu-actual').textContent = a.firstChild.textContent; } else a.removeAttribute('aria-current');
  });
  tip().hidden = true;
  PAGINAS[pag]();
}

iniciar().catch((e) => { $('#pagina').innerHTML = `<div class="aviso">No se pudieron cargar los datos: ${esc(e.message)}</div>`; });
