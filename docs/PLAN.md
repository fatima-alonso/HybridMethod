# Plan de desarrollo — THE HYBRID METHOD (MVP)

Basado en SRS v1.22 y SDD v1.33 (ya incluyen las decisiones A1–A12, A14–A37 y A42–A53). Una fase por sesión de Claude Code → un PR por fase.
Estado: ⬜ pendiente · 🟡 en curso · ✅ terminada

Desde el 2026-11-24 ninguna fase está bloqueada por una decisión: Ferro respondió B1–B12 (DECISIONS A17–A22).
Lanzado el 2026-12-06 en `https://hybrid-method.mx` (dominio en GoDaddy, hosting en Vercel).
Todavía sin anunciar. Las Fases 9 a 14 agregan el panel de Ferro (DECISIONS B20, adelantado el 2026-12-15) y el diseño
aprobado por Ferro el 2026-12-10 (DECISIONS B21): entrega del plan por bloques, envío del plan en PDF, pruebas iniciales
y resumen diario. La Fase 15 agrega editar y eliminar datos de clientes (DECISIONS B25). Como ya hay producción, cada fase se prueba en staging antes de publicarse.

---

## Fase 0 — Base del proyecto ✅
- Next.js + TypeScript estricto + Tailwind + ESLint + Prettier + Vitest.
- Estructura de carpetas del SDD §4. `src/lib/config.ts` que lee y valida variables de entorno con Zod.
- `.env.example` del SDD §9.1, más `FERRO_APPROVAL_PIN_HASH` y `OTP_SESSION_SECRET` (DECISIONS A4, A7). Scripts: `dev`, `build`, `lint`, `typecheck`, `test`.
- Tema de Tailwind con los colores y tipografía de marca. README con instrucciones de arranque.
- GitHub Action que corre lint, typecheck y pruebas en cada PR.

**Listo cuando:** `npm run build` pasa y la CI está en verde.

**Resultado (2026-11-23):** Next.js 16 (App Router) + React 19 + TypeScript estricto + Tailwind v4 + ESLint + Prettier + Vitest.
`src/lib/config.ts` con pruebas (política por entorno en DECISIONS A9) y validación al arrancar en `src/instrumentation.ts`.
Tema de marca en `src/app/globals.css` (`ink`, `bone`, `volt`, `font-display`; tipografía en DECISIONS A10).
CI en `.github/workflows/ci.yml` (formato, lint, typecheck, pruebas y build). La página `/` es un placeholder hasta la Fase 1.

## Fase 1 — Landing page ✅ (RF-01, RF-02, RF-03, RNF-02, RNF-04, RNF-05)
- Secciones del SRS §4.2: Hero, About Me, Our Programs, How It Works, Pricing,
  Athlete Application (solo la UI por ahora), FAQ & Contact, footer.
- Los tres programas (HM RUN, HM STRENGTH, HM COMPLETE) desde un solo archivo de datos,
  sin duplicar precios en el código.
- El CTA de cada programa lleva al formulario con ese programa preseleccionado (RF-03).
- Botón flotante/enlace de WhatsApp con el número de `FERRO_WHATSAPP_NUMBER`.
- Textos e imágenes de relleno marcados claramente para que la marca los reemplace.
- Responsive, accesible (contraste, alt, foco) y buen Lighthouse en móvil.

**Resultado (2026-11-23):** secciones del SRS §4.2 + footer en `src/components/{landing,programs,forms,layout}`.
Programas desde `src/content/programs.ts` y textos en `src/content/landing.ts` (DECISIONS A12). Formulario con
validación Zod compartida (`src/lib/validations.ts`, formato de WhatsApp en A11) y preselección por `?programa=`.
El envío del formulario aún no llama al servidor (Fase 3). Páginas provisionales `/privacidad` y `/condiciones`.
Logo oficial en el header (horizontal) y el footer (apilado), y favicon con el símbolo HM (originales en `docs/brand/`).
Lighthouse móvil (build local): rendimiento 96, accesibilidad 100, buenas prácticas 100, SEO 100.

## Fase 2 — Base de datos y servicios ✅ (RF-16, RNF-07, SDD §5)
- `schema.prisma` con Customer, Program, Contract, Payment, Subscription, TransferApproval,
  OTPVerification, WebhookEvent, y un AuditLog para operaciones sensibles (SRS §10).
  **Aplicar DECISIONS A1–A3 y A8:** sin `country`; Contract N:1 Program; estados de Contract sin `paid`;
  Program con `stripePriceIdOneTime` y `stripePriceIdRecurring`; TransferApproval con `pinAttempts`.
- Restricciones UNIQUE (email normalizado, `Contract.reference`, `stripeEventId`), FKs, Decimal.
- Máquina de estados del contrato en `contract.service` con pruebas de transiciones válidas e inválidas.
- Seed con los tres programas. La landing lee los programas de la BD.
- Servicios base (`customer`, `contract`) con transiciones de estado controladas y pruebas.
- Generador de referencias `HM-AAAA-NNNNNN` seguro ante concurrencia.

**Resultado (2026-11-23):** Prisma 7 (`prisma-client` + `@prisma/adapter-pg`) con las nueve entidades del SDD §5
en `prisma/schema.prisma` y una migración inicial con la secuencia de referencias y restricciones CHECK.
Servicios en `src/services/`: `contract` (máquina de estados compare-and-set, referencias, vencimiento),
`customer` (alta o actualización atómica por correo normalizado), `program` (lectura para la landing y seed)
y `audit`. La landing lee los programas de la BD con caché de 5 minutos y usa el catálogo si no hay BD.
Pruebas unitarias y de integración con PostgreSQL real (`TEST_DATABASE_URL`, también en la CI), incluidas
creaciones y activaciones simultáneas. Decisiones de implementación en DECISIONS A14.
WhatsApp de cualquier país con selector de lada (México por defecto), validado con `libphonenumber-js` y guardado
en E.164 (DECISIONS A15, resuelve B13).

## Fase 3 — Formulario, verificación de correo y transferencia ✅ (RF-04, RF-05, RF-06, RF-09, RF-10, RF-15, RF-13 parcial)
- `email.service` con Resend (o registro en consola en desarrollo).
- Formulario con validación en cliente y servidor (Zod compartido): nombre, correo,
  WhatsApp, programa y aceptación de la política de privacidad.
- **Verificación OTP siempre, antes de crear el contrato (DECISIONS A4):**
  `POST /api/verification/request` y `/confirm`, con respuesta idéntica exista o no el correo, hash,
  10 min, 5 intentos, reenvío cada 60 s y rate limit. Tras verificar se emite una sesión de verificación
  de corta duración (cookie httpOnly firmada) que autoriza crear el contrato.
- Selección de método de pago (los de Stripe se muestran deshabilitados hasta la Fase 5).
- `POST /api/transfers`: exige la sesión verificada, crea o asocia el cliente, crea el contrato
  `pending_payment` y la referencia.
- Pantalla de transferencia pendiente con la referencia y un botón `wa.me` con mensaje prellenado.
- Plantillas de correo: código OTP para el cliente y Transfer Pending para Ferro.

