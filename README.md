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

## Activador externo (cron-job.org)

Como GitHub no garantiza las tareas programadas, cron-job.org le pide a GitHub correr la actualización a la hora exacta.

1. **Token de GitHub** (https://github.com/settings/personal-access-tokens/new): token *fine-grained*, solo para el repositorio
   `Dashboard-nba-2026-2027`, con el permiso **Actions: Read and write**. Vence al año: hay que renovarlo y pegarlo de nuevo en cron-job.org.
2. **Tarea en cron-job.org**:
   - URL: `https://api.github.com/repos/Leo-castellon/Dashboard-nba-2026-2027/actions/workflows/actualizar.yml/dispatches`
   - Método `POST`, cuerpo `{"ref":"main"}`
   - Encabezados: `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`
   - Horario: todos los días a las 2:45 y 6:30 (zona America/Bogota).
   - Respuesta correcta: **204**. Un 401 o 403 significa que el token venció o le falta el permiso.

Las corridas programadas de GitHub siguen como respaldo; si llegan dos a la vez, GitHub las pone en fila.
