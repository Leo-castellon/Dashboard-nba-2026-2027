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


# Estadísticas que pueden faltar sin dañar los cálculos: si ESPN no las envía quedan en 0 y se avisa en el registro.
OPCIONALES = {'pts_contraataque', 'pts_pintura', 'pts_por_perdidas', 'mayor_ventaja', 'mas_menos'}


class Lector:
    """Convierte los textos de ESPN en enteros y anota lo que falta, en vez de volverlo 0 en silencio."""

    def __init__(self, id_partido):
        self.id, self.faltan, self.avisos = id_partido, [], []

    def num(self, texto, campo, quien):
        t = (texto or '').strip().replace('+', '')
        if t.lstrip('-').isdigit():
            return int(t)
        (self.avisos if campo in OPCIONALES else self.faltan).append(f'{quien}: {campo}')
        return 0

    def par(self, texto, campo, quien):
        try:
            a, b = (texto or '').split('-')
            return int(a), int(b)
        except ValueError:
            self.faltan.append(f'{quien}: {campo}')
            return 0, 0

    def cerrar(self):
        for a in self.avisos:
            print(f'  aviso {self.id}: falta {a} (opcional, queda en 0)')
        if self.faltan:
            raise ValueError(f'Partido {self.id}: ESPN no envió datos obligatorios -> ' + '; '.join(self.faltan))


def num(texto):
    t = (texto or '').replace('+', '')
    return int(t) if t.lstrip('-').isdigit() else 0


def hizo_algo(v):
    """True si el jugador tiene alguna estadística distinta de 0 (incluye intentos fallados como "0-1" y el +/-)."""
    for c, x in v.items():
        if c == 'minutes':
            continue
        partes = x.split('-') if '-' in (x or '')[1:] else [x]
        if any(num(p) != 0 for p in partes):
            return True
    return False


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

    L = Lector(id_partido)
    equipos = []
    for t in d['boxscore']['teams']:
        e = eq[t['team']['id']]
        s = {x['name']: x.get('displayValue', '') for x in t['statistics']}
        q = e['abrev']
        n = lambda clave, campo: L.num(s.get(clave), campo, q)
        tca, tci = L.par(s.get('fieldGoalsMade-fieldGoalsAttempted'), 'tiros de campo', q)
        t3a, t3i = L.par(s.get('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), 'triples', q)
        tla, tli = L.par(s.get('freeThrowsMade-freeThrowsAttempted'), 'tiros libres', q)
        equipos.append({'id_partido': id_partido, 'fecha': fecha, 'equipo': e['abrev'], 'rival': e['rival'],
                        'condicion': e['cond'], 'resultado': 'G' if e['pts'] > e['pts_rival'] else 'P',
                        'pts': e['pts'], 'pts_rival': e['pts_rival'], 'tca': tca, 'tci': tci, 't3a': t3a, 't3i': t3i,
                        'tla': tla, 'tli': tli, 'reb_of': n('offensiveRebounds', 'reb_of'),
                        'reb_def': n('defensiveRebounds', 'reb_def'), 'reb': n('totalRebounds', 'reb'),
                        'ast': n('assists', 'ast'), 'rob': n('steals', 'rob'), 'tap': n('blocks', 'tap'),
                        'perdidas': L.num(s.get('totalTurnovers') or s.get('turnovers'), 'perdidas', q), 'faltas': n('fouls', 'faltas'),
                        'pts_contraataque': n('fastBreakPoints', 'pts_contraataque'), 'pts_pintura': n('pointsInPaint', 'pts_pintura'),
                        'pts_por_perdidas': n('turnoverPoints', 'pts_por_perdidas'), 'mayor_ventaja': n('largestLead', 'mayor_ventaja')})

    jugadores, fichas = [], {}
    for t in d['boxscore']['players']:
        e = eq[t['team']['id']]
        st = t['statistics'][0]
        k = st['keys']
        for a in st['athletes']:
            if a.get('didNotPlay') or not a.get('stats'):
                continue
            v = dict(zip(k, a['stats']))
            # Quien estuvo en la cancha menos de 30 segundos aparece con 0 minutos (ESPN redondea), pero puede tener
            # un tiro fallado, una asistencia o un robo: se cuenta si registró cualquier cosa. Sin minutos ni nada más, no jugó.
            if num(v.get('minutes')) == 0 and not hizo_algo(v):
                continue
            if not (v.get('minutes') or '').strip().isdigit():
                v['minutes'] = '0'
            at = a['athlete']
            q = f"{at['displayName']} ({e['abrev']})"
            n = lambda clave, campo: L.num(v.get(clave), campo, q)
            tca, tci = L.par(v.get('fieldGoalsMade-fieldGoalsAttempted'), 'tiros de campo', q)
            t3a, t3i = L.par(v.get('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), 'triples', q)
            tla, tli = L.par(v.get('freeThrowsMade-freeThrowsAttempted'), 'tiros libres', q)
            fichas[at['id']] = {'id_jugador': at['id'], 'jugador': at['displayName'], 'nombre_corto': at.get('shortName', ''),
                                'posicion': (at.get('position') or {}).get('abbreviation', '')}
            jugadores.append({'id_partido': id_partido, 'fecha': fecha, 'id_jugador': at['id'], 'equipo': e['abrev'],
                              'rival': e['rival'], 'condicion': e['cond'], 'titular': 'Sí' if a.get('starter') else 'No',
                              'min': n('minutes', 'min'), 'pts': n('points', 'pts'), 'tca': tca, 'tci': tci,
                              't3a': t3a, 't3i': t3i, 'tla': tla, 'tli': tli, 'reb_of': n('offensiveRebounds', 'reb_of'),
                              'reb_def': n('defensiveRebounds', 'reb_def'), 'reb': n('rebounds', 'reb'),
                              'ast': n('assists', 'ast'), 'rob': n('steals', 'rob'), 'tap': n('blocks', 'tap'),
                              'perdidas': n('turnovers', 'perdidas'), 'faltas': n('fouls', 'faltas'),
                              'mas_menos': n('plusMinus', 'mas_menos')})

    L.cerrar()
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
