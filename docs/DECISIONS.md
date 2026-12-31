# Decisiones — THE HYBRID METHOD

Registro de decisiones y temas pendientes. Las decisiones A1–A8 ya están integradas en
**SRS v1.4** y **SDD v1.3**; A9 en **SDD v1.4**; A11 y A12 en **SRS v1.5** y **SDD v1.5**; A14 en **SDD v1.6**; A15 (que reemplaza a A11) en **SRS v1.6** y **SDD v1.6**; A16 en **SDD v1.7**; A17–A22 en **SRS v1.7** y **SDD v1.8**; A23 en **SDD v1.9**; A25 en **SDD v1.10**; A26 en **SDD v1.11**; A27 en **SDD v1.12**; A28 en **SRS v1.8** y **SDD v1.13**; A29 en **SDD v1.14**; A30 en **SDD v1.15**; A31 en **SDD v1.16**; A32 en **SRS v1.9** y **SDD v1.17**; A33 en **SRS v1.10** y **SDD v1.18**; A34 en **SRS v1.11** y **SDD v1.19**; A35 en **SDD v1.19**; A36 en **SDD v1.20**; A37 en **SDD v1.21**; A42 en **SRS v1.12** y **SDD v1.22**; A43 en **SRS v1.13** y **SDD v1.23**; A44 en **SRS v1.14** y **SDD v1.24**; A45 en **SRS v1.15** y **SDD v1.25**; A46 en **SRS v1.16** y **SDD v1.26**; A47 en **SRS v1.17** y **SDD v1.27**; A48 en **SRS v1.18** y **SDD v1.28**; A49 en **SRS v1.19** y **SDD v1.29**; A50 en **SRS v1.20** y **SDD v1.30**; A51 en **SRS v1.21** y **SDD v1.31**; A52 en **SDD v1.32**; A38, A39 y A40 son de contenido; A41 es de configuración de los servicios; este archivo conserva el porqué de cada una. Cuando se tome una
decisión nueva, se anota aquí y se actualizan el SRS/SDD en el mismo cambio.

## A. Decisiones tomadas (2026-11-23)

### A1. Se elimina el campo `country`
`POST /api/customers` no recibe `country`. No existe en el modelo, ni en el formulario, ni en la API.

### A2. Relación Contract → Program: N:1
Un programa tiene muchos contratos (`Contract.programId` es una FK a `Program`). Corrige el 1:1 de SDD §5.2.
Lo mismo aplica a `Subscription.programId`.

### A3. Estados del contrato: se elimina `paid` — ampliada por A20 (estados `expired` y `scheduled`)
El servicio empieza en el momento en que se confirma el pago, así que no hace falta un estado intermedio.
Estados finales de `Contract.status`:

| Estado | Significado |
|---|---|
| `pending_payment` | Creado y esperando el pago (transferencia sin aprobar, o Checkout sin completar). |
| `active` | Pago confirmado. Tiene `serviceStartDate` y `serviceEndDate`. |
| `completed` | Terminó el periodo pagado sin renovación (pago único o transferencia). |
| `payment_failed` | Falló el cobro (suscripción `past_due`/`unpaid`, o pago asíncrono fallido). |
| `cancelled` | Suscripción cancelada; nunca se recorta un periodo ya pagado. |

Transiciones permitidas (solo dentro de `services/`):
`pending_payment → active`, `active → completed`, `active → payment_failed`,
`payment_failed → active` (si se paga el reintento), `active | payment_failed → cancelled`.
"Pagado" se registra en `Payment.status = succeeded`, no en el contrato.
`active → completed` lo calcula el sistema al leer el contrato (`serviceEndDate < now`), o lo hace
un cron diario de Vercel. En suscripciones, el periodo se extiende con cada `invoice.paid`.

### A4. Verificar el correo siempre, antes de crear el contrato
Al enviar el formulario, **siempre** se manda un OTP de 6 dígitos al correo, sea nuevo o ya registrado,
y el contrato se crea solo después de verificarlo.
- Así nadie puede averiguar si un correo ya está registrado (la respuesta es igual en ambos casos)
  y se confirma que el correo es real antes de mandarle confirmaciones (RF-15, SDD §7.1).
- Si el correo ya existe, después de verificarlo la contratación se asocia a ese Customer
  (se actualizan el nombre y el WhatsApp si cambiaron). Si no existe, se crea.
- OTP: se guarda el hash, expira en 10 minutos, permite 5 intentos, es de un solo uso,
  tiene un botón para reenviar con espera de 60 s y rate limit por correo e IP.
- Flujo: formulario → "te enviamos un código" → código → método de pago → (Stripe | pantalla de transferencia).
- Esto adelanta parte de la Fase 7 a la Fase 3.

### A5. Se elimina `reject`
"No, regresar" no envía nada al servidor: solo cierra o regresa, y el contrato sigue en `pending_payment`.
`POST /api/transfers/confirm` acepta solo `{ token, pin }` y significa aprobar.
El contrato queda en `pending_payment` mientras Ferro no lo apruebe con el enlace que recibe por correo.

### A6. Una sola fuente de verdad por flujo en los webhooks
- Pago único: `checkout.session.completed` (si `payment_status = paid`) y
  `checkout.session.async_payment_succeeded` / `async_payment_failed`.
- Suscripción: `invoice.paid` es la **única** fuente que crea Payments (el primer pago y las renovaciones);
  `invoice.payment_failed` registra los fallos; `customer.subscription.created/updated/deleted`
  solo sincroniza el estado de Subscription.
- No se escucha `payment_intent.succeeded` ni `payment_intent.payment_failed`.

### A7. Confirmación de transferencia: enlace + PIN de Ferro
Para aprobar hacen falta dos cosas: el **enlace** que llega al correo de Ferro (lo que tiene) y un **PIN**
que solo él conoce (lo que sabe). Si el enlace se reenvía, se filtra o un escáner lo abre,
no basta para aprobar.
- El PIN (6 dígitos o más) se guarda solo como hash en la variable `FERRO_APPROVAL_PIN_HASH`
  (bcrypt/argon2). Hay un script `npm run hash-pin` para generarlo.
- GET del enlace: solo lectura (datos del contrato, campo de PIN, botones).
- POST: valida el token (hash, vigencia, sin usar), el PIN y que el contrato siga en `pending_payment`.
  Todo en una sola transacción: marca el token como usado, crea el Payment, activa el contrato
  y escribe la auditoría.
- Con 5 PIN incorrectos sobre el mismo token, el token se invalida y hay que regenerar el enlace.
- `approvedBy = "ferro"`. En AuditLog se guardan la IP, el user-agent y la fecha y hora.
- Encabezados `Referrer-Policy: no-referrer` y `noindex` en la página del enlace.
- Vigencia del enlace: 7 días, configurable. Si expira, el contrato no cambia y se puede regenerar.

### A8. Mismo precio para el pago único y la suscripción — reemplazada por A18
`Program.monthlyPrice` es el único precio. En Stripe, cada programa tiene **dos** Prices con el mismo importe:
uno `one_time` y uno `recurring` mensual. El modelo Program cambia `stripePriceId` por
`stripePriceIdOneTime` y `stripePriceIdRecurring`. Al iniciar, el backend verifica que el importe
de cada Price en Stripe coincida con `monthlyPrice` y registra un error si no coincide.

### A9. Validación de variables de entorno por entorno (Fase 0, 2026-11-23)
SDD §9.1 pide validar "las variables obligatorias" sin decir cuáles lo son en cada entorno, y CLAUDE.md exige
que sin claves reales los servicios funcionen en modo desarrollo. Se implementa así (`src/lib/config.ts`):
- **Producción** (`NODE_ENV=production`, incluye los previews de Vercel): todas las variables de SDD §9.1 son
  obligatorias, salvo `TRANSFER_LINK_TTL_DAYS` (7 por defecto, rango 1–30). Si falta alguna, el servidor
  no arranca (`src/instrumentation.ts`).
- **Desarrollo y pruebas**: todas son opcionales; `APP_URL` vale `http://localhost:3000` por defecto.
  Cada servicio decide su modo de desarrollo cuando falta su clave.
- En cualquier entorno, una variable definida se valida siempre (prefijos `sk_`/`whsec_`/`pk_`/`re_`,
  URL de PostgreSQL, correo, WhatsApp solo dígitos en formato `wa.me`, hash bcrypt/argon2,
  `OTP_SESSION_SECRET` de 32+ caracteres). Las cadenas vacías cuentan como no definidas.
- La validación es perezosa para que `next build` (y la CI) no necesiten secretos.
- Los errores solo nombran la variable y el motivo; nunca incluyen su valor.

### A10. Tipografía de marca (Fase 0, 2026-11-23)
SRS §4 pide "sans-serif con encabezados fuertes y condensados" sin nombrar fuentes. Se usan
**Barlow Condensed** (600–800) para encabezados y **Inter** para el cuerpo, vía `next/font/google`.
Es reversible: si la marca tiene fuentes propias, se reemplazan en `src/app/layout.tsx` y `public/fonts/`.

### A11. Formato permitido del WhatsApp del cliente (Fase 1, 2026-11-23) — reemplazada por A15
RF-05 pide validar que el número tenga "un formato permitido" sin definirlo. Se acepta un "+" opcional y
de 10 a 15 dígitos (10 = número nacional de México; con lada internacional hasta 15, como E.164). Se
permiten espacios, guiones, puntos y paréntesis como separadores; el valor se normaliza a `+` y dígitos
(`src/lib/validations.ts`, esquema compartido entre cliente y servidor). Si Ferro quiere restringirlo
(p. ej. solo México), se cambia en ese esquema.

### A12. Contenido de la landing y WhatsApp en la página prerenderizada (Fase 1, 2026-11-23)
- El catálogo de programas (`src/content/programs.ts`) es la única fuente de nombres, descripciones y
  precios en el código, con precios como decimales en texto. En la Fase 2 alimenta el seed y la landing
  pasa a leer de la BD. Los textos de la landing viven en `src/content/landing.ts`; lo que es relleno
  está marcado como PLACEHOLDER y las imágenes como "Imagen pendiente".
- La landing es estática (se prerenderiza en `next build`). Para no exigir los secretos de producción en
  el build (A9), lee solo `FERRO_WHATSAPP_NUMBER` con `getWhatsAppNumber()`. Si falta, se ocultan el botón
  flotante y el enlace de contacto. Cambiar el número requiere volver a desplegar.
- El CTA de cada programa enlaza a `/?programa=<slug>#athlete-application` (RF-03).
- `/privacidad` y `/condiciones` existen como páginas provisionales para que funcionen los enlaces del
  formulario y del footer; su texto definitivo llega en la Fase 8 (B12).

### A13. Titular y subtítulo del hero en inglés (Fase 1, 2026-11-23)
Por decisión de la marca, el titular ("Run. Lift. Hybrid.") y el subtítulo del hero van en inglés.
Es una excepción acotada a la regla de textos en español (CLAUDE.md); el resto de la interfaz sigue en
español salvo los nombres de sección del SRS §4.2. Están en `HERO` de `src/content/landing.ts`.

### A14. Base de datos y servicios (Fase 2, 2026-11-23)
Puntos que el SDD no definía y que se resolvieron así al implementar la Fase 2. Todos son reversibles.

**Programas: BD y catálogo.**
- La BD es la fuente de los datos comerciales de cada programa: nombre, descripción, `monthlyPrice`,
  moneda, `active`, orden y Price IDs de Stripe. La landing, el formulario y (desde la Fase 3) el servidor
  los leen de ahí.
- `src/content/programs.ts` sigue siendo la única fuente en el **código**: alimenta el seed
  (`npm run db:seed`, idempotente) y aporta los textos editoriales de la landing (`summary`,
  `highlights`, `featured`), que no están en el modelo del SDD. Sin panel admin (fuera de alcance), para
  cambiar un precio se edita el catálogo y se vuelve a ejecutar el seed. El seed nunca toca los Price IDs.
- Se agregan a Program `displayOrder` (orden en la landing) y `updatedAt`.
- Si no hay `DATABASE_URL` (desarrollo sin BD, pruebas, `next build` en la CI), la landing usa el catálogo
  directamente. Si hay BD y falla, la página falla: es preferible a mostrar precios distintos a los que
  se cobran. En producción el servidor no arranca sin `DATABASE_URL` (A9).
- La landing sigue siendo estática con caché de Next.js (`"use cache"` + `cacheLife`): se regenera con la
  BD como máximo cada 5 minutos. El importe que se cobra siempre lo lee el servidor de la BD.
- El build lee la BD, así que el cliente de Prisma valida solo `DATABASE_URL` (`getDatabaseUrl()`), sin
  exigir los demás secretos de producción (igual que `getWhatsAppNumber()` en A12).

**Referencias `HM-AAAA-NNNNNN`.**
- `NNNNNN` sale de la secuencia de PostgreSQL `contract_reference_seq` (`nextval` es atómico; puede
  haber huecos si una creación falla). No se reinicia cada año. Si pasa de 999999 usa más dígitos.
- `AAAA` es el año de creación en la zona horaria del negocio, `America/Mexico_City`.

**Contratos.**
- Cada transición es un compare-and-set (`UPDATE … WHERE status IN (orígenes permitidos)`): con dos
  intentos simultáneos (p. ej. un webhook duplicado) solo uno gana.
- Las fechas del periodo las recibe `activateContract` de quien confirma el pago; la regla para
  transferencia y pago único sigue pendiente (B6, Fase 4).
- `active → completed` solo aplica a pago único y transferencia: se calcula al leer
  (`effectiveContractStatus`) y `completeExpiredContracts()` queda lista para el cron diario
  (que se configura en el despliegue, Fase 8).

**Integridad en la BD (además de UNIQUE y FK).** CHECK de correo normalizado, importes positivos, moneda
de 3 letras, formato de la referencia, periodo de servicio coherente (un contrato fuera de
`pending_payment` siempre tiene fechas) y `pinAttempts`/`attempts` entre 0 y 5. Las FK son `RESTRICT`
(no se borra un cliente o programa con contratos), salvo `OTPVerification.customerId` (`SET NULL`).

**Clientes.** `upsertVerifiedCustomer` crea el cliente o actualiza nombre y WhatsApp si el correo ya
existe (A4), de forma atómica. El WhatsApp llega ya en E.164 (A15).

**Auditoría.** `recordAudit` rechaza metadatos con claves como `token`, `pin`, `otp`, `code`, `secret` o
`hash` (SDD §9.6).

**Dependencias.** Prisma 7.10.1 (CLI) trae `effect@3.20.0`, con una vulnerabilidad ReDoS
(GHSA-7589-6fvf-x4pw) que `npm audit` marca como alta. Solo afecta a la CLI de Prisma al leer
`prisma.config.ts`, no a la app. Se fuerza `effect@3.22.4` con `overrides` en `package.json` en lugar de
`npm audit fix --force`, que bajaría Prisma a la v6. Quitar el override cuando Prisma traiga una
versión corregida.

**Pruebas.** Las pruebas de integración (`*.db.test.ts`) usan una BD real en `TEST_DATABASE_URL`
(cuyo nombre debe contener "test", porque se borra) y se omiten si no está definida. La CI levanta
PostgreSQL 16 y además comprueba que las migraciones coinciden con `schema.prisma`.

### A15. WhatsApp de cualquier país, guardado en E.164 (Fase 2, 2026-11-23)
Resuelve B13 y reemplaza a A11. Ferro quiere aceptar números de cualquier país, y el SDD §5.3 pide
guardarlos en E.164 (lo que también necesitan los enlaces `wa.me`).
- El formulario tiene un **selector de país** para la lada, con **México (+52)** preseleccionado, y el
  campo del número local. Las opciones muestran la lada primero ("+52 México") y el resto de países en
  orden alfabético en español.
- Se valida con `libphonenumber-js` según las reglas del país elegido y se guarda en E.164
  (`+525512345678`). Si el número escrito empieza con "+", su lada manda sobre el país elegido.
- No se asume `+52` para números de 10 dígitos sin selector: Estados Unidos y Canadá también usan
  10 dígitos (p. ej. `415 555 2671` es válido en ambos países), y Ferro le escribiría a un número
  equivocado.
- El país del selector solo sirve para leer el número: no se guarda ni es el campo `country` que
  eliminó A1.
- El servicio de clientes solo acepta E.164 (`customerDataSchema`) y la BD lo refuerza con un CHECK
  (`customers_whatsapp_e164_check`).
- La validación usa los metadatos "min" de la librería (longitudes y prefijos válidos por país, sin
  distinguir móvil de fijo), para no cargar de más la página. El formato antiguo de móviles de México
  con "1" (`+52 1 55…`) se rechaza: hoy se marca sin ese "1".
- Código en `src/lib/phone.ts` y `src/lib/validations.ts` (`whatsappInputSchema`, compartido entre
  cliente y servidor). Para restringir países, se filtra la lista de `getPhoneCountryOptions()` y se
  valida el país en ese esquema.

### A16. Verificación de correo, rate limit y transferencias (Fase 3, 2026-11-24)
Puntos que el SDD no definía y que se resolvieron así al implementar la Fase 3. Todos son reversibles.