**Resultado (2026-11-24):** `POST /api/verification/request`, `/confirm` y `POST /api/transfers` en `src/app/api/`,
con la lógica en `verification.service`, `transfer.service` y `email.service` (Resend o consola, plantillas en
`src/services/email/`). Sesión de verificación firmada en `src/lib/verification-session.ts`, criptografía en
`src/lib/crypto.ts` y rate limit en PostgreSQL (`src/lib/rate-limit.ts`, tabla `rate_limit_buckets`).
Flujo en la landing (`src/components/checkout/`): formulario → código (reenvío a los 60 s) → método de pago
(Stripe deshabilitado) → transferencia pendiente con referencia y botón `wa.me`. El enlace privado de Ferro se
genera en esta fase porque va en el correo Transfer Pending; su pantalla y la confirmación con PIN son de la
Fase 4. Decisiones de implementación en DECISIONS A16. Se corrigió el desbordamiento horizontal del campo de
WhatsApp en celulares. Pruebas: unitarias, de BD (servicios, rate limit y rutas, incluidas las de seguridad del
SDD §12.3 que aplican: sin sesión, cookie falsificada, enumeración de correos, precio manipulado) y de interfaz
del flujo.

## Fase 4 — Ajustes de modelo, confirmación de transferencias y entrega del plan ✅ (RF-11, RF-12, RF-20, RF-22, RF-23, RN-02, RN-04, RN-05, RN-07, RN-13)
- **Migración (DECISIONS A18–A20, SDD §5.3):** `Program.subscriptionPrice`; entidades ServicePeriod y
  PlanDeliveryLink; estados `scheduled` y `expired` con sus transiciones; `Contract.lastActivityAt`; índice único
  parcial de un pendiente por cliente.
- Catálogo y seed con `subscriptionPrice` (prueba de −10 %). La landing muestra los dos precios y deja de decir
  "el mismo precio en cualquier modalidad"; se quita la nota "[Pendiente] Confirmar si el precio incluye IVA".
- (El token ya se genera en la Fase 3: `createTransferApproval` en `transfer.service`, solo hash, 7 días.)
- **Aplicar DECISIONS A5 y A7.** Script `npm run hash-pin` para generar `FERRO_APPROVAL_PIN_HASH`.
- `GET /transfer/confirm/[token]`: pantalla de solo lectura (`noindex`, `no-referrer`) con los datos del
  contrato, un campo de PIN y los botones "Sí, confirmar pago" / "No, regresar" (este último no hace POST).
- `POST /api/transfers/confirm` con `{ token, pin }`: valida el token, el PIN y que el contrato siga
  en `pending_payment`; en una sola transacción marca el token como usado, crea el Payment, el ServicePeriod (un
  mes desde la confirmación) y su botón de entrega, activa el contrato y escribe la auditoría (IP, user-agent).
  Después envía Transfer Confirmed + Welcome (cliente) y Payment Received con todos los datos del cliente y el
  botón "Registrar entrega del plan" (Ferro). Con 5 PIN incorrectos, el token se invalida.
- **Entrega del plan, solo referencia (SDD §7.8, DECISIONS A19):** `delivery.service`,
  `GET /plan/entrega/[token]` (solo lectura) y `POST /api/plan-delivery/confirm` (guarda la fecha elegida, hoy por defecto, y
  muestra "Fecha de entrega del plan confirmada"). Sin PIN; cada botón vence a los 7 días.
- `GET /api/cron/daily` con `CRON_SECRET`: vencimientos, `scheduled → active`, `active → completed`,
  recordatorios de entrega de lunes a viernes (uno por cliente, cada uno con botón nuevo) y purga del rate limit.
- Manejo de enlace expirado, enlace usado y contrato ya pagado. Forma de regenerar el enlace, también para un
  contrato vencido (pago tardío, DECISIONS A20).
- Pruebas de seguridad del SDD §12.3 relacionadas con tokens.

**Avance (2026-11-24), PR de la confirmación de transferencias.** Hecho: `npm run hash-pin` (bcrypt, PIN de 6 a 12
dígitos, hash escapado para `.env`); `GET /transfer/confirm/[token]` (solo lectura, `noindex`/`no-referrer`);
`POST /api/transfers/confirm` (cada intento de PIN se cuenta antes de compararlo; al quinto error se invalida el
enlace; en una transacción: enlace usado, Payment, contrato `active` con un mes desde la confirmación y auditoría
con IP y user-agent; después Transfer Confirmed, Welcome y Payment Received); `POST /api/transfers/regenerate`,
ofrecida en la misma página; Welcome con el aviso de entrega en 3 a 5 días hábiles; formulario de inscripción y de Ferro sin envío nativo (nada en la URL). Decisiones en
DECISIONS A23. Pruebas unitarias, de servicio y de rutas (SDD §12.3).

**Resultado parte 2 (2026-11-25).** Migración (dos archivos) con `subscriptionPrice`, ServicePeriod, PlanDeliveryLink,
estados `scheduled` y `expired`, `lastActivityAt` e índice único de un pendiente por cliente; catálogo y seed con el
precio de suscripción (prueba de −10 %). Reglas de contratación en `contract-request.service` (vencer pendientes,
suscripción activa, reutilizar / "¿continuar o cambiar?", un mes por adelantado) y `GET /api/contracts/pending`.
La confirmación de transferencias crea el ServicePeriod y su botón de entrega, acepta pagos tardíos y deja
`scheduled` los meses pagados por adelantado. Entrega del plan: `GET /plan/entrega/[token]` (solo lectura) y
`POST /api/plan-delivery/confirm`. `GET /api/cron/daily` con `CRON_SECRET` y `vercel.json`: vencimientos,
`scheduled → active`, `active → completed`, recordatorios en días hábiles (sin festivos de la LFT) y purga del rate
limit. La landing y el paso de pago muestran el precio con suscripción. Decisiones en DECISIONS A25. Pruebas
unitarias (calendario, estados, catálogo, correos, interfaz) y con PostgreSQL (reglas A20, periodos, entrega,
recordatorios, cron y rutas).

## Fase 5 — Pago único con Stripe ✅ (RF-07, RN-10, RN-11)
- `POST /api/checkout` en modo `payment` (exige la sesión verificada), con el precio tomado de la BD
  (`stripePriceIdOneTime`) y una comprobación de que el importe en Stripe coincide con `monthlyPrice`.
- `POST /api/webhooks/stripe` con verificación de firma, registro en WebhookEvent e idempotencia.
  Solo se escuchan los eventos de DECISIONS A6.
- Payment + ServicePeriod + contrato `active`; correos Purchase Confirmation y Welcome (cliente) y Payment
  Received con el botón de entrega (Ferro), construido en la Fase 4.
- Páginas de éxito y cancelación que solo informan, sin confirmar nada.
- Pruebas con Stripe CLI (`stripe listen`) y webhooks duplicados o con firma inválida.

**Resultado (2026-11-25).** `npm run stripe:sync` crea en Stripe un Product y dos Prices por programa (por
`lookup_key`) y guarda sus IDs en la BD. `POST /api/checkout` (modo `payment`) con la sesión verificada: comprueba el
Price contra Stripe antes de crear el contrato, aplica las reglas de A20, reutiliza la sesión abierta, expira la
anterior al cambiar el pendiente y crea el cliente de Stripe una sola vez. `POST /api/webhooks/stripe`: firma con el
body crudo, WebhookEvent con bloqueo de fila (entregas repetidas o simultáneas sin efectos, reintento tras un error),
Payment + ServicePeriod + botón de entrega + contrato `active`/`scheduled` (pago tardío incluido), cobro adicional
con aviso a Ferro y pago asíncrono fallido (el contrato sigue pendiente, B15 resuelta). Correos Purchase Confirmation, Welcome y
Payment Received (compartidos con la transferencia). El formulario de pago de Stripe va incrustado en la landing
(Embedded Checkout) y regresa a `/pago/exito`, que solo informa. Por decisión de Ferro se cobra mes con mes: con un mes
vigente no se puede contratar otro (`409 active_period`). Después del PR se cambió al formulario de Checkout Studio
(`ui_mode: form`, tema oscuro, sin pedir el nombre, tarjeta guardada en Stripe). Decisiones en DECISIONS A26–A29. Pruebas: unitarias (importes en
centavos, Prices, plantillas, interfaz) y con PostgreSQL + un Stripe en memoria + firmas reales del SDK (checkout,
reglas, firma inválida, duplicados, simultáneos, fuera de orden, pago asíncrono, pago tardío, mes vigente, error y
reintento). La prueba con la Stripe CLI contra la cuenta de prueba queda documentada en el README (necesita las
claves de la cuenta).

