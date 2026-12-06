"""Valida los CSV de datos/ antes de generar la web. Si alguna regla falla, termina con error y la web no se publica
(sigue en línea la versión anterior). GitHub avisa por correo con la lista de problemas.

Uso: python scripts/validar.py

Etapas que cubre:
- Faltantes: celdas vacías o que no son números.
- Duplicados: un partido, un equipo por partido y un jugador por partido aparecen una sola vez.
- Integridad: cada fila apunta a un partido, un equipo y un jugador que existen.
- Coherencia: anotados <= intentados, rebotes = ofensivos + defensivos, puntos = 2*TC + triples + TL,
  cuartos y jugadores suman el marcador, minutos del equipo cuadran con las prórrogas.
- Valores imposibles (no outliers reales): rangos que en la NBA no pueden pasar.
"""
import csv, datetime as dt, os, sys
from collections import Counter, defaultdict

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS = os.environ.get('NBA_DATOS') or os.path.join(RAIZ, 'datos')  # NBA_DATOS: carpeta alterna para pruebas
INICIO, FIN = '2026-10-20', '2027-04-30'
MAX_ERRORES = 40


def leer(n):
    with open(os.path.join(DATOS, n + '.csv'), encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


errores, avisos = [], []
err = errores.append

partidos, ep, per, jp, jug, equipos = (leer(n) for n in
                                       ('partidos', 'equipos_partido', 'periodos', 'jugadores_partido', 'jugadores', 'equipos'))

# ---------- 1. Faltantes y tipos ----------
TEXTO = {'id_partido', 'fecha', 'hora_utc', 'local', 'visitante', 'ganador', 'estadio', 'equipo', 'rival', 'condicion',
         'resultado', 'periodo', 'id_jugador', 'jugador', 'nombre_corto', 'posicion', 'titular', 'conferencia',
         'division', 'abrev'}
PUEDEN_VACIOS = {'estadio', 'nombre_corto', 'posicion'}
NEGATIVOS = {'mas_menos'}
for nombre, filas in (('partidos', partidos), ('equipos_partido', ep), ('periodos', per),
                      ('jugadores_partido', jp), ('jugadores', jug), ('equipos', equipos)):
    for i, f in enumerate(filas, start=2):
        for c, v in f.items():
            if v is None or (v.strip() == '' and c not in PUEDEN_VACIOS):
                err(f'{nombre}.csv fila {i}: "{c}" está vacío')
            elif c not in TEXTO:
                try:
                    x = int(v)
                except ValueError:
                    err(f'{nombre}.csv fila {i}: "{c}" = "{v}" no es un número entero')
                    continue
                if x < 0 and c not in NEGATIVOS:
                    err(f'{nombre}.csv fila {i}: "{c}" = {x} es negativo')
        for c, v in f.items():
            if c not in TEXTO and v and v.lstrip('-').isdigit():
                f[c] = int(v)
if errores:  # sin tipos correctos no tiene sentido seguir
    print('\n'.join(errores[:MAX_ERRORES]))
    sys.exit(f'\nValidación fallida: {len(errores)} problemas de faltantes o tipos.')

# ---------- 2. Duplicados ----------
for nombre, filas, clave in (('partidos', partidos, ('id_partido',)), ('equipos_partido', ep, ('id_partido', 'equipo')),
                             ('periodos', per, ('id_partido', 'equipo', 'periodo')),
                             ('jugadores_partido', jp, ('id_partido', 'id_jugador')), ('jugadores', jug, ('id_jugador',)),
                             ('equipos', equipos, ('abrev',))):
    for k, n in Counter(tuple(f[c] for c in clave) for f in filas).items():
        if n > 1:
            err(f'{nombre}.csv: {"/".join(map(str, k))} aparece {n} veces')

# ---------- 3. Integridad entre tablas ----------
abrevs = {e['abrev'] for e in equipos}
if len(abrevs) != 30:
    err(f'equipos.csv tiene {len(abrevs)} equipos (deben ser 30)')
P = {p['id_partido']: p for p in partidos}
ids_jug = {j['id_jugador'] for j in jug}
hoy = dt.date.today().isoformat()
for p in partidos:
    g = p['id_partido']
    if not (INICIO <= p['fecha'] <= min(FIN, hoy)):
        err(f'partido {g}: fecha {p["fecha"]} fuera de la temporada regular')
    if p['local'] not in abrevs or p['visitante'] not in abrevs or p['local'] == p['visitante']:
        err(f'partido {g}: equipos inválidos {p["local"]} vs {p["visitante"]}')
    if p['pts_local'] == p['pts_visitante']:
        err(f'partido {g}: empate {p["pts_local"]}-{p["pts_visitante"]} (en la NBA no hay empates)')
    gan = p['local'] if p['pts_local'] > p['pts_visitante'] else p['visitante']
    if p['ganador'] != gan:
        err(f'partido {g}: el ganador dice {p["ganador"]} pero el marcador da {gan}')
for nombre, filas in (('equipos_partido', ep), ('periodos', per), ('jugadores_partido', jp)):
    for f in filas:
        if f['id_partido'] not in P:
            err(f'{nombre}.csv: partido {f["id_partido"]} no existe en partidos.csv')
        elif f['fecha'] != P[f['id_partido']]['fecha']:
            err(f'{nombre}.csv: partido {f["id_partido"]} con fecha {f["fecha"]} distinta a la del partido')
        if f['equipo'] not in abrevs:
            err(f'{nombre}.csv: equipo desconocido {f["equipo"]}')
for f in jp:
    if f['id_jugador'] not in ids_jug:
        err(f'jugadores_partido.csv: jugador {f["id_jugador"]} no está en jugadores.csv')

# ---------- 4. Coherencia de cada partido ----------
EP = defaultdict(list); PER = defaultdict(list); JP = defaultdict(list)
for f in ep: EP[f['id_partido']].append(f)
for f in per: PER[(f['id_partido'], f['equipo'])].append(f)
for f in jp: JP[(f['id_partido'], f['equipo'])].append(f)


def tiros(f, quien):
    """Reglas de tiro y rebote que valen igual para un equipo y para un jugador."""
    if f['tca'] > f['tci']: err(f'{quien}: anotó {f["tca"]} tiros de campo de {f["tci"]} intentados')
    if f['t3a'] > f['t3i']: err(f'{quien}: anotó {f["t3a"]} triples de {f["t3i"]} intentados')
    if f['tla'] > f['tli']: err(f'{quien}: anotó {f["tla"]} tiros libres de {f["tli"]} intentados')
    if f['t3i'] > f['tci'] or f['t3a'] > f['tca']: err(f'{quien}: hay más triples que tiros de campo')
    if f['reb'] != f['reb_of'] + f['reb_def']: err(f'{quien}: rebotes {f["reb"]} ≠ {f["reb_of"]} ofensivos + {f["reb_def"]} defensivos')
    pts = 2 * f['tca'] + f['t3a'] + f['tla']
    if f['pts'] != pts: err(f'{quien}: {f["pts"]} puntos, pero sus tiros suman {pts}')


for g, p in P.items():
    filas = EP[g]
    if len(filas) != 2:
        err(f'partido {g}: tiene {len(filas)} filas en equipos_partido.csv (deben ser 2)'); continue
    por_cond = {f['condicion']: f for f in filas}
    if set(por_cond) != {'Local', 'Visitante'}:
        err(f'partido {g}: debe haber un local y un visitante'); continue
    loc, vis = por_cond['Local'], por_cond['Visitante']
    if (loc['equipo'], vis['equipo']) != (p['local'], p['visitante']):
        err(f'partido {g}: los equipos no coinciden con partidos.csv')
    if (loc['pts'], vis['pts']) != (p['pts_local'], p['pts_visitante']):
        err(f'partido {g}: el marcador no coincide con partidos.csv')
    n_per = 4 + p['num_prorrogas']
    for f, otro in ((loc, vis), (vis, loc)):
        q = f'partido {g} {f["equipo"]}'
        if f['rival'] != otro['equipo'] or f['pts_rival'] != otro['pts']:
            err(f'{q}: el rival o sus puntos no coinciden')
        if f['resultado'] != ('G' if f['pts'] > otro['pts'] else 'P'):
            err(f'{q}: resultado {f["resultado"]} no coincide con el marcador')
        tiros(f, q)
        if not 60 <= f['pts'] <= 200: err(f'{q}: {f["pts"]} puntos es imposible')
        cuartos = PER[(g, f['equipo'])]
        if len(cuartos) != n_per:
            err(f'{q}: tiene {len(cuartos)} periodos y deberían ser {n_per}')
        if sum(c['pts'] for c in cuartos) != f['pts']:
            err(f'{q}: los periodos suman {sum(c["pts"] for c in cuartos)} y el marcador es {f["pts"]}')
        js = JP[(g, f['equipo'])]
        if len(js) < 5:
            err(f'{q}: solo {len(js)} jugadores registrados')
        for c in ('pts', 'tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'ast', 'rob', 'tap'):
            s = sum(j[c] for j in js)
            if s != f[c]:
                err(f'{q}: la suma de "{c}" de los jugadores ({s}) no coincide con el equipo ({f[c]})')
        # Los minutos de ESPN vienen redondeados: se admite un margen
        mins, esperado = sum(j['min'] for j in js), 240 + 25 * p['num_prorrogas']
        if abs(mins - esperado) > 8:
            err(f'{q}: los jugadores suman {mins} minutos y el partido tuvo {esperado}')
        for j in js:
            qj = f'partido {g} jugador {j["id_jugador"]} ({j["equipo"]})'
            tiros(j, qj)
            if j['min'] > 48 + 5 * p['num_prorrogas'] + 1: err(f'{qj}: {j["min"]} minutos es imposible')
            if j['faltas'] > 6 + (1 if p['num_prorrogas'] else 0): err(f'{qj}: {j["faltas"]} faltas personales es imposible')
            if j['rival'] != otro['equipo'] or j['condicion'] != f['condicion']:
                err(f'{qj}: rival o condición no coinciden con su equipo')

# ---------- 5. Cobertura (avisos, no detienen) ----------
fechas = sorted({p['fecha'] for p in partidos})
d = dt.date.fromisoformat(fechas[0])
while d.isoformat() < fechas[-1]:
    if d.isoformat() not in fechas:
        avisos.append(f'no hay partidos el {d.isoformat()} (puede ser un día sin jornada)')
    d += dt.timedelta(days=1)

for a in avisos:
    print('aviso:', a)
if errores:
    print('\n'.join(errores[:MAX_ERRORES]))
    if len(errores) > MAX_ERRORES:
        print(f'... y {len(errores) - MAX_ERRORES} más')
    sys.exit(f'\nValidación fallida: {len(errores)} problemas. La web no se publica y sigue la versión anterior.')
print(f'Validación correcta: {len(partidos)} partidos, {len(ep)} filas de equipos, {len(per)} periodos, '
      f'{len(jp)} filas de jugadores, {len(jug)} jugadores.')
