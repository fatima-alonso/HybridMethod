# Guía de lanzamiento — THE HYBRID METHOD (Fase 8)

Pasos para poner el sitio en línea que **no están en el código**: se hacen en los paneles de Vercel, Neon, Stripe,
Resend y GoDaddy. Referencias: PLAN (Fase 8), SDD §9 y §11, DECISIONS A36 y A37.

Orden recomendado: **1 → 2 → 3 → 4 en staging**, probar (5, 6 y 7), y luego repetir 3 y 4 en producción (8).
Marca cada casilla al terminar. Ningún valor secreto se escribe en este archivo, en el repositorio ni en mensajes.

---

## 1. Neon (base de datos)

- [ ] Dos bases separadas: **staging** y **producción** (dos proyectos o dos ramas de Neon). Nunca compartirlas.
- [ ] De cada una, copiar dos cadenas de conexión:
  - `DATABASE_URL`: la del **pooler** (host con `-pooler`), cambiando `sslmode=require` por `sslmode=verify-full`.
  - `DIRECT_DATABASE_URL`: la **directa** (host sin `-pooler`), también con `sslmode=verify-full`. La usan solo las
    migraciones del deploy (`prisma migrate deploy` no funciona a través del pooler).
- [ ] Acceso: solo las personas necesarias en el proyecto de Neon, con verificación en dos pasos. La contraseña del
      rol de la base solo va en Vercel.

## 2. Vercel (proyecto y entornos)

- [ ] Importar el repositorio de GitHub. Framework: Next.js. **No** cambiar el comando de build: Vercel usa el script
      `vercel-build` de `package.json` (`prisma migrate deploy && next build`), que aplica las migraciones pendientes
      antes de cada build. Si una migración falla, el deploy falla y el sitio anterior sigue en línea.
- [ ] Rama de producción: `main`. **Staging** = un deploy de preview de una rama fija (p. ej. `staging`) con su
      propio dominio (p. ej. `staging.<dominio>`), o un segundo proyecto de Vercel. Cada uno con sus variables.
- [ ] Variables de entorno (Settings → Environment Variables), **por entorno**:

| Variable | Staging (Preview) | Producción |
|---|---|---|
| `DATABASE_URL`, `DIRECT_DATABASE_URL` | base de staging | base de producción |
| `STRIPE_SECRET_KEY` | `sk_test_…` o `rk_test_…` | **`rk_live_…`** (clave restringida, ver 4) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_test_…` | `pk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` del endpoint de staging | `whsec_…` del endpoint live |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | los de Resend (ver 3) | los de Resend |
| `FERRO_NOTIFICATION_EMAIL`, `FERRO_WHATSAPP_NUMBER` | los de Ferro (o de prueba) | los de Ferro |
| `STAGING_EMAIL_TO` | el correo de quien prueba: ahí llegan **todos** los correos; sin ella no sale ninguno | no se define (se ignora) |
| `APP_URL` | `https://staging.<dominio>` | `https://<dominio>` |
| `FERRO_APPROVAL_PIN_HASH` | `npm run hash-pin` (sin escapar los `$`) | el mismo PIN o uno distinto |
| `OTP_SESSION_SECRET` | `openssl rand -base64 48` | **otro** valor distinto |
| `CRON_SECRET` | `openssl rand -base64 32` | **otro** valor distinto |
| `CSP_MODE` | `enforce` (ver 6) | vacío hasta el paso 8 |
| `PANEL_LOGIN_EMAIL` (Fase 9) | el correo de Ferro (o de prueba) | el correo de Ferro; sin ella nadie entra al panel ni se pueden confirmar transferencias |
| `PLAN_NOTICE_BUSINESS_DAYS` (Fase 14) | opcional; 3 si no se define | igual |

- [ ] Las claves **live** de Stripe solo en el entorno *Production*, nunca en *Preview* ni *Development*.
- [ ] Marcar como *Sensitive* las variables secretas (todas menos `APP_URL`, `CSP_MODE`, `FERRO_WHATSAPP_NUMBER`,
      `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` y los días).
- [ ] Cron: `vercel.json` ya define `GET /api/cron/daily` a las 14:05 UTC (08:05 en Ciudad de México). Vercel solo
      corre los cron en **producción** y manda `Authorization: Bearer <CRON_SECRET>` solo. En staging se prueba a mano
      (ver 5).
- [ ] Acceso al equipo de Vercel: solo las personas necesarias, con verificación en dos pasos.

## 3. Dominio (GoDaddy) y correo (Resend)