## Fase 6 — Suscripciones y renovaciones ✅ (RF-08, RF-17, RF-18, RN-03, RN-14)
- Checkout en modo `subscription` con `stripePriceIdRecurring` (importe = `subscriptionPrice`).
  `customer.subscription.*` solo sincroniza el estado.
- `invoice.paid` es la única fuente de los Payment (el primer pago y las renovaciones): crea un ServicePeriod en
  y su botón de entrega con el periodo de la factura, extiende el contrato y avisa a Ferro (Renewal Successful
  con botón en las renovaciones). Stripe cobra mes con mes desde el primer pago.
- `invoice.payment_failed` → registrar el fallo, suspender (`payment_failed`) y enviar Payment Failed.
  Tres intentos en días seguidos y cancelación si ninguno pasa (DECISIONS A32; configuración de Stripe en el README).
- Pruebas con Stripe test clocks para simular renovaciones y pagos fallidos.

**Resultado (2026-11-26).** `POST /api/checkout` con `mode: "subscription"` (Price `recurring` comprobado contra
Stripe, `subscriptionPrice`, metadata del contrato en la suscripción) y la opción "Suscripción mensual con tarjeta"
habilitada en la landing, con el mismo formulario incrustado. Webhooks nuevos (`invoice.paid`, `invoice.payment_failed`,
`customer.subscription.created/updated/deleted`) en `stripe-subscription-webhook.service`; cada evento vuelve a leer la
suscripción en Stripe (`subscription.service`), así que tolera duplicados y desorden. `invoice.paid` crea Payment +
ServicePeriod (periodo de la línea de la factura, programa del Price cobrado) + botón de entrega y activa, extiende o
reactiva el contrato; en las renovaciones, Renewal Successful (Ferro) y "Tu suscripción se renovó" (cliente). Cada
intento fallido es un Payment `failed` (índices únicos parciales solo para pagos exitosos); el primer fallo de una
renovación suspende (`payment_failed`) y avisa una vez al cliente y a Ferro. Tres intentos en días seguidos (A32): con el
tercer fallo la app cancela la suscripción en Stripe y el contrato pasa a `cancelled` (los correos de cancelación son de
la Fase 7). Configuración de los reintentos y prueba con
test clocks en el README. Decisiones en DECISIONS A31. Pruebas: unitarias (plantillas, estados de Stripe, periodo de la
factura, interfaz) y con PostgreSQL + un Stripe en memoria que hace de test clock (alta, desorden, duplicados,
renovaciones, cambio de plan, importe 0, fallos y reintentos, cancelación, suscripción duplicada, Stripe caído).

## Fase 7 — Clientes recurrentes, portal y cancelación ✅ (RF-14, RF-15, RF-19, RF-21, RN-08, RN-15)
- Reglas de SDD §7.3 (DECISIONS A20): un solo pendiente por cliente, reutilizar la referencia, aviso
  "¿continuar o cambiar?", vencimiento a los 7 días sin actividad, pago tardío, mes con mes sin pagos por adelantado (A28) y bloqueo
  con suscripción activa. `GET /api/contracts/pending`. (Se puede adelantar.)
- `POST /api/portal` con OTP y Stripe Customer Portal (cancelar al final del periodo, cambiar de plan,
  actualizar tarjeta); webhooks y correos de Subscription Cancelled.

**Resultado (2026-11-27).** Las reglas de SDD §7.3 ya estaban desde las Fases 4–6; se revisaron contra el SDD y se
corrigió "Continuar con el pendiente": cuando el pendiente era de otra modalidad, la página pedía la que el cliente
acababa de elegir y el servidor le decía que eligiera "Cambiar". Ahora pide la modalidad y el programa del pendiente, y
el botón dice cuál ("Continuar con HM STRENGTH · Transferencia"). Portal (DECISIONS A33): página `/suscripcion`
(correo → código → Stripe Customer Portal), enlazada en el pie de página y en los correos de la suscripción, y botón
directo al portal en el aviso de `409 subscription_active`. `POST /api/portal` abre el portal con una suscripción
`active`, `past_due` o `unpaid` y responde igual (`404`) exista o no el correo. Los webhooks comparan la Subscription
antes y después de sincronizar y avisan al cliente y a Ferro, una sola vez: cancelación programada (sigue hasta el
final del periodo), cancelación deshecha, cambio de programa (aplica en la siguiente renovación) y fin de la suscripción
(contrato `cancelled`; texto propio si fue por cobros fallidos). Configuración del Customer Portal en el README.
Pruebas: plantillas, flujo de la página y del aviso de suscripción activa, y con PostgreSQL + el Stripe en memoria
(portal con y sin suscripción, otro correo, `past_due`, terminada, Stripe caído, rate limit; cancelar, deshacer, `cancel_at`,
fin del periodo, cobros fallidos, cambio de programa y eventos repetidos o fuera de orden).

## Fase 7B — Cupones de descuento con tarjeta ✅ (RF-07, RF-08, RN-03, RN-10, RN-11)
Ferro quiere dar descuentos o no cobrarle a algunas personas (2026-11-27). Alcance decidido por la dueña del proyecto:
**pago único y suscripción mensual con tarjeta**, incluido el 100 % (cortesía). La transferencia no lleva cupones. Va
antes del lanzamiento. Se registra en DECISIONS (A34) y en el SRS/SDD al implementarla.
- Ferro crea los cupones y los códigos promocionales en el Dashboard de Stripe: porcentaje o monto fijo, vigencia,
  límite de usos, uno por cliente y, para la suscripción, cuánto dura (solo el primer mes, varios meses o siempre).
  No hay panel propio (fuera de alcance).
  Documentar en el README cómo crear una cortesía (cupón 100 % "para siempre" + código de un solo uso) y cómo
  terminarla.
- **Primero, en modo de prueba:** comprobar que el formulario de Checkout Studio (`ui_mode: form`, DECISIONS A29)
  muestra el campo de código en los dos modos y cómo se comporta un total de $0 (pago único y primer mes de la
  suscripción). Si no muestra el campo, un campo propio en el paso de pago que solo manda el código: el servidor lo
  valida contra Stripe y lo aplica a la sesión (`discounts`); el navegador nunca manda importes (SDD §9.2).
- `POST /api/checkout`: `allow_promotion_codes` en los modos `payment` y `subscription`. Una sesión abierta se
  reutiliza como hoy.
- **Pago único:** con total $0 (`payment_status = no_payment_required`) el contrato se activa igual que con `paid`
  (Payment de importe 0, ServicePeriod y botón de entrega). Hoy esa sesión se ignoraría y el cliente se quedaría sin
  servicio.
