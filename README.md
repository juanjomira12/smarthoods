# Smart Hoods

Gemelo digital de un barrio: una escena 3D que muestra predicciones de **iluminación**, **llenado de contenedores** y **congestión vial** según la hora, el clima y si es fin de semana.

> Los datos de entrenamiento son **sintéticos** (generados por código). Las diferencias entre zonas son supuestos del equipo. El proyecto es demostrativo: sus resultados no son mediciones reales.

## El problema

En un barrio, la iluminación, la recolección de residuos y el tráfico cambian según la hora y el clima. Smart Hoods permite simular esos escenarios y ver qué zonas necesitarían atención.

## Cómo funciona

```
Frontend (React + Three.js)  --HTTP/JSON-->  API (FastAPI)  -->  Modelos de ML (ml/)
                                                 |
                                                 +--> Open-Meteo (clima)
```

1. La persona elige hora, clima y tipo de día en la escena.
2. El frontend envía `POST /api/v1/simulate` a la API.
3. Si no se envía clima (opción **Real**), la API consulta Open-Meteo. Si falla, asume `despejado`.
4. Los modelos calculan las predicciones y la escena se actualiza.

El indicador superior muestra **API conectada** o **Modelo local**.

**Limitación:** si la API no responde, el frontend usa un modelo local en el navegador (`frontend/src/services/localModel.js`). Ese respaldo todavía no usa los modelos por zona, así que residuos y movilidad pueden diferir de los valores de la API.

### Modelos de ML

| Predicción | Modelo |
|---|---|
| Iluminación | Regresión lineal general (`lighting_model.json`) |
| Residuos por zona | Regresión lineal (`zone_models.joblib`) |
| Movilidad por zona | Regresión lineal (`zone_models.joblib`) |

Para residuos y movilidad se compararon regresión lineal y Random Forest, y se eligió el de menor error medio (MAE). Las cifras se consultan en `GET /api/v1/metrics`. El pie del panel del frontend muestra las métricas de los modelos generales, no las de zona.

## Tecnologías

- **Frontend:** React 18, Three.js, Vite 5
- **Backend:** Python, FastAPI, Uvicorn, Pydantic, HTTPX, python-dotenv
- **ML:** scikit-learn, joblib
- **Clima:** Open-Meteo

## Estructura

```
smarthoods/
├── backend/
│   ├── app/              # API: rutas, esquemas, configuración y clima
│   ├── requirements.txt
│   └── run.py            # Arranque de la API
├── frontend/
│   └── src/
│       ├── components/   # Montaje de la escena
│       ├── scene/        # Escena 3D
│       └── services/     # Llamada a la API y modelo local
├── ml/
│   ├── data/             # Catálogo de IDs y datos sintéticos
│   ├── models/           # Modelos entrenados y métricas
│   └── pipelines/        # Generación de datos, entrenamiento y predicción
├── tests/                # Pruebas con pytest
└── .env.example
```

## Requisitos (Windows)

- Git
- Python **3.11 o superior** (probado con 3.12.10)
- Node.js 18, o 20 o superior, con npm
- Conexión a internet para instalar dependencias y consultar el clima

## Instalación

En PowerShell:

```powershell
git clone https://github.com/juanjomira12/smarthoods.git
cd smarthoods
git switch develop

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt

npm --prefix frontend ci
```

Si ya tenías el proyecto y actualizaste el código, vuelve a ejecutar los dos comandos de instalación de dependencias (`pip install` y `npm ci`).

## Variables de entorno

Son opcionales: el código trae valores por defecto.

Para la API, copia el ejemplo en la raíz:

```powershell
Copy-Item .env.example .env
```

| Variable | Valor por defecto | Uso |
|---|---|---|
| `API_HOST` | `127.0.0.1` | Dirección de la API |
| `API_PORT` | `8000` | Puerto de la API |
| `OPEN_METEO_URL` | `https://api.open-meteo.com/v1/forecast` | Servicio de clima |
| `API_TIMEOUT_SECONDS` | `5` | Espera máxima al consultar el clima |

`APP_ENV` aparece en `.env.example`, pero el código no la usa actualmente.

El frontend usa `VITE_API_URL` (por defecto `http://127.0.0.1:8000`). Si cambias la dirección o el puerto de la API, defínela en `frontend\.env`.

No subas archivos `.env` al repositorio.

## Ejecución

Se necesitan **dos terminales**, ambas en la carpeta `smarthoods`.

**Terminal 1: API**

```powershell
.\.venv\Scripts\python.exe backend\run.py
```

**Terminal 2: frontend**

```powershell
npm --prefix frontend run dev
```

Si Windows bloquea Vite (Rollup), usa `npm --prefix frontend run dev:win`.

Abre `http://127.0.0.1:5173/`. La documentación interactiva de la API está en `http://127.0.0.1:8000/docs`.

Para detener cada servidor, pulsa `Ctrl+C`.

## Endpoints

| Método y ruta | Descripción |
|---|---|
| `GET /health` | Estado de la API |
| `POST /api/v1/simulate` | Predicciones para un escenario |
| `GET /api/v1/catalog` | IDs y zonas |
| `GET /api/v1/metrics` | MAE y modelo seleccionado |
| `GET /api/v1/forecast` | Predicciones para las próximas 24 horas |

La ruta `/` no está definida y responde `404`.

### Ejemplo de simulación

```json
{
  "hour": 12,
  "weather": "despejado",
  "is_weekend": false
}
```

| Campo | Reglas |
|---|---|
| `hour` | Obligatorio, entero de 0 a 23 |
| `weather` | Opcional: `despejado`, `nublado` o `lluvia` |
| `is_weekend` | Opcional, por defecto `false` |
| `latitude`, `longitude` | Opcionales, por defecto Medellín (6.2442, -75.5812) |

La respuesta incluye `scenario`, `lighting`, `waste`, `mobility` y `weather_source`. Una hora o un clima inválidos responden `422`.

`forecast` acepta `latitude` y `longitude` como parámetros. `weather_source` indica `open-meteo` o `fallback_local`.

## Pruebas

Pruebas automáticas:

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest tests
```

Comprobación manual:

1. Con la API encendida, abre `http://127.0.0.1:8000/health`.
2. Prueba `POST /api/v1/simulate` desde `/docs`; debe responder `200`.
3. Verifica la compilación del frontend:

```powershell
npm --prefix frontend run build
```

La advertencia de archivos mayores de 500 kB no detiene la compilación.

## Problemas frecuentes

| Mensaje | Solución |
|---|---|
| `ModuleNotFoundError: No module named 'joblib'` | Ejecuta de nuevo `.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt` |
| `[Errno 10048]` al iniciar la API | El puerto 8000 está ocupado. Detén la otra API con `Ctrl+C` en su terminal |
| La escena dice **Modelo local** | Comprueba que la API esté encendida |
