# Smart Hoods: guion de presentación

## Antes de empezar

1. Terminal 1: `.\.venv\Scripts\python.exe backend\run.py`
2. Terminal 2: `npm --prefix frontend run dev`
3. Abrir `http://localhost:5173/`
4. Confirmar que arriba diga **API conectada**. Si dice **Modelo local**, los valores de residuos y movilidad no serán los de este guion.
5. Dejar **Fin de semana** desactivado.

## 1. Introducción

"Smart Hoods es un gemelo digital de un barrio. Permite simular cómo cambian la iluminación, el llenado de los contenedores y el tráfico según la hora, el clima y el tipo de día. Es un proyecto demostrativo con datos sintéticos."

## 2. Mediodía despejado

**Acción:** hora `12:00`, clima **Despejado**.

| Predicción | Valor | Estado |
|---|---|---|
| Iluminación | 0 % | apagada |
| Residuos | 49 % (RES-01: 42 %, RES-02: 56 %) | prioridad media |
| Movilidad | 24 % (MOV-01: 20 %, MOV-02: 28 %) | fluida |

**Qué decir:** "Con sol alto las luces se apagan por completo y el tráfico está fluido."

![Mediodía despejado](capturas/mediodia.png)

## 3. Noche con lluvia

**Acción:** hora `22:00`, clima **Lluvia**.

| Predicción | Valor | Estado |
|---|---|---|
| Iluminación | 100 % | alta |
| Residuos | 74 % (RES-01: 67 %, RES-02: 81 %) | prioridad media |
| Movilidad | 46 % (MOV-01: 42 %, MOV-02: 50 %) | moderada |

**Qué decir:** "De noche y con lluvia la demanda de luz llega al máximo. La Zona Comercial es la que tiene los contenedores más llenos."

![Noche con lluvia](capturas/noche-lluvia.png)

## 4. Hora pico

**Acción:** hora `18:00`, clima **Despejado**.

| Predicción | Valor | Estado |
|---|---|---|
| Iluminación | 82 % | alta |
| Residuos | 64 % (RES-01: 57 %, RES-02: 71 %) | prioridad media |
| Movilidad | 69 % (MOV-01: 65 %, MOV-02: 73 %) | congestionada |

**Qué decir:** "Entre semana, de 7 a 9 y de 17 a 19, el modelo reconoce hora pico. El tráfico pasa a congestionado sin necesidad de lluvia."

Mostrar el detalle de `MOV-02` haciendo clic en el panel.

![Hora pico](capturas/hora-pico.png)

## 5. Botón de 24 horas

**Acción:** pulsar el botón de reproducir, junto al control de la hora. Avanza una hora cada 1,5 segundos (unos 36 segundos el día completo). Se pulsa de nuevo para pausar.

**Qué decir:** "Así se ve cómo evoluciona el barrio durante un día."

Este botón recorre las horas manteniendo el clima elegido. No es el pronóstico: ese se consulta en `GET /api/v1/forecast` y la interfaz no lo usa todavía.

![Reproducción de 24 horas](capturas/boton-24h.png)

## 6. Cómo funciona el Machine Learning

- **Datos:** sintéticos, generados por código. Las diferencias entre zonas son supuestos del equipo.
- **Entradas:** hora, si es de noche, si es hora pico, fin de semana y clima. Para residuos y movilidad también la zona.
- **Iluminación:** una regresión lineal general.
- **Residuos y movilidad:** se compararon regresión lineal y Random Forest. Se eligió la regresión lineal por tener menor error.

| Predicción | Error medio (MAE) |
|---|---|
| Iluminación | 0,033 (escala 0 a 1) |
| Residuos | 1,95 puntos porcentuales |
| Movilidad | 0,026 (escala 0 a 1) |

**Qué decir:** "El error es la diferencia promedio entre lo que predice el modelo y el dato de prueba. Como los datos son sintéticos, no demuestra la precisión en un barrio real."

**Limitaciones, por si preguntan:**
- El error de iluminación se midió con el último 20 % de los datos sin mezclar, que corresponde a las horas finales del día.
- El pie del panel muestra los errores de los modelos generales, no los de zona de la tabla anterior.

## 7. Conexión entre las partes

```
Escena 3D (React + Three.js)
        |  POST /api/v1/simulate (hora, clima, fin de semana)
        v
API (FastAPI)  ---- clima "Real" ----> Open-Meteo
        |
        v
Modelos de ML  --> respuesta JSON --> la escena se actualiza
```

Para demostrarlo, mostrar en la terminal de la API las líneas `POST /api/v1/simulate ... 200 OK` al cambiar la hora.

## 8. Cierre

"Smart Hoods conecta una visualización 3D, una API y modelos de ML. Los siguientes pasos naturales serían usar datos reales y mostrar el pronóstico en la interfaz."