- **Suscripción:**
  - Hoy una factura de importe 0 no abre un mes (SDD §7.5). Cambia: una factura en $0 **por un descuento** abre su mes
    como cualquier pago; una en $0 sin descuento (ajustes de Stripe) sigue sin abrirlo.
  - Las renovaciones cobran lo que diga el cupón según su duración; al terminar, el precio normal. Cada mes se
    registra lo cobrado y su descuento.
  - Al cambiar de programa en el portal, el cupón se conserva (comportamiento de Stripe).
  - **Cortesías (decidido el 2026-11-27):** suscripción con un cupón del **100 % "para siempre"** (*forever*) y un
    **código de un solo uso por persona**. **Se pide la tarjeta** (cambió en A54: con el total en $0 solo se pide si el descuento termina) como en cualquier suscripción
    (`payment_method_collection` se queda en `always`; con `if_required`, un cupón de "primer mes gratis" no la
    pediría y el segundo mes fallaría). Se renueva sola en $0 cada mes, con sus correos y el botón de entrega para
    Ferro, y la tarjeta no se cobra. **Ferro la termina a mano** en el Dashboard: cancela la suscripción (aviso de fin,
    sin cobro) o le quita el cupón (desde la siguiente renovación se cobra el precio normal; Ferro avisa antes por
    WhatsApp). No se usan cupones de duración fija para cortesías, para que nunca haya un cobro sorpresa.
  - Avisar a Ferro y al cliente cuando se quita un cupón de una suscripción (hoy no hay correo): la siguiente
    renovación ya cobra el precio normal.
  - Quien no quiera dar su tarjeta: pago único con un código del 100 % (un mes; Ferro da un código nuevo cada mes).
- **El cupón se acumula con el 10 % de la suscripción** (DECISIONS B18, 2026-11-27): Stripe lo aplica sobre el precio
  del Price recurrente, que ya tiene el descuento (20 % sobre $1,080 = $864 al mes en HM RUN). Los correos muestran
  el precio de la suscripción, el descuento del código y el total.
- Registrar el descuento en el Payment (código, cupón y monto descontado; migración). Un cobro menor por un cupón ya no
  se audita como `stripe.amount_mismatch`, sino como `stripe.discount_applied`.
- Correos: Purchase Confirmation, Payment Received, Subscription Renewed y Renewal Successful muestran precio,
  descuento (con el código) y total; con el 100 %, "Cortesía" en lugar del importe.
- Las reglas de contratación no cambian: mes con mes, un solo pendiente, vencimiento a los 7 días.
- Condiciones (`/condiciones`): mencionar los códigos de descuento y cómo aplican a la suscripción.
- Pruebas con el Stripe en memoria: descuento parcial y del 100 % en los dos modos; cupón de la suscripción por un
  mes, varios meses y siempre; renovación en $0 por cupón; cambio de programa con cupón; correos; y que el navegador
  no puede mandar un importe ni un cupón que Stripe no aplicó.

**Resultado (2026-11-27).** DECISIONS A34; SRS v1.11 (RN-16) y SDD v1.19. El SDK de Stripe confirma que el formulario de
Checkout Studio muestra el campo de código cuando la sesión lleva `allow_promotion_codes` (no hizo falta un campo
propio). Probado en local con claves de prueba (2026-11-27): el campo aparece y valida el código; cupones del 100 % y del
20 % en el pago único y en la suscripción funcionan, igual que un cupón por 2 meses y quitarle el cupón a una suscripción
desde el Dashboard (llegan los dos avisos). `POST /api/checkout` acepta códigos en los dos modos y la
suscripción pide siempre la tarjeta. El paso de pago muestra el descuento, el código y "Hoy pagas" con el evento
`change` del SDK. Pago único de $0 (`no_payment_required`) y facturas de $0 por un descuento abren su mes; un pago de $0
sin descuento sigue rechazado por la BD. El Payment guarda lo cobrado, el descuento y el código (migración
`payment_discounts`); se audita `stripe.discount_applied` sin marcar el cobro como importe distinto. La Subscription
recuerda si tiene cupón y avisa al cliente y a Ferro cuando lo pierde. Correos con precio, descuento y total o
"Cortesía". Condiciones y README (cómo crear cupones y cortesías). Pruebas con PostgreSQL y el Stripe en memoria
(descuento parcial y del 100 % en el pago único, código ilegible, cortesía para siempre, acumulado con el 10 %, cupón de
varios meses, cupón quitado, cancelación programada), restricción de la BD, plantillas e interfaz.

## Fase 7C — Revisión de seguridad ✅ (RNF-01, SDD §9, §12.3)
Decidido el 2026-12-04: revisar el código antes de desplegar (Fase 8), para que lo que se encuentre se corrija antes de
que haya clientes y datos reales. Se hace sobre `main` con la Fase 7B ya fusionada.
- **Acceso a datos:** nadie ve ni cambia datos de otro cliente por conocer su correo o una referencia (sesión de
  verificación OTP y su cookie, `/api/portal`, `/api/contracts/pending`, `/api/transfers`, `/api/checkout`).
- **Pagos:** firma e idempotencia de los webhooks, que el navegador no decida importes, Price IDs ni cupones, pagos de
  $0, cobros duplicados y pagos tardíos.
- **Enlaces privados y códigos:** confirmación de transferencias con PIN, botón de entrega del plan, OTP: aleatorios
  seguros, solo el hash guardado, un solo uso, expiración y límite de intentos.
- **Abuso:** rate limits (OTP, checkout, transferencias, portal, PIN, entrega), enumeración de correos, el cron con su
  secreto.
- **Datos personales:** qué se guarda en AuditLog y en los logs, qué va en los correos y en las respuestas de la API.
- **Navegador:** encabezados de seguridad (CSP, HSTS, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`), cookies
  (`HttpOnly`, `Secure`, `SameSite`) y CSRF en las rutas `POST`.
- **Dependencias y secretos:** `npm audit`, secretos en el repositorio o en el historial, `.env.example` al día, scripts
  (`customer:change-email`, `stripe:sync`) con sus protecciones para producción.
- Revisar que las pruebas de seguridad de SDD §12.3 estén cubiertas y agregar las que falten.
- Entregable: un reporte con los hallazgos por gravedad (crítico, importante, menor) y las correcciones con sus pruebas
  en el PR de la fase. Las decisiones nuevas, en DECISIONS.

**Resultado (2026-12-04).** DECISIONS A36, SDD v1.20. Sin hallazgos críticos; las pruebas de SDD §12.3 ya estaban
cubiertas. Cambios: encabezados de seguridad en todo el sitio (HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`,
`Permissions-Policy`, sin `X-Powered-By`) y CSP en Report-Only (se hace obligatoria en la Fase 8); `/api/portal` exige
JSON; el cron borra los códigos de verificación un día después de vencer; `cross-spawn` actualizado (`npm audit` sin
vulnerabilidades); el README pide códigos de cortesía con una parte al azar y vencimiento. Pruebas de los encabezados,
del 415 del portal y de la limpieza de códigos.

## Fase 8 — Lanzamiento ✅ (RNF-01, RNF-03, RNF-08, SDD §11)
- Versión final de privacidad y condiciones (hay un borrador desde el 2026-11-24, DECISIONS A22): datos del
  responsable y revisión legal.
- Metadatos SEO, Open Graph, favicon, sitemap y página 404.
- Vercel (staging y producción) con el cron diario, Neon, Prisma Migrate en el deploy, webhook de producción en
  Stripe, Customer Portal configurado, dominio de GoDaddy apuntado a Vercel y remitente verificado en Resend.
