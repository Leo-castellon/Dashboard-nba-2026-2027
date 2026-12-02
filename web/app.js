'use strict';
/* Dashboard NBA 2026-27: lee datos.json, calcula en el navegador y dibuja los gráficos en SVG. */

const C = { mejor: '#2F6BB3', peor: '#E8590C', neutro: '#6B7A90', claro: '#C3CAD5', tinta: '#14213D' };
const $ = (s, el = document) => el.querySelector(s);
const nf = (d) => new Intl.NumberFormat('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d });
const F = {
  n0: (v) => nf(0).format(v), n1: (v) => nf(1).format(v), n2: (v) => nf(2).format(v),
  pct: (v) => nf(1).format(v * 100) + '%',
  sig1: (v) => (Math.abs(v) < 0.05 ? nf(1).format(0) : (v > 0 ? '+' : '') + nf(1).format(v)),
  fecha: (s) => s.slice(8, 10) + '/' + s.slice(5, 7),
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let D;            // datos cargados
const E = {       // estado de la interfaz
  desde: '', hasta: '', conf: '', minPj: 10, equipo: 'SAS', jugEquipo: 'LAL', jugador: '',
  metricaEq: 'ortg', metricaJug: 'ppg',
};

/* ---------------- carga ---------------- */
function filas(t) { return t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]]))); }

async function iniciar() {
  const r = await fetch('datos.json', { cache: 'no-cache' });
  const j = await r.json();
  D = {
    raw: j,
    equipos: j.equipos,
    eqInfo: Object.fromEntries(j.equipos.map((e) => [e.abrev, e])),
    jug: j.jugadores,
    partidos: filas(j.partidos),
    ep: filas(j.ep),
    per: filas(j.periodos),
    jp: filas(j.jp),
  };
  const fechas = D.partidos.map((p) => p.fecha).sort();
  D.min = fechas[0]; D.max = fechas[fechas.length - 1];
  E.desde = D.min; E.hasta = D.max;
  $('#actualizado').textContent = `Partidos hasta el ${fmtLarga(j.ultimo_partido)} · actualizado ${j.actualizado} (hora de Colombia)`;
  for (const id of ['f-desde', 'f-hasta']) { $('#' + id).min = D.min; $('#' + id).max = D.max; }
  $('#f-desde').value = E.desde; $('#f-hasta').value = E.hasta;
  $('#f-desde').onchange = (e) => { E.desde = e.target.value || D.min; dibujar(); };
  $('#f-hasta').onchange = (e) => { E.hasta = e.target.value || D.max; dibujar(); };
  $('#f-conf').onchange = (e) => { E.conf = e.target.value; dibujar(); };
  $('#f-reset').onclick = () => { E.desde = D.min; E.hasta = D.max; $('#f-desde').value = D.min; $('#f-hasta').value = D.max; dibujar(); };
  window.addEventListener('hashchange', dibujar);
  let t; window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(dibujar, 150); });
  dibujar();
}
function fmtLarga(s) {
  const m = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return `${+s.slice(8, 10)} de ${m[+s.slice(5, 7) - 1]}`;
}

/* ---------------- cálculos ---------------- */
const enRango = (f) => f.fecha >= E.desde && f.fecha <= E.hasta;
const sum = (a, k) => a.reduce((s, x) => s + x[k], 0);
const posesiones = (tci, ro, per, tli) => tci - ro + per + 0.44 * tli;