- [ ] En Vercel → Domains, agregar `<dominio>` y `www.<dominio>` (redirige a `<dominio>`), y el de staging.
- [ ] En GoDaddy → DNS, crear los registros que pide Vercel (A `@` y CNAME `www`, o los que muestre). Esperar a que
      Vercel marque el dominio como válido y emita el certificado HTTPS.
- [ ] En Resend → Domains, agregar el dominio (o un subdominio como `mail.<dominio>`) y copiar en GoDaddy sus
      registros (SPF, DKIM y, si lo pide, MX de retorno). Esperar a que aparezca como *Verified*.
- [ ] `RESEND_FROM_EMAIL` con ese dominio, p. ej. `THE HYBRID METHOD <hola@<dominio>>`.
- [ ] Recomendado: registro DMARC en GoDaddy (`_dmarc`, `v=DMARC1; p=none; rua=mailto:<correo de Ferro>`) para que
      los correos no caigan en spam.
- [ ] El HSTS del sitio no usa `includeSubDomains` (DECISIONS A36): no hace falta HTTPS en otros subdominios.

## 4. Stripe

En **modo de prueba** para staging y en **modo live** para producción (repetir en el paso 8).

- [ ] Programas en la base: el deploy crea las tablas, pero vacías. Desde tu computadora, con `DATABASE_URL` de la
      base del entorno: `npm run db:seed` (copia HM RUN, HM STRENGTH y HM COMPLETE con sus precios). Sin esto la
      landing no muestra programas. La base de staging ya los tenía de las pruebas en local.
- [ ] Catálogo de Stripe: desde tu computadora, con `DATABASE_URL` de la base del entorno y una clave secreta con
      permisos de escritura en productos y precios: `npm run stripe:sync` (prueba) o `npm run stripe:sync -- --live`
      (live). Guarda los Price IDs en esa base. Esa clave se usa solo ahí, no en Vercel.
- [ ] Webhook (Developers → Webhooks → Add destination): "Your account", payload **Snapshot**, versión de la API de la
      misma familia que el SDK (hoy `….endive`), **solo** los eventos de `STRIPE_WEBHOOK_EVENTS` (`src/lib/stripe.ts`)
      y URL `https://<dominio del entorno>/api/webhooks/stripe`. En staging, como los Preview están protegidos, la URL
      lleva `?x-vercel-protection-bypass=<secreto>` (Vercel → Settings → Deployment Protection → Protection Bypass for
      Automation). Su `whsec_…` va a `STRIPE_WEBHOOK_SECRET` de ese entorno en Vercel.