**Endpoints.** Siguiendo el plan, `POST /api/transfers` crea o asocia el cliente y crea el contrato en una
sola llamada (recibe nombre, WhatsApp, programa y la aceptación de privacidad; el correo sale de la sesión).
`POST /api/customers` y `POST /api/contracts` (SDD §7.2, §7.3) no se exponen todavía: la lógica vive en
`customer.service` y `contract.service`, y el pago con Stripe (Fase 5) la reutilizará igual.

**Enlace de aprobación en la Fase 3.** El token de `TransferApproval` se genera al crear la transferencia
(SDD §7.6), porque el correo Transfer Pending de esta fase debe llevar el enlace (RF-09). La pantalla del
enlace, la confirmación con PIN y la regeneración siguen en la Fase 4; hasta entonces el enlace da 404.

**OTP.**
- Hash del código: HMAC-SHA256 de `correo + código` con una clave derivada de `OTP_SESSION_SECRET`
  (un SHA-256 simple de 6 dígitos se invierte en segundos si se filtra la BD).
- Solo vale el código más reciente de cada correo. Cada intento cuenta, también el correcto, y se registra
  con un compare-and-set antes de comparar. Responder igual exista o no el correo incluye el error de un
  correo sin código pedido (`code_expired`).
- Si el correo con el código no se puede enviar, la ruta responde 502 (el cliente puede reintentar a los 60 s).

**Rate limit (PostgreSQL, tabla `rate_limit_buckets`).** En Vercel la memoria no se comparte entre
instancias, así que los contadores viven en la BD (ventana fija, un `INSERT … ON CONFLICT` atómico). La IP o
el correo se guardan como HMAC, nunca en claro. Límites iniciales (`RATE_LIMITS` en `src/lib/rate-limit.ts`):

| Operación | Límite |
|---|---|
| Pedir código, por IP | 20 por hora |
| Pedir código, por correo | 1 cada 60 s y 5 por hora |
| Confirmar código | 30 por IP y 15 por correo cada 15 min (además de 5 intentos por código) |
| Crear transferencia, por IP | 10 por hora |

La IP sale del primer valor de `x-forwarded-for` (lo pone el proxy de Vercel). Al exceder un límite se
responde 429 con `Retry-After`. `purgeRateLimitBuckets()` queda lista para el cron diario (Fase 8).

**Sesión de verificación.** Cookie `hm_verification` (en producción `__Host-hm_verification`), firmada con
HMAC-SHA256, `httpOnly`, `SameSite=Lax`, `Secure` en producción, 30 minutos. No es de un solo uso: dentro de
la sesión, un doble envío del mismo cliente, programa y modalidad devuelve el contrato ya creado (se
serializa con un `pg_advisory_xact_lock` por cliente). Otra contratación distinta en la misma sesión sí se
crea; las reglas de contrataciones sobre un periodo vigente siguen pendientes (B9). Si falta
`OTP_SESSION_SECRET` en desarrollo, se usa un secreto aleatorio por proceso.

**Protección de las rutas.** Las rutas POST exigen `Content-Type: application/json` (un formulario HTML de
otro sitio no puede enviarlo sin CORS) y la cookie es `SameSite=Lax`. Las respuestas llevan
`Cache-Control: no-store`.

**Interfaz.** El flujo vive en la sección Athlete Application (formulario → código → método de pago →
transferencia pendiente), sin páginas nuevas: la pantalla de transferencia pendiente muestra los datos que
devuelve `POST /api/transfers` y no existe una URL pública que muestre un contrato por su referencia (las
referencias son consecutivas). Los pagos con Stripe se muestran deshabilitados hasta las Fases 5 y 6.

**Correo.** Con `RESEND_API_KEY` se envía con Resend (SDK `resend`); sin ella (solo desarrollo y pruebas) se
registra en la consola, incluido el código OTP para poder probar el flujo. En desarrollo, si falta
`RESEND_FROM_EMAIL`, se usa el remitente de prueba de Resend.

### Respuestas de Ferro a las decisiones pendientes (2026-11-24)

Ferro respondió las decisiones B1–B12. A17–A22 las integran en **SRS v1.7** y **SDD v1.8**.

### A17. Proveedor, dominio, correos y WhatsApp (B1, B3, B4, B5, B10)
- **B1:** Neon, como proponía el SDD. Basta el plan gratuito para arrancar.
- **B3, B5 y B10:** Ferro ya tiene el correo de notificaciones, el remitente y el número de WhatsApp. Se cargan
  directamente en las variables de entorno de Vercel (`FERRO_NOTIFICATION_EMAIL`, `RESEND_FROM_EMAIL`,
  `FERRO_WHATSAPP_NUMBER`) y no se suben al repositorio.
- **B4:** el dominio se compra en GoDaddy. En la Fase 8 se apuntan sus DNS a Vercel y se agregan los registros
  de Resend para verificar el remitente.

### A18. Precios finales y 10 % de descuento en suscripción (B2) — reemplaza a A8 y RN-13
- Los precios del SRS §5 son **finales**: lo que paga el cliente, sin cargos adicionales.
- La **suscripción mensual tiene 10 % de descuento** en todos los programas. El pago único y la transferencia
  pagan el precio completo.

| Programa | Pago único / transferencia | Suscripción mensual |
|---|---|---|
| HM RUN | $1,200 | $1,080 |
| HM STRENGTH | $1,500 | $1,350 |
| HM COMPLETE | $1,800 | $1,620 |

- `Program` guarda los dos importes: `monthlyPrice` (pago único y transferencia) y `subscriptionPrice` (ya con
  descuento, redondeado a centavos). Ambos son `Decimal` y salen del catálogo (`src/content/programs.ts`) con el
  seed. El catálogo tiene una prueba que exige `subscriptionPrice = monthlyPrice × 0.90`. Guardar el importe ya
  calculado, en vez de calcularlo al cobrar, evita redondeos distintos entre la BD, la landing y Stripe.
- En Stripe, el Price `one_time` vale `monthlyPrice` y el `recurring` vale `subscriptionPrice`. El servidor
  comprueba cada uno contra su importe antes de crear un Checkout.
- `Contract.amount` copia el importe de la modalidad elegida.
- La landing muestra los dos precios ("$1,200 al mes · $1,080 con suscripción").

### A19. Cobro mes con mes desde la fecha de pago; la entrega del plan es solo referencia (B6, B7)
*Revisada el mismo día.* La primera versión hacía empezar el mes con la entrega del plan y recorría los cobros de
Stripe con `trial_end`. Ferro prefirió algo más simple: el pago marca el mes, y la entrega solo se registra.

**Periodos.** Cada pago confirmado da un mes que **empieza en la fecha de pago** y termina el mismo día del mes
siguiente. Si ese día no existe, termina el último día del mes (31 ene → 28/29 feb). Esto aplica a todos los
métodos:
- **Suscripción:** Stripe cobra mes con mes desde el primer pago (su comportamiento normal). El periodo es el de
  la factura pagada.
- **Pago único y transferencia:** el mes va desde el pago (en la transferencia, desde que Ferro la confirma). El
  siguiente mes se paga cuando se cumple un mes.
- Si el cliente pagó por adelantado con un periodo vigente (A20), el mes nuevo empieza cuando termina el vigente.
- Vuelve la regla original de A3: el servicio se activa al confirmarse el pago.

**Datos.** Una entidad `ServicePeriod` por cada mes pagado guarda la fecha de pago, el inicio, el fin y, como
referencia, la fecha de entrega del plan (`planDeliveredOn`). La fecha de entrega no cambia ningún estado,
periodo ni cobro.

**Correo de compra con botón.** Después de cada pago confirmado (pago único, transferencia, primer pago y cada
renovación de la suscripción), Ferro recibe un correo con todos los datos del cliente y de la compra (nombre,
correo, WhatsApp, programa, modalidad, importe, referencia, fecha de pago y periodo) y un botón **"Registrar
entrega del plan"**.
- El botón abre `/plan/entrega/[token]`, una pantalla de **solo lectura** con los datos del plan, un campo de
  fecha y un botón "Confirmar entrega". La fecha es **hoy por defecto** (`America/Mexico_City`) y Ferro puede
  cambiarla "por cualquier cosa" (p. ej. si registra días después). No puede ser futura ni anterior al día del
  pago. Al presionar el botón (POST), se guarda esa fecha y se muestra **"Fecha de entrega del plan
  confirmada"**.
- La pantalla intermedia es necesaria: los filtros de correo (Outlook, Gmail, antivirus) abren los enlaces
  automáticamente. Si el GET registrara la fecha, quedaría la fecha de llegada del correo y no la de entrega.
- **Sin PIN.** El botón solo guarda un dato de referencia y no mueve dinero ni estados. Un enlace filtrado, en el
  peor caso, registra una fecha equivocada que se corrige a mano.
- Token de 32 bytes guardado solo como hash. Cada botón vence a los 7 días (`TRANSFER_LINK_TTL_DAYS`), y deja de
  servir en cuanto se registra la entrega con cualquiera de los botones de ese mes. Un mes puede tener varios
  botones vigentes a la vez (el del correo de compra y los de los recordatorios), y ninguno invalida a los otros.
  Si se abre después de registrar la entrega, muestra la fecha ya registrada.

**Recordatorios.** Mientras un mes no tenga fecha de entrega, el cron diario le manda a Ferro, **cada día hábil**
(lunes a viernes, sin festivos), **un correo por cliente**: "Está pendiente el plan de [cliente] · [programa] ·
[referencia] · pagado el [fecha]". Empiezan el siguiente día hábil después del pago
(`PLAN_DELIVERY_REMINDER_BUSINESS_DAYS`, 1 por defecto) y se detienen en cuanto se registra la fecha. El
recordatorio **trae su propio botón "Registrar entrega del plan"** (un token nuevo), así Ferro puede registrar
la fecha desde el correo más reciente aunque haya borrado el de compra. Por eso los botones pueden vencer sin
riesgo: mientras falte la fecha, cada día hábil llega uno nuevo.

**Correos al cliente.** Como siempre: confirmación de compra y bienvenida al confirmarse el pago. La bienvenida
avisa que Ferro entregará el plan en 3 a 5 días hábiles.

**Pagos fallidos (B7).** Stripe reintenta con Smart Retries (configuración por defecto). **El servicio se
suspende** mientras haya un pago vencido: el contrato pasa a `payment_failed`. Si un reintento se paga, vuelve a
`active` con el periodo de esa factura. Si se agotan los reintentos, Stripe cancela la suscripción (configurarlo
así en Stripe) y el contrato pasa a `cancelled`.

### A20. Contratos pendientes, vencimiento y pagos por adelantado (B9) — el pago por adelantado lo reemplaza A28
**Un solo pendiente por cliente.** Un cliente tiene como máximo un contrato `pending_payment` (índice único
parcial). Al pedir una contratación con el correo ya verificado:
- Si tiene un pendiente con el **mismo programa y modalidad**, se reutiliza: misma referencia, sin crear otro.
  Si era por transferencia y su enlace ya no sirve, se genera uno nuevo y se avisa a Ferro.
- Si el pendiente es de **otro programa o modalidad**, la página le avisa: "Encontramos un registro pendiente:
  HM RUN · Transferencia · HM-2026-000123. ¿Quieres continuar con él o cambiarlo a HM STRENGTH · Pago único?".
  - *Continuar* retoma el pendiente tal cual.
  - *Cambiar* actualiza **el mismo contrato**: conserva la referencia y cambia el programa, la modalidad y el
    importe, que toma de la BD. Si había un enlace de transferencia, se invalida y se le manda a Ferro uno
    nuevo. Si había un Checkout abierto, se expira en Stripe. Se registra `contract.pending_changed` en
    AuditLog.
- Solo se muestran los datos del pendiente al dueño del correo verificado (RF-15).

**Vencimiento.** Un contrato `pending_payment` vence después de **7 días sin actividad** (configurable con
`PENDING_CONTRACT_TTL_DAYS`) y pasa a `expired`. Cuenta como actividad crearlo, retomarlo, cambiarlo o
regenerar su enlace (`Contract.lastActivityAt`). Se vence al leer (antes de buscar pendientes) y con el cron
diario. Un contrato vencido ya no se reutiliza: si el cliente vuelve, se crea otro.
- **Pago tardío** (confirmado por Ferro el 2026-11-24): si llega un pago real para un contrato ya vencido, se
  respeta y el contrato se activa. Se registra `contract.paid_after_expiry`. Así nunca se pierde un pago real.
  Aplica a los dos caminos:
  - **Transferencia:** el cliente transfiere después de los 7 días. Ferro regenera el enlace de confirmación
    (también funciona con contratos vencidos), confirma con su PIN y el contrato se activa con la misma
    referencia.
  - **Stripe:** el cliente pagó en Checkout, pero el aviso de Stripe llega cuando el contrato ya venció (por
    ejemplo, un pago que Stripe tarda en confirmar). El webhook activa el contrato igual.

**Pago por adelantado con un periodo vigente.** Un cliente con un contrato de pago único o transferencia
vigente o por empezar puede pagar su **siguiente mes** por adelantado, del mismo programa o de otro. Se paga
como cualquier contratación. El mes nuevo empieza cuando termina el vigente (estado `scheduled` hasta entonces),
y Ferro registra su entrega igual que siempre. Se permite **un solo mes por adelantado**: "su siguiente mes", tal como lo dijo Ferro.

**Con una suscripción activa** (incluye `past_due`), el cliente **no** puede
crear otra contratación. La página lo manda al portal de Stripe (A21), donde cambia de plan, y el cambio aplica
en la siguiente renovación. Para eso `ServicePeriod` guarda el programa de cada mes.

### A21. Cancelación y cambio de plan con el Stripe Customer Portal (B8)
Se acepta la propuesta. El cliente verifica su correo con un OTP y el servidor le crea una sesión del Stripe
Customer Portal (`POST /api/portal`) para su `stripeCustomerId`. En el portal puede:
- Cancelar la suscripción. La cancelación se aplica **al final del periodo**, sin quitarle días ya pagados.
- Cambiar de plan entre los tres Price recurrentes, sin prorrateo. El cambio se cobra en la siguiente renovación.
- Actualizar su tarjeta, que es como se paga un cobro vencido.

Los cambios llegan por los webhooks `customer.subscription.updated/deleted`.

### A22. Borrador de privacidad y condiciones (B12)
Se publica un borrador breve en `/privacidad` y `/condiciones`, y se usa mientras no haya una versión
validada. Está marcado como borrador. Cubre: responsable, datos que se piden y para qué, encargados (Stripe,
Resend, Vercel, Neon), derechos ARCO, contratación, precios, periodo de un mes desde el pago, entrega del plan, renovación
y cancelación, pagos fallidos y reembolsos manuales. Antes del lanzamiento se completan los datos del
responsable (nombre o razón social, domicilio, correo de contacto) y conviene que lo revise un abogado.

### A23. Confirmación manual de transferencias (Fase 4, 2026-11-24)
Puntos que el SDD no definía y que se resolvieron así al implementar la confirmación de transferencias de la
Fase 4. Todos son reversibles. (Se registró primero como A17 en la rama de la Fase 4; se renumeró al fusionar
`main`, que ya usaba A17–A22 para las respuestas de Ferro.)

**Periodo de servicio (DECISIONS A19).** El mes empieza en el momento de la confirmación y termina el mismo
día del mes siguiente a la misma hora de America/Mexico_City; si ese día no existe (31 de enero), el último
día del mes siguiente. La regla vive en `src/utils/service-period.ts` (`addOneBusinessMonth`,
`oneMonthServicePeriod`) para reutilizarla en el pago único y en los ServicePeriod. Por ahora el periodo se
guarda en `Contract.serviceStartDate/serviceEndDate`; la entidad ServicePeriod (A19) llega con la migración
de la Fase 4.

**PIN.**
- De 6 a 12 dígitos. `npm run hash-pin` pide el PIN dos veces sin mostrarlo (no como argumento, para
  que no quede en el historial) y rechaza un dígito repetido o una secuencia (123456, 654321).
- Solo **bcrypt** (`bcryptjs`, costo 12): la configuración ya no acepta hashes argon2, porque la app
  no podría verificarlos. Sin `FERRO_APPROVAL_PIN_HASH` (solo posible en desarrollo) la confirmación
  responde 503: no hay PIN por defecto.
- Next.js expande `$` en los archivos `.env`, así que el script imprime el hash escapado (`\$2b\$…`)
  para `.env.local` y sin escapar para Vercel.

**Intentos de PIN sobre un enlace.** Cada intento se cuenta con un compare-and-set **antes** de comparar
el PIN (igual que los OTP en A16), así que con solicitudes simultáneas nunca se prueban más de 5 PIN por
enlace. Si el PIN es correcto, ese intento se descuenta al aprobar: `pinAttempts` sigue siendo el número
de PIN incorrectos. Al quinto error se marca `invalidatedAt`.

**Concurrencia.** La confirmación y la regeneración bloquean primero la fila del contrato
(`SELECT … FOR UPDATE`) y después tocan los enlaces, en el mismo orden, para no provocar deadlocks. Dos
confirmaciones simultáneas con el PIN correcto crean un solo Payment.