- Stripe en modo live: claves live en Vercel, `npm run stripe:sync -- --live`, endpoint de webhook de producción (su
  `whsec_` en Vercel), OXXO desactivado y recibos de Stripe activados (DECISIONS A26).
- Revisión de seguridad de la configuración en staging, antes de producción (complementa la Fase 7C): variables de
  entorno en Vercel (claves live solo en producción, `STRIPE_WEBHOOK_SECRET`, hash del PIN de Ferro, `CRON_SECRET`),
  acceso a Neon, HTTPS y dominio, el cron exige su secreto, Customer Portal y reintentos configurados en Stripe live.
- Pasar la CSP de `Content-Security-Policy-Report-Only` a `Content-Security-Policy` (DECISIONS A36) después de recorrer
  en staging los tres flujos de pago con la consola del navegador abierta sin violaciones.
- Seguridad de la cuenta de Stripe (fuera del código, complementa la Fase 7C):
  - **Verificación en dos pasos** en todas las cuentas con acceso al Dashboard, y solo las personas necesarias, con el
    rol mínimo. Quien entra puede crear cupones del 100 %, cancelar suscripciones o ver datos de clientes.
  - Claves live solo en las variables de entorno de producción de Vercel, nunca en archivos ni en mensajes.
  - Para la app en Vercel, una **clave restringida** (`rk_live_…`) con solo los permisos que usa: Checkout Sessions
    (escritura), Customers (escritura, para crearlos), Prices (lectura, para comprobar el precio antes de cobrar),
    Subscriptions (escritura: leerlas y cancelarlas al agotarse los cobros), Customer Portal (escritura) y Promotion
    Codes (lectura). Comprobar en staging los
    tres flujos, el portal y los cupones con esa clave. Los scripts que corre quien mantiene el sistema
    (`stripe:sync`, que crea productos y precios, y `customer:change-email`) pueden necesitar más permisos: usarlos con
    su propia clave, solo en su computadora.
  - Webhook de producción solo con los eventos que la app usa (`STRIPE_WEBHOOK_EVENTS` en `src/lib/stripe.ts`) y su
    `whsec_` solo en Vercel.
  - Confirmar que Radar (protección contra fraude) y 3D Secure siguen con la configuración por defecto de Stripe.
- Prueba de punta a punta de los tres flujos en staging, incluida la entrega del plan.

**Avance (2026-12-04).** DECISIONS A37, SDD v1.21. Hecho en el código: metadatos SEO con plantilla de títulos, Open
Graph con imagen de 1200×630, `sitemap.xml`, `robots.txt` y página 404 (el favicon ya existía); migraciones en el deploy
(`vercel-build`, con `DIRECT_DATABASE_URL` opcional para Neon); `STRIPE_SECRET_KEY` acepta la clave restringida
`rk_…`; la CSP pasa a obligatoria con `CSP_MODE=enforce`, sin otro PR. Los pasos fuera del código (Vercel, Neon,
Stripe live, Resend, GoDaddy, revisión de seguridad en staging, CSP, prueba de punta a punta) están en
`docs/LANZAMIENTO.md`. Falta: la revisión legal de privacidad y condiciones (los datos del responsable ya están, DECISIONS A40), y seguir
esa guía.

**Resultado (2026-12-06).** El sitio está en producción en `https://hybrid-method.mx` (DECISIONS A37–A41). Staging en
Vercel (rama `staging`, Preview) con su base de Neon y el sandbox de Stripe; los cuatro flujos probados ahí (pago único,
suscripción con cupón y portal, transferencia con PIN y entrega del plan). Producción con su propia base, Stripe live
(clave restringida, webhook, precios de `stripe:sync -- --live`, Customer Portal, reintentos, Radar Lite, Apple Pay con
el dominio registrado), Resend con el dominio verificado y Google Workspace (SPF, DKIM y DMARC en PASS). Revisión de
seguridad en producción: HTTPS y redirecciones (`www` y `http`), HSTS, CSP obligatoria, `X-Frame-Options`, cron `401`
sin secreto y webhook `400` sin firma. Pago de prueba en live con un cupón del 100 % y datos de prueba borrados.

Pendiente después del lanzamiento (no bloquea): Vercel Pro (el plan Hobby no permite uso comercial); revisar al día
siguiente que el cron diario corrió con `200`; revisión legal de privacidad y condiciones; un plan de Neon con más
historial para restaurar; verificación en dos pasos en todas las cuentas; el script `customer:erase` (B19) cuando
llegue la primera solicitud; actualizar Node 22 antes de abril de 2027.

---

## Cómo trabajamos las Fases 9 a 14
- **Una fase por sesión y un PR por fase.** Cada fase deja el sistema funcionando, aunque las siguientes no existan.
- **Orden (2026-12-15):** primero el panel de Ferro, porque lo pidió para dejar de trabajar con correos; después cada
  pieza de B21 se construye directamente en el panel en lugar de en páginas sueltas abiertas desde el correo. Los
  enlaces de correo que ya existen (confirmar transferencia, registrar entrega) siguen funcionando hasta la Fase 14.
- **Lógica en `services/`:** el panel solo llama a los servicios que ya usan los enlaces (RNF-06).
- **Diseño:** DECISIONS B20, B21 y las maquetas aprobadas. Al implementar cada fase, lo que entra pasa de B a una decisión
  en A, y se actualizan el SRS y el SDD en el mismo PR.
- **Producción:** cada migración debe correr sobre la base de producción sin perder datos. Antes de fusionar, la fase se
  prueba en staging y después se publica.
- **Antes de terminar cada fase:** `npm run lint`, `npm run typecheck` y `npm test` sin errores; marcar el estado aquí e
  indicar en el PR qué RF/RN cubre.

## Fase 9 — Inicio de sesión de Ferro y panel de clientes ✅ (RF-23, RF-24, RF-25)
Ferro entra a `/panel` y ve a sus clientes sin depender del correo.
- **Decisiones de Ferro:** DECISIONS B20, respuestas (a) a (e) del 2026-12-18.
- **Diseño:** el mockup de DECISIONS B20 (2026-12-17). En esta fase entran el inicio de sesión y la pantalla de Clientes
  (escritorio y celular); Transferencias y Pruebas iniciales llegan en las Fases 12 a 14.
- **Inicio de sesión (solo Ferro):** correo autorizado por variable de entorno (en `.env.example`), código de un solo uso
  a ese correo (reutiliza la lógica de `verification.service`: aleatorio seguro, solo el hash, expiración, un uso,
  rate limit) y su PIN actual (`FERRO_APPROVAL_PIN_HASH`). Cualquier otro correo recibe la misma respuesta y ningún código.
  Sesión de 14 días en una entidad nueva (solo el hash del token), cookie `__Host-` `httpOnly`, `Secure`,
  `SameSite=Lax`; cerrar sesión y cerrar todas las sesiones. Todas las rutas del panel y su API exigen la sesión,
  `noindex` y sin caché. Bitácora `admin.login`, `admin.login_failed` y `admin.logout`.
- **Piezas reutilizables:** el envío y la verificación del código, la sesión (crear, validar, cerrar, cerrar todas) y la
  cookie van en piezas genéricas, separadas de lo que es solo de Ferro (correo autorizado, PIN, rutas `/panel`). Así un
  inicio de sesión de clientes, si algún día se decide (hoy está fuera de alcance), se suma sin rehacer esto. No se
  construye nada para clientes en esta fase.
