# Versiones

La **app**, la **web** y la **Academia** llevan cada una su propio número, con el formato `X.Y.Z`:

| Número | Cuándo sube |
|---|---|
| **X** | Cambio grande: rediseño o etapa nueva |
| **Y** | Función nueva |
| **Z** | Arreglo pequeño |

## Dónde se cambia

- **App:** `window.SLS_APP_VERSION` en `public/js/app-version.js`, `"app"` en `public/version.json` y el `?v=` de `app-version.js` en `public/app.html`.
- **Academia:** `"academy"` en `public/version.json` y el texto `Academia vX.Y.Z` / `Academy vX.Y.Z` (`data-academy-version`) en el pie del hub, los índices de módulo y cada lección.
- **Web:** `"web"` en `public/version.json` y el texto `Web vX.Y.Z` del pie de página en todas las páginas (`data-web-version`).

Si la versión de `version.json` es más nueva que la cargada, la app muestra el aviso «Hay una versión nueva — Actualizar».

## Historial

### App
- **3.1.0** — Botones uniformes: 5 tipos (principal cian, destacado cian suave, contorno, peligro rojo, premium ámbar) con la misma letra, esquinas y alto en toda la app.
- **3.0.2** — Botón «Comparar con otra oferta» con el estilo de los demás botones, en cian suave.
- **3.0.1** — El hospedaje sale de la calculadora (solo en Finanzas); se quita el botón de Lex del panel (queda el ícono flotante).
- **3.0.0** — Activado para todos: método por día (con fijos del mes), meta diaria y $/hora, comparar ofertas, extras de la carga, Zonas nuevas, reportes por día y por semana, cobro por compañía, campanita, Mi garaje y Configuración en pestañas. `?fijosDia=0` vuelve al modo anterior en ese dispositivo.
- **2.4.0** — Configuración en pestañas (prueba): Vehículo, Costos, Metas y Mi plan, con un solo botón Guardar.
- **2.3.0** — Preparación para activar (prueba): sin costos fijos del mes el margen % sigue visible y decide, con aviso para llenar los fijos; se quitan las etiquetas "(prueba)".
- **2.2.0** — Mi garaje (prueba): recordatorios por millas (según tus cargas) y por fecha, con avisos en la campanita.
- **2.1.0** — Campanita de avisos (prueba): pago vencido, cómo vas en el mes, sin cargas, bajó tu RPM.
- **2.0.0** — Inicio de la numeración (app con el rediseño azul).

### Web
- **1.0.0** — Inicio de la numeración.

### Academia
- **1.2.0** — Módulo 2 con el método por día: veredicto (equilibrio, objetivo = equilibrio + meta × días, contraoferta), millas vacías (≈ $0.77 por milla extra en el ejemplo), caso de Carlos recalculado y Lex (meta por día, «¿Espero o me muevo?», ícono de Lex). Capturas del panel con números viejos pasan a tablas hasta tomar capturas nuevas (ES y EN).
- **1.1.0** — Módulo 1 y «Empieza aquí» con el método de la app: costos fijos por día, hotel y comida fuera del costo de la carga, objetivo = break-even + meta por día × días, ganancia por hora. Calculadoras y quizzes actualizados (ES y EN).
- **1.0.0** — Inicio de la numeración. Se quita la capa oscura que oscurecía el menú (y el botón «Ir a la app») en la página principal de la Academia.