**Regeneración (`POST /api/transfers/regenerate` con `{ reference, pin }`).**
- Se ofrece en la propia página del enlace cuando está vencido o invalidado (con la referencia ya
  puesta) y cuando el token no existe (Ferro escribe la referencia). No hay otra página.
- Con un PIN incorrecto la respuesta es igual exista o no la referencia. Aquí no hay un enlace que
  cuente los intentos, así que el rate limit es por IP (10 por hora) y además **global** (30 por hora):
  limita la adivinación del PIN aunque venga de muchas IP, a costa de que un ataque pueda bloquear la
  regeneración durante una hora (no afecta a la confirmación con un enlace vigente).
- El enlace nuevo solo viaja en el correo de Ferro; si ese correo falla, la ruta responde 502.

**Confirmación.** Rate limit de 20 por IP cada 15 minutos, además de los 5 PIN por enlace. Respuestas:
403 `invalid_pin` con `remainingAttempts`; 404/410 `link_unavailable` con `reason`
(`not_found`, `expired`, `used`, `invalidated`); 409 `contract_not_pending`.

**Página del enlace.** Muestra los datos del cliente solo con un enlace válido; con uno vencido,
invalidado o usado muestra solo la referencia. Además de los encabezados de `next.config.ts`
(`Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store`), lleva
las metaetiquetas `robots` y `referrer`. Los formularios usan `method="post"` y el botón se habilita al
hidratar, para que un envío temprano nunca ponga el PIN en la URL. "No, regresar" solo navega
(atrás o al inicio).
Lo mismo se aplicó al formulario de inscripción de la landing (`ApplicationForm`, que también se
renderiza en el servidor): antes, un envío previo a la hidratación ponía el nombre, el correo y el
WhatsApp en la URL. Los pasos de código y de método de pago también usan `method="post"`.

**Correos tras confirmar.** Transfer Confirmed y Welcome al cliente, y Payment Received a Ferro (RF-13
pide avisarle de la confirmación manual; le sirve como comprobante). Un fallo se registra en la
auditoría (`transfer.notification_failed`) y nunca revierte el pago.

**Código.** `transfer-approval.service.ts` (vista, confirmación y regeneración) y `payment.service.ts`
(`recordSucceededPayment`, que reutilizará la Fase 5). `activateContract` acepta `from` para exigir el
estado de origen (`pending_payment` en las transferencias).

### A24. About Me y logo del header (contenido de la marca, 2026-11-25)
- **About Me** con el texto de Ferro (`ABOUT` en `src/content/landing.ts`). Por decisión de la marca, el
  kicker ("Experience beyond the trend."), la firma ("Founder & Head Coach") y los títulos de los cuatro
  indicadores de autoridad van en inglés, como el hero (A13). El resto del texto sigue en español.
- **Indicadores de autoridad** debajo de la fotografía: 15+ Years of Experience, 2 Training Studios,
  100% Individualized Approach y 360° Athletic Development, cada uno con su descripción. En celular van en
  dos columnas y en escritorio en cuatro. Reemplazan las cifras de relleno.
- **Logo del header**: nueva versión horizontal (H blanca y M naranja, "BY FERRO FITS" entre líneas). El
  original está en `docs/brand/logo-original-horizontal-v2.jpg`; `public/logos/hm-logo-horizontal-v2.png` se
  generó con fondo transparente (el negro del JPG se convierte en transparencia conservando el antialias).
  Está pensado para fondo oscuro. El logo apilado del footer no cambia.

### A25. Fase 4, parte 2: modelo, reglas de contratación, entrega del plan y cron (2026-11-25)
Puntos que el SDD no definía y que se resolvieron así al implementar A18–A20. Todos son reversibles.

**Migración.**
- Va en dos archivos: el primero solo agrega `expired` y `scheduled` al enum, porque PostgreSQL no deja usar un
  valor de enum en la misma transacción en que se crea (el segundo lo usa en un CHECK).
- `subscriptionPrice` se llena con `round(monthlyPrice × 0.90, 2)` y el seed lo vuelve a escribir desde el
  catálogo. CHECK `0 < subscriptionPrice ≤ monthlyPrice`.
- Antes de crear el índice único de un pendiente por cliente, si una BD ya tenía varios pendientes del mismo
  cliente (antes no había esta regla), se deja el más reciente y los demás pasan a `expired`.
- A los contratos ya pagados (transferencias confirmadas en la parte 1) se les crea su ServicePeriod con el
  periodo del contrato. `lastActivityAt` de los existentes = `createdAt`.
- CHECK en ServicePeriod: `endDate > startDate`, `sequence ≥ 1` y entrega no anterior al día del pago (en la
  zona del negocio).

**Reglas de contratación (`contract-request.service`).**
- Un pendiente del mismo programa y modalidad se reutiliza (200, `outcome: "reused"`); si su enlace de
  transferencia ya no sirve, se genera otro y se avisa a Ferro (`transfer.link_regenerated`). Con un enlace
  vigente no se reenvía nada: así un doble envío tampoco duplica correos (reemplaza la regla por sesión de A16).
- Un pendiente de otro programa o modalidad responde `409 pending_contract_exists` con su resumen; la página
  pregunta "¿continuar o cambiar?" y reenvía la elección (`pendingAction`). "Cambiar" conserva la referencia,
  toma el importe de la BD, invalida el enlace anterior y manda uno nuevo a Ferro.
- Si el cliente elige "continuar" con un pendiente de pago con tarjeta desde el flujo de transferencia, se
  responde 409 y se le pide elegir "cambiar" (Fase 5 podrá retomarlo con Stripe).
- Límite de pago por adelantado: si el cliente ya tiene un contrato `scheduled` que todavía no empieza,
  `409 prepaid_limit`. Con una suscripción `incomplete`, `active`, `past_due` o `unpaid`,
  `409 subscription_active`.
- `POST /api/transfers` responde 201 al crear y 200 al reutilizar, retomar o cambiar, con `outcome`.

**Pago de una transferencia.**
- El mes empieza al confirmar, o al terminar el último mes pagado del cliente (pago único o transferencia,
  `active` o `scheduled`) si aún no termina; en ese caso el contrato queda `scheduled`.
- Es pago tardío (`contract.paid_after_expiry`) si el contrato está `expired` o si sigue `pending_payment` en la
  BD pero ya lleva 7 días sin actividad. Regenerar el enlace cuenta como actividad de un pendiente.
- Payment Received lleva cliente, correo, WhatsApp, programa, modalidad, importe, referencia, fecha de pago,
  periodo y el botón "Registrar entrega del plan".

**Entrega del plan.**
- La fecha se elige entre el día del pago y hoy (zona del negocio); hoy por defecto. Si la entrega ya estaba
  registrada, la página la muestra aunque el botón haya vencido, y el POST devuelve esa fecha sin cambiar nada.
  Dos botones del mismo mes al mismo tiempo: gana el primero (compare-and-set). Rate limit 30 por IP cada 15 min.

**Recordatorios y cron.**
- **Festivos:** los días de descanso obligatorio de la Ley Federal del Trabajo (art. 74): 1 de enero, primer
  lunes de febrero, tercer lunes de marzo, 1 de mayo, 16 de septiembre, tercer lunes de noviembre, 1 de
  octubre cada seis años (2030, 2036…) y 25 de diciembre. No se incluyen las jornadas electorales. Están en
  `src/utils/business-calendar.ts`; si Ferro descansa otros días, se agregan ahí.
- `PLAN_DELIVERY_REMINDER_BUSINESS_DAYS` cuenta días hábiles completos después del día del pago (con 1, quien
  paga el viernes recibe el primer recordatorio el lunes).
- Antes de enviar se marca `lastReminderAt` con un compare-and-set: dos ejecuciones el mismo día no duplican
  correos. Si el correo falla, se audita `plan.reminder_failed` y se reintenta el siguiente día hábil.
- Los recordatorios siguen mientras el mes no tenga fecha de entrega, aunque el mes ya haya terminado.
- `vercel.json` programa el cron a las 14:05 UTC (8:05 en Ciudad de México). `CRON_SECRET` es obligatorio en
  producción y tiene al menos 16 caracteres; sin él, el endpoint responde 401 siempre.

**Interfaz.** La sección Pricing y las tarjetas de los programas muestran "$1,080 MXN con suscripción" debajo del
precio completo; el paso "Elige cómo pagar" muestra el importe de cada modalidad. Se quitaron los textos de
"mismo precio" y la nota pendiente sobre el IVA.

### A26. Fase 5: pago único con Stripe (2026-11-25)
Puntos que el SDD no definía y que se resolvieron así al implementar el pago único. Todos son reversibles.

**Precios en Stripe (`npm run stripe:sync`).** Cada programa tiene en Stripe un Product con el mismo id que su slug
(`hm-run`, …) y dos Prices identificados por `lookup_key`: `<slug>_one_time` (`monthlyPrice`) y `<slug>_recurring`
(`subscriptionPrice`, mensual; se crea ya para la Fase 6). El script los crea o reutiliza y guarda sus IDs en
`programs`. Si un precio del catálogo cambia, crea un Price nuevo (transfiere la `lookup_key`) y archiva el anterior,
porque en Stripe un Price no se puede editar. Los Prices se crean con `tax_behavior: inclusive` (precios finales, A18).
Con una clave live exige `--live`. Antes de cada Checkout el servidor lee el Price en Stripe y comprueba que esté
activo, sea del programa, en MXN, del tipo correcto y por el importe de la BD; si no, no crea el contrato ni el
Checkout, registra el error y responde `503 payments_unavailable` (el cliente puede pagar por transferencia).

**`POST /api/checkout`.** Igual que `POST /api/transfers` (A16), recibe el formulario completo más `mode`
(solo `payment` en esta fase) y crea o asocia el cliente en la misma llamada; `customerId` y `programId` del SDD §7.4
no se exponen. Aplica las reglas de A20/A25 con `paymentType = one_time`:
- Un pendiente igual se reutiliza con **la misma sesión** de Checkout si sigue abierta y cobra el mismo Price; si
  venció, se abre otra con la misma referencia. Si la sesión guardada ya se completó (p. ej. un pago en OXXO que
  todavía no se acredita), responde `409 payment_in_progress` y no abre otra, para no cobrar dos veces.
- "Cambiar" desde una transferencia invalida el enlace de Ferro; "cambiar" desde otro pago con tarjeta (o de tarjeta
  a transferencia en `POST /api/transfers`) expira la sesión anterior en Stripe. "Continuar" con un pendiente de otra
  modalidad responde 409 y pide elegir "cambiar" (como en A25).
- El cliente de Stripe se crea una vez por cliente (clave de idempotencia `customer-<id>`) y se guarda en
  `Customer.stripeCustomerId`. La sesión se guarda en el contrato con un compare-and-set: con dos solicitudes
  simultáneas gana una y la otra sesión se expira. Sin `STRIPE_SECRET_KEY` (desarrollo) responde 503.
- Checkout en `es-419`, con `metadata.contractId`, `client_reference_id` y la referencia en la descripción del pago.
  Regresa a `/pago/exito`, página estática que solo informa (no lee la sesión). El formulario va incrustado en la
  landing (A27). Rate limit:
  10 por IP por hora.

**Webhook.** La firma se verifica con el body crudo y `STRIPE_WEBHOOK_SECRET` (sin él, 503). El evento se inserta en
WebhookEvent y se procesa en una transacción que bloquea su fila (`FOR UPDATE`): una entrega repetida o simultánea
responde 200 sin volver a aplicarse. Si el procesamiento falla, todo se revierte, el evento queda `failed` y se
responde 500 para que Stripe reintente; el reintento sí se procesa. Un evento sin contrato propio se marca `failed` y
responde 200 (reintentarlo no ayudaría). Los eventos que no son de A6 se marcan `ignored`.
- El pago (`stripe_one_time`) se registra con el importe que cobró Stripe y su Payment Intent (UNIQUE). Si no coincide
  con el contrato, se respeta y se audita `stripe.amount_mismatch`. `paidAt` es la fecha del evento; el mes empieza
  ahí o al terminar el mes vigente (pago por adelantado, `scheduled`). Un contrato vencido se activa igual
  (`contract.paid_after_expiry`, A20).
- Un cobro para un contrato **ya pagado** (p. ej. dos pestañas de Checkout) se registra como Payment, no abre otro
  mes, se audita `stripe.extra_payment` y Ferro recibe "Revisa un pago adicional" para reembolsarlo desde Stripe si
  corresponde (los reembolsos son manuales).
- Correos después de confirmar la transacción: Purchase Confirmation y Welcome (cliente) y Payment Received con el
  botón de entrega (Ferro), con el mismo código que la transferencia (`payment-notifications.service`).

**Configuración de la cuenta de Stripe (2026-11-26).** THE HYBRID METHOD usa una cuenta de Stripe propia, separada
del otro negocio de Ferro. No se acepta OXXO (se desactiva en el Dashboard; el código no fija métodos de pago). Se
activan los recibos de Stripe para pagos exitosos, así que el correo Purchase Confirmation puede decir que Stripe
también envía su recibo.

**Pago asíncrono fallido (`checkout.session.async_payment_failed`).** El SDD §7.5 decía "pasar el contrato a
`payment_failed`", pero la máquina de estados (§5.3) no permite `pending_payment → payment_failed` y ese estado
significa "servicio suspendido", que no aplica a un contrato que nunca se activó. Se implementó así: se registra el
Payment `failed`, el contrato **sigue `pending_payment`** (vence a los 7 días como cualquier pendiente), se suelta su
sesión para que el siguiente intento abra otra, se audita `stripe.async_payment_failed` y el cliente recibe "Tu pago
no se completó" con un botón para intentarlo de nuevo. Confirmado el 2026-11-25 (B15): no se usa `payment_failed`
para contratos que nunca se activaron; ese estado queda solo para suscripciones con un cobro vencido.