- **Lista de clientes con filtros:** Activos (mes pagado vigente), Inactivos (pagaron alguna vez y hoy no tienen mes
  vigente) y Pendientes de plan (mes vigente sin entrega registrada; con la Fase 10, sin bloque vigente). Búsqueda por
  nombre o correo, programa, modalidad, fin del mes pagado, días esperando plan y botón de WhatsApp (`wa.me`). Mobile-first.
- **Ficha del cliente:** contacto, historial de meses pagados y pagos, entregas registradas, estado de la suscripción.
- **Acción:** registrar la entrega del plan desde la ficha (reutiliza `delivery.service`).
- **Correos a Ferro (DECISIONS B20 d):** el cron diario deja de enviar el recordatorio por cliente de "pendiente de
  plan" (`sendPlanDeliveryReminders` y su plantilla), porque los pendientes se ven en el panel. Se cierra DECISIONS B14.
  Siguen los avisos de transferencias; el de pruebas recibidas llega en la Fase 12 y el resumen diario en la Fase 14.
- **Alcance:** se actualiza "Fuera de alcance" del CLAUDE.md y el SRS (hoy excluyen el panel admin).
- **Pruebas:** código y PIN (correctos, incorrectos, vencido, reutilizado, otro correo, rate limit), sesión (vencida,
  cerrada, cookie alterada), cada ruta del panel sin sesión responde 401/redirige, qué cliente cae en cada filtro y que
  ninguna respuesta pública exponga datos de clientes.
- **Hecho (2026-12-19, DECISIONS A43):** todo lo anterior. Además: `PANEL_LOGIN_EMAIL` opcional (sin ella el panel
  queda apagado), mismas respuestas para cualquier correo y cualquier fallo al entrar, PIN dentro del mismo intento
  del código, `src/proxy.ts` (307 sin cookie), páginas públicas en el grupo `app/(site)` y purga de sesiones en el
  cron. Se quitó `PLAN_DELIVERY_REMINDER_BUSINESS_DAYS`. **Antes de publicar:** cargar `PANEL_LOGIN_EMAIL` en Vercel
  (staging y producción) y recorrer el panel en staging (checklist en `docs/LANZAMIENTO.md`).

## Fase 10 — Bloques de plan con duración ✅ (RF-23, RF-25, RN-07)
Ferro registra la duración de cada plan, desde el panel, y el sistema sabe cuándo termina cada bloque.
- **Datos:** entidad nueva de bloques de plan por cliente (fecha de entrega, semanas de 1 a 12, inicio, fin, programa,
  mes pagado en que se registró, corrección y retiro). El bloque empieza el día de la entrega, o al día siguiente de que
  termine el bloque vigente si se entrega antes. Se retiran `planDeliveredOn` y `lastReminderAt` de ServicePeriod.
  **Antes de migrar:** revisar si en producción hay meses pagados con fecha de entrega; si los hay, se convierten en
  bloques y Ferro completa su duración.
- **Panel:** al registrar la entrega, fecha, duración (3, 4, 5, 6 u "Otra") y cálculo del bloque y del próximo aviso. En la
  ficha, los bloques del cliente; "Corregir entrega" y "Quitar este registro" (con confirmación), solo para el bloque
  más reciente. Filtro "Pendientes de plan" con el criterio de bloques (termina en 3 días hábiles o menos, o ya terminó).
- **Enlace del correo `/plan/entrega/[token]`:** sigue funcionando con la duración, hasta la Fase 14. Desde
  DECISIONS A46 (2026-12-22) los correos nuevos ya no lo usan: su botón abre la ficha del cliente en el panel.
- **Bitácora:** `plan.delivered`, `plan.corrected` y `plan.removed`.
- **Pruebas:** cálculo de fechas (fin del bloque, entrega adelantada), validaciones, corregir solo el bloque más reciente,
  quitar, carreras entre dos registros y el filtro.
- **Hecho (2026-12-21, DECISIONS A44):** todo lo anterior. La migración `20261221120000_plan_blocks` convierte sola las
  entregas que ya existan en bloques sin duración; esos clientes salen en "Pendientes de plan" con "Falta la duración del
  plan" hasta que Ferro la complete con "Corregir entrega". Los 3 días hábiles son una constante
  (`PLAN_NOTICE_BUSINESS_DAYS`); la variable de entorno llega en la Fase 14. **Antes de publicar:** probar en staging
  (checklist en `docs/LANZAMIENTO.md` §7) y publicar en un momento tranquilo, porque la migración quita columnas que usa
  la versión anterior.

## Fase 11 — Envío del plan en PDF desde el panel ✅ (RF-14, RF-25, RF-26, RN-07)
Ferro sube el plan en la ficha del cliente y el cliente lo recibe por correo.
- **Panel:** al registrar la entrega, casilla "Enviar el plan por correo" (marcada por defecto), PDF de hasta 4 MB y
  mensaje opcional. Pide el PIN de Ferro aunque haya sesión (DECISIONS B20 b). Sin la casilla, solo se registra la entrega.
- **Correo al cliente:** fechas del bloque, mensaje de Ferro, PDF adjunto y botón "Contactar a Ferro por WhatsApp"
  (enlace `wa.me`). El PDF no se guarda (DECISIONS B20 e): "Reenviar plan" pide subirlo otra vez; la ficha muestra
  la fecha y el nombre del archivo enviado.
- **Seguridad:** validar que el archivo sea PDF por su contenido y su tamaño, rate limit y límite de intentos de PIN
  como en la confirmación de transferencias (qué pasa al agotarlos se define en la fase y se registra en DECISIONS).
- **Alcance:** se actualiza "Fuera de alcance" del CLAUDE.md y el SRS (hoy excluye "PDFs de rutinas") y el aviso de
  privacidad (el plan se envía por correo a través de Resend).
- **Pruebas:** con y sin PDF, sin sesión, PIN incorrecto, archivo no válido o grande, reenvío, correo que falla y la plantilla.
- **Hecho (2026-12-22, DECISIONS A45):** todo lo anterior. Si el correo falla, la entrega queda registrada y la ficha avisa,
  con "Intentar de nuevo". Con 5 PIN incorrectos seguidos se bloquean los envíos 15 minutos y el resto del panel sigue. La
  migración `20261222120000_plan_emails` solo agrega una tabla. **Antes de publicar:** probar en staging con un PDF real
  (checklist en `docs/LANZAMIENTO.md` §7).

## Fase 12 — Formulario de pruebas iniciales ✅ (RF-13, RF-25, RF-27, RN-06)
El cliente registra sus resultados en la página; Ferro los ve en el panel y recibe un aviso por correo.
- **Configuración de pruebas por programa:** HM RUN (5 km y fecha de la marca; el ritmo se calcula), HM STRENGTH
  (cuatro cargas en libras) y HM COMPLETE (5 km, RowErg, SkiErg y las cuatro cargas). Todos los campos obligatorios;
  la marca de 5 km con máximo 2 semanas; convertidor opcional de kilos a libras.
- **Datos:** entidad de resultados de pruebas (cliente, programa, valores, estado borrador o enviado, fechas) y botón
  con token (solo el hash guardado).
- **Página del cliente:** formulario con guardar avance, validación, envío con los resultados completos, vista de lo
  enviado y corrección hasta que reciba su plan. Comentario opcional con longitud máxima y aviso de no incluir
  información médica.