function aggEquipo(rows) {
  const n = rows.length;
  if (!n) return null;
  const s = (k) => sum(rows, k);
  const g = rows.filter((r) => r.resultado === 'G').length;
  const pos = posesiones(s('tci'), s('reb_of'), s('perdidas'), s('tli'));
  const posR = posesiones(s('r_tci'), s('r_reb_of'), s('r_perdidas'), s('r_tli'));
  const ortg = 100 * s('pts') / pos, drtg = 100 * s('pts_rival') / posR;
  return {
    pj: n, g, p: n - g, pctV: g / n,
    ppg: s('pts') / n, ppgR: s('pts_rival') / n, dif: (s('pts') - s('pts_rival')) / n,
    ortg, drtg, net: ortg - drtg, ritmo: (pos + posR) / 2 / n,
    efg: (s('tca') + 0.5 * s('t3a')) / s('tci'), efgR: (s('r_tca') + 0.5 * s('r_t3a')) / s('r_tci'),
    tov: s('perdidas') / pos, tovR: s('r_perdidas') / posR,
    orb: s('reb_of') / (s('reb_of') + s('r_reb_def')), drb: s('reb_def') / (s('reb_def') + s('r_reb_of')),
    ftr: s('tla') / s('tci'), ftrR: s('r_tla') / s('r_tci'),
    p3: s('t3a') / s('t3i'), t3iPg: s('t3i') / n, tasa3: s('t3i') / s('tci'),
    astPg: s('ast') / n, rebPg: s('reb') / n, robPg: s('rob') / n, tapPg: s('tap') / n,
    pintura: s('pts_pintura') / n, contra: s('pts_contraataque') / n,
  };
}
function equiposEnRango() {
  const rows = D.ep.filter(enRango);
  const por = {};
  for (const r of rows) (por[r.equipo] ||= []).push(r);
  const lista = D.equipos.map((e) => ({ ...e, ...aggEquipo(por[e.abrev] || []), rows: (por[e.abrev] || []).sort((a, b) => a.fecha.localeCompare(b.fecha)) }))
    .filter((e) => e.pj);
  const liga = aggEquipo(rows);
  return { lista, liga, visibles: lista.filter((e) => !E.conf || e.conferencia === E.conf) };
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
    tpg: s('perdidas') / n, t3pg: s('t3a') / n,
    ts: intentos ? s('pts') / (2 * intentos) : 0, efg: s('tci') ? (s('tca') + 0.5 * s('t3a')) / s('tci') : 0,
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
function equipoActual(id) {
  let u = null;
  for (const r of D.jp) if (r.id_jugador === id && (!u || r.fecha >= u.fecha)) u = r;
  return u?.equipo;
}

/* ---------------- tooltip ---------------- */
const tip = () => $('#tip');
function mostrarTip(ev, html) {
  const t = tip(); t.innerHTML = html; t.hidden = false;
  const w = t.offsetWidth, h = t.offsetHeight;
  let x = ev.clientX + 14, y = ev.clientY + 14;
  if (x + w > innerWidth - 8) x = ev.clientX - w - 14;
  if (y + h > innerHeight - 8) y = ev.clientY - h - 14;
  t.style.left = x + 'px'; t.style.top = y + 'px';
}
function conTip(svg) {
  svg.addEventListener('mousemove', (ev) => {
    const g = ev.target.closest('[data-tip]');
    if (g) mostrarTip(ev, g.dataset.tip); else tip().hidden = true;
  });
  svg.addEventListener('mouseleave', () => { tip().hidden = true; });
}

/* ---------------- gráficos SVG ---------------- */
function svgEl(ancho, alto, contenido) {
  return `<svg viewBox="0 0 ${ancho} ${alto}" width="${ancho}" height="${alto}" role="img">${contenido}</svg>`;
}
function ticks(min, max, n = 5) {
  const paso0 = (max - min) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= paso0);
  const t = [];
  for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) t.push(+v.toFixed(10));
  return t;
}
function barra(x, y, w, h, color, redondeo) {
  // rectángulo con el extremo de datos redondeado (4px) y la base recta
  if (w <= 0.5) return '';
  const r = Math.min(4, w, h / 2);
  if (redondeo === 'der') return `<path class="marca" fill="${color}" d="M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z"/>`;
  if (redondeo === 'izq') return `<path class="marca" fill="${color}" d="M${x + w},${y}h-${w - r}a${r},${r} 0 0 0 -${r},${r}v${h - 2 * r}a${r},${r} 0 0 0 ${r},${r}h${w - r}z"/>`;
  if (redondeo === 'arriba') return `<path class="marca" fill="${color}" d="M${x},${y + h}v-${h - r}a${r},${r} 0 0 1 ${r},-${r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - r}z"/>`;
  return `<path class="marca" fill="${color}" d="M${x},${y}v${h - r}a${r},${r} 0 0 0 ${r},${r}h${w - 2 * r}a${r},${r} 0 0 0 ${r},-${r}v-${h - r}z"/>`;
}

/** Barras horizontales ordenadas. items: {etq, v, color, tip}. Admite negativos (crecen desde 0). */
function barrasH(el, items, o = {}) {
  const ancho = Math.max(320, el.clientWidth), fila = o.fila || 22, grueso = Math.min(16, fila - 6);
  const izq = o.izq || 52, der = 56, arriba = 4, alto = arriba + items.length * fila + 22;
  const vals = items.map((i) => i.v).concat(o.ref != null ? [o.ref] : []);
  let mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
  if (o.dominio) [mn, mx] = o.dominio;
  const X = (v) => izq + (v - mn) / (mx - mn || 1) * (ancho - izq - der - (mn < 0 ? 40 : 0)) + (mn < 0 ? 40 : 0);
  let s = '';
  for (const t of ticks(mn, mx, 5)) s += `<g class="grid"><line x1="${X(t)}" x2="${X(t)}" y1="${arriba}" y2="${alto - 20}"/></g><text x="${X(t)}" y="${alto - 6}" text-anchor="middle">${(o.fmtEje || o.fmt)(t)}</text>`;
  items.forEach((it, i) => {
    const y = arriba + i * fila, cy = y + fila / 2, x0 = X(Math.max(0, mn)), x1 = X(it.v);
    const neg = it.v < 0;
    s += `<g data-tip="${esc(it.tip || `<b>${it.etq}</b><br>${o.fmt(it.v)}`)}" class="hitg"><rect class="hit" x="0" y="${y}" width="${ancho}" height="${fila}"/>`;
    s += `<text x="${izq - 8}" y="${cy + 4}" text-anchor="end" style="fill:var(--tinta)">${esc(it.etq)}</text>`;
    s += neg ? barra(x1, cy - grueso / 2, x0 - x1, grueso, it.color, 'izq') : barra(x0, cy - grueso / 2, x1 - x0, grueso, it.color, 'der');
    s += `<text class="valor-etq" x="${neg ? x1 - 5 : x1 + 5}" y="${cy + 4}" text-anchor="${neg ? 'end' : 'start'}">${o.fmt(it.v)}</text></g>`;
  });
  if (mn < 0) s += `<line x1="${X(0)}" x2="${X(0)}" y1="${arriba}" y2="${alto - 20}" stroke="#9AA3B2"/>`;
  if (o.ref != null) s += `<line class="ref" x1="${X(o.ref)}" x2="${X(o.ref)}" y1="${arriba}" y2="${alto - 20}"/>`;
  el.innerHTML = svgEl(ancho, alto, s); conTip(el.firstChild);
}

