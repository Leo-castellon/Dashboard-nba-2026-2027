# Dashboard NBA · Temporada regular 2026-27

Página web estática con el análisis de equipos y jugadores de la NBA. Se actualiza sola cada mañana.

## Cómo funciona

1. **GitHub Actions** (`.github/workflows/actualizar.yml`) corre todos los días desde las 2:47 a. m. de Colombia (cuando ya terminó el último partido de la jornada) y repite a las 4:17, 6:37, 9:07 y 12:23. GitHub no garantiza las tareas programadas (a veces las retrasa o las descarta), por eso hay varias; cada una solo agrega lo que falte.
2. `scripts/actualizar.py` lee en la API pública de ESPN los partidos terminados de los últimos 3 días y actualiza los CSV de `datos/`.
   Cada partido se comprueba: los puntos de los jugadores y de los cuartos deben sumar el marcador.
3. `scripts/construir_web.py` convierte los CSV en `web/datos.json`.
4. GitHub Pages publica la carpeta `web/`. El navegador calcula los promedios, ratings y filtros a partir de `datos.json`.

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
python scripts/construir_web.py
python -m http.server 8765 --directory web
```

Luego abrir http://localhost:8765.


