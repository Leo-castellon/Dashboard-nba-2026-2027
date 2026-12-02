"""Convierte los CSV de datos/ en web/datos.json, el archivo compacto que lee la página.

Uso: python scripts/construir_web.py
Agrega a cada fila los datos del rival y los totales del equipo que necesitan los cálculos
(posesiones, ratings, uso), para que el navegador solo tenga que sumar y promediar.
"""
import csv, datetime as dt, json, os
from zoneinfo import ZoneInfo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS, WEB = os.path.join(RAIZ, 'datos'), os.path.join(RAIZ, 'web')


def leer(n):
    with open(os.path.join(DATOS, n + '.csv'), encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def tabla(filas, cols, enteros):
    return {'cols': cols, 'rows': [[int(f[c]) if c in enteros else f[c] for c in cols] for f in filas]}


partidos = leer('partidos')
ep = leer('equipos_partido')
per = leer('periodos')
jp = leer('jugadores_partido')
jug = leer('jugadores')
equipos = leer('equipos')

NUM_EP = ['pts', 'pts_rival', 'tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'reb_of', 'reb_def', 'reb', 'ast', 'rob', 'tap',
          'perdidas', 'faltas', 'pts_contraataque', 'pts_pintura', 'pts_por_perdidas']
RIVAL = ['tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'reb_of', 'reb_def', 'perdidas']
por_partido = {}
for f in ep:
    por_partido.setdefault(f['id_partido'], []).append(f)
prorrogas = {p['id_partido']: int(p['num_prorrogas']) for p in partidos}
for f in ep:
    otro = next(x for x in por_partido[f['id_partido']] if x is not f)
    for c in RIVAL:
        f['r_' + c] = otro[c]
    f['min_equipo'] = 240 + 25 * prorrogas[f['id_partido']]
cols_ep = ['id_partido', 'fecha', 'equipo', 'rival', 'condicion', 'resultado'] + NUM_EP + ['r_' + c for c in RIVAL] + ['min_equipo']
ent_ep = set(NUM_EP + ['r_' + c for c in RIVAL] + ['min_equipo'])

tot = {(f['id_partido'], f['equipo']): f for f in ep}
for f in jp:
    t = tot[(f['id_partido'], f['equipo'])]
    f['eq_tci'], f['eq_tli'], f['eq_perdidas'], f['eq_min'] = t['tci'], t['tli'], t['perdidas'], t['min_equipo']
NUM_JP = ['min', 'pts', 'tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'reb_of', 'reb_def', 'reb', 'ast', 'rob', 'tap',
          'perdidas', 'faltas', 'mas_menos', 'eq_tci', 'eq_tli', 'eq_perdidas', 'eq_min']
cols_jp = ['id_partido', 'fecha', 'id_jugador', 'equipo', 'rival', 'condicion', 'titular'] + NUM_JP

salida = {
    'actualizado': dt.datetime.now(ZoneInfo('America/Bogota')).strftime('%Y-%m-%d %H:%M'),
    'ultimo_partido': max(p['fecha'] for p in partidos),
    'equipos': equipos,
    'jugadores': {j['id_jugador']: [j['jugador'], j['nombre_corto'], j['posicion']] for j in jug},
    'partidos': tabla(partidos, ['id_partido', 'fecha', 'local', 'visitante', 'pts_local', 'pts_visitante', 'num_prorrogas'],
                      {'pts_local', 'pts_visitante', 'num_prorrogas'}),
    'ep': tabla(ep, cols_ep, ent_ep),
    'periodos': tabla(per, ['id_partido', 'fecha', 'equipo', 'periodo', 'pts', 'pts_rival'], {'pts', 'pts_rival'}),
    'jp': tabla(jp, cols_jp, set(NUM_JP)),
}
os.makedirs(WEB, exist_ok=True)
with open(os.path.join(WEB, 'datos.json'), 'w', encoding='utf-8') as f:
    json.dump(salida, f, ensure_ascii=False, separators=(',', ':'))
print(f'web/datos.json: {len(partidos)} partidos, {len(jp)} filas de jugadores, '
      f'{os.path.getsize(os.path.join(WEB, "datos.json")) // 1024} KB')
