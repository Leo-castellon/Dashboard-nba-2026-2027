"""Descarga de ESPN los partidos terminados de la temporada regular NBA 2026-27 y actualiza los CSV de datos/.

Uso:
    python scripts/actualizar.py                 # vuelve a leer los últimos 3 días hasta ayer (hora del Este de EE. UU.)
    python scripts/actualizar.py --desde 2026-10-20 --hasta 2026-12-01

Solo usa la biblioteca estándar de Python, para que funcione igual en GitHub Actions.
La fuente es la API pública (no oficial) de ESPN: site.api.espn.com.
"""
import argparse, csv, datetime as dt, json, os, sys, time, urllib.request, urllib.error
from zoneinfo import ZoneInfo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS = os.path.join(RAIZ, 'datos')
INICIO_TEMPORADA = dt.date(2026, 10, 20)
API = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
UA = 'Mozilla/5.0 (compatible; dashboard-nba-personal/1.0)'
ET = ZoneInfo('America/New_York')

# Abreviaturas de ESPN que difieren de las habituales de la NBA
ABREV = {'NY': 'NYK', 'GS': 'GSW', 'SA': 'SAS', 'NO': 'NOP', 'UTAH': 'UTA', 'WSH': 'WAS'}

COLS = {
    'partidos': ['id_partido', 'fecha', 'hora_utc', 'local', 'visitante', 'pts_local', 'pts_visitante', 'ganador',
                 'num_prorrogas', 'estadio'],
    'equipos_partido': ['id_partido', 'fecha', 'equipo', 'rival', 'condicion', 'resultado', 'pts', 'pts_rival',
                        'tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'reb_of', 'reb_def', 'reb', 'ast', 'rob', 'tap',
                        'perdidas', 'faltas', 'pts_contraataque', 'pts_pintura', 'pts_por_perdidas', 'mayor_ventaja'],
    'periodos': ['id_partido', 'fecha', 'equipo', 'rival', 'periodo', 'pts', 'pts_rival'],
    'jugadores_partido': ['id_partido', 'fecha', 'id_jugador', 'equipo', 'rival', 'condicion', 'titular', 'min',
                          'pts', 'tca', 'tci', 't3a', 't3i', 'tla', 'tli', 'reb_of', 'reb_def', 'reb', 'ast', 'rob',
                          'tap', 'perdidas', 'faltas', 'mas_menos'],
    'jugadores': ['id_jugador', 'jugador', 'nombre_corto', 'posicion'],
}


def get(url, intentos=4):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
            if i == intentos - 1:
                raise
            print(f'  reintento {i + 1} ({e})', file=sys.stderr)
            time.sleep(3 * (i + 1))


def leer(nombre):
    ruta = os.path.join(DATOS, nombre + '.csv')
    if not os.path.exists(ruta):
        return []
    with open(ruta, encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))


def escribir(nombre, filas, clave):
    filas = sorted(filas, key=clave)
    with open(os.path.join(DATOS, nombre + '.csv'), 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=COLS[nombre], lineterminator='\n')
        w.writeheader()
        w.writerows(filas)


def par(texto):
    a, b = texto.split('-')
    return int(a), int(b)


def num(texto):
    texto = (texto or '').replace('+', '')
    return int(texto) if texto.lstrip('-').isdigit() else 0