- **Panel:** resultados en la ficha del cliente (con el historial de pruebas anteriores) y junto al registro de entrega.
- **Correo a Ferro:** aviso con la tabla de resultados, comentario, enlace a la ficha del panel y WhatsApp del cliente;
  aviso si el cliente corrige.
- **Pruebas:** formatos (min:seg, libras, fecha), campos obligatorios, guardar avance, corregir solo antes del plan,
  rate limit y escape del comentario en el correo.
- **Guías en PDF:** las que ya mandó Ferro son las definitivas (2026-12-21); "HM RUNNING" en la de HM RUN es el mismo
  programa y se queda así. Falta agregar los tres archivos al repositorio antes de la Fase 13, que los adjunta.
- **Hecho (2026-12-22, DECISIONS A47):** todo lo anterior. Como el correo con el enlace llega en la Fase 13, la ficha tiene
  "Pedir pruebas iniciales", que crea el enlace para copiarlo. La migración `20261222180000_initial_tests` solo agrega dos
  tablas. **No mandar enlaces a clientes reales hasta publicar la Fase 13:** el aviso de privacidad todavía dice que la
  información deportiva no se guarda en el sitio, y falta el borrado a los 12 meses. En staging sí se prueba
  (checklist en `docs/LANZAMIENTO.md` §7).

## Fase 13 — Cuándo se piden las pruebas, recordatorio y lista de espera ✅ (RF-14, RF-25, RF-27, RN-06)
Se conecta el formulario con el resto del flujo.
- **Cuándo se piden:** cliente nuevo, cambio de programa (las del programa nuevo) y regreso después de un mes o más sin
  mes pagado. Quien paga mes con mes sin interrupción no las repite.
- **Correo de bienvenida:** siguientes pasos, guía en PDF del programa adjunta y botón "Registrar mis pruebas".
- **Recordatorio al cliente:** uno solo, a los 2 días naturales del pago, si no ha enviado sus pruebas.
- **Panel:** filtro "Esperando pruebas iniciales" con WhatsApp; se resalta desde 5 días hábiles y el cliente sale cuando
  termina su mes pagado sin enviarlas. Un cliente nuevo pasa a "Pendientes de plan" desde que llegan sus pruebas; en un
  cambio de programa, cuando llegan sus pruebas y termina el bloque vigente. Botón para reenviarle el enlace de pruebas.
- **Conservación:** el cron borra los resultados 12 meses después del último mes pagado.
- **Privacidad:** el aviso de privacidad menciona los resultados de pruebas, su uso y su plazo (revisión legal
  recomendada).
- **Pruebas:** cada caso en que se piden o no, el recordatorio único, los filtros con y sin pruebas, y el borrado.
- **Hecho (2026-12-22, DECISIONS A48):** todo lo anterior. La migración `20261223120000_tests_requests` solo agrega columnas.
  Las tres guías en PDF ya están en `assets/guias/`, y los 3 a 5 días hábiles de la entrega cuentan desde que llegan las
  pruebas, si se pidieron (DECISIONS B24). **Falta antes de publicar:** probar en staging con la checklist de
  `docs/LANZAMIENTO.md` §7.

## Fase 14 — Resumen diario y transferencias en el panel ✅ (RF-11, RF-12, RF-13, RF-20, RF-23, RF-28, RN-04)
Menos correos: el panel concentra lo pendiente.
- **Resumen diario:** lunes a viernes a las 8:05 (Ciudad de México), sin festivos, solo si hay pendientes; un registro por
  día evita duplicados. Corto: cuántos clientes necesitan plan, cuántos esperan pruebas y cuántas transferencias hay por
  confirmar, con un enlace al panel (sin enlaces de acción). El recordatorio por cliente ya se quitó en la Fase 9.
  Variable de los 3 días hábiles de anticipación en `.env.example`.
- **Transferencias por confirmar en el panel:** referencia, monto, días esperando; confirmar pide el PIN (DECISIONS
  B20 b). No existe la acción `reject`.
- **Correos a Ferro (DECISIONS B20 d):** se quedan los avisos de transferencias (Transfer Pending con enlace al panel en
  lugar del token) y de pruebas recibidas, y el resumen diario.
- **Retirar** la página `/plan/entrega/[token]`, `POST /api/plan-delivery/confirm` y PlanDeliveryLink: los correos ya no
  los usan (DECISIONS A46).
- **Pruebas:** quién cuenta en el resumen, días sin pendientes, festivos, que no se duplique y la confirmación con PIN
  desde el panel.
- **Hecho (2026-12-23, DECISIONS A49):** todo lo anterior. Transferencias tiene también Vencidas (para un pago tardío) y
  Confirmadas. Se quitó regenerar el enlace; los de correos anteriores funcionan hasta que vencen. Variable nueva:
  `PLAN_NOTICE_BUSINESS_DAYS`; `TRANSFER_LINK_TTL_DAYS` ya no se usa. La migración `20261224120000_daily_summary` agrega una
  tabla y borra la de los botones de entrega. **Falta antes de publicar:** probar en staging con la checklist de
  `docs/LANZAMIENTO.md` §7, y publicar 7 días o más después de publicar el cambio de DECISIONS A46.

## Fase 15 — Editar y eliminar datos de clientes desde el panel 🟡 (RF-15, RF-16, RF-25)
Propuesta del 2026-12-23 (DECISIONS B25). Dos partes, cada una con su PR; la segunda puede esperar. Al implementarla se
integra como decisión en A y en el SRS/SDD.

**Parte 1: editar** ✅
- **Nombre y WhatsApp** desde la ficha, con la sesión del panel y las mismas validaciones del formulario. También en Stripe.
- **Correo** con el PIN y un código enviado al correo nuevo, para comprobar que es del cliente. Reutiliza
  `changeCustomerEmail` (DECISIONS A35): también lo cambia en Stripe y, si Stripe falla, no cambia nada.
- Pagos, importes, contratos y fechas del mes pagado no se editan.
- La bitácora guarda qué campo cambió, sin los valores.
- **Hecho (2026-12-23, DECISIONS A50):** todo lo anterior. El PIN y el código se piden juntos al confirmar. La migración
  `20261225120000_customer_email_change` solo agrega un valor a un enum. **Falta antes de publicar:** probar en staging con
  la checklist de `docs/LANZAMIENTO.md` §7, con un cliente que tenga cliente de Stripe.

**Parte 2: eliminar datos personales** ⬜
- Anonimiza en vez de borrar (DECISIONS B19): quita nombre, correo y WhatsApp de la BD y de Stripe, y borra sus
  verificaciones y pruebas iniciales. Conserva los pagos con lo mínimo.
- Pide el PIN y una confirmación clara: no se puede deshacer.
- No se permite con una suscripción activa, un mes pagado vigente o una contratación pendiente.
- **Antes de construirla:** definir con un contador o abogado qué datos se conservan y por cuánto tiempo.

- **Pruebas:** sin sesión, PIN y código incorrectos, correo que ya es de otro cliente, fallo de Stripe sin cambios a medias,
  casos en que no se permite eliminar, que no queden datos personales en ninguna tabla y que los pagos se conserven.

## Fase 16 — Recordatorios de renovación ✅ (RF-14, RF-25, RF-29)
Pedido de Ferro, diseño visto con la dueña del proyecto el 2026-12-28 (DECISIONS B26). Maqueta con los textos:
`docs/mockups/recordatorios-propuesta.png`.

- **Tres correos automáticos** a quien pagó con **pago único o transferencia**: **3 días antes** de que termine su mes, y
  **3 y 7 días después** si no ha renovado. Salen con el cron diario; Ferro no hace nada.
