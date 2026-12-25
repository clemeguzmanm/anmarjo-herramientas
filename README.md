# anmarjo-herramientas

Herramientas de Anmarjo Publicidad para trabajar con Mercado Público.

## Hoja de ruta

1. **Monitor de Mercado Público**: revisa a diario las licitaciones de Ñuble y avisa las que calzan con la cartera de clientes. *(primera versión lista)*
2. **Generador de cotizaciones**: arma la cotización y los anexos en PDF a partir de una compra detectada.
3. **Panel móvil**: oportunidades, postulaciones, plazos y resultados, manejable desde el teléfono.
4. **Catálogo web de Anmarjo**.

## Monitor de Mercado Público

Corre todos los días a las 07:17 (hora de Chile) en GitHub Actions y:

1. Descarga las licitaciones activas de la API de Mercado Público.
2. Se queda con las que tienen un rubro de la cartera y son de la Región del Ñuble.
3. Asigna el cliente según el rubro y el tipo de licitación (L1, LE, LP, LQ, LR).
4. Marca las **nuevas** y las que **cierran en 48 horas**.
5. Publica el resumen como un *issue* del repositorio (llega como notificación a la app de GitHub y por correo) y guarda el reporte en `reportes/` (Markdown y CSV para Excel).

Las compras ágiles no vienen en la API pública: se siguen revisando en el buscador.

**Reglas:** rubros, palabras clave y clientes están en `monitor/config.py`.

**Ticket de la API:** se guarda como secreto del repositorio llamado `MP_TICKET` (Settings → Secrets and variables → Actions). Nunca va en el código.

**Correrlo a mano:** pestaña *Actions* → *Monitor Mercado Público* → *Run workflow*.

## Simulador de blackjack

En `blackjack/`, independiente de las demás herramientas. Es una página sin dependencias: se abre `blackjack/index.html` en el navegador. Usa dinero ficticio.

- `motor.js`: reglas, zapato, estrategia básica calculada y simulación.
- `app.js`, `estilo.css`: mesa, tabla de estrategia, simulador, sesión y reglas.
- `musica.js`: música de ambiente generada en el navegador, sin grabaciones.
- Pruebas: `node --test blackjack/motor.test.js`