def leer_partido(id_partido, fecha):
    d = get(f'{API}/summary?event={id_partido}')
    comp = d['header']['competitions'][0]
    if comp['status']['type']['name'] != 'STATUS_FINAL':
        return None
    eq = {}
    for c in comp['competitors']:
        ab = ABREV.get(c['team']['abbreviation'], c['team']['abbreviation'])
        eq[c['team']['id']] = {'abrev': ab, 'cond': 'Local' if c['homeAway'] == 'home' else 'Visitante',
                               'pts': int(c['score']), 'per': [int(l['displayValue']) for l in c['linescores']]}
    ids = list(eq)
    for a, b in ((ids[0], ids[1]), (ids[1], ids[0])):
        eq[a]['rival'] = eq[b]['abrev']
        eq[a]['pts_rival'] = eq[b]['pts']
        eq[a]['per_rival'] = eq[b]['per']
    loc = next(e for e in eq.values() if e['cond'] == 'Local')
    vis = next(e for e in eq.values() if e['cond'] == 'Visitante')
    n_per = len(loc['per'])
    partido = {'id_partido': id_partido, 'fecha': fecha, 'hora_utc': comp['date'], 'local': loc['abrev'],
               'visitante': vis['abrev'], 'pts_local': loc['pts'], 'pts_visitante': vis['pts'],
               'ganador': loc['abrev'] if loc['pts'] > vis['pts'] else vis['abrev'], 'num_prorrogas': n_per - 4,
               'estadio': d.get('gameInfo', {}).get('venue', {}).get('fullName', '')}

    periodos = []
    for e in eq.values():
        for i, (p, pr) in enumerate(zip(e['per'], e['per_rival'])):
            periodos.append({'id_partido': id_partido, 'fecha': fecha, 'equipo': e['abrev'], 'rival': e['rival'],
                             'periodo': f'Q{i + 1}' if i < 4 else f'PR{i - 3}', 'pts': p, 'pts_rival': pr})

    equipos = []
    for t in d['boxscore']['teams']:
        e = eq[t['team']['id']]
        s = {x['name']: x.get('displayValue', '') for x in t['statistics']}
        tca, tci = par(s['fieldGoalsMade-fieldGoalsAttempted'])
        t3a, t3i = par(s['threePointFieldGoalsMade-threePointFieldGoalsAttempted'])
        tla, tli = par(s['freeThrowsMade-freeThrowsAttempted'])
        equipos.append({'id_partido': id_partido, 'fecha': fecha, 'equipo': e['abrev'], 'rival': e['rival'],
                        'condicion': e['cond'], 'resultado': 'G' if e['pts'] > e['pts_rival'] else 'P',
                        'pts': e['pts'], 'pts_rival': e['pts_rival'], 'tca': tca, 'tci': tci, 't3a': t3a, 't3i': t3i,
                        'tla': tla, 'tli': tli, 'reb_of': num(s.get('offensiveRebounds')),
                        'reb_def': num(s.get('defensiveRebounds')), 'reb': num(s.get('totalRebounds')),
                        'ast': num(s.get('assists')), 'rob': num(s.get('steals')), 'tap': num(s.get('blocks')),
                        'perdidas': num(s.get('totalTurnovers') or s.get('turnovers')), 'faltas': num(s.get('fouls')),
                        'pts_contraataque': num(s.get('fastBreakPoints')), 'pts_pintura': num(s.get('pointsInPaint')),
                        'pts_por_perdidas': num(s.get('turnoverPoints')), 'mayor_ventaja': num(s.get('largestLead'))})

    jugadores, fichas = [], {}
    for t in d['boxscore']['players']:
        e = eq[t['team']['id']]
        st = t['statistics'][0]
        k = st['keys']
        for a in st['athletes']:
            if a.get('didNotPlay') or not a.get('stats'):
                continue
            v = dict(zip(k, a['stats']))
            if v.get('minutes') in (None, '', '0') and num(v.get('points')) == 0:
                continue
            tca, tci = par(v['fieldGoalsMade-fieldGoalsAttempted'])
            t3a, t3i = par(v['threePointFieldGoalsMade-threePointFieldGoalsAttempted'])
            tla, tli = par(v['freeThrowsMade-freeThrowsAttempted'])
            at = a['athlete']
            fichas[at['id']] = {'id_jugador': at['id'], 'jugador': at['displayName'], 'nombre_corto': at.get('shortName', ''),
                                'posicion': (at.get('position') or {}).get('abbreviation', '')}
            jugadores.append({'id_partido': id_partido, 'fecha': fecha, 'id_jugador': at['id'], 'equipo': e['abrev'],
                              'rival': e['rival'], 'condicion': e['cond'], 'titular': 'Sí' if a.get('starter') else 'No',
                              'min': num(v.get('minutes')), 'pts': num(v.get('points')), 'tca': tca, 'tci': tci,
                              't3a': t3a, 't3i': t3i, 'tla': tla, 'tli': tli, 'reb_of': num(v.get('offensiveRebounds')),
                              'reb_def': num(v.get('defensiveRebounds')), 'reb': num(v.get('rebounds')),
                              'ast': num(v.get('assists')), 'rob': num(v.get('steals')), 'tap': num(v.get('blocks')),
                              'perdidas': num(v.get('turnovers')), 'faltas': num(v.get('fouls')),
                              'mas_menos': num(v.get('plusMinus'))})

    # Controles: los puntos de los jugadores suman el marcador y los periodos también
    for e in eq.values():
        suma = sum(j['pts'] for j in jugadores if j['equipo'] == e['abrev'])
        if suma != e['pts'] or sum(e['per']) != e['pts']:
            raise ValueError(f'{id_partido} {e["abrev"]}: jugadores={suma} periodos={sum(e["per"])} marcador={e["pts"]}')
    return partido, equipos, periodos, jugadores, fichas


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--desde')
    ap.add_argument('--hasta')
    ap.add_argument('--dias', type=int, default=3, help='días hacia atrás que se vuelven a leer (por defecto 3)')
    args = ap.parse_args()
    ayer = dt.datetime.now(ET).date() - dt.timedelta(days=1)
    hasta = dt.date.fromisoformat(args.hasta) if args.hasta else ayer
    desde = dt.date.fromisoformat(args.desde) if args.desde else max(INICIO_TEMPORADA, hasta - dt.timedelta(days=args.dias - 1))
    os.makedirs(DATOS, exist_ok=True)

    tablas = {n: leer(n) for n in COLS}
    fichas = {j['id_jugador']: j for j in tablas['jugadores']}
    nuevos = 0
    dia = desde
    while dia <= hasta:
        fecha = dia.isoformat()
        sb = get(f'{API}/scoreboard?dates={dia:%Y%m%d}&limit=50')
        eventos = [e for e in sb.get('events', []) if e.get('season', {}).get('type') == 2]
        print(f'{fecha}: {len(eventos)} partidos')
        for ev in eventos:
            r = leer_partido(ev['id'], fecha)
            time.sleep(0.4)
            if r is None:
                print(f'  {ev["id"]} {ev["name"]}: sin terminar, se omite')
                continue
            partido, equipos, periodos, jugadores, f = r
            for n in ('partidos', 'equipos_partido', 'periodos', 'jugadores_partido'):
                tablas[n] = [x for x in tablas[n] if x['id_partido'] != ev['id']]
            tablas['partidos'].append(partido)
            tablas['equipos_partido'] += equipos
            tablas['periodos'] += periodos
            tablas['jugadores_partido'] += jugadores
            fichas.update(f)
            nuevos += 1
        dia += dt.timedelta(days=1)

    orden = lambda x: (x['fecha'], x['id_partido'])
    escribir('partidos', tablas['partidos'], orden)
    escribir('equipos_partido', tablas['equipos_partido'], lambda x: (x['fecha'], x['id_partido'], x['condicion']))
    escribir('periodos', tablas['periodos'], lambda x: (x['fecha'], x['id_partido'], x['equipo'], len(x['periodo']), x['periodo']))
    escribir('jugadores_partido', tablas['jugadores_partido'], lambda x: (x['fecha'], x['id_partido'], x['equipo'], -int(x['pts'])))
    escribir('jugadores', list(fichas.values()), lambda x: x['jugador'])
    print(f'Listo: {nuevos} partidos leídos ({desde} a {hasta}); total {len(tablas["partidos"])} partidos')


if __name__ == '__main__':
    main()
