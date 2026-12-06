# Dashboard NBA · Temporada regular 2026-27

Página web estática con el análisis de equipos y jugadores de la NBA. Se actualiza sola cada mañana.

## Cómo funciona

1. **GitHub Actions** (`.github/workflows/actualizar.yml`) lo arranca un activador externo todos los días a las 2:30 y 6:30 a. m. de Colombia (cuando ya terminó el último partido de la jornada). Como respaldo, GitHub lo programa por su cuenta a las 6:37, 9:30 y 12:30; GitHub no garantiza esas corridas (a veces las retrasa o las descarta) y cada una solo agrega lo que falte.
2. `scripts/actualizar.py` lee en la API pública de ESPN los partidos terminados de los últimos 3 días y actualiza los CSV de `datos/`.
   Cada partido se comprueba: los puntos de los jugadores y de los cuartos deben sumar el marcador.
   Los lunes vuelve a leer toda la temporada, porque ESPN a veces corrige estadísticas días después.
   Si ESPN no envía un dato obligatorio (tiros, rebotes, minutos…), la actualización se detiene en vez de guardarlo como 0.
3. `scripts/validar.py` revisa los CSV: faltantes y tipos, duplicados, que cada fila apunte a un partido, equipo y jugador
   que existen, coherencia (anotados ≤ intentados, rebotes = ofensivos + defensivos, puntos = tiros, los cuartos y los
   jugadores suman el marcador, minutos según las prórrogas) y valores imposibles. Si algo falla, la web no se publica,
   sigue la versión anterior y GitHub avisa por correo con la lista de problemas.
4. `scripts/construir_web.py` convierte los CSV en `web/datos.json`.
5. GitHub Pages publica la carpeta `web/`. El navegador calcula los promedios, ratings y filtros a partir de `datos.json`.

Si un día ESPN falla, la acción queda en rojo, GitHub avisa por correo y la web sigue mostrando los datos del día anterior.
Para correrla a mano: pestaña **Actions → Actualizar datos y publicar → Run workflow**.

## Datos (`datos/`)

| Archivo | Una fila es… |
|---|---|
| `equipos.csv` | un equipo (conferencia y división) |
| `partidos.csv` | un partido |
| `equipos_partido.csv` | un equipo en un partido |
| `periodos.csv` | un equipo en un cuarto o prórroga |
| `jugadores_partido.csv` | un jugador en un partido (todos los que jugaron) |
| `jugadores.csv` | un jugador |

`tca`/`tci` = tiros de campo anotados/intentados; `t3a`/`t3i` = triples; `tla`/`tli` = tiros libres.
Los minutos vienen redondeados al minuto.

## Probar en la computadora

```
python scripts/actualizar.py          # últimos 3 días
python scripts/validar.py
python scripts/construir_web.py
python -m http.server 8765 --directory web
```

Luego abrir http://localhost:8765.