### A27. Formulario de pago incrustado (Embedded Checkout) (2026-11-25) — la variante la reemplaza A29
Decisión de la dueña del proyecto: el pago con tarjeta se hace **dentro de la landing**, con el formulario de Stripe
incrustado (Embedded Checkout), en lugar de mandar al cliente a la página de Stripe. Reemplaza lo que A26 decía de
`/pago/cancelado`.
- La sesión se crea con `ui_mode: "embedded_page"` y `return_url = /pago/exito`. `POST /api/checkout` responde el
  `client_secret` de la sesión y la clave publicable (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`) en lugar de una URL. El
  servidor exige que la clave publicable exista y sea del mismo modo (test o live) que la secreta; si no, `503
  payments_unavailable`.
- La sección Athlete Application monta el formulario con `@stripe/react-stripe-js` (`EmbeddedCheckoutProvider`) en
  el paso "Paga con tarjeta", con el programa, el importe y la referencia. Los datos de la tarjeta los captura Stripe en
  su iframe (RN-10). "Elegir otra forma de pago" regresa al paso anterior; la sesión sigue abierta y se reutiliza.
- Ya no hay página de cancelación: el cliente se queda en la landing. `/pago/exito` sigue siendo la única página de
  regreso y solo informa; el servicio se activa solo con el webhook.
- Todo lo demás de A26 (precios, reglas, reutilización de la sesión, webhook) no cambia.

### A28. Mes con mes, sin pagos por adelantado (2026-11-26)
Respuesta de Ferro: para no complicarlo, **no se paga ningún mes por adelantado**; se cobra mes con mes. Reemplaza el
"pago por adelantado con un periodo vigente" de A20 (y el límite de un mes de A25).
- Si el cliente tiene un mes de pago único o transferencia que todavía no termina (`active` o `scheduled` con
  `serviceEndDate > now`), no puede crear otra contratación: `409 active_period` con `activeUntil`, y la página le
  dice "Ya tienes un mes pagado hasta el [fecha]. Podrás pagar tu siguiente mes a partir de ese día." Aplica a
  `POST /api/transfers` y `POST /api/checkout`, y se revisa antes que el pendiente.
- El día en que termina su mes ya puede pagar el siguiente, del mismo programa o de otro (así se cambia de programa
  con pago único o transferencia, RN-08). Como siempre (A19), el mes nuevo empieza el día del pago.
- Se conservan el estado `scheduled` y el cálculo "empieza cuando termina el vigente" solo para un **pago tardío**
  real (A20) de un contrato que ya existía, que se sigue respetando: p. ej. Ferro confirma una transferencia vencida, o
  Stripe confirma tarde un pago, cuando el cliente ya pagó otro mes por otro camino.
- Con esto tampoco hace falta cambiar cuándo empiezan los recordatorios de entrega (se habló de esperar al inicio de
  cada mes adelantado): en el flujo normal cada mes empieza el día del pago.
- Idea para el futuro, sin implementar: una promoción tipo "paga 3 meses y el 4.º es gratis", como **un solo pago**
  que active varios meses seguidos. Ver B16.

### A29. Formulario de pago de Checkout Studio (`ui_mode: form`) (2026-11-26)
La dueña del proyecto configuró en Checkout Studio de Stripe un "embedded form". Reemplaza la variante de A27
(`embedded_page`, la página de Stripe completa en un recuadro blanco) por el formulario de pago incrustado, que se
integra al diseño de la landing. Se aplicaron solo los parámetros de la configuración; las partes genéricas de las
instrucciones de Stripe (servidor nuevo, webhook nuevo, `STRIPE_INTEGRATION_TODO.md`) no aplican porque ya existen.
- **Servidor:** `ui_mode: "form"`, `integration_identifier: "custom_embedded_web_0002"`,
  `billing_address_collection: "auto"`, sin teléfono, sin impuestos automáticos y `submit_type: "auto"`. **Sin
  `name_collection`**: el nombre ya está en el registro. **Se puede guardar la tarjeta**
  (`saved_payment_method_options.payment_method_save: "enabled"`): queda en Stripe, ligada al cliente de Stripe,
  nunca en la app. Ya no se manda `return_url` a Stripe: la respuesta de `POST /api/checkout` incluye `returnUrl`
  (`/pago/exito`) y el navegador lo usa al confirmar. Una sesión abierta de la variante anterior no se reutiliza: se
  expira y se abre otra. La versión de la API del SDK (`2026-10-28.endive`) ya es posterior a la mínima que pide
  Stripe (`2026-03-25.dahlia`).
- **Navegador:** `stripe.initCheckoutFormSdk` (Stripe.js cargado desde js.stripe.com con `@stripe/stripe-js`) con
  `createForm({ layout: "expanded" })`; el evento `confirm` llama a `actions.confirm({ formConfirmEvent, returnUrl })`
  y, si Stripe rechaza el pago, se muestra el motivo sin salir de la página. Apariencia: la de Checkout Studio
  (tema `night`, campos separados) con los colores de la marca: fondo `#111111`, texto `#F5F3EE`, principal `#FF6A00`
  y la fuente Inter. Se quita `@stripe/react-stripe-js`.

### A30. Webhooks en local con `npm run stripe:listen` (2026-11-26)
En las pruebas con la cuenta de Stripe el webhook respondía `[400]` una y otra vez: con `--api-key`, cada ejecución de
`stripe listen` puede dar un `whsec_` distinto, y había que copiarlo a `.env.local` y reiniciar `npm run dev` en el
orden correcto. Para evitarlo:
- `npm run stripe:listen` (`scripts/stripe-listen.ts`) arranca `stripe listen` con la clave de `.env.local`, reenvía a
  `127.0.0.1:<puerto>/api/webhooks/stripe` (3000 o `--port`; `127.0.0.1` evita el problema de `localhost` → IPv6) solo
  los eventos de `STRIPE_WEBHOOK_EVENTS` (`src/lib/stripe-constants.ts`, la misma lista que usa el webhook) y escribe el
  `whsec_` de esa ejecución en `STRIPE_WEBHOOK_SECRET`. Nunca imprime el secreto completo y rechaza claves live.
- En desarrollo `getConfig()` ya no guarda la configuración en memoria: `next dev` recarga `.env.local` solo y el
  secreto nuevo aplica sin reiniciar. En producción y pruebas se sigue guardando.

### A31. Fase 6: suscripciones y renovaciones (2026-11-26)
Puntos que el SDD no definía y que se resolvieron así al implementar la suscripción mensual. Todos son reversibles.

**Checkout en modo `subscription`.** `POST /api/checkout` acepta `mode: "subscription"`: contrato `subscription` por
`subscriptionPrice`, Price `recurring` comprobado contra Stripe (mensual, MXN, del programa, por el importe de la BD) y las
mismas reglas de contratación de A20/A25/A28. La sesión usa el mismo formulario incrustado (A29) y pone
`metadata.contractId` también en la suscripción (`subscription_data.metadata`): Stripe la copia a cada factura, así que
`invoice.paid` encuentra el contrato aunque llegue antes que `checkout.session.completed`. No lleva
`payment_intent_data` ni `saved_payment_method_options` (son del modo `payment`): la tarjeta queda en la suscripción, en
Stripe. Una sesión abierta se reutiliza solo si es del mismo modo y Price. La respuesta incluye `mode`, y el paso de
pago dice "Suscríbete con tarjeta", "$1,080 MXN / mes" y que el siguiente cobro es en la misma fecha cada mes.

**Estado de la suscripción leído de Stripe.** Cada evento de suscripción (`checkout.session.completed` en modo
subscription, `customer.subscription.*`, `invoice.*`) bloquea el contrato y **vuelve a leer la suscripción en Stripe**
(`subscriptions.retrieve`) para copiar su estado, periodo, `cancelAtPeriodEnd` (también con `cancel_at`) y programa. Así
una entrega repetida o fuera de orden (p. ej. `created` con `incomplete` después de `updated` con `active`, que pueden
llevar el mismo segundo) nunca deja un estado viejo. Si Stripe no responde, el evento falla con 500 y Stripe lo
reintenta. Estados de Stripe sin equivalente: `trialing` → `active`; `paused` → `unpaid`; `incomplete_expired` →
`canceled`.

**`invoice.paid` (única fuente de pagos).**
- El periodo del mes es el de la **línea** de la suscripción en la factura (el encabezado de la factura de alta trae
  inicio = fin). El programa del mes es el del Price cobrado (o el de su Product, que tiene el slug como id, si el Price
  ya se archivó con `stripe:sync`).
- Primer pago (`pending_payment` o `expired`): Payment `stripe_subscription` con factura, Payment Intent y suscripción,
  ServicePeriod + botón de entrega y contrato `active` con el periodo de la factura. Si el contrato estaba vencido se
  audita `contract.paid_after_expiry`. Si mientras pagaba el cliente cambió el pendiente a otra modalidad, el pago real
  manda: el contrato vuelve a ser de suscripción, se invalida el enlace de transferencia y se audita
  `stripe.payment_type_changed`. A diferencia del pago único, el mes **no** se recorre si el cliente tiene otro mes
  vigente: en la suscripción el periodo lo decide Stripe (A19).
- Renovación (`active`): Payment y ServicePeriod nuevos (secuencia 2, 3, …) y el contrato toma el periodo nuevo (si la
  factura es de un periodo anterior, no lo retrocede). Desde `payment_failed`, vuelve a `active`. Correos: al cliente,
  "Tu suscripción se renovó" (RF-08 pide correos de renovación al cliente; Stripe además manda su recibo) y a Ferro,
  Renewal Successful con los datos y su botón de entrega. Los recordatorios de entrega funcionan igual para cada mes.
- Importe 0: no abre un mes. Importe distinto del `subscriptionPrice` del programa cobrado: se respeta y se audita.
- Una segunda suscripción del mismo contrato (dos pestañas pagadas) no se guarda (Subscription es 1:1 con el contrato):
  su cobro se registra sin abrir un mes y Ferro recibe "Revisa un pago adicional" con el ID de la suscripción duplicada
  para cancelarla en Stripe. Un cobro para un contrato `cancelled` se trata igual.

**`invoice.payment_failed`.** Cada intento fallido es un Payment `failed` (RF-18). Por eso la unicidad de
`stripeInvoiceId` y `stripePaymentIntentId` aplica **solo a los pagos `succeeded`** (índices únicos parciales): Smart
Retries reintenta la misma factura con el mismo Payment Intent. En una renovación de un contrato `active`, el primer
fallo lo pasa a `payment_failed` (servicio suspendido, RN-14) y avisa una vez al cliente (con el enlace de Stripe para
pagar la factura con otra tarjeta) y a Ferro; los reintentos siguientes solo se registran y auditan. Un aviso de fallo
que llega después de que la factura ya se pagó no suspende nada. Si falla el **primer** pago, el contrato sigue
pendiente (como en B15) y no se manda correo: el formulario de Stripe ya muestra el error. Si Stripe da la suscripción
por terminada (`incomplete_expired`), se suelta la sesión del contrato para que el cliente pueda reintentar.

**Cancelación.** Cuando Stripe cancela la suscripción (al fallar los tres intentos, A32, o al
final del periodo desde el portal), el contrato `active` o `payment_failed` pasa a `cancelled` y se audita
`subscription.cancelled`, sin recortar el periodo pagado. Los correos Subscription Cancelled y el portal son de la
Fase 7.

**Pruebas.** Sin claves de Stripe aquí, las renovaciones, fallos y cancelaciones se prueban con un Stripe en memoria
que funciona como test clock (crea la suscripción, factura mes a mes, reintenta y cancela) y con firmas reales del SDK.
La prueba con test clocks reales en la cuenta de prueba queda documentada en el README.

### A32. Pagos fallidos de la suscripción: tres días seguidos y se cancela (2026-11-26)
Decisión de la dueña del proyecto. Reemplaza "Smart Retries con la configuración por defecto" de A19 (B7), RF-18 y
SDD §6.1.
- Si falla el cobro de una renovación, se intenta **una vez al día durante tres días seguidos**: el día de la
  renovación y los dos siguientes (tres intentos en total). Mientras tanto el servicio sigue suspendido
  (`payment_failed`); si un intento pasa, se reactiva.
- Si ninguno de los tres pasa, **se da por terminada la programación del cliente**: la suscripción se cancela y el
  contrato pasa a `cancelled`.
- En Stripe (Dashboard → Billing → Revenue recovery → Retries): programación personalizada, sin Smart Retries,
  **2 reintentos, 1 día después del intento anterior**, y al fallar todos, **cancelar la suscripción**.
- La app no depende solo de esa configuración: cuando llega `invoice.payment_failed` sin otro reintento programado
  (`next_payment_attempt = null`) para una renovación, cancela la suscripción en Stripe si sigue viva y pasa el contrato
  a `cancelled` en la misma transacción (`subscription.cancelled` con `reason: payment_attempts_exhausted`). El
  `customer.subscription.deleted` que llega después ya no cambia nada.
- El aviso al cliente y a Ferro del primer fallo dice que se volverá a intentar una vez al día durante los próximos 2
  días; después del último intento no se manda ese aviso (la cancelación la avisa la Fase 7, Subscription Cancelled).
  El número de intentos está en `SUBSCRIPTION_PAYMENT_ATTEMPTS` (`src/lib/stripe-constants.ts`), solo para los textos;
  si cambia, se cambia también en Stripe y en las condiciones (`src/content/legal.ts`).

### A33. Fase 7: portal de la suscripción y avisos de cancelación (2026-11-27)
Decisiones de la dueña del proyecto (acceso, momento de los correos y a quién se avisa) y puntos que el SDD no
definía, resueltos así al implementar el portal (A21). Todos son reversibles.

**Acceso a "Administrar mi suscripción".**
- Página `/suscripcion` (sin indexar): correo → código OTP (el mismo `POST /api/verification/request` y `/confirm` de
  la contratación) → `POST /api/portal` → Stripe Customer Portal. El correo del código ya no dice "inscripción":
  "Escribe este código en la página para continuar".
- Se enlaza desde el **pie de página**, como primer enlace de la columna de los documentos legales (la variante
  discreta, sin título propio), y desde los correos de la suscripción (Purchase Confirmation de una suscripción,
  Subscription Renewed y los avisos de cambios).
- Si un cliente con suscripción intenta contratar otra cosa (`409 subscription_active`), la página muestra "Ya tienes
  una suscripción" con un botón **"Administrar mi suscripción"** que abre el portal directamente: su correo ya está
  verificado en esa sesión.

**`POST /api/portal`.** Sin body: el correo sale de la sesión de verificación. Abre el portal si el cliente tiene
`stripeCustomerId` y una suscripción `active`, `past_due` o `unpaid` (vigente, también con la cancelación programada
para poder deshacerla, o con un cobro pendiente para actualizar la tarjeta). Si no (correo desconocido, sin
suscripción, `incomplete` o `canceled`), `404 subscription_not_found` con el mismo mensaje en todos los casos. Sin
Stripe o si Stripe falla, `503 portal_unavailable`. Rate limit: 10 por IP por hora. `return_url` = la landing,
`locale: es-419`, con la configuración predeterminada del portal en el Dashboard (README). Se audita
`portal.session_created`.

**Correos de la cancelación y de los cambios (al cliente y a Ferro).**
- **Al pedir la cancelación** (`cancel_at_period_end` o `cancel_at`): "Tu suscripción terminará el …: tu servicio
  sigue hasta ese día y no habrá otro cobro" (cliente) y "Cancelación programada" (Ferro). El contrato sigue `active`.
- **Al terminar** (la suscripción pasa a `canceled` y el contrato a `cancelled`): "Tu suscripción terminó" con un botón
  para volver a inscribirse (cliente) y "Suscripción terminada" (Ferro). Si Stripe la canceló por cobros fallidos
  (`cancellation_details.reason = payment_failed`) o la app la canceló al agotarse los intentos (A32), el texto lo dice
  ("Suscripción cancelada por pagos fallidos"). Una cancelación inmediata (p. ej. Ferro desde el Dashboard) manda
  solo este aviso.
- **Cancelación deshecha**: "Tu suscripción sigue activa" con la fecha del siguiente cobro, y "Cancelación deshecha"
  (Ferro).
- **Cambio de programa**: "Cambiaste a …" con el importe mensual y la fecha de la siguiente renovación (hasta entonces
  sigue con el programa ya pagado), y "Cambio de programa" (Ferro), para que prepare el plan del programa nuevo.

**Cómo se detectan.** Cada evento de la suscripción ya copia el estado actual de Stripe (A31); ahora además compara la
fila Subscription de antes y de después: programa, `cancelAtPeriodEnd` y estado. El primer evento que ve un cambio lo
avisa y los siguientes ya no encuentran diferencia, así que un evento repetido o fuera de orden no repite el correo.
El alta (primera sincronización) no avisa nada, y solo se avisan los cambios de contratos `active` o `payment_failed`.
Los correos se envían después de confirmar la transacción; un fallo se registra (`payment.notification_failed`) y no
revierte nada.

### A34. Fase 7B: cupones de descuento y cortesías (2026-11-27)
**La tarjeta en las suscripciones de $0 cambió en A54:** solo se pide si el descuento termina.

Decisiones de la dueña del proyecto (B17, B18) y puntos que el SDD no definía, resueltos así al implementar. Todos son
reversibles.

**Alcance.** Cupones de Stripe en el **pago único y la suscripción con tarjeta**, incluido el 100 % (cortesía). La
transferencia no lleva cupones. Ferro crea los cupones y los códigos promocionales en el Dashboard de Stripe (no hay
panel propio). En la suscripción el cupón **se acumula con el 10 %** (B18): Stripe lo aplica sobre el precio del Price
recurrente.

**Checkout.** `allow_promotion_codes: true` en los dos modos: el formulario de Checkout Studio (`ui_mode: form`) muestra
el campo de código por sí solo (`features.promotionCodeCollection`, por defecto `auto`), así que no hay un campo
propio. La página escucha el evento `change` del SDK y muestra el descuento, el código y "Hoy pagas" (o "Sin costo
(cortesía)"), y en la suscripción cuánto dura. La suscripción lleva `payment_method_collection: "always"`: **siempre se
pide la tarjeta**, también con un 100 %; con `if_required`, un cupón de "primer mes gratis" no la pediría y el segundo
mes fallaría (A32).

**Cortesías.** Suscripción con un cupón del **100 % "para siempre"** y un **código de un solo uso por persona**. Se
renueva sola en $0 cada mes, con sus correos y el botón de entrega para Ferro; la tarjeta no se cobra. **Ferro la termina
a mano** en el Dashboard: cancela la suscripción (aviso de fin, sin cobro) o le quita el cupón (aviso de descuento
terminado; la siguiente renovación cobra el precio normal). Para cortesías no se usan cupones de duración fija, para que
nunca haya un cobro sorpresa. Quien no quiera dar su tarjeta: pago único con un código del 100 % (un mes a la vez).

**Pagos de $0.**
- Pago único: `checkout.session.completed` con `payment_status = no_payment_required` se procesa igual que `paid`
  (Payment de $0 sin Payment Intent, ServicePeriod y botón de entrega).
- Suscripción: una factura de $0 **por un descuento** (`total_discount_amounts`) abre su mes como cualquier pago; una de
  $0 sin descuento (ajustes de Stripe) sigue sin abrirlo (SDD §7.5).
- En la BD, `payments_amount_positive_check` admite `amount = 0` solo con `discountAmount > 0`.

**Registro.** El Payment guarda lo cobrado (`amount`), el descuento (`discountAmount`) y el código (`promotionCode`). El
contrato conserva el precio de lista. Se audita `stripe.discount_applied` y `stripe.amount_mismatch` compara el precio
antes del descuento. El texto del código se lee de Stripe (`promotionCodes.retrieve`) solo para mostrarlo: si Stripe no
responde, se registra el descuento sin el código en lugar de fallar el pago. La Subscription guarda si tiene un cupón
vigente (`hasDiscount`, `promotionCode`; la app la lee con `expand: ["discounts"]`) y, cuando lo pierde (Ferro lo quita
o termina su duración), avisa al cliente y a Ferro el precio del siguiente cobro, salvo que la suscripción ya tenga la
cancelación programada.

**Correos.** Purchase Confirmation, Payment Received, Subscription Renewed y Renewal Successful muestran precio,
descuento con el código y lo cobrado, o "Cortesía (sin costo)".

**Cupón puesto a mano por Ferro** (decidido el 2026-11-27). Ferro puede ponerle un cupón a una suscripción que ya existe
en el Dashboard (en la suscripción, no en el cliente: si se quita del cliente, la app no avisa). **No hay un aviso al
ponerlo**: el mes en curso no cambia y el descuento aparece en los correos de la siguiente renovación (sin código, porque
nadie lo escribió). Si hace falta avisar antes, Ferro lo hace por WhatsApp. Al quitarlo sí se avisa (descuento
terminado). En el pago único no se puede poner a mano: siempre es con un código.

### A35. Cambiar el correo de un cliente con un script (2026-11-27)
Decisión de la dueña del proyecto. El correo es la identidad del cliente (RF-15): con él se inscribe, recibe los correos
y entra a "Administrar mi suscripción", y en el portal de Stripe no se puede editar (A33). Si un cliente necesita
cambiarlo, Ferro lo pide y quien mantiene el sistema corre `npm run customer:change-email -- <actual> <nuevo>`:
- Primero muestra lo que va a cambiar sin tocar nada; `--confirmar` lo aplica. Con una clave live exige `--live`.
- En una transacción (`customer.service.changeCustomerEmail`): valida y normaliza los dos correos, revisa que el nuevo no
  sea de otro cliente, lo cambia, audita `customer.email_changed` (sin los correos en la metadata) y actualiza el correo
  del cliente de Stripe; si Stripe falla, no cambia nada.
- Contratos, pagos y suscripción se conservan: están ligados al cliente, no al correo.
- No verifica el correo nuevo con un código: quien lo corre confirma antes con el cliente que es suyo.

No hay pantalla para que el cliente lo cambie solo; si se vuelve frecuente, sería una opción "Cambiar mi correo" en
`/suscripcion` con un código al correo actual y otro al nuevo.

### A36. Fase 7C: revisión de seguridad antes del lanzamiento (2026-12-04)
Revisión del código completo antes de desplegar (PLAN, Fase 7C). No se encontró nada crítico. Lo que ya estaba bien:
sesión de verificación firmada (HMAC, `HttpOnly`, `SameSite=Lax`, `Secure` y `__Host-` en producción), OTP con hash
HMAC, 5 intentos y respuesta igual exista o no el correo; tokens de 32 bytes guardados solo como hash, de un solo uso y
con vencimiento; PIN con bcrypt y conteo atómico de intentos; firma e idempotencia de los webhooks; importes, Price IDs
y cupones siempre del servidor o de Stripe; cron con su secreto comparado en tiempo constante; logs sin datos
personales ni códigos; correos escapados; sin secretos en el repositorio ni en su historial. Las pruebas de SDD §12.3
ya estaban cubiertas.

Cambios (todos reversibles):
- **Encabezados de seguridad en todo el sitio** (importante): HSTS de dos años sin `includeSubDomains` (otros
  subdominios del dominio de GoDaddy podrían no tener HTTPS), `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
  `Permissions-Policy` y sin `X-Powered-By`. Antes solo los enlaces privados tenían encabezados propios.
- **CSP en modo Report-Only**: una CSP obligatoria que bloqueara algún dominio de Stripe rompería los pagos, y aquí no
  se puede probar con el Stripe real. En la Fase 8, en staging, se recorren los tres flujos con la consola abierta y, si
  no hay violaciones, se cambia el encabezado a `Content-Security-Policy`.
- **`POST /api/portal` exige `application/json`** como las demás rutas `POST` (menor: la cookie `SameSite=Lax` ya
  impedía el CSRF).
- **Los códigos de verificación se borran un día después de vencer** en el cron diario (menor, minimización de datos).
- **Dependencia**: `cross-spawn` 7.0.6 → 7.1.2 (`npm audit fix`). Era una vulnerabilidad crítica solo en Windows, en
  herramientas de desarrollo (ESLint, Prisma); no llegaba a la app en Vercel.
- **Códigos de cortesía difíciles de adivinar** (importante, de operación): un código como `CORTESIA-ANA` se puede
  adivinar y canjear antes que la persona. El README pide un sufijo aleatorio (`CORTESIA-ANA-7Q2K`), límite de 1 canje
  y una fecha de vencimiento corta (p. ej. 7 días), y evitar caracteres que se confunden (O/0, I/1).

Pendiente para la Fase 8 (configuración, en staging): variables de entorno de Vercel, acceso a Neon, HTTPS y dominio, el
cron con su secreto, Stripe live, y pasar la CSP a obligatoria. La IP de los rate limits depende de que Vercel
sobrescriba `x-forwarded-for`.

### A37. Fase 8: lo que va en el código para el lanzamiento (2026-12-04)
La mayor parte de la Fase 8 es configuración fuera del código; su lista de pasos está en `docs/LANZAMIENTO.md`. En el
código se resolvió así (todo reversible):
- **CSP configurable**: `CSP_MODE` (`report-only` por defecto, o `enforce`) elige entre
  `Content-Security-Policy-Report-Only` y `Content-Security-Policy`. Así se prueba obligatoria en staging sin tocar
  producción, y se activa en producción con una variable, sin otro PR. Next.js lee los encabezados en `next build`:
  cambiarla exige otro deploy. Un valor desconocido falla el build.
- **Clave restringida de Stripe**: `STRIPE_SECRET_KEY` acepta `rk_…` además de `sk_…` (antes la configuración
  rechazaba la clave restringida que pide el PLAN para Vercel).
- **Migraciones en el deploy**: script `vercel-build` (`prisma migrate deploy && next build`), que Vercel usa en lugar
  de `build`. Si una migración falla, el deploy falla y el sitio anterior sigue en línea. `DIRECT_DATABASE_URL`
  (opcional) es la conexión directa de Neon para las migraciones, que no funcionan a través del pooler; la app usa
  `DATABASE_URL`.
- **SEO**: `metadataBase` y `sitemap.xml`/`robots.txt` salen de `APP_URL` (`getAppUrl()`, que valida solo esa
  variable para poder prerenderizar en el build, como A9). Títulos con plantilla `%s · THE HYBRID METHOD`. El sitemap
  solo lista `/`, `/privacidad` y `/condiciones`; `robots.txt` excluye la API, el pago, la suscripción y los enlaces
  privados (que además llevan `noindex`). Open Graph en `es_MX` con una imagen fija de 1200×630
  (`src/app/opengraph-image.png`, generada con `scripts/og-image.sh` a partir de la foto del hero y el logo).
- **Página 404** con la identidad del sitio y `noindex`.
- **CSP y la tipografía del formulario de pago** (2026-12-06, encontrado en staging con `CSP_MODE=enforce`): el
  formulario de Stripe usa Inter (`fonts.cssSrc`, Fase 7B) y Stripe.js descarga esa hoja de estilos desde la página,
  así que `https://fonts.googleapis.com` va en `connect-src`. Sin él, el formulario se ve con la letra del sistema; el
  pago no se afecta. Solo se pide en el paso de pago con tarjeta y Google Fonts no pone cookies. Si se prefiere no
  contactar a Google, la alternativa es servir Inter desde el propio sitio (`fonts.src`) o quitar `fonts`.
- **Node fijo a `22.x`** en `engines` (antes `>=22`): con `>=22`, Vercel pasaría solo a una versión mayor nueva de Node
  sin probarla. La CI ya usa 22 (`.nvmrc`). Se sube a propósito, en un PR, cuando haga falta.

### A38. Cookies: solo las necesarias, sin banner (2026-12-05)
El sitio solo usa cookies necesarias para el servicio que la persona pide: la sesión de verificación (nuestra, 30
minutos, después de verificar el correo; SDD §7.1) y las de Stripe en el paso de pago con tarjeta (prevención de
fraude). No hay analítica, publicidad ni rastreo entre sitios. Por eso **no se muestra un banner de cookies**: la ley
mexicana pide informar en el aviso de privacidad sobre las cookies y tecnologías de rastreo, y los banners de
consentimiento son para las no esenciales. Se agrega una sección "Cookies" a la política de privacidad (borrador de A22,
que revisará el abogado junto con el resto).

Si más adelante se agrega analítica o publicidad (Google Analytics, Meta Pixel, Vercel Analytics…), antes de activarla
hace falta un banner que permita rechazarla y actualizar esta sección.

### A39. Fechas sin hora en correos y páginas (2026-12-06)
Decisión de la marca al probar staging: la fecha de pago y la vigencia del mes (inicio y fin) se muestran **solo con la
fecha** ("25 de diciembre de 2026"), sin hora, en los correos al cliente y a Ferro, en el recordatorio de entrega y en
las páginas de confirmación de transferencia y de registro de entrega. La regla del periodo no cambia: sigue empezando
y terminando a la hora del pago (A19, A23); solo cambia cómo se muestra. Conservan la hora los datos operativos de los
enlaces de Ferro: cuándo vence el enlace de confirmación y cuándo se usó.

### A40. Datos del responsable en privacidad y condiciones (2026-12-06)
Completan el borrador de A22:
- **Responsable:** Fernando Daniel González Cárdenas (persona física).
- **Domicilio:** el de Bunker Studio (El Escorial, Carretera Nacional km 269, C.P. 64988, Monterrey, Nuevo León), no
  uno particular. La ley de protección al consumidor pide dar un domicilio físico en el comercio electrónico y el aviso
  de privacidad identifica al responsable con su domicilio; Stripe también revisa que el sitio tenga datos de contacto.
- **Correo de contacto** (privacidad, derechos ARCO, reembolsos y dudas): `ferro@hybrid-method.mx` (Google Workspace).

Los datos viven en `LEGAL_CONTACT` (`src/content/legal.ts`) y aparecen en "Responsable" y "Tus derechos" de la
política de privacidad y en "Reembolsos" y "Contacto" de las condiciones. Por decisión de la marca (2026-12-06) se
quita la marca de "Borrador": los documentos se publican como versión vigente. Sigue siendo recomendable que los revise
un abogado; si cambian, se actualiza la fecha de "Última actualización".

### A41. Configuración de Stripe live y de staging en Vercel (2026-12-06)
Ajustes del Dashboard que el SDD no definía, decididos al configurar la cuenta live (Fase 8). Aplican también al
sandbox, para que staging se comporte igual. Todos son reversibles en el Dashboard.
- **Cobro fallido de la suscripción** (Billing → Revenue recovery): sin Smart Retries; 2 reintentos, uno por día
  (A32); si todos fallan, se **cancela la suscripción** y la factura se marca **incobrable** ("uncollectible"), no
  "past-due". Así nadie puede pagar después una factura de una suscripción ya cancelada; si el cliente vuelve,
  contrata de nuevo desde el sitio.
- **Disputas** de un cobro recurrente: se **cancela la suscripción de inmediato, sin prorrateo**. La app recibe
  `customer.subscription.deleted` y avisa como en cualquier cancelación.
- **Correos de Stripe** (Billing → Customer emails): encendidos los avisos de **renovación próxima** y de **tarjeta
  por vencer** (la app no los manda); apagado el de **pago fallido** (la app ya avisa al cliente y a Ferro, A32);
  sin recordatorios de prueba gratis. La actualización de tarjeta y la administración de la suscripción enlazan a
  las páginas de Stripe y al Customer Portal. Recibos de pagos exitosos y de reembolsos encendidos (A26), en español.
- **Radar:** **Lite** (incluido, sin costo por pago) por ahora; la marca puede subir a Standard después.
- **Stripe Tax:** sin activar; los precios ya son finales (A18). Impuestos y facturación, con el contador.
- **Sin copiar nada del sandbox** a la cuenta live: productos y precios los crea `stripe:sync -- --live` y los
  cupones de prueba no deben existir en live.
- **Staging en Vercel:** los deploys de Preview tienen Vercel Authentication, que también bloquearía a Stripe. El
  webhook del sandbox usa la URL de staging con `?x-vercel-protection-bypass=<secreto>` (Deployment Protection →
  Protection Bypass for Automation). El secreto solo vive en esa URL del Dashboard de Stripe. Producción no está
  protegida y su webhook no lo lleva.
- **Resend:** una API key por entorno, solo con permiso de envío; la de producción limitada al dominio
  `hybrid-method.mx`. Remitente `THE HYBRID METHOD <ferro@hybrid-method.mx>`. En staging los avisos para Ferro van al
  correo de quien prueba, para no llenar el buzón de Ferro.

### A42. Botón de la comunidad HM en el correo de bienvenida (2026-12-11)
Pedido de Ferro: el correo de bienvenida invita al cliente al grupo de WhatsApp de la comunidad HM.
- Botón secundario **"Unirme a la comunidad HM"** (contorno negro, para no competir con "Escribirle a Ferro") con el
  texto "Únete también al grupo de WhatsApp de la comunidad HM", también en la versión de texto del correo.
- El enlace de invitación va en `WHATSAPP_COMMUNITY_URL`, **opcional también en producción**: sin enlace no se muestra
  el botón. Solo se acepta `https://chat.whatsapp.com/<código>`, porque el enlace va en correos a clientes.
- Es un enlace de invitación, no la API de WhatsApp: sigue fuera de alcance integrarla (SRS §11).
- Si el enlace se filtra o Ferro lo restablece en WhatsApp, se cambia la variable en Vercel y se vuelve a desplegar
  (Redeploy) para que tome el valor; no hace falta cambiar código.
- **Privacidad:** en un grupo normal de WhatsApp todos los miembros ven el número de los demás. Si Ferro no quiere eso,
  conviene una Comunidad de WhatsApp con grupo de avisos, donde los números de los miembros no se muestran a los otros
  miembros. Lo decide Ferro al crear el grupo.

### A43. Fase 9: inicio de sesión de Ferro y panel de clientes (2026-12-19)
Implementa B20 con las respuestas de Ferro del 2026-12-18 y el mockup del 2026-12-17. Integrada en **SRS v1.13**
(RF-24, RF-25, §2, §3.3) y **SDD v1.23** (§4, §5.3, §7.8, §7.9, §8.7, §9.1, §9.7, §12.3).

**Inicio de sesión (solo Ferro, B20 a).**
- `/panel/entrar`: correo → código de 6 dígitos al correo → código **y** PIN (`FERRO_APPROVAL_PIN_HASH`, el de las
  transferencias). El único correo autorizado es `PANEL_LOGIN_EMAIL`, **opcional también en producción**: sin ella
  nadie puede entrar (el panel queda apagado). Se normaliza como los correos de clientes.
- Pedir el código responde lo mismo para cualquier correo, **también si Resend falla** (un 502 delataría al correo
  autorizado, el único al que se le envía; el fallo queda en el log). Los límites por correo (1 cada 60 s, 5 por
  hora) se cuentan igual para cualquier correo, más 10 por hora por IP.
- Entrar responde **lo mismo** ante código incorrecto, PIN incorrecto, código vencido o usado, demasiados intentos
  y correo no autorizado (`400 invalid_login`), sin intentos restantes: así no se puede saber cuál es el correo
  autorizado ni qué factor falló. El mensaje le dice a Ferro que pida un código nuevo tras varios intentos.
- El PIN se comprueba **dentro del mismo intento** del código: los 5 intentos de cada código cuentan código y PIN
  juntos, y un PIN incorrecto no gasta el código. Con 5 códigos por hora, como mucho 25 PIN por hora, y solo con
  acceso al correo de Ferro. Además 20 intentos por IP y 10 por correo cada 15 minutos.
- Sesión de **14 días** desde que se entra (no se alarga con el uso), en la entidad nueva `AuthSession` (solo el
  SHA-256 del token de 32 bytes), cookie `__Host-hm_panel` (`hm_panel` en desarrollo) `httpOnly`, `Secure`,
  `SameSite=Lax`. "Cerrar sesión" cierra este dispositivo; "Cerrar todas las sesiones" marca todas como cerradas.
  Las sesiones vencidas o cerradas se borran a los 30 días (cron diario).
- Bitácora: `admin.login` (id de la sesión), `admin.login_failed` (motivo, sin el correo) y `admin.logout`
  (`this_device` o `all_devices`).

**Piezas reutilizables.** `one-time-code.service` (código por **propósito**: columna nueva
`OTPVerification.purpose`, `customer_verification` o `panel_login`; un código solo vale para su propósito y pedir
uno no anula el del otro), `session.service` (crear, validar, cerrar, cerrar todas, purgar; `subject` genérico, hoy
`panel:ferro`) y `session-cookie`. `verification.service` ahora usa la pieza de códigos sin cambiar su
comportamiento. Lo de Ferro vive en `panel-auth.service`, `panel-cookie` y las rutas `/panel` y `/api/panel`. No se
construyó nada para clientes.

**Protección de las rutas.** Cada página del panel exige la sesión contra la BD (`requirePanelPageSession`, no el
layout) y cada ruta de `/api/panel/*` (salvo las de entrar) responde `401 session_required` y borra la cookie.
`src/proxy.ts` redirige con 307 las páginas de Clientes que llegan **sin** cookie (verificación optimista; la real
es la de cada página). `/panel` y `/api/panel` llevan `noindex`, `no-store` y `no-referrer`, y `/panel` está en
`robots.txt`. Las rutas `POST` exigen JSON (CSRF). Las páginas públicas pasaron al grupo de rutas `app/(site)`
(sin cambiar URLs) para que el panel tenga su propio marco sin el header ni el footer públicos.

**Clientes (B20 c).** Un "mes pagado" es un ServicePeriod. **Activo**: un mes con `startDate ≤ ahora < endDate`.
**Inactivo**: pagó alguna vez y hoy no tiene mes vigente. **Pendiente de plan**: activo cuyo mes vigente no tiene
entrega registrada (también cuenta como activo; en la Fase 10, sin bloque vigente). **Todos**: activos e
inactivos; quien nunca pagó no aparece. Filtro por defecto: Pendientes de plan. Columnas: nombre y correo,
programa y modalidad del mes vigente (o del último), fin del mes pagado, **días hábiles** desde el pago sin plan
(los mismos días hábiles de A19 y A25) y botón de WhatsApp (`wa.me`). Búsqueda por nombre o correo sin importar
mayúsculas ni acentos, **mientras se escribe** (2026-12-19, a petición de Ferro): cada palabra puede ir a medias y en
cualquier orden ("ana gar" encuentra a "Ana María García"). La página manda a todos los clientes que pagaron una vez
y el navegador aplica los filtros y la búsqueda al momento, sin volver al servidor; los conteos de las pestañas
siguen la búsqueda y la URL (`?filtro=…&q=…`) se actualiza. Sin JavaScript, las pestañas son enlaces y la búsqueda
un formulario GET. Orden: pendientes por días esperando; activos por fin de mes más próximo; inactivos por el
más reciente; todos por nombre. Se calcula en memoria: suficiente para cientos de clientes; si crece, se pasa a SQL
y a una búsqueda en el servidor.

**Ficha y entrega.** Contacto, suscripción (estado, fin del periodo, cancelación programada, cupón), meses pagados
con su entrega, pagos (también fallidos) y contratos esperando pago. "Registrar entrega" en cualquier mes sin
fecha, con las mismas reglas del botón del correo (no futura ni antes del pago, una sola vez) y **sin PIN** (solo es
un dato de referencia; B20 b pide el PIN para *enviar* un plan, que llega en la Fase 11). La auditoría
`plan.delivered` lleva `source: "panel"` o `"email_link"`.

**Correos a Ferro (B20 d).** El cron diario deja de enviar el recordatorio por cliente de "pendiente de plan" (se
quitan `sendPlanDeliveryReminders`, su plantilla y `PLAN_DELIVERY_REMINDER_BUSINESS_DAYS`). Se cierra B14.
`ServicePeriod.lastReminderAt` se conserva como histórico, sin uso. El correo de compra conserva el botón
"Registrar entrega del plan" y ahora dice que el cliente aparece en "Pendientes de plan" del panel.

### A44. Fase 10: bloques de plan con duración (2026-12-21)
Implementa el punto 4 y las correcciones (punto 6) de B21. Integrada en **SRS v1.14** (RF-23, RF-25, RN-07, §10) y
**SDD v1.24** (§5.3 PlanBlock, §7.8, §7.9, §8.6, §12). Sigue siendo un dato de referencia: no cambia periodos ni cobros.

**Bloques.** Cada entrega es un PlanBlock del cliente: día de entrega, 1 a 12 semanas y los días que cubre. El último día
es inclusivo (4 semanas desde el lunes 7 de diciembre terminan el domingo 3 de enero). Empieza el día de la entrega, o al
día siguiente de que termine el bloque anterior si se adelantó; el último día del anterior todavía cuenta como suyo. Un
mes pagado puede tener varios bloques y un bloque puede durar más que el mes.

**Lo que el plan no definía y se resolvió así:**
- **Mes y programa del bloque:** los del último mes pagado que ya había empezado el día de la entrega, no el día en que
  se registra. Si Ferro registra tarde, el bloque queda en el mes correcto. Con el botón del correo, el mes del botón.
- **Fechas permitidas:** ni futuras, ni antes del primer pago (con el botón, antes del pago de ese mes), ni antes de la
  entrega del bloque previo, para que los bloques queden en orden.
- **Botón del correo:** registra una entrega por mes pagado. Si Ferro quita ese registro, el botón vuelve a servir
  mientras no venza.
- **Quitar** no borra: marca `removedAt`. El bloque anterior vuelve a ser el más reciente.
- **Dos registros a la vez:** cada cambio bloquea la fila del cliente, y el panel manda cuál era el bloque más reciente
  que veía. Si ya no lo es, responde "vuelve a cargar la página" en lugar de registrar dos veces.

**Pendiente de plan** (reemplaza la definición de A43): cliente activo sin ningún bloque, o cuyo bloque más reciente ya
terminó o termina en **3 días hábiles o menos**. Renovar el mes ya no lo vuelve pendiente si su plan sigue. Los días de
espera se cuentan desde que terminó el bloque o, si nunca tuvo plan o regresó después de una pausa, desde que empezó su
racha de meses pagados sin interrupción. Orden: primero quienes ya no tienen plan, por días esperando; después los que
están por terminar, el más próximo primero. Los 3 días son la constante `PLAN_NOTICE_BUSINESS_DAYS` hasta la Fase 14.

**Entregas anteriores.** La migración convierte cada `planDeliveredOn` en un bloque **sin duración** (si no hay ninguno,
no hace nada, así que no hizo falta consultar producción antes) y retira `planDeliveredOn`, `deliveryRecordedAt` y
`lastReminderAt`. Si el bloque más reciente de un cliente activo no tiene duración, sale al final de "Pendientes de plan"
con "Falta la duración del plan", y se completa con "Corregir entrega". Los más antiguos se quedan sin ella: no afecta.
El histórico de `lastReminderAt` se pierde a propósito (PLAN, Fase 10).

**Suscripción cancelada en la ficha.** Ya no muestra "Periodo actual hasta…" ni "Se cancela al terminar el periodo": si se
canceló por falta de pago, esa fecha es la de un mes que no se cobró. Hasta cuándo hay servicio se ve en "Meses pagados".

**Número de mes.** "Mes 1, Mes 2…" cuenta los meses pagados del cliente por fecha de inicio, con cualquier modalidad.
**Vuelve a Mes 1** cuando cambia de programa o regresa después de **un mes o más** sin mes pagado: los mismos casos en que
se le vuelven a pedir las pruebas (B21 d). Una pausa más corta no reinicia. Antes contaba dentro de cada contrato, y con
pago único o transferencia siempre decía "Mes 1". Lo usan la ficha y el correo de renovación a Ferro. Se calcula al
momento (`numberCustomerMonths`); `ServicePeriod.sequence` y las referencias no cambian.

**Botón de la ficha con un plan en curso (pedido por Fátima, 2026-12-22).** "Registrar entrega" solo sale como botón cuando
toca un plan (o el cliente está inactivo). Si el plan sigue en curso, debajo de él queda el enlace "Adelantar siguiente plan",
que abre el mismo formulario. Es solo visual: las reglas no cambian.

### A45. Fase 11: envío del plan en PDF desde el panel (2026-12-22)
Implementa el punto 5 de B21 y B20 (b) y (e). Integrada en **SRS v1.15** (RF-14, RF-25, RF-26, RN-07, §3.3, §10) y
**SDD v1.25** (§4, §5.3 PlanEmail, §6.2, §7.9, §8.6, §9.5, §9.7, §10, §12).

**Reglas aprobadas (2026-12-22).**
1. **Si el correo falla**, la entrega queda registrada y la ficha avisa que el plan no se envió, con un botón para
   intentarlo de nuevo.
2. **Si se falla el PIN varias veces**, se bloquean los envíos por un rato, no para siempre, y el resto del panel sigue
   funcionando.

**Qué hace.** Al registrar una entrega, la casilla "Enviar el plan por correo" viene marcada: pide el PDF (hasta 4 MB), un
mensaje opcional (hasta 1,000 caracteres) y el PIN. El cliente recibe las fechas del bloque, el mensaje, el PDF y el botón
de WhatsApp. Sin la casilla solo se registra, sin PIN, como antes. En la entrega más reciente hay "Enviar plan por correo",
"Reenviar plan" o "Intentar de nuevo", según el caso.

**Lo que las reglas no definían y se resolvió así:**
- **"Varias veces" y "un rato":** 5 PIN incorrectos seguidos bloquean los envíos **15 minutos** desde el último. Insistir
  durante el bloqueo no lo alarga; un PIN correcto borra la cuenta. Son dos números en `RATE_LIMITS.panelPlanEmailPin`.
  La cuenta es una sola para todo el panel (no por sesión ni por dispositivo) y no afecta entrar al panel ni confirmar
  transferencias, que tienen sus propios límites. Cada fallo queda en la bitácora (`plan.pin_failed`).
- **PIN incorrecto al registrar y enviar:** no se registra ni se envía nada. Un archivo no válido no gasta intentos de PIN.
- **Qué se guarda:** un registro por intento (PlanEmail) con el nombre del archivo y si salió o falló. **Ni el PDF ni el
  mensaje**, así que "Intentar de nuevo" y "Reenviar plan" piden subir el PDF otra vez; si falla en ese formulario, el PDF
  y el mensaje siguen ahí mientras no se cierre.
- **Envío sin confirmar:** el intento se guarda antes de enviar. Si el servidor se detiene a la mitad, la ficha dice que no
  se pudo confirmar si salió, en lugar de afirmar que falló.
- **"Salió" significa que Resend lo aceptó.** Si después rebota (correo inexistente o buzón lleno), la ficha no se entera;
  se ve en el panel de Resend.
- **Qué entrega se puede enviar:** solo la más reciente, igual que corregir y quitar, y con duración (el correo trae las
  fechas). Corregirla después de enviarla no manda otro correo: la ficha recuerda que se puede reenviar.
- **Qué es un PDF válido:** empieza con `%PDF-` y tiene `%%EOF` al final, sin importar el nombre ni el tipo que diga el
  navegador. Es una revisión de formato, no un antivirus: el archivo lo sube Ferro.
- **Un pendiente de plan deja de serlo al registrar la entrega, aunque el correo falle:** la regla 1 dice que la entrega
  queda registrada. El aviso está en la ficha, no en la lista.

**4 MB y `multipart/form-data`.** Vercel acepta hasta 4.5 MB por solicitud. En JSON (base64) un PDF de 4 MB ocuparía 5.3 MB,
así que estas dos rutas son la excepción a "solo JSON" (A36). En su lugar exigen el encabezado `X-HM-Panel`, que otro sitio
no puede mandar sin una verificación CORS que la app no permite; además piden el PIN.

**Privacidad.** "El PDF no se guarda" (B20 e) se cumple en nuestra base de datos y servidores. **Resend sí puede conservar
una copia del correo con su adjunto**, según sus políticas; el aviso de privacidad ahora lo dice. Las condiciones dicen que
el plan se entrega por WhatsApp o por correo. Los dos textos llevan fecha del 22 de diciembre de 2026.

### A46. El botón de entrega del correo de compra abre el panel (2026-12-22)
**Pedido por Fátima:** el botón "Registrar entrega del plan" de Payment Received y Renewal Successful abría la página
`/plan/entrega/[token]` (A19), que no puede enviar el PDF. Ahora abre la **ficha del cliente en el panel**.
- **Sin sesión:** pide entrar (código + PIN) y después abre esa misma ficha. A la página de entrada solo se le pasa el id
  del cliente (`?cliente=<uuid>`), nunca una ruta ni una URL, para que el enlace no pueda mandar a Ferro a otro sitio.
- **El enlace ya no lleva token ni vence.** El id del cliente no da acceso a nada sin la sesión del panel.
- **Correos ya enviados:** su botón sigue abriendo la página anterior hasta que vence (7 días). Ya no se crean
  PlanDeliveryLink nuevos. La página, su ruta y la tabla se retiran en la Fase 14, como estaba previsto (no antes de que
  venzan los últimos botones).
- Reemplaza el botón con token de A19 y lo que A44 dice de él. Sin migración.

### A47. Fase 12: formulario de pruebas iniciales (2026-12-22)
Implementa los formularios del punto 1 y las respuestas (b) de B21. Integrada en **SRS v1.17** (RF-13, RF-25, RF-27, RN-06,
§2, §3, §10, §12) y **SDD v1.27** (§4, §5, §6.2, §7.10, §8.8, §9.3, §9.4, §10, §12).

**Qué hace.** El cliente abre `/pruebas/[token]`, llena las pruebas de su programa, puede guardar avance y las envía
completas. Ferro recibe un correo con la tabla y las ve en la ficha. El cliente las corrige hasta que recibe su plan, y cada
corrección le avisa a Ferro qué cambió. Los campos de cada programa están en `src/content/initial-tests.ts`.

**Lo que el plan no definía y se resolvió así:**
- **Cómo llega el enlace mientras no exista el correo de la Fase 13:** botón "Pedir pruebas iniciales" en la ficha de un
  cliente con mes vigente. Muestra el enlace una sola vez para copiarlo. Pide la sesión, no el PIN: no envía nada.
- **Enlace de varios usos.** Es una excepción a "un solo uso": con el mismo se guarda avance, se envía y se corrige. Vence a
  los **30 días** (`INITIAL_TEST_LINK_TTL_DAYS`). Se guarda solo el hash, así que "Crear otro enlace" genera uno nuevo que
  abre las mismas pruebas; los anteriores siguen sirviendo hasta que vencen.
- **Cancelar el enlace (pedido por Fátima, 2026-12-22):** "Cancelar enlace", con confirmación, desactiva todos los enlaces
  vigentes del cliente y quita el aviso "Esperando las pruebas". No borra el avance ni lo enviado; otro enlace abre las
  mismas pruebas. "Cerrar" solo quita el recuadro del enlace recién creado, que sigue funcionando. El aviso también se
  quita cuando el enlace vence.
- **"Hasta que reciba su plan":** hasta que haya una entrega sin quitar, registrada después de pedir las pruebas y con fecha
  de ese día o posterior. Si Ferro la quita, se puede corregir otra vez. Pedirlas después del plan crea unas nuevas.
- **HM COMPLETE también pide la fecha de los 5 km:** sin ella no se puede comprobar el máximo de 2 semanas.
- **Máximo 2 semanas:** 14 días contados desde hoy o, al corregir, desde el primer envío, para que corregir otro dato no
  obligue a repetir la prueba.
- **Formatos:** tiempos `min:seg`, cargas en libras con un decimal como máximo. Límites amplios que solo atrapan errores de
  captura: 5 km de 10:00 a 90:00, RowErg y SkiErg de 2:00 a 20:00, cargas de 5 a 1,500 lb.
- **Guardar avance** acepta campos vacíos, pero lo escrito debe ser válido. No le avisa a Ferro.
- **Convertidor de kilos:** muestra las libras; no llena los campos ni guarda los kilos.
- **Comentario:** hasta 500 caracteres.
- **Si el correo a Ferro falla,** los resultados quedan guardados y se ven en la ficha; el fallo queda en la bitácora.
- **Bitácora:** qué campos cambiaron, nunca los valores, porque los resultados se borrarán a los 12 meses y la bitácora no.
- **Límites:** 60 solicitudes por IP cada 15 minutos y 10 envíos por enlace cada hora.

**Pendiente de la Fase 13 (resuelto en A48).** Un cliente nuevo sigue entrando a "Pendientes de plan" desde el pago. El aviso de privacidad
todavía dice que la información deportiva no se guarda en el sitio, y falta el borrado automático: **hasta entonces no se
mandan enlaces a clientes reales.**

### A48. Fase 13: cuándo se piden las pruebas, recordatorio y lista de espera (2026-12-22)
Implementa los puntos 1 y 2 y las respuestas (c) a (g) de B21. Integrada en **SRS v1.18** (RF-14, RF-23, RF-25, RF-27, RN-07, §10) y
**SDD v1.28** (§4, §5, §6.2, §7.8 a §7.10, §8.8, §12.3).

**Qué hace.** El pago de un cliente nuevo, de quien cambia de programa o de quien regresa tras un mes o más pide las pruebas
solo, con la misma regla que reinicia "Mes 1" (A44). La bienvenida lleva los pasos, la guía y el botón. Mientras no las
envía, el cliente está en "Esperando pruebas" y no en "Pendientes de plan".

**Lo que el plan no definía y se resolvió así:**
- **Cambio de programa en una suscripción:** la renovación no manda bienvenida, así que sale un correo propio (Tests Request).
- **Clientes que pagaron antes de esta fase:** no se les pidieron, así que siguen en "Pendientes de plan" como antes. Ferro
  puede pedírselas desde la ficha, y entonces pasan a "Esperando pruebas".
- **Si renueva sin haberlas enviado,** sigue en "Esperando pruebas": sale cuando ya no tiene mes pagado, no en cada fin de mes.
- **"Cancelar enlace" también deja de esperarlas:** el cliente pasa a "Pendientes de plan" y Ferro puede prepararle su plan
  sin ellas. Que el enlace venza no: se sigue esperando y la ficha avisa que hay que mandarle otro (cambia lo dicho en A47).
- **Días esperando plan:** a quien se le pidieron pruebas se le cuentan desde que las envió, no desde el pago.
- **Recordatorio:** solo para las que se piden con el pago; las que pide Ferro a mano no lo tienen. Sale con el cron de las
  8:05 del segundo día. Si Resend lo rechaza, se intenta al día siguiente.
- **Reenviar por correo no pide PIN:** solo le llega al propio cliente y no mueve dinero ni entrega un plan (B20 b). Máximo 5
  por cliente cada hora. No se ofrece si ya las envió; para una corrección, Ferro copia un enlace.
- **Guías:** archivos en `assets/guias/`. Si falta una, el correo sale sin adjunto y sin mencionarla. Las tres están en
  el repositorio desde el 2026-12-22.
- **Plazo de entrega del plan (B24, decidido el 2026-12-22):** los 3 a 5 días hábiles cuentan desde que el cliente envía sus
  pruebas, si se le pidieron, y desde el pago si no (quien ya es cliente y renueva o regresa antes de un mes). Lo dicen la
  bienvenida, los correos que piden las pruebas, la página de regreso del pago y las condiciones. Cambia RN-07.
- **Borrado:** 12 meses desde el fin del último mes pagado. Se borran resultados, comentario y enlaces; la bitácora guarda
  cuántas pruebas se borraron, sin valores. Los correos que Ferro ya recibió no se borran solos.
- **Aviso de privacidad:** dice qué resultados se guardan, para qué, quién los recibe y cuándo se borran. Se recomienda
  revisión legal.

### A49. Fase 14: transferencias en el panel y resumen diario (2026-12-23)
Implementa Transferencias (B20) y el resumen diario (punto 3 de B21). Integrada en **SRS v1.19** (RF-09, RF-11, RF-12,
RF-13, RF-20, RF-23, RF-28, RN-04) y **SDD v1.29** (§4, §5, §6.2, §7.6, §7.8, §7.9, §8, §9.1, §9.3, §9.7, §10, §12).

**Transferencias en el panel.** `/panel/transferencias` tiene tres listas: Por confirmar (referencia, importe y días
esperando, la más antigua primero), Vencidas y Confirmadas. Confirmar pide el PIN aunque haya sesión (B20 b) y es la única
acción: no existe `reject`. El correo Transfer Pending lleva un enlace al panel y ya no un token.

**Lo que el plan no definía y se resolvió así:**
- **Pago tardío:** una transferencia vencida se confirma desde "Vencidas" (se respeta, A20). Vencidas y Confirmadas muestran
  los últimos 90 días.
- **Si el cliente cambia la contratación** mientras Ferro la ve, no se confirma: se avisa y se vuelve a cargar la lista. El
  navegador manda el programa y el importe que mostraba solo para compararlos con la BD; el pago usa siempre el de la BD.
- **PIN:** 5 incorrectos seguidos bloquean las confirmaciones 15 minutos. Es una cuenta aparte de la de enviar planes.
- **Enlaces de correos anteriores** (`/transfer/confirm/[token]`): funcionan hasta que vencen (7 días), dejan de servir si el
  pago se confirma en el panel y ya no se crean. **Se quita regenerar el enlace** (`POST /api/transfers/regenerate`), porque el
  panel lo sustituye; un enlace vencido lleva al panel. La página, su ruta y TransferApproval se retiran más adelante
  (PLAN, "Para después"). Reemplaza la regeneración de A7 y A23, y `TRANSFER_LINK_TTL_DAYS` desaparece.
- **`PANEL_LOGIN_EMAIL` pasa a ser necesaria en la práctica:** sin ella Ferro no puede entrar a confirmar transferencias.

**Resumen diario.** Sale con el cron de las 8:05, de lunes a viernes, sin festivos y solo si hay algo pendiente. Dice cuántos
clientes necesitan plan, cuántos no han enviado sus pruebas y cuántas transferencias hay por confirmar: las mismas cuentas que
el panel. Omite lo que esté en cero, no lleva nombres ni enlaces de acción, y su botón abre lo primero que Ferro puede
resolver: planes, transferencias o, si solo falta eso, las pruebas.
- **Uno por día:** la fila DailySummary (fecha única) se crea antes de enviar. Si Resend rechaza el correo, la fila se borra y
  se puede repetir ese día llamando al cron a mano; con otro fallo no se repite, para no arriesgar dos correos. Un fallo del
  resumen no detiene las demás tareas y queda en la bitácora (`summary.failed`).
- **Anticipación configurable:** `PLAN_NOTICE_BUSINESS_DAYS` (3 por defecto, de 1 a 10) vale igual para "Pendientes de plan" y
  para el resumen.

**Retirados:** `/plan/entrega/[token]`, `POST /api/plan-delivery/confirm` y la tabla PlanDeliveryLink (A46). La migración
`20261224120000_daily_summary` la borra; solo guardaba enlaces, y las entregas están en PlanBlock. **Publicar 7 días o más
después de publicar A46,** para que ya no quede ningún botón vigente.

### A50. Fase 15, parte 1: editar los datos de un cliente desde el panel (2026-12-23)
Implementa la primera parte de B25. Integrada en **SRS v1.20** (RF-15, RF-16, RF-25, §3.3, §12) y **SDD v1.30** (§4, §5.3,
§6.2, §7.9, §8.10, §9.7, §10, §12).

**Nombre y WhatsApp.** "Editar nombre y WhatsApp" en la ficha, con la sesión y las validaciones del formulario. **Correo.**
"Cambiar correo" manda un código al correo nuevo; el cliente se lo da a Ferro, que lo escribe con su PIN. Cambia en la BD y
en Stripe y, si Stripe falla, no cambia nada (A35). Pagos, importes, contratos y fechas no se editan. La bitácora guarda qué
campo cambió (`customer.updated`, `customer.email_changed`), sin los valores.

**Lo que el plan no definía y se resolvió así:**
- **Cuándo se pide el PIN:** al confirmar, junto con el código, como al entrar al panel. Se comprueba primero, así que uno
  incorrecto no gasta el código. Con 5 seguidos se bloquean los cambios de correo 15 minutos, en su propia cuenta.
- **El código** tiene su propio propósito (`customer_email_change`) y las reglas de siempre: 10 minutos, 5 intentos, un solo
  uso. Solo vale para el cliente y el correo con que se pidió. Si Stripe falla no se gasta: sirve para reintentar.
- **"Ya tengo el código":** si el celular recarga la página al ir a WhatsApp, Ferro escribe el código sin mandar otro.
- **El correo con el código** no lleva el nombre ni otros datos del cliente, por si la dirección se escribió mal.
- **Nombre y WhatsApp también cambian en Stripe** (decisión de la dueña del proyecto, 2026-12-23), si el cliente está ahí. Igual
  que el correo: si Stripe falla, no se guarda nada y se reintenta. Si el cliente contrata otra vez, valen los que escriba en
  el formulario; esos se guardan en la BD (A4) pero **no** llegan a Stripe (PLAN, "Para después").
- **No se avisa al correo anterior** ni se cambian los correos ya enviados.
- **El script de A35 se queda** para quien no tiene ficha (nunca ha pagado un mes) o ya no puede dar el código.

La migración `20261225120000_customer_email_change` solo agrega un valor al enum de los códigos.

### A51. Fase 16: recordatorios de renovación (2026-12-29)
Implementa B26. Integrada en **SRS v1.21** (RF-14, RF-25, RF-29, §2.1, §10, §12) y **SDD v1.31** (§4, §5, §6.2, §7.8, §7.9,
§7.11, §8.11, §9.3, §10, §12).

**Qué hace.** Quien paga con pago único o transferencia recibe hasta tres correos por mes pagado: 3 días antes de que termine,
y 3 y 7 días después si no ha renovado. Salen con el cron de las 8:05, todos los días (también fines de semana y festivos).
Los textos son los de la maqueta. El primero no lleva "Renovar mi mes", porque no se paga por adelantado (A28); los otros dos
abren el formulario con su programa elegido.

**Lo que el plan no definía y se resolvió así:**
- **Días:** se cuentan en días naturales de Ciudad de México desde el día en que termina el **último** mes pagado del cliente.
- **Si un día no corre el cron o Resend rechaza el correo,** puede salir hasta **2 días tarde**. Después ya no sale: así nunca caen
  dos el mismo día ni llega uno con una fecha que ya no aplica.
- **Inactivos antes de publicar:** la migración marca los meses que ya terminaron (`ServicePeriod.remindRenewal = false`) y esos
  nunca llevan recordatorios. Se decide una sola vez, al publicar, sin una fecha que configurar. Si ese cliente regresa, su mes
  nuevo sí los lleva. A quien sigue activo al publicar sí le llegan.
- **Suscripción:** no le llegan a quien tiene su último mes pagado con suscripción, ni a quien tiene una que no se ha cerrado. Si
  empezó una, nunca la pagó y Stripe la cerró, cuenta su último mes suelto.
- **Transferencia por confirmar:** se detienen mientras está pendiente. Si vence (7 días, A20), vuelve a tocarle el que siga. Un
  pago con tarjeta que se dejó a medias no los detiene.
- **Una sola vez:** la fila RenewalReminder (única por mes y tipo) se crea antes de enviar. Solo se borra si Resend rechazó el
  correo; con otro fallo no se repite, para no arriesgar dos, y la ficha dice que no se pudo confirmar.
- **La baja** vale para siempre, también para los meses que pague después, y no hay un botón para volver a activarlos. El enlace
  dura 90 días y usa un token como los demás (solo se guarda el hash). La página no muestra ningún dato del cliente.
- **Ficha:** muestra los del último mes pagado. Con suscripción no aparece la sección.
- **Aviso de privacidad:** menciona los recordatorios y cómo dejar de recibirlos, con su propia fecha de actualización. Las
  condiciones de contratación no cambian.

La migración `20261229120000_renewal_reminders` agrega una tabla y dos columnas, y marca los meses ya terminados.

### A52. Los correos de staging llegan a quien prueba (2026-12-29)
Pedido de la dueña del proyecto: "que todos los correos me lleguen a mí". Integrada en **SDD v1.32** (§6.2, §9.1). El SRS no
cambia.

**Por qué.** `FERRO_NOTIFICATION_EMAIL` solo cubre los avisos para Ferro. Los del cliente salían a la dirección escrita en el
formulario, y en staging unos correos inventados llegaron a buzones que pueden ser de personas reales.

- **Fuera de producción** (staging, cualquier preview y local con `RESEND_API_KEY`), todos los correos van solo a
  `STAGING_EMAIL_TO`. El asunto empieza con `[Prueba → destinatario original]` para saber a quién le habría llegado.
- **Sin la variable no sale ningún correo.** Nunca se usa la dirección original como respaldo.
- **Producción la ignora,** aunque se defina por error o con un valor inválido.
- **Cómo se reconoce producción:** por `VERCEL_ENV=production`. `NODE_ENV` no sirve, porque en staging también vale
  `production`. Si Vercel no expone `VERCEL_ENV`, decide si la clave de Stripe es live (A37).

### A53. Fase 17: cupo y lista de espera de clientes (2026-12-30)
Implementa B27. Integrada en **SRS v1.22** (RF-30, RF-06, RF-14, RF-17, RF-25, RF-29, §2.1, §10, §12) y **SDD v1.33** (§4, §5,
§6.2, §7.4, §7.6, §7.8, §7.9, §7.12, §8.12, §9.3, §12). Textos y pantallas: los de las maquetas aprobadas.

**Quién ocupa un lugar.** Se calcula de los datos cada vez, no es un contador, así que no se desajusta. Uno por persona: con
un mes pagado vigente o una suscripción viva; sin renovar, hasta el final del día 7; amigo invitado que no ha pagado; lugar
apartado de la lista (48 horas); transferencia por confirmar; o pagando con tarjeta en ese momento.

**Lo que no estaba en el diseño y se decidió al construir:**
- **Amigo = cortesía.** Ocupa un lugar de amigos quien en su último pago pagó $0 con un cupón. No se compara el texto del
  cupón, para que Ferro pueda cambiarlo en Stripe sin tocar el sistema. Con cualquier otro cupón, o sin cupón, ocupa un lugar
  de cliente. Un cupón del 100 % para otra promoción también contaría como amigo mientras se pague $0.
- **El código del cupón no se escribe** en el código, los correos, el panel ni estos documentos, porque el repositorio es
  público. El panel dice "Amigos" y "Es mi amigo (usará su cupón del 100 %)", en lugar del código que mostraba la maqueta.
- **Pago con tarjeta:** al abrir el formulario se aparta el lugar. Para no tenerlo apartado un día, el formulario de Stripe
  ahora vence a los 31 minutos (antes, 24 horas) y el lugar se suelta a los 36. Un pago que tarda en acreditarse lo conserva
  hasta 7 días. Un pago que llega tarde siempre se respeta, aunque se pase del cupo.
- **El enlace del correo no contrata por sí solo.** "Continuar con mi pago" manda un código al correo del cliente: así se
  conserva la regla de que no hay contrato sin verificar el correo. No se vuelven a pedir sus datos ni se muestran. El programa
  es el que eligió; la forma de pago se puede cambiar.
- **Turno vencido:** la persona sale de la lista. Si se inscribe otra vez, va al final. El lugar pasa a la siguiente persona
  con la primera actividad del sitio (una inscripción, un pago, un cambio en la lista) o, a más tardar, con el cron de las 8:05,
  porque el cron corre una vez al día.
- **Unirse otra vez** mientras espera cambia el programa o la forma de pago y conserva el lugar en la fila.
- **Los lugares libres son primero de la lista:** quien llega nuevo no se adelanta a nadie que espera.
- **Admitir e invitar no piden el PIN;** cambiar el cupo sí. Si el cupo se llenó mientras la ventana estaba abierta, no se
  hace nada y se muestra la lista actual.
- **Si Resend rechaza el aviso,** la persona vuelve a su lugar en la fila; si rechaza la invitación, no queda invitado.
- **Quitar una invitación** borra la fila, con el correo. Las invitaciones no vencen.
- **Último recordatorio de renovación (día 7):** dice que su lugar se guarda hasta el final del día. Si sale con retraso, ya no
  lo promete.
- **Al publicar,** el cupo empieza en 10 y 5 con los clientes que ya hay; si son más, nadie pierde su lugar.

**Sin "No se te cobró nada" (2026-12-30).** Pedido de la dueña del proyecto: la pantalla "Por ahora no hay lugares" sale antes
del formulario de tarjeta, así que la frase de la maqueta sobraba.

**Pestañas abiertas desde antes de publicar.** Tienen el código anterior y no conocen la lista: con el cupo lleno muestran el
aviso del servidor como un error, sin cobrar nada. Por eso ese aviso pide actualizar la página. Visto al probar en staging.

**Aviso de privacidad:** datos de la lista y el correo que Ferro registra al invitar; fecha, 30 de diciembre de 2026. Las
condiciones no cambian.

### A54. Una suscripción de $0 pide tarjeta solo si después habrá un cobro (2026-12-30)
Decisión de la dueña del proyecto al probar la Fase 17; reemplaza lo que decía A34 (siempre se pedía). El pago único de $0
nunca la ha pedido, y con cualquier importe mayor a $0 siempre se pide.
- **Cupón del 100 % para siempre** (amigos y cortesías): no se pide. La suscripción se crea con
  `payment_method_collection: "if_required"` y el formulario quita la tarjeta cuando el total queda en $0. Cada factura es
  de $0 y se paga sola. Cuentan como amigos igual que antes: depende del pago de $0 con descuento, no de la tarjeta.
- **Cupón del 100 % por uno o varios meses:** sí se pide, porque después se cobra. Stripe no permite cambiar esa opción en una
  sesión abierta: al aplicarse el código, la página manda solo su texto (`couponCode`), el servidor consulta en Stripe cuánto
  dura y abre otra sesión con el cupón ya puesto y `payment_method_collection: "always"`. Si eso falla, el cliente sigue con el
  formulario que tenía, sin tarjeta, y se le pide registrar una en "Administrar mi suscripción".
- En ese formulario no se puede cambiar el código; "Elegir otra forma de pago" y continuar abre uno nuevo.
- **Si Ferro le quita el cupón a alguien sin tarjeta,** el siguiente cobro falla y sigue el camino de un pago fallido. Por eso
  "Tu descuento terminó" pide registrar una tarjeta antes.
- **Una suscripción abierta de antes del cambio** no se reutiliza: se expira y se abre otra.

## B. Decisiones pendientes (de SRS §13.2 / SDD §13)

| # | Decisión | Bloquea | Estado |
|---|---|---|---|
| 1 | Proveedor PostgreSQL | — | Resuelto en A17: Neon |
| 2 | Importe final e impuestos (IVA) | — | Resuelto en A18: precios finales; 10 % de descuento en suscripción |
| 3 | Correo de notificaciones de Ferro | — | Resuelto en A17: se carga en Vercel |
| 4 | Dominio | Fase 8 | Resuelto en A17: comprado en GoDaddy (2026-12-04, solo el dominio, sin hosting). La página sigue en Vercel; en la Fase 8 se apuntan los DNS |
| 5 | Remitente de Resend | — | Resuelto en A17: se carga en Vercel; se verifica con el dominio (Fase 8) |
| 6 | Fechas exactas del periodo de un mes | — | Resuelto en A19: un mes desde la fecha de pago; la entrega del plan es solo referencia |
| 7 | Reintentos y suspensión por pagos fallidos | — | Resuelto en A19 y A32: tres intentos en días seguidos; el servicio se suspende mientras haya un pago vencido; si ninguno pasa, se cancela |
| 8 | Mecanismo de cancelación | — | Resuelto en A21: Stripe Customer Portal con OTP, al final del periodo |
| 9 | Nuevas contrataciones con un periodo vigente o un contrato pendiente | — | Resuelto en A20 |
| 10 | WhatsApp oficial de Ferro | — | Resuelto en A17: se carga en Vercel |
| 11 | Expiración del enlace de transferencia | — | Resuelto en A7: 7 días. Desde A49 las transferencias se confirman en el panel y ya no se crean enlaces |
| 12 | Política de privacidad y condiciones | Fase 8 | Borrador en A22; datos del responsable y sin marca de borrador en A40 (2026-12-06); revisión legal recomendada |
| 13 | Formato del WhatsApp guardado (E.164 vs. 10 dígitos sin lada) | — | Resuelto en A15: selector de país (México por defecto), cualquier país, E.164 |
| 14 | ¿Los recordatorios de entrega paran cuando termina el mes aunque no se haya registrado la entrega? | — | Resuelto en A43 (2026-12-19): el recordatorio diario por cliente **se quitó** (B20 d); los pendientes se ven en el panel. El resumen diario llegó en A49 |
| 15 | Pago asíncrono fallido (p. ej. OXXO sin pagar): ¿el contrato pasa a `payment_failed` o sigue pendiente? | — | Resuelto en A26 (2026-11-25): sigue `pending_payment`, el cliente recibe un aviso y puede reintentar con la misma referencia; vence a los 7 días sin actividad |
| 16 | Promoción de varios meses en un solo pago (p. ej. paga 3 y el 4.º gratis) | — | Idea de Ferro para el futuro (A28), sin fecha. Implicaría un Price de paquete en Stripe y que un Payment abra varios ServicePeriod seguidos (hoy `ServicePeriod.paymentId` es UNIQUE), con sus correos y recordatorios por mes |
| 17 | Cupones de descuento | — | Resuelto en A34 (Fase 7B). Alcance decidido (2026-11-27): pago único y suscripción mensual con tarjeta, incluido el 100 % (cortesía); la transferencia no. Cortesías: suscripción con cupón del 100 % "para siempre", código de un solo uso por persona, pidiendo la tarjeta, y Ferro la termina a mano (cancelar o quitar el cupón). El cupón se acumula con el 10 % de la suscripción (B18). Ferro los crea en el Dashboard de Stripe. Probado en modo de prueba con claves reales (2026-11-27): el formulario muestra el campo de código y lo valida; cupones del 100 % y del 20 % en el pago único y en la suscripción, cupón por 2 meses en la suscripción y quitarle el cupón a una suscripción desde el Dashboard (llegan "Tu descuento terminó" y "Descuento terminado") |
| 18 | ¿Un cupón en la suscripción se acumula con su 10 % de descuento? | — | Resuelto (2026-11-27): **sí se acumulan**. El cupón se aplica sobre el precio de la suscripción, que ya tiene el 10 % (p. ej. 20 % sobre $1,080 = $864 al mes en HM RUN). Integrado en A34 |
| 19 | Solicitudes de borrado de datos (derecho de cancelación, ARCO) | Después del lanzamiento | Decidido (2026-12-05): **sin botón** de "borrar mi cuenta" (no hay cuentas). El cliente lo pide al correo de contacto de la política de privacidad (pendiente en A22). Falta una herramienta: un script de mantenimiento `npm run customer:erase` (como `customer:change-email`, A35) que anonimice al cliente en la BD y en Stripe (nombre, WhatsApp, correo, verificaciones) y conserve los pagos con lo mínimo, bloqueados, por las obligaciones fiscales. **Cambia (2026-12-23, B25):** en lugar del script, será una acción en la ficha del panel (Fase 15). Mientras, a mano y con cuidado. El abogado confirma el plazo de respuesta, el de conservación fiscal y el procedimiento al revisar el aviso |
| 20 | Panel de Ferro con inicio de sesión | — | **Fase 9 implementada en A43 (2026-12-19):** inicio de sesión, Clientes y ficha con registro de la entrega. **El envío del plan, en A45 (2026-12-22).** **Los resultados de las pruebas en la ficha, en A47 (2026-12-22).** **La lista de espera de pruebas, en A48 (2026-12-22).** **Transferencias, en A49 (2026-12-23): resuelto.** **Adelantado (2026-12-15) a petición de Ferro:** quiere una sección de la página para filtrar clientes (activos, inactivos y pendientes de plan), enviarles el plan desde ahí (el cliente lo recibe por correo) y depender menos de los correos. Entra antes que el resto de B21 (ver PLAN, Fases 9 a 14). Solo Ferro inicia sesión; los clientes siguen sin cuentas. Al implementarlo se integra como decisión en A, se actualizan el SRS, el SDD y "Fuera de alcance" del CLAUDE.md (hoy excluye el panel admin). **Respuestas de Ferro (2026-12-18):** (a) código de un solo uso a su correo **más** su PIN; sesión de **14 días** en su dispositivo. (b) Confirmar una transferencia **y** enviar un plan piden el PIN, aun con la sesión iniciada. (c) De acuerdo con las definiciones de activo, inactivo y pendiente de plan. (d) Sigue recibiendo los avisos de transferencias, de pruebas recibidas y el resumen diario; **deja de recibir el recordatorio por cliente de "pendiente de plan"** del cron diario, porque los pendientes se ven en el panel. (e) Los PDF de los planes **no se guardan**. Propuesta original: (a) inicio de sesión con un código de un solo uso a su correo **más** su PIN actual, sesión de 30 días en su dispositivo (cookie `httpOnly`, solo el hash en la BD, cerrar sesión y cerrar todas las sesiones); un solo correo autorizado por variable de entorno y la misma respuesta para cualquier otro correo. (b) Dentro de la sesión, enviar un plan no pide PIN; confirmar una transferencia sí (activa el servicio sin un pago de Stripe). (c) Definiciones: activo = mes pagado vigente; inactivo = pagó alguna vez y hoy no tiene mes pagado vigente; pendiente de plan = activo sin plan para su mes o bloque (Fase 9). (d) Qué correos a Ferro se quedan cuando exista el panel. (e) Si los PDF enviados se guardan para verlos en el historial (B21 decía que no). **Diseño y flujo del panel (2026-12-19, tras ver la Fase 9):** el panel construido en la Fase 9 queda como base del diseño **y** del flujo de las fases siguientes (ficha en su propia página, fila con nombre y botón de WhatsApp, pestañas y búsqueda mientras se escribe). El mockup ya no es la base: queda solo como referencia de qué debe hacer cada pantalla, y lo que se construye lo dicen el PLAN, el SRS y el SDD. **Mockup aprobado como base de la Fase 9 (2026-12-17):** canvas "Mockup del panel de Ferro" en Claude (https://claude.ai/artifact/DsFhdFaZJe2zbK18DyEAiY, privado de quien lo creó; se comparte desde Claude), con 10 pantallas en escritorio y celular: inicio de sesión (correo → código + PIN, "Recordar 30 días"), Clientes (filtros Pendientes de plan, Activos, Inactivos y Todos; búsqueda; ficha con historial y "Registrar y enviar plan": fecha, duración del bloque, PDF, mensaje opcional y casilla de envío por correo), Transferencias (Por confirmar, Confirmadas y Vencidas; confirmar con PIN, sin rechazar), Pruebas iniciales (Esperando pruebas, resaltado desde 5 días hábiles, con reenviar enlace y WhatsApp; Recibidas, con resultados y comparación con las pruebas anteriores) y el formulario del cliente por programa (guardar avance, convertidor de kilos a libras, corregir hasta recibir el plan). Escritorio con menú lateral; celular con barra inferior. Logo horizontal oficial (`public/logos/hm-logo-horizontal-v2.png`). Lo que propone el mockup y queda por confirmar con Ferro: "Activos" incluye a los pendientes de plan; la etiqueta del plan cuenta los días desde que llegan las pruebas ("Cliente nuevo · 2 días sin plan", "Su bloque termina el 18 dic", "Regresó · 1 día sin plan"); las pantallas de Transferencias y Pruebas son de las Fases 12 a 14, no de la 9. Texto original (2026-12-10): **no entraba en el MVP**. Hoy Ferro trabaja con enlaces de su correo (resumen diario, confirmación de transferencias, registro de entregas) y PIN en lo que mueve dinero o le envía correo a un cliente. En la v2, un panel solo para Ferro con inicio de sesión **sin contraseña** (código de un solo uso a su correo, como la verificación OTP de los clientes): lista de pendientes, historial por cliente (bloques, resultados de pruebas, planes enviados) y entregas. Los clientes siguen sin cuentas (fuera de alcance). Se retoma cuando Ferro tenga más de 20 a 30 clientes activos, necesite consultar historial seguido o el PIN repetido le estorbe. Mientras: Ferro activa la verificación en dos pasos en su correo, porque su bandeja concentra los enlaces; la lógica se mantiene en `services/` para que el panel la reutilice |
| 21 | Pruebas iniciales, entrega del plan por bloques y resumen diario | — | **Los bloques con duración y sus correcciones (puntos 4 y 6) están implementados en A44 (2026-12-21), el envío del PDF (punto 5) en A45, los formularios de pruebas en A47 y cuándo se piden en A48 (2026-12-22); el resumen diario (punto 3), en A49 (2026-12-23): resuelto.** **Diseño aprobado por Ferro (2026-12-10).** Al implementarlo se integra como decisión en A y en el SRS/SDD, y cambia el alcance (hoy "PDFs de rutinas" está fuera). (1) El correo de bienvenida explica los siguientes pasos y adjunta la guía de pruebas del programa; el cliente registra sus resultados en un **formulario por programa** (no sube archivos), puede guardar avance y corregir hasta recibir su plan; Ferro recibe un correo con la tabla de resultados. (2) Ferro no recibe avisos de un cliente nuevo hasta que llegan sus pruebas. (3) Un **resumen diario** (lunes a viernes, 8:05, solo si hay algo) reemplaza al recordatorio por cliente: "Necesitan plan" (nuevos con pruebas y bloques que terminan en 3 días hábiles o menos, solo clientes con mes pagado vigente) y "Esperando pruebas iniciales" (informativo, con WhatsApp). (4) Al registrar la entrega, Ferro indica la **duración del bloque** (1 a 12 semanas); el bloque empieza en la entrega o al terminar el bloque vigente; un cambio de programa espera a que termine el bloque. (5) Ferro puede **adjuntar el PDF del plan** (con su PIN) y el cliente lo recibe por correo con un botón de WhatsApp; el PDF no se guarda. (6) Correcciones: solo el bloque más reciente; "Quitar este registro" con confirmación; queda en la bitácora. Respuestas de Ferro (2026-12-11): (a) el programa se llama **HM RUN** (el PDF dice "HM RUNNING": es lo mismo y se queda así, 2026-12-21; las tres guías ya enviadas son las definitivas). (b) Formularios: HM RUN = tiempo de 5 km y fecha de la marca (el ritmo medio lo calcula el sistema); HM STRENGTH = carga en 5 repeticiones de sentadilla, press de banca, peso muerto con barra hexagonal y overhead press; HM COMPLETE = 5 km, RowErg y SkiErg (1,000 m) y las mismas cuatro cargas. Todos los campos son obligatorios. Cargas en **libras** (con un convertidor opcional desde kilos; se guarda en libras). La marca de 5 km puede tener **como máximo 2 semanas**, de preferencia de la semana de las pruebas. Las pruebas cambian poco: se definen en configuración. (c) **Un recordatorio automático** al cliente sin pruebas, a los **2 días naturales** del pago. (d) Se piden pruebas cuando el cliente es nuevo, **cambia de programa** (las del programa nuevo) o **regresa después de un mes o más** sin mes pagado; quien paga mes con mes sin interrupción (suscripción o pago único) no las repite. (e) En un cambio de programa, el plan nuevo toca cuando llegan las pruebas **y** termina el bloque vigente. (f) "Esperando pruebas": se resalta desde **5 días hábiles** y el cliente sale de la lista cuando termina su mes pagado sin enviarlas. (g) Los resultados se conservan mientras el cliente esté activo (historial completo, útil para el panel de B20) y se **borran automáticamente 12 meses después de su último mes pagado**, o antes si lo pide (B19); va en el aviso de privacidad |
| 22 | Aviso a Ferro de cada nuevo inicio de sesión en el panel | Después de la Fase 9 | **Pendiente, para después (2026-12-18).** Idea: cada inicio de sesión desde un dispositivo nuevo le manda a Ferro un correo ("Alguien entró a tu panel desde un dispositivo nuevo") con un botón para cerrar todas las sesiones, para enterarse al momento si no fue él. Falta decidir qué cuenta como dispositivo nuevo y qué datos lleva el aviso. No entra en la Fase 9; recomendación aparte: verificación en dos pasos en el correo de Ferro y un PIN difícil de adivinar |
| 23 | Pestaña "Activos" del panel: ¿sin los pendientes de plan? | — | **Pendiente, por decidir con Ferro (2026-12-22).** Hoy "Activos" son todos los que tienen un mes pagado vigente, también los que esperan plan (B20 c, A43), así que un cliente puede salir en las dos pestañas. Idea: mostrar ahí solo a los que ya tienen plan, para que cada cliente activo salga en una sola. En contra: ya no habría un conteo directo de clientes activos. Propuesta si se hace: llamarla "Al día" (activos que todavía no necesitan otro plan) y dejar solo en "Pendientes de plan" a quienes les quedan 3 días hábiles o menos. No requiere migración |
| 24 | ¿Desde cuándo cuentan los 3 a 5 días hábiles de la entrega del plan? | Antes de publicar la Fase 13 | **Resuelta en A48 (2026-12-22):** desde que el cliente envía sus pruebas, si se le pidieron; desde el pago, si no |
| 25 | Editar y eliminar datos de clientes desde el panel | Fase 15, parte 2 | **Editar, implementado en A50 (2026-12-23). Eliminar sigue sin construir** hasta definir lo que falta. Propuesta original: Editar nombre y WhatsApp con la sesión; el correo, con el PIN y un código al correo nuevo, porque es la identidad del cliente (hoy, con el script de A35). Pagos, contratos y fechas no se editan. Eliminar significa anonimizar (B19), con el PIN, y no se permite con una suscripción activa, un mes vigente o una contratación pendiente. **Falta definir:** qué datos se conservan y por cuánto tiempo (contador o abogado) y qué hacer con lo que quede en la bitácora y en los correos ya enviados |
| 26 | Recordatorios de renovación (pago único y transferencia) | — | Resuelto en A51 (Fase 16, 2026-12-29): correos 3 días antes de que termine el mes y 3 y 7 días después si no renueva; automáticos; con un enlace al final para dejar de recibirlos. No le llegan a quien ya estaba inactivo al publicar |
| 27 | Cupo y lista de espera de clientes | Fase 17 | **Resuelto en A53 (Fase 17, 2026-12-30).** Decidido: 10 clientes y 5 amigos con un cupón de cortesía; sin lugar no se cobra y se ofrece la lista; aviso por correo al liberarse un lugar; Ferro puede admitir a quien quiera; el cupón solo se escribe en Stripe al pagar; casilla "Es mi amigo" al admitir. **Respuestas de la dueña del proyecto (2026-12-28):** (a) a quien se le terminó el mes y no ha renovado se le guarda su lugar 7 días y se libera el día 8, un día después del último recordatorio de B26; (b) quien recibe el aviso tiene 48 horas para pagar; (c) una transferencia sin confirmar ocupa lugar; (d) Ferro puede admitir a un sexto amigo si quiere; (e) Ferro cambia el 10 y el 5 desde el panel, con el PIN. **Cupón (2026-12-28):** el de amigos es del 100 % "para siempre", sin límite de usos en Stripe. Es un mismo código que solo se da a los amigos de Ferro, uno por amigo; si uno cancela, puede volver a usarlo. En esto reemplaza al código de un solo uso por persona de A34. No conviene ponerle un límite de usos en Stripe: no devuelve el uso de quien se va. El límite de 5 lo lleva el panel. **Riesgo aceptado:** con lugares de clientes libres, un sexto amigo puede entrar sin que Ferro lo admita; se ve como "6 de 5". **Invitar amigo (2026-12-29):** para que un amigo no espere con los lugares de clientes llenos, Ferro registra su correo en el panel; al verificarlo, pasa directo al pago. No hay un botón de "soy amigo" en la página, porque cualquiera podría usarlo. La invitación le manda un correo con los pasos, sin escribir el código del cupón: se lo da Ferro, para que no lo use otra persona si el correo se reenvía. Propuesta: la invitación no vence sola; Ferro la quita. **Suscripción con cobro fallido (confirmado, 2026-12-28):** tras los 3 intentos en 3 días (A32) se cancela, y su lugar se guarda igual que en el pago único: se libera el día 8 desde que terminó su último mes pagado. En Stripe había un tercer reintento a los 7 días, que habría cobrado después de liberar el lugar; la dueña del proyecto lo quitó. **Suscripción cancelada por el cliente (2026-12-28):** su lugar se libera el día en que termina su mes pagado, sin los días de espera (confirmado). Es cuando la cancelación surte efecto (RF-19): hasta entonces sigue activo y puede reactivarla. Si se cancela en Stripe con efecto inmediato, se libera en ese momento |