/** Columnas verticales. items: {etq, v, color, tip}. ref = línea horizontal. */
function columnas(el, items, o = {}) {
  const ancho = Math.max(320, el.clientWidth), alto = o.alto || 280, izq = 40, abajo = 26, arriba = 18;
  const vals = items.map((i) => i.v).concat(o.ref != null ? [o.ref] : []);
  const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals);
  const tk = ticks(mn, mx, 4), lo = Math.min(mn, tk[0]), hi = Math.max(mx, tk[tk.length - 1]);
  const Y = (v) => arriba + (hi - v) / (hi - lo || 1) * (alto - arriba - abajo);
  const banda = (ancho - izq - 8) / items.length, w = Math.min(24, banda - 2);
  let s = '';
  for (const t of tk) s += `<g class="grid"><line x1="${izq}" x2="${ancho}" y1="${Y(t)}" y2="${Y(t)}"/></g><text x="${izq - 6}" y="${Y(t) + 4}" text-anchor="end">${(o.fmtEje || o.fmt)(t)}</text>`;
  const cadaEtq = Math.ceil(items.length / Math.floor((ancho - izq) / 34));
  items.forEach((it, i) => {
    const cx = izq + 4 + banda * i + banda / 2, y0 = Y(0), y1 = Y(it.v);
    s += `<g data-tip="${esc(it.tip || `<b>${it.etq}</b><br>${o.fmt(it.v)}`)}" class="hitg"><rect class="hit" x="${cx - banda / 2}" y="${arriba}" width="${banda}" height="${alto - arriba - abajo}"/>`;
    s += it.v >= 0 ? barra(cx - w / 2, y1, w, y0 - y1, it.color, 'arriba') : barra(cx - w / 2, y0, w, y1 - y0, it.color, 'abajo');
    if (o.etiquetas) s += `<text class="valor-etq" x="${cx}" y="${it.v >= 0 ? y1 - 5 : y1 + 14}" text-anchor="middle">${o.fmt(it.v)}</text>`;
    if (i % cadaEtq === 0) s += `<text x="${cx}" y="${alto - 8}" text-anchor="middle">${esc(it.etq)}</text>`;
    s += '</g>';
  });
  s += `<line x1="${izq}" x2="${ancho}" y1="${Y(0)}" y2="${Y(0)}" stroke="#9AA3B2"/>`;
  if (o.ref != null) s += `<line class="ref" x1="${izq}" x2="${ancho}" y1="${Y(o.ref)}" y2="${Y(o.ref)}"/><text x="${ancho}" y="${Y(o.ref) - 5}" text-anchor="end">${esc(o.refEtq || '')} ${o.fmt(o.ref)}</text>`;
  el.innerHTML = svgEl(ancho, alto, s); conTip(el.firstChild);
}

/** Columnas agrupadas. cats: etiquetas; series: {nombre, color, vals}. */
function columnasGrupo(el, cats, series, o = {}) {
  const ancho = Math.max(320, el.clientWidth), alto = o.alto || 260, izq = 40, abajo = 26, arriba = 20;
  const todos = series.flatMap((s) => s.vals);
  const mn = Math.min(0, ...todos), mx = Math.max(0, ...todos);
  const tk = ticks(mn, mx, 4), lo = Math.min(mn, tk[0]), hi = Math.max(mx, tk[tk.length - 1]);
  const Y = (v) => arriba + (hi - v) / (hi - lo || 1) * (alto - arriba - abajo);
  const banda = (ancho - izq) / cats.length, w = Math.min(24, (banda * 0.7) / series.length - 2);
  let s = '';
  for (const t of tk) s += `<g class="grid"><line x1="${izq}" x2="${ancho}" y1="${Y(t)}" y2="${Y(t)}"/></g><text x="${izq - 6}" y="${Y(t) + 4}" text-anchor="end">${o.fmt(t)}</text>`;
  cats.forEach((c, i) => {
    const base = izq + banda * i + banda / 2 - (series.length * (w + 2)) / 2;
    const tipHtml = `<b>${esc(c)}</b><br>` + series.map((se) => `${esc(se.nombre)}: ${o.fmt(se.vals[i])}`).join('<br>');
    s += `<g data-tip="${esc(tipHtml)}" class="hitg"><rect class="hit" x="${izq + banda * i}" y="${arriba}" width="${banda}" height="${alto - arriba - abajo}"/>`;
    series.forEach((se, k) => {
      const v = se.vals[i], x = base + k * (w + 2), y0 = Y(0), y1 = Y(v);
      s += v >= 0 ? barra(x, y1, w, y0 - y1, se.color, 'arriba') : barra(x, y0, w, y1 - y0, se.color, 'abajo');
      if (o.etiquetas && k === 0) s += `<text class="valor-etq" x="${x + w / 2}" y="${v >= 0 ? y1 - 5 : y1 + 14}" text-anchor="middle">${o.fmt(v)}</text>`;
    });
    s += `<text x="${izq + banda * i + banda / 2}" y="${alto - 8}" text-anchor="middle">${esc(c)}</text></g>`;
  });
  s += `<line x1="${izq}" x2="${ancho}" y1="${Y(0)}" y2="${Y(0)}" stroke="#9AA3B2"/>`;
  el.innerHTML = leyenda(series) + svgEl(ancho, alto, s); conTip(el.querySelector('svg'));
}
function leyenda(series) {
  return `<div class="leyenda">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.nombre)}</span>`).join('')}</div>`;
}

/** Dispersión. puntos: {x, y, etq, color, tip}. invertirY: valores bajos arriba (p. ej., defensa). */
function dispersion(el, puntos, o = {}) {
  const ancho = Math.max(320, el.clientWidth), alto = o.alto || 380, izq = 48, abajo = 40, arriba = 12, der = 16;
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
  s += `<text x="${(izq + ancho) / 2}" y="${alto - 4}" text-anchor="middle" style="fill:var(--tinta)">${esc(o.etqX)}</text>`;
  s += `<text transform="translate(12 ${(arriba + alto - abajo) / 2}) rotate(-90)" text-anchor="middle" style="fill:var(--tinta)">${esc(o.etqY)}</text>`;
  const r = o.radio || 5;
  for (const p of puntos) {
    s += `<g data-tip="${esc(p.tip)}" class="hitg"><circle class="hit" cx="${X(p.x)}" cy="${Y(p.y)}" r="${r + 6}"/>` +
      `<circle class="marca" cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" fill="${p.color}" stroke="#fff" stroke-width="2"/>`;
    if (p.etq) s += `<text x="${X(p.x) + r + 3}" y="${Y(p.y) + 4}" style="font-size:11px">${esc(p.etq)}</text>`;
    s += '</g>';
  }
  el.innerHTML = svgEl(ancho, alto, s); conTip(el.firstChild);
}