- [ ] Customer Portal (Settings → Billing → Customer portal) configurado como en el README (sección "Portal y
      cancelación"): cancelar al final del periodo, cambiar de programa entre los precios mensuales, actualizar
      tarjeta, y el enlace de regreso a `APP_URL`.
- [ ] Reintentos de cobro (Settings → Billing → Revenue recovery) como en el README (sección "Suscripción mensual"):
      cancelar la suscripción y marcar la factura como **uncollectible**; disputas: cancelar de inmediato (A41).
- [ ] Correos de Stripe (Billing → Customer emails): renovación próxima y tarjeta por vencer encendidos; pago fallido
      apagado (A41).
- [ ] Métodos de pago: tarjeta, Apple Pay y Google Pay; **OXXO y transferencias de Stripe desactivados**. Recibos de
      Stripe por correo **activados**, en español (DECISIONS A26).
- [ ] Public details: sitio, correo y teléfono de soporte, descriptor `HYBRID METHOD`, y enlaces a `/privacidad` y
      `/condiciones`. Branding: logo y colores de la marca.
- [ ] Clave restringida para Vercel (`rk_…`, Developers → API keys → Create restricted key) con solo:
      Checkout Sessions (escritura), Customers (escritura), Prices (lectura), Subscriptions (escritura),
      Customer Portal (escritura) y Promotion Codes (lectura). Todo lo demás en *None*.
- [ ] Radar **Lite** (incluido) por ahora, o Standard si la marca lo decide (A41); 3D Secure por defecto.
- [ ] Cuentas del Dashboard: verificación en dos pasos en todas, solo las personas necesarias, con el rol mínimo.

## 5. Revisión de seguridad en staging (complementa la Fase 7C)

- [ ] `https://staging.<dominio>` responde con HTTPS y `http://` redirige a `https://`.
- [ ] Encabezados (`curl -sI https://staging.<dominio>`): `Strict-Transport-Security`, `X-Frame-Options: DENY`,
      `X-Content-Type-Options: nosniff`, `Content-Security-Policy` (con `CSP_MODE=enforce`) y sin `X-Powered-By`.
- [ ] El cron exige su secreto: sin encabezado responde `401`; con `Authorization: Bearer <CRON_SECRET>` responde
      `200` (probar desde tu terminal, sin pegar el secreto en ningún chat).
- [ ] `POST /api/webhooks/stripe` sin firma responde `400`.
- [ ] Abrir `/panel/transferencias` **no** cambia nada hasta enviar el PIN, y sin sesión manda a Entrar.
- [ ] En Vercel, las claves live no aparecen en *Preview*; en Neon, la base de producción no es accesible con las
      credenciales de staging.
- [ ] `https://staging.<dominio>/robots.txt` y `/sitemap.xml` usan el dominio de staging (vienen de `APP_URL`).
      Recomendado: proteger staging con *Deployment Protection* de Vercel para que no se indexe.

## 6. CSP obligatoria (DECISIONS A36, A37)

- [ ] Con `CSP_MODE=enforce` en staging (redeploy después de cambiarla: se aplica en el build), recorrer con la
      consola del navegador abierta: pago único con tarjeta, suscripción con tarjeta (con y sin cupón), transferencia,
      y el Customer Portal. **Ninguna** violación de CSP (`Refused to load…`).
- [ ] Si aparece alguna, anotar el dominio bloqueado y agregarlo a `STRIPE` en `src/lib/security-headers.ts` en un PR.

## 7. Prueba de punta a punta en staging

Todos los correos de staging llegan a `STAGING_EMAIL_TO`, con `[Prueba → destinatario original]` en el asunto (DECISIONS A52):
los clientes de prueba pueden llevar cualquier dirección. Al definir o cambiar la variable hace falta un redeploy.

Con tarjetas de prueba de Stripe (`4242 4242 4242 4242`, y `4000 0025 0000 3155` para 3D Secure):

- [ ] **Pago único**: formulario → código por correo → tarjeta → correo de confirmación al cliente y aviso a Ferro.
- [ ] **Suscripción**: igual, con un cupón; luego "Administrar mi suscripción" → portal → cancelar.
- [ ] **Transferencia**: formulario → referencia → el correo de Ferro abre Transferencias en el panel → "Confirmar
      pago" → PIN → correo de bienvenida.
- [ ] **Entrega del plan**: el botón del correo de compra de Ferro abre la ficha del cliente en el panel (sin sesión, pide
      entrar y luego abre esa ficha) y ahí se registra la entrega con su duración.
- [ ] **Panel (Fase 9)**: con `PANEL_LOGIN_EMAIL` en Vercel, entrar a `/panel` con el código del correo y el PIN;
      ver Pendientes de plan, Activos, Inactivos y Todos; registrar una entrega desde la ficha; cerrar sesión y
      cerrar todas las sesiones. En celular y en escritorio.
- [ ] **Bloques de plan (Fase 10)**: en la ficha, registrar una entrega con duración, registrar otra adelantada (empieza
      al terminar la anterior), "Corregir entrega" y "Quitar este registro". Las entregas que ya existían salen en
      Pendientes de plan con "Falta la duración del plan": completarlas con "Corregir entrega".
- [ ] **Publicar la Fase 10** en un momento tranquilo: la migración corre antes del build y quita columnas que usa la
      versión anterior, así que durante esos minutos una confirmación de pago puede fallar (Stripe la reintenta sola; una
      transferencia se vuelve a confirmar). Si el build falla, no se puede volver a la versión anterior sin restaurar las
      columnas: se corrige y se publica de nuevo.
- [ ] **Envío del plan (Fase 11)**: en la ficha de un cliente de prueba con un correo tuyo, registrar una entrega con un PDF
      real y un mensaje; revisar el correo (fechas, mensaje, adjunto que abre bien, botón de WhatsApp) y la fecha y el
      archivo en la ficha; "Reenviar plan"; un PIN incorrecto (no se envía nada). En celular y en escritorio. Incluir un
      PDF de casi 4 MB.
- [ ] **Publicar la Fase 11**: su migración solo agrega una tabla; la versión anterior sigue funcionando mientras se publica.
- [ ] **Pruebas iniciales (Fase 12)**: en la ficha de un cliente de prueba, "Pedir pruebas iniciales" y abrir el enlace en el
      celular; guardar avance, cerrar y volver; enviar; revisar el correo de Ferro y la ficha; corregir un dato (llega el
      aviso con el valor anterior); registrar una entrega y comprobar que ya no se puede corregir; cancelar un enlace y comprobar que ya no abre. Una vez por programa.
- [ ] **Publicar la Fase 12**: su migración solo agrega tablas. **No mandar enlaces a clientes reales hasta publicar la
      Fase 13**: faltan el aviso de privacidad y el borrado de los resultados a los 12 meses (DECISIONS A47).
- [ ] **Guías de pruebas (Fase 13)**: los tres PDF de Ferro están en `assets/guias/` con su nombre exacto (`hm-run.pdf`,
      `hm-strength.pdf`, `hm-complete.pdf`) y cada correo adjunta la del programa correcto.
- [ ] **Pedir las pruebas (Fase 13)**: contratar con un cliente nuevo; la bienvenida trae los pasos, la guía y el botón, y el
      cliente sale en "Esperando pruebas". Reenviar el enlace desde la ficha; enviar las pruebas y comprobar que pasa a
      "Pendientes de plan". A otro cliente, cancelarle el enlace: también pasa a "Pendientes de plan". El recordatorio llega
      a los 2 días con el cron; en staging el cron se llama a mano (paso 5).
- [ ] **Publicar la Fase 13**: su migración solo agrega columnas. A los clientes que ya habían pagado no se les piden pruebas
      solas: siguen igual y Ferro se las pide desde la ficha si las quiere.
- [ ] **Transferencias (Fase 14)**: con dos transferencias de prueba, confirmar una con el PIN (pasa a Confirmadas y llegan los
      correos); en la otra, un PIN incorrecto no confirma nada. Si hay una vencida, confirmarla desde Vencidas. En celular y
      en escritorio.
- [ ] **Resumen diario (Fase 14)**: con algo pendiente, llamar al cron a mano (paso 5) en un día hábil: llega un correo con los
      mismos números que el panel; al llamarlo otra vez no llega otro. En fin de semana o festivo no sale.
- [ ] **Publicar la Fase 14** cuando hayan pasado **7 días o más** desde que se publicó el botón de entrega que abre el panel
      (DECISIONS A46): borra la tabla de los botones anteriores, que dejan de abrir. Comprobar antes que `PANEL_LOGIN_EMAIL`
      está en producción y que Ferro puede entrar al panel. Publicarla en un momento tranquilo: la migración corre antes del
      build y, si el build falla, se corrige y se publica de nuevo. `TRANSFER_LINK_TTL_DAYS` se puede quitar de Vercel. Los
      enlaces de transferencia ya enviados siguen funcionando hasta que vencen.
- [ ] **Editar clientes (Fase 15)**: en la ficha, cambiar el nombre y el WhatsApp (también cambian en Stripe). Después, "Cambiar correo" de un cliente que
      haya pagado con tarjeta: llega el código al correo nuevo, un PIN incorrecto no cambia nada, y con el código y el PIN
      cambia en la ficha y en el cliente de Stripe. "Administrar mi suscripción" abre con el correo nuevo y ya no con el
      anterior. En celular y en escritorio.
- [ ] **Publicar la Fase 15**: su migración solo agrega un valor; la versión anterior sigue funcionando mientras se publica.
- [ ] **Recordatorios de renovación (Fase 16)**: con un cliente de pago único y otro de transferencia, con cualquier
      correo (todos los avisos llegan a `STAGING_EMAIL_TO`). En la consola SQL de Neon **de staging**, mover el fin de su mes para que
      toque cada correo: 3 días después de hoy para el primero, 3 días antes para el segundo y 7 días antes para el tercero:

      ```sql
      -- Primer correo. Para el segundo: now() - interval '3 days'. Para el tercero: now() - interval '7 days'.
      WITH mes AS (
        UPDATE service_periods p SET "startDate" = f.fin - interval '1 month', "endDate" = f.fin
        FROM (SELECT (now() AT TIME ZONE 'UTC') + interval '3 days' AS fin) f, contracts c, customers u
        WHERE c.id = p."contractId" AND u.id = c."customerId" AND u.email = 'cliente@ejemplo.com'
        RETURNING p."contractId", p."startDate", p."endDate"
      )
      UPDATE contracts c SET "serviceStartDate" = mes."startDate", "serviceEndDate" = mes."endDate"
      FROM mes WHERE c.id = mes."contractId";
      ```

      Llamar al cron a mano (paso 5) después de cada cambio: llega un solo correo, y al llamarlo otra vez no llega otro. "Renovar
      mi mes" abre el formulario con su programa; "Escribirle a Ferro", WhatsApp. La ficha dice cuáles se enviaron y cuál sigue.
      Pedir una transferencia y dejarla sin confirmar: no llega el siguiente. "Dejar de recibir estos recordatorios": abrir el
      enlace no cambia nada; con el botón, la ficha dice "El cliente pidió no recibirlos" y ya no llega ninguno. Usar un cliente
      con un solo mes pagado: la consulta mueve todos sus meses.
- [ ] **Comprobar los inactivos (Fase 16)**: la migración pudo aplicarse en staging desde un preview, antes de que existiera tu
      cliente de prueba. Para repetir lo que hará en producción: con otro cliente, mover el fin de su mes a 3 días antes de hoy
      (consulta de arriba), ejecutar en staging
      `UPDATE service_periods SET "remindRenewal" = false WHERE "endDate" <= (now() AT TIME ZONE 'UTC');` y llamar al cron. No le
      llega nada y su ficha dice que no se le envían. Hacerlo al final: marca a todos los clientes con el mes terminado.
- [ ] **Publicar la Fase 16**: su migración agrega una tabla y dos columnas; la versión anterior sigue funcionando mientras se
      publica. El primer envío es a las 8:05 del día siguiente, a los clientes que seguían activos al publicar.
- [ ] **Cupo y lista de espera (Fase 17)**: en el panel, Lista de espera, anotar cuántos clientes hay y poner ese número en
      "Cambiar cupo" (con el PIN). Todos los avisos llegan a `STAGING_EMAIL_TO`.
      1. Inscribirse con un correo nuevo: al continuar dice "Por ahora no hay lugares" y no se cobra. "Unirme a la lista": aparece
         en el panel como "Siguiente en la lista". Repetir con otro correo.
      2. Subir el cupo en 1: llega "Ya hay un lugar para ti" de la primera persona. "Continuar con mi pago" pide solo el código
         y lleva a elegir cómo pagar.
      3. Con la segunda, "Admitir": advierte que el cupo está lleno. En su correo, "Ya no me interesa": abrirlo no cambia nada;
         con el botón, sale de la lista.
      4. Turno vencido: unir a dos personas más, admitir a la primera, subir el cupo en 1 y ejecutar en la consola SQL de Neon
         **de staging** la consulta de abajo; llamar al cron a mano (paso 5): la respuesta dice `"placesOffered":1` y llega el
         correo de la siguiente persona.

         ```sql
         UPDATE waitlist_entries
         SET "offeredAt" = now() AT TIME ZONE 'UTC' - interval '49 hours',
             "offerExpiresAt" = now() AT TIME ZONE 'UTC' - interval '1 hour'
         WHERE status = 'offered';
         ```
      5. "Invitar amigo" con un correo nuevo: llega la invitación. Al inscribirse con ese correo pasa directo al pago; con el
         cupón de 100 % paga $0 y ocupa un lugar de amigos.
      6. Al terminar, regresar el cupo a 10 y 5.
- [ ] **Publicar la Fase 17**: su migración agrega tres tablas y dos columnas; la versión anterior sigue funcionando mientras se
      publica. Desde ese momento el cupo de 10 y 5 está activo: revisarlo en el panel. El cupón de amigos debe existir en
      Stripe live.
- [ ] Página 404 (`/no-existe`), privacidad y condiciones se ven bien en el celular.
- [ ] Vista previa del enlace en WhatsApp (pegar `https://staging.<dominio>` en un chat): sale la imagen y el título.

## 8. Producción

- [ ] Opcional, mejor antes de producción: pasar las cuentas de Vercel, Neon y Resend (hoy personales) a cuentas del
      negocio, con quien mantiene el sistema como miembro. Vercel: transferir el proyecto a un Team (para producción
      comercial hace falta el plan Pro). Neon: transferir los proyectos a la organización del negocio. Resend: invitar
      al correo del negocio y darle el rol de dueño. Stripe siempre a nombre del negocio de Ferro.
- [x] Datos del responsable y de contacto en privacidad y condiciones (DECISIONS A40).
- [x] Sin la marca de borrador (decisión de la marca, DECISIONS A40).
- [ ] Recomendado: revisión legal de privacidad y condiciones.
- [ ] Repetir los pasos 3 y 4 en modo live, con las variables de *Production* del paso 2.
- [ ] `CSP_MODE=enforce` en producción una vez cumplido el paso 6, y redeploy.
- [ ] Un pago real pequeño de punta a punta (p. ej. con un cupón del 100 % de un solo uso, o un pago real que luego se
      reembolsa a mano desde Stripe).
- [ ] Al día siguiente: revisar en Vercel → Cron Jobs que `/api/cron/daily` corrió con `200`.
- [ ] Enviar el sitemap en Google Search Console (`https://<dominio>/sitemap.xml`).