- **El de 3 días antes no lleva botón de renovar:** no se paga por adelantado (DECISIONS A28), solo avisa desde qué día
  puede pagar. Los otros dos llevan "Renovar mi mes". Los tres llevan "Escribirle a Ferro".
- **No se envían** si ya pagó otro mes, si tiene una transferencia por confirmar, si su última contratación es una
  suscripción, ni a quienes ya estaban inactivos antes de publicar la fase.
- **Una sola vez cada uno**, aunque el cron se repita. Si un día no corre, no salen juntos ni con una fecha que ya no aplica.
- **Dejar de recibirlos:** enlace al final del correo que abre una página; se confirma con un botón (abrir el enlace no
  cambia nada). Solo quita estos recordatorios: pagos y plan siguen llegando.
- **Ficha del panel:** cuáles se enviaron, cuál sigue y si el cliente pidió no recibirlos.
- **Aviso de privacidad:** agregar estos recordatorios a "Para qué los usamos".
- **Pruebas:** cada fecha y sus límites, pagar entre un correo y otro, transferencia por confirmar, suscripción, inactivos
  anteriores, cron repetido, fallo de Resend, y baja con enlace válido, inválido y repetido.
- **En staging:** con un cliente de pago único y otro de transferencia, cambiando la fecha en la BD y llamando al cron a mano.
- **Hecho (2026-12-29, DECISIONS A51):** todo lo anterior. Un recordatorio puede salir hasta 2 días tarde; después ya no. La
  migración `20261229120000_renewal_reminders` agrega una tabla y dos columnas, y marca los meses que ya terminaron para que
  nunca lleven recordatorios. **Falta antes de publicar:** probar en staging con la checklist de `docs/LANZAMIENTO.md` §7.

## Fase 17 — Cupo y lista de espera de clientes ✅ (RF-06, RF-14, RF-17, RF-25, RF-29, RF-30)
Idea de la dueña del proyecto, maqueta aprobada por ella el 2026-12-28 (DECISIONS B27):
`docs/mockups/lista-de-espera-propuesta.png`. No es
la lista de quienes esperan enviar sus pruebas (Fase 13).

- **Cupo:** 10 clientes activos y, aparte, 5 amigos de Ferro con un cupón del 100 % (cortesía).
- **Con el cupo lleno,** el cliente llena sus datos, verifica su correo y elige programa y forma de pago como hoy. Al
  continuar, la página le dice que no hay lugares, no cobra nada y ofrece "Unirme a la lista" y "Regresar" (a elegir cómo
  pagar, sin guardar nada). Las renovaciones de los clientes actuales no pasan por la lista.
- **Cuando se libera un lugar,** se aparta para el primero de la lista y le llega un correo para continuar con su pago, sin
  llenar sus datos otra vez. Tiene **48 horas**; si no paga, sigue la siguiente persona. Puede salirse de la lista.
- **"Ya no me interesa"** (en ese correo) abre una página que pide confirmar con un botón; abrir el enlace no cambia nada. Al
  confirmar, sale de la lista, su lugar se libera y se le avisa a la siguiente persona, sin esperar las 48 horas. Si Ferro lo
  había admitido por encima del cupo, no se avisa a nadie más hasta que haya espacio.
- **Quien no renueva** (pago único, transferencia o suscripción con los 3 cobros fallidos) conserva su lugar 7 días y se libera el **día 8**, un día después del
  último recordatorio de la Fase 16. Ese correo le dice, con esta fase, que su lugar se guarda hasta el final del día.
- **Quien canceló su suscripción** libera su lugar en cuanto termina su mes pagado, sin días de espera.
- **Una transferencia sin confirmar ocupa lugar** hasta que Ferro la confirma o vence la contratación pendiente (A20).
- **Panel, sección "Lista de espera":** lugares ocupados y apartados de clientes y de amigos, la lista en orden y el botón
  **Admitir**. Ferro puede admitir a quien quiera, aunque no sea su turno o el cupo esté lleno; la ventana se lo advierte. También a un
  sexto amigo ("6 de 5").
- **Cambiar cupo:** Ferro cambia el 10 y el 5 desde el panel con su PIN. Si lo sube, se avisa a los siguientes de la lista; si
  lo baja, nadie pierde su lugar y no entra nadie nuevo hasta que haya espacio.
- **Amigos:** el cupón **solo se escribe en Stripe, al pagar**; no hay un campo propio. Con el cupo lleno, el amigo entra a la
  lista como cualquiera y Ferro lo admite. La ventana de admitir es una sola, con la casilla "Es mi amigo" sin marcar: marcada,
  aparta un lugar de amigos. La casilla no aplica el descuento. Lo que cuenta al final es el cupón del pago: sin él, ocupa
  lugar de cliente.
- **Invitar amigo:** Ferro registra en el panel el correo de su amigo y se aparta un lugar de amigos. Cuando el amigo se
  inscribe y **verifica ese correo**, pasa directo al pago aunque no haya lugares para clientes; el cupón se sigue escribiendo
  en Stripe. Antes de verificar el correo, la página no dice si está invitado. Con otro correo, entra a la lista y Ferro lo
  admite. Si los lugares de amigos están llenos, la ventana lo advierte. Ferro ve a los invitados que aún no se inscriben y
  puede quitar la invitación, lo que libera el lugar.
- **Correos para amigos** (`docs/mockups/correo-amigos-propuesta.png`): uno al invitarlo ("Inscribirme", con el recordatorio de
  usar ese mismo correo) y otro al admitirlo de la lista como amigo ("Continuar con mi pago", 48 horas, "Ya no me interesa").
  Los dos explican cómo pagar $0: suscripción, cupón y revisar que diga $0. No escriben el código: dicen "el cupón que te dio
  Ferro".
- El cupo se revisa **en el servidor**, con un candado para que dos personas no tomen el último lugar a la vez.
- **Aviso de privacidad:** agregar los datos que se guardan de quien está en la lista.
- **Pruebas:** último lugar con dos solicitudes a la vez, renovaciones con el cupo lleno, turno vencido, admitir fuera de turno y
  sobre el cupo, límites del día 7 y 8, cambiar el cupo (PIN, subir y bajar), amigo con y sin cupón, amigo invitado (correo verificado, otro correo, invitación quitada), transferencias pendientes, salir de la lista y permisos del panel.
- **Hecho (2026-12-30, DECISIONS A53):** todo lo anterior. La migración `20261230120000_places_waitlist` agrega tres tablas y dos
  columnas; el cupo empieza en 10 y 5. Un lugar de amigos se reconoce porque se pagó $0 con un cupón, no por el texto del
  código. **Falta antes de publicar:** probar en staging con la checklist de `docs/LANZAMIENTO.md` §7.

## Para después (sin fase)
- Actualizar también en Stripe el nombre y el WhatsApp que un cliente cambia al volver a contratar; un fallo de Stripe ahí no
  debe impedir la contratación (DECISIONS A50).
- Retirar `/transfer/confirm/[token]`, `POST /api/transfers/confirm` y TransferApproval, 7 días o más después de publicar la
  Fase 14: sus enlaces ya no se crean (DECISIONS A49).
- Números del negocio en el panel (ingresos por mes, cupones usados, renovaciones y cancelaciones programadas).
- Promoción de varios meses en un solo pago (DECISIONS B16).
- Aviso a Ferro de cada nuevo inicio de sesión en el panel (DECISIONS B22).