/** Tabla ordenable. cols: {k, t, fmt, izq}. */
function tabla(el, cols, rows, o = {}) {
  let k = o.orden || cols[1].k, desc = o.desc !== false;
  const pintar = () => {
    const ord = [...rows].sort((a, b) => {
      const va = a[k], vb = b[k];
      const c = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
      return desc ? -c : c;
    });
    el.innerHTML = `<div class="tabla-cont"><table><thead><tr>${cols.map((c) =>
      `<th data-k="${c.k}" class="${c.izq ? 'izq ' : ''}${c.k === k ? 'orden' + (desc ? '' : ' asc') : ''}">${c.t}</th>`).join('')}</tr></thead><tbody>${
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
const tarjeta = (id, titulo, sub, clase = '') => `<div class="tarjeta ${clase}"><h3>${titulo}</h3>${sub ? `<p class="sub">${sub}</p>` : ''}<div id="${id}"></div></div>`;
const dato = (etq, valor, ctx = '') => `<div class="tarjeta dato"><div class="etiqueta">${etq}</div><div class="valor">${valor}</div>${ctx ? `<div class="contexto">${ctx}</div>` : ''}</div>`;
const encabezado = (t, p) => `<div class="encabezado-pag"><h2>${t}</h2><p>${p}</p></div>`;
const colorVs = (v, ref, mayorEsMejor = true) => ((v >= ref) === mayorEsMejor ? C.mejor : C.peor);
const opciones = (lista, sel) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
const nombreEq = (ab) => D.eqInfo[ab]?.equipo || ab;

/* ---------------- páginas ---------------- */
const PAGINAS = {
  resumen() {
    const { lista, liga, visibles } = equiposEnRango();
    const ps = D.partidos.filter(enRango);
    const loc = ps.filter((p) => p.pts_local > p.pts_visitante).length;
    const cerr = ps.filter((p) => Math.abs(p.pts_local - p.pts_visitante) <= 5).length;
    $('#pagina').innerHTML = encabezado('Resumen de la temporada', 'Panorama de la liga en el rango de fechas elegido. Cada punto y barra es un equipo.') +
      `<div class="fila c4">${dato('Partidos jugados', F.n0(ps.length), `${F.n0(lista.length)} equipos`)}${dato('Puntos por partido', F.n1(liga.ppg), 'promedio de cada equipo')}` +
      `${dato('Victorias del local', F.pct(loc / ps.length), `${F.n0(loc)} de ${F.n0(ps.length)} partidos`)}${dato('Partidos cerrados', F.pct(cerr / ps.length), 'decididos por 5 puntos o menos')}</div>` +
      `<div class="fila c2">${tarjeta('g-cuadrante', 'Ataque vs defensa', 'Rating ofensivo y defensivo (puntos por 100 posesiones). Arriba a la derecha: mejores en las dos cosas. Líneas: promedio de la liga.')}` +
      `${tarjeta('g-net', 'Rating neto', 'Rating ofensivo − defensivo. Azul: mejor que el promedio (0) · naranja: peor.')}</div>`;
    dispersion($('#g-cuadrante'), visibles.map((e) => ({
      x: e.ortg, y: e.drtg, etq: e.abrev, color: e.net >= 0 ? C.mejor : C.peor,
      tip: `<b>${esc(e.equipo)}</b><br>Ofensivo: ${F.n1(e.ortg)}<br>Defensivo: ${F.n1(e.drtg)}<br>Neto: ${F.sig1(e.net)}`,
    })), { fmtX: F.n0, fmtY: F.n0, refX: liga.ortg, refY: liga.drtg, invertirY: true, etqX: 'Rating ofensivo (más es mejor)', etqY: 'Rating defensivo (menos es mejor)', alto: 600 });
    barrasH($('#g-net'), [...visibles].sort((a, b) => b.net - a.net).map((e) => ({
      etq: e.abrev, v: e.net, color: e.net >= 0 ? C.mejor : C.peor, tip: `<b>${esc(e.equipo)}</b><br>Neto: ${F.sig1(e.net)}<br>Récord: ${e.g}-${e.p}`,
    })), { fmt: F.sig1, fmtEje: F.n0 });
  },

  clasificacion() {
    const { lista } = equiposEnRango();
    const confs = E.conf ? [E.conf] : ['Este', 'Oeste'];
    $('#pagina').innerHTML = encabezado('Clasificación', 'Ordenada por porcentaje de victorias. Haz clic en una columna para ordenar por ella.') +
      `<div class="fila ${confs.length > 1 ? 'c2' : ''}">${confs.map((c) => tarjeta('t-' + c, 'Conferencia ' + c, '')).join('')}</div>` +
      tarjeta('g-dif', 'Diferencia de puntos por partido', 'Promedio de puntos a favor − en contra. Azul: positiva · naranja: negativa.');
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
    const vis = lista.filter((e) => !E.conf || e.conferencia === E.conf).sort((a, b) => b.dif - a.dif);
    columnas($('#g-dif'), vis.map((e) => ({ etq: e.abrev, v: e.dif, color: e.dif >= 0 ? C.mejor : C.peor, tip: `<b>${esc(e.equipo)}</b><br>${F.sig1(e.dif)} por partido<br>Récord: ${e.g}-${e.p}` })),
      { fmt: F.sig1, fmtEje: F.n0, alto: 300, etiquetas: true });
  },

  equipos() {
    const M = {
      ortg: ['Rating ofensivo', 'Puntos anotados por 100 posesiones', F.n1, true, 'Ataque'],
      ppg: ['Puntos por partido', 'Puntos anotados por partido', F.n1, true, 'Ataque'],
      efg: ['eFG%', 'Tiro efectivo: el triple vale 1,5 tiros de 2', F.pct, true, 'Ataque'],
      p3: ['% de triples', 'Triples anotados / intentados', F.pct, true, 'Ataque'],
      tasa3: ['Tasa de triples', 'Qué parte de los tiros de campo son triples', F.pct, null, 'Ataque'],
      ritmo: ['Ritmo', 'Posesiones por partido (sin juicio de valor)', F.n1, null, 'Ataque'],
      drtg: ['Rating defensivo', 'Puntos permitidos por 100 posesiones (menos es mejor)', F.n1, false, 'Defensa'],
      ppgR: ['Puntos permitidos', 'Puntos del rival por partido (menos es mejor)', F.n1, false, 'Defensa'],
      efgR: ['eFG% del rival', 'Tiro efectivo que permite (menos es mejor)', F.pct, false, 'Defensa'],
      tovR: ['Pérdidas forzadas', 'Pérdidas del rival por posesión', F.pct, true, 'Defensa'],
      tov: ['Pérdidas por posesión', 'Pérdidas propias por posesión (menos es mejor)', F.pct, false, 'Cuatro factores'],
      orb: ['% rebote ofensivo', 'Rebotes ofensivos / rebotes disponibles en su ataque', F.pct, true, 'Cuatro factores'],
      drb: ['% rebote defensivo', 'Rebotes defensivos / rebotes disponibles en su defensa', F.pct, true, 'Cuatro factores'],
      ftr: ['Tiros libres por tiro', 'Tiros libres anotados / tiros de campo intentados', (v) => nf(3).format(v), true, 'Cuatro factores'],
    };
    if (!M[E.metricaEq]) E.metricaEq = 'ortg';
    const { liga, visibles } = equiposEnRango();
    const [nom, desc, fmt, mejor] = M[E.metricaEq];
    const grupos = ['Ataque', 'Defensa', 'Cuatro factores'];
    $('#pagina').innerHTML = encabezado('Equipos', 'Elige una estadística para ver el ranking de los equipos frente al promedio de la liga.') +
      `<div class="controles"><label>Estadística <select id="sel-met">${grupos.map((g) => `<optgroup label="${g}">${opciones(Object.entries(M).filter(([, m]) => m[4] === g).map(([k, m]) => [k, m[0]]), E.metricaEq)}</optgroup>`).join('')}</select></label></div>` +
      `<div class="fila c2">${tarjeta('g-rank', nom, `${desc}. ${mejor == null ? 'Gris: sin juicio de valor.' : 'Azul: mejor que el promedio · naranja: peor.'} Línea: promedio de la liga (${fmt(liga[E.metricaEq])}).`)}` +
      `${tarjeta('g-tiro', 'Tiro propio vs tiro permitido', 'eFG% del equipo y de sus rivales. Arriba a la derecha: tira bien y defiende bien el tiro. Líneas: promedio de la liga.')}</div>`;
    $('#sel-met').onchange = (e) => { E.metricaEq = e.target.value; dibujar(); };
    const ord = [...visibles].sort((a, b) => (mejor === false ? a[E.metricaEq] - b[E.metricaEq] : b[E.metricaEq] - a[E.metricaEq]));
    const vals = ord.map((e) => e[E.metricaEq]);
    const lo = Math.min(...vals, liga[E.metricaEq]), hi = Math.max(...vals, liga[E.metricaEq]);
    const dom = E.metricaEq === 'ppg' || E.metricaEq === 'ppgR' || E.metricaEq.includes('rtg') || E.metricaEq === 'ritmo' ? [Math.floor(lo - (hi - lo) * 0.15), hi] : null;
    barrasH($('#g-rank'), ord.map((e) => ({
      etq: e.abrev, v: e[E.metricaEq], color: mejor == null ? C.neutro : colorVs(e[E.metricaEq], liga[E.metricaEq], mejor),
      tip: `<b>${esc(e.equipo)}</b><br>${nom}: ${fmt(e[E.metricaEq])}<br>Liga: ${fmt(liga[E.metricaEq])}`,
    })), { fmt, ref: liga[E.metricaEq], dominio: dom });
    dispersion($('#g-tiro'), visibles.map((e) => ({
      x: e.efg, y: e.efgR, etq: e.abrev, color: e.efg - e.efgR >= 0 ? C.mejor : C.peor,
      tip: `<b>${esc(e.equipo)}</b><br>eFG% propio: ${F.pct(e.efg)}<br>eFG% del rival: ${F.pct(e.efgR)}`,
    })), { fmtX: F.pct, fmtY: F.pct, refX: liga.efg, refY: liga.efgR, invertirY: true, etqX: 'eFG% propio (más es mejor)', etqY: 'eFG% del rival (menos es mejor)', alto: 600 });
  },

  'ficha-equipo'() {
    const { lista, liga } = equiposEnRango();
    if (!lista.find((e) => e.abrev === E.equipo)) E.equipo = lista[0].abrev;
    const e = lista.find((x) => x.abrev === E.equipo);
    const conf = lista.filter((x) => x.conferencia === e.conferencia).sort((a, b) => b.pctV - a.pctV || b.dif - a.dif);
    const pos = conf.findIndex((x) => x.abrev === e.abrev) + 1;
    const per = D.per.filter(enRango);
    const cats = ['Q1', 'Q2', 'Q3', 'Q4'];
    const prom = (rows, k) => (rows.length ? sum(rows, k) / rows.length : 0);
    const perEq = cats.map((q) => per.filter((p) => p.equipo === e.abrev && p.periodo === q));
    const perLiga = cats.map((q) => per.filter((p) => p.periodo === q));
    const jug = jugadoresEnRango().filter((j) => j.rows.some((r) => r.equipo === e.abrev)).map((j) => ({ ...j, ...aggJugador(j.rows.filter((r) => r.equipo === e.abrev)) }));
    $('#pagina').innerHTML = encabezado(esc(e.equipo), `Conferencia ${e.conferencia} · División ${e.division}. Detalle del equipo frente al promedio de la liga.`) +
      `<div class="controles"><label>Equipo <select id="sel-eq">${opciones([...D.equipos].sort((a, b) => a.equipo.localeCompare(b.equipo)).map((x) => [x.abrev, x.equipo]), E.equipo)}</select></label></div>` +
      `<div class="fila c4">${dato('Récord', `${e.g}-${e.p}`, `${F.pct(e.pctV)} de victorias`)}${dato('Posición', `${pos}.º`, `en el ${e.conferencia}`)}` +
      `${dato('Rating neto', F.sig1(e.net), `ofensivo ${F.n1(e.ortg)} · defensivo ${F.n1(e.drtg)}`)}${dato('Racha actual', racha(e.rows), 'G = victorias, P = derrotas')}</div>` +
      tarjeta('g-pp', 'Partido a partido', 'Diferencia final de cada partido (azul: victoria · naranja: derrota). El rival y el marcador aparecen al pasar el cursor.') +
      `<div class="fila c3">${tarjeta('g-q', 'Anotación por cuarto', 'Puntos promedio del equipo frente al promedio de la liga.')}` +
      `${tarjeta('g-qd', '¿En qué cuartos gana o pierde?', 'Diferencia promedio por cuarto (azul: lo gana · naranja: lo pierde).')}${tarjeta('t-jug', 'Jugadores del equipo', 'Promedios por partido con este equipo.')}</div>`;
    $('#sel-eq').onchange = (ev) => { E.equipo = ev.target.value; dibujar(); };
    columnas($('#g-pp'), e.rows.map((r, i) => ({
      etq: F.fecha(r.fecha), v: r.pts - r.pts_rival, color: r.resultado === 'G' ? C.mejor : C.peor,
      tip: `<b>${r.condicion === 'Local' ? 'vs' : 'en'} ${esc(nombreEq(r.rival))}</b><br>${F.fecha(r.fecha)} · partido ${i + 1}<br>${r.pts}-${r.pts_rival} (${r.resultado === 'G' ? 'victoria' : 'derrota'})`,
    })), { fmt: F.sig1, fmtEje: F.n0, alto: 260 });
    columnasGrupo($('#g-q'), cats, [{ nombre: e.abrev, color: C.neutro, vals: perEq.map((r) => prom(r, 'pts')) }, { nombre: 'Promedio de la liga', color: C.claro, vals: perLiga.map((r) => prom(r, 'pts')) }], { fmt: F.n1, etiquetas: true });
    const dq = perEq.map((r) => prom(r, 'pts') - prom(r, 'pts_rival'));
    columnas($('#g-qd'), cats.map((q, i) => ({ etq: q, v: dq[i], color: dq[i] >= 0 ? C.mejor : C.peor, tip: `<b>${q}</b><br>A favor: ${F.n1(prom(perEq[i], 'pts'))}<br>En contra: ${F.n1(prom(perEq[i], 'pts_rival'))}` })), { fmt: F.sig1, etiquetas: true, alto: 286 });
    tabla($('#t-jug'), [{ k: 'nombre', t: 'Jugador', izq: true }, { k: 'pj', t: 'PJ', fmt: F.n0 }, { k: 'mpg', t: 'MIN', fmt: F.n1 }, { k: 'ppg', t: 'PTS', fmt: F.n1 }, { k: 'rpg', t: 'REB', fmt: F.n1 }, { k: 'apg', t: 'AST', fmt: F.n1 }, { k: 'ts', t: 'TS%', fmt: F.pct }], jug, { orden: 'ppg' });
    void liga;
  },

  jugadores() {
    const M = {
      ppg: ['Puntos por partido', F.n1], rpg: ['Rebotes por partido', F.n1], apg: ['Asistencias por partido', F.n1],
      spg: ['Robos por partido', F.n1], bpg: ['Tapones por partido', F.n1], t3pg: ['Triples anotados por partido', F.n1],
      p36: ['Puntos por 36 minutos', F.n1], ts: ['TS% (tiro real)', F.pct], uso: ['Uso% (estimado)', F.pct], mpg: ['Minutos por partido', F.n1],
    };
    const todos = jugadoresEnRango();
    const maxPj = Math.max(...todos.map((j) => j.pj));
    if (E.minPj > maxPj) E.minPj = maxPj;
    const eleg = todos.filter((j) => j.pj >= E.minPj && (!E.conf || j.conf === E.conf));
    const [nom, fmt] = M[E.metricaJug];
    const ligaTs = (() => { const r = D.jp.filter(enRango); return sum(r, 'pts') / (2 * (sum(r, 'tci') + 0.44 * sum(r, 'tli'))); })();
    $('#pagina').innerHTML = encabezado('Jugadores', `Jugadores con al menos ${E.minPj} partidos jugados en el rango (${F.n0(eleg.length)} jugadores).`) +
      `<div class="controles"><label>Mínimo de partidos <select id="sel-min">${opciones(Array.from({ length: maxPj }, (_, i) => [String(i + 1), String(i + 1)]), String(E.minPj))}</select></label>` +
      `<label>Ranking por <select id="sel-mj">${opciones(Object.entries(M).map(([k, m]) => [k, m[0]]), E.metricaJug)}</select></label></div>` +
      `<div class="fila c2">${tarjeta('g-top', 'Top 15 · ' + nom, E.metricaJug === 'ts' ? 'Con un mínimo bajo de partidos, este ranking se llena de pívots con pocos tiros: sube el mínimo.' : 'Los 15 mejores entre los jugadores elegibles.')}` +
      `${tarjeta('g-uso', 'Uso vs eficiencia', 'Qué parte del ataque pasa por el jugador (uso%) frente a qué tan bien anota (TS%). Tamaño fijo; el nombre aparece al pasar el cursor. Líneas: promedio de la liga.')}</div>` +
      `<div class="tarjeta"><h3>Todos los jugadores elegibles</h3><p class="sub">Haz clic en una columna para ordenar. Busca por nombre o equipo.</p>` +
      `<div class="controles" style="margin-bottom:10px"><input id="buscar" type="search" placeholder="Buscar jugador o equipo…" style="min-width:260px"></div><div id="t-todos"></div></div>`;
    $('#sel-min').onchange = (e) => { E.minPj = +e.target.value; dibujar(); };
    $('#sel-mj').onchange = (e) => { E.metricaJug = e.target.value; dibujar(); };
    const top = [...eleg].sort((a, b) => b[E.metricaJug] - a[E.metricaJug]).slice(0, 15);
    barrasH($('#g-top'), top.map((j) => ({ etq: `${j.nombre} (${j.equipo})`, v: j[E.metricaJug], color: C.neutro, tip: `<b>${esc(j.nombre)}</b> · ${esc(nombreEq(j.equipo))}<br>${nom}: ${fmt(j[E.metricaJug])}<br>${j.pj} partidos` })),
      { fmt, izq: 190, fila: 26 });
    const conTiros = eleg.filter((j) => j.mpg >= 10);
    const ligaUso = 0.2;
    const destacados = new Set([...conTiros].sort((a, b) => b.ppg - a.ppg).slice(0, 8).map((j) => j.id));
    dispersion($('#g-uso'), conTiros.map((j) => ({
      x: j.uso, y: j.ts, etq: destacados.has(j.id) ? j.nombre.split(' ').slice(-1)[0] : '', color: j.ts >= ligaTs ? C.mejor : C.peor, radio: 4,
      tip: `<b>${esc(j.nombre)}</b> · ${esc(j.equipo)}<br>Uso: ${F.pct(j.uso)}<br>TS%: ${F.pct(j.ts)}<br>${F.n1(j.ppg)} puntos por partido`,
    })), { fmtX: F.pct, fmtY: F.pct, refX: ligaUso, refY: ligaTs, etqX: 'Uso% (más = más protagonismo)', etqY: 'TS% (más es mejor)', alto: 26 * 15 + 30 });
    const cols = [{ k: 'nombre', t: 'Jugador', izq: true }, { k: 'equipo', t: 'Equipo', izq: true }, { k: 'pj', t: 'PJ', fmt: F.n0 }, { k: 'mpg', t: 'MIN', fmt: F.n1 },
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
    const j = delEquipo.find((x) => x.id === E.jugador);
    const selectores = `<div class="controles"><label>Equipo <select id="sel-je">${opciones([...D.equipos].sort((a, b) => a.equipo.localeCompare(b.equipo)).map((x) => [x.abrev, x.equipo]), E.jugEquipo)}</select></label>` +
      `<label>Jugador <select id="sel-j">${opciones(delEquipo.map((x) => [x.id, `${x.nombre} · ${F.n1(x.ppg)} pts`]), E.jugador)}</select></label></div>`;
    if (!j) {
      $('#pagina').innerHTML = encabezado('Ficha de jugador', 'No hay partidos de este equipo en el rango elegido.') + selectores;
    } else {
      const r = j.rows, ult5 = aggJugador(r.slice(-5));
      const lo = r.filter((x) => x.condicion === 'Local'), vi = r.filter((x) => x.condicion !== 'Local');
      const aL = lo.length ? aggJugador(lo) : null, aV = vi.length ? aggJugador(vi) : null;
      const info = D.jug[j.id];
      $('#pagina').innerHTML = encabezado(esc(j.nombre), `${esc(nombreEq(j.equipo))}${info[2] ? ' · ' + esc(info[2]) : ''} · ${j.pj} partidos · ${F.n1(j.mpg)} minutos por partido`) + selectores +
        `<div class="fila c4">${dato('Puntos por partido', F.n1(j.ppg), `últimos 5: ${F.n1(ult5.ppg)}`)}${dato('Rebotes por partido', F.n1(j.rpg), `últimos 5: ${F.n1(ult5.rpg)}`)}` +
        `${dato('Asistencias por partido', F.n1(j.apg), `últimos 5: ${F.n1(ult5.apg)}`)}${dato('TS% (tiro real)', F.pct(j.ts), `uso estimado: ${F.pct(j.uso)}`)}</div>` +
        tarjeta('g-pts', 'Puntos partido a partido', 'Línea: su promedio en el rango. Al pasar el cursor: rival, fecha y minutos.') +
        `<div class="fila c3">${tarjeta('g-origen', '¿De dónde salen sus puntos?', 'Puntos por partido según el tipo de tiro.')}` +
        `${tarjeta('g-lv', 'En casa y fuera', `Promedios como local (${lo.length} partidos) y como visitante (${vi.length}).`)}${tarjeta('t-log', 'Últimos partidos', 'Del más reciente al más antiguo.')}</div>`;
      columnas($('#g-pts'), r.map((x) => ({
        etq: F.fecha(x.fecha), v: x.pts, color: C.neutro,
        tip: `<b>${x.condicion === 'Local' ? 'vs' : 'en'} ${esc(nombreEq(x.rival))}</b><br>${F.fecha(x.fecha)} · ${x.min} min<br>${x.pts} pts · ${x.reb} reb · ${x.ast} ast<br>Tiros: ${x.tca}/${x.tci} · triples ${x.t3a}/${x.t3i} · TL ${x.tla}/${x.tli}`,
      })), { fmt: F.n0, ref: j.ppg, refEtq: 'Promedio', alto: 260, etiquetas: r.length <= 30 });
      barrasH($('#g-origen'), [['Tiros de 2', j.pts2], ['Triples', j.pts3], ['Tiros libres', j.ptsTl]].map(([t, v]) => ({ etq: t, v, color: C.neutro, tip: `<b>${t}</b><br>${F.n1(v)} puntos por partido (${F.pct(v / j.ppg)} del total)` })),
        { fmt: F.n1, izq: 90, fila: 40 });
      const met = ['Puntos', 'Rebotes', 'Asistencias'], kk = ['ppg', 'rpg', 'apg'];
      columnasGrupo($('#g-lv'), met, [{ nombre: 'Local', color: C.neutro, vals: kk.map((k) => (aL ? aL[k] : 0)) }, { nombre: 'Visitante', color: C.claro, vals: kk.map((k) => (aV ? aV[k] : 0)) }], { fmt: F.n1, etiquetas: true, alto: 200 });
      tabla($('#t-log'), [{ k: 'fecha', t: 'Fecha', izq: true, fmt: F.fecha }, { k: 'rival', t: 'Rival', izq: true, fmt: (v, x) => (x.condicion === 'Local' ? 'vs ' : 'en ') + v }, { k: 'min', t: 'MIN', fmt: F.n0 }, { k: 'pts', t: 'PTS', fmt: F.n0 }, { k: 'reb', t: 'REB', fmt: F.n0 }, { k: 'ast', t: 'AST', fmt: F.n0 }],
        [...r].reverse(), { orden: 'fecha' });
    }
    $('#sel-je').onchange = (e) => { E.jugEquipo = e.target.value; E.jugador = ''; dibujar(); };
    const sj = $('#sel-j'); if (sj) sj.onchange = (e) => { E.jugador = e.target.value; dibujar(); };
  },

  glosario() {
    const g = [
      ['Posesiones (estimadas)', 'Tiros de campo intentados − rebotes ofensivos + pérdidas + 0,44 × tiros libres intentados.'],
      ['Ritmo', 'Posesiones promedio por partido.'],
      ['Rating ofensivo / defensivo', 'Puntos anotados / permitidos por cada 100 posesiones estimadas. El rating neto es la resta de los dos.'],
      ['eFG% (tiro efectivo)', '(Tiros de campo anotados + 0,5 × triples anotados) / tiros de campo intentados. Da más peso al triple.'],
      ['TS% (tiro real)', 'Puntos / (2 × (tiros de campo intentados + 0,44 × tiros libres intentados)). Mide la eficiencia contando tiros de 2, triples y tiros libres. En la NBA, ~57-58 % es el promedio; más de 60 % es muy bueno.'],
      ['Uso% (estimado)', 'Qué parte de las jugadas de su equipo termina en un tiro, tiro libre o pérdida de ese jugador mientras está en cancha. 20 % es el promedio; las estrellas pasan de 30 %.'],
      ['Cuatro factores', 'eFG%, pérdidas por posesión, % de rebote ofensivo y tiros libres por tiro de campo: las cuatro cosas que más explican ganar o perder.'],
      ['Colores', 'Azul = mejor que la referencia, naranja = peor, gris = sin juicio de valor.'],
      ['Fuente', 'API pública de ESPN, leída cada mañana. Los minutos vienen redondeados al minuto.'],
    ];
    $('#pagina').innerHTML = encabezado('Glosario', 'Cómo se calcula cada estadística del dashboard.') +
      `<div class="tarjeta"><dl class="glosario">${g.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl></div>`;
  },
};

function dibujar() {
  const pag = (location.hash.slice(1) || 'resumen');
  const fn = PAGINAS[pag] || PAGINAS.resumen;
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('activa', a.getAttribute('href') === '#' + (PAGINAS[pag] ? pag : 'resumen')));
  tip().hidden = true;
  fn();
}

iniciar().catch((e) => { $('#pagina').innerHTML = `<div class="aviso">No se pudieron cargar los datos: ${esc(e.message)}</div>`; });
