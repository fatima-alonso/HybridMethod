# THE HYBRID METHOD
## Software Design Document (SDD)

| | |
|---|---|
| **Versión** | 1.34 |
| **Estado** | Diseño técnico actualizado |
| **Relacionado con** | SRS v1.23 |
| **Producto** | THE HYBRID METHOD / by Ferro Fits |

### Historial de cambios
| Versión | Fecha | Cambios |
|---|---|---|
| 1.2 | — | Diseño técnico actualizado. |
| 1.3 | 2026-11-23 | Se incorporan las decisiones A1–A8 de `docs/DECISIONS.md`: sin `country`; relación Contract N:1 Program; estados de Contract sin `paid`; OTP obligatorio con sesión de verificación; confirmación de transferencia con enlace + PIN y sin `reject`; eventos de webhook con una sola fuente de verdad; dos Price IDs por programa; se agrega la entidad AuditLog. |
| 1.4 | 2026-11-23 | §9.1: política de validación de variables de entorno por entorno (DECISIONS A9). |
| 1.5 | 2026-11-23 | §4: carpeta `src/content/` para el catálogo de programas y los textos de la landing; §6.4: lectura del número de WhatsApp en la landing prerenderizada (DECISIONS A12). |
| 1.7 | 2026-11-24 | Fase 3 (DECISIONS A16): §5.3 entidad RateLimitBucket y hash HMAC de los OTP; §7.1 límites concretos y nombre de la cookie; §7.6 body de `POST /api/transfers` (crea o asocia el cliente) y protección ante doble envío; §9.4 rate limit en PostgreSQL. |
| 1.8 | 2026-11-24 | Respuestas de Ferro (DECISIONS A17–A22): `Program.subscriptionPrice` (10 % de descuento); entidades ServicePeriod y PlanDeliveryLink; estados `scheduled` y `expired`; `Contract.lastActivityAt` y un solo pendiente por cliente; periodos de un mes desde la fecha de pago; registro informativo de la entrega del plan con botón y recordatorios (§7.8); Customer Portal (§7.7); cron diario; Neon y GoDaddy. |
| 1.10 | 2026-11-25 | Fase 4, parte 2 (DECISIONS A25): §4 `contract-request`, `service-period`, `delivery` y `cron` services; §7.3 respuestas (`outcome`, 201/200, 409) y `pendingAction`; §7.8 festivos de la LFT, horario del cron y reintento de recordatorios. |
| 1.9 | 2026-11-24 | Fase 4, confirmación de transferencias (DECISIONS A23): §4 `transfer-approval.service`; §7.6 conteo de intentos antes de comparar el PIN, respuestas y rate limits de la confirmación y la regeneración; §9.3 PIN de 6 a 12 dígitos solo con bcrypt. |
| 1.20 | 2026-12-04 | Fase 7C, revisión de seguridad (DECISIONS A36): §4 `security-headers`; §9.5 encabezados de seguridad, CSP en Report-Only, rutas `POST` solo JSON, IP de los rate limits; §9.6 los códigos de verificación se borran un día después de vencer. |
| 1.34 | 2026-12-30 | Suscripción de $0 sin tarjeta, salvo que el descuento termine (DECISIONS A54): §7.4 `payment_method_collection`, `couponCode` y `cardRequired`. |
| 1.33 | 2026-12-30 | Fase 17 (DECISIONS A53): §4 `places.service`, `waitlist.service`, `panel-waitlist.service`, `lugar/[token]` y `api/waitlist`; §5 PlaceQuota, WaitlistEntry, FriendInvitation, `Contract.placeReservedUntil` y `Subscription.endedByFailedPayment`; §6.2, §7.4, §7.6, §7.8, §7.9, §7.12, §8.12, §9.3 y §12. |
| 1.32 | 2026-12-29 | Correos fuera de producción (DECISIONS A52): §6.2 y §9.1 `STAGING_EMAIL_TO`. |
| 1.31 | 2026-12-29 | Fase 16 (DECISIONS A51): §4 `renewal-reminder.service`, `recordatorios/[token]` y `api/renewal-reminders`; §5 RenewalReminder, `Customer.renewalOptOutAt` y `ServicePeriod.remindRenewal`; §6.2 Renewal Reminder; §7.8 cron; §7.9 ficha; §7.11 baja; §8.11, §9.3, §10 y §12. |
| 1.30 | 2026-12-23 | Fase 15, parte 1 (DECISIONS A50): §4 `panel-customer-edit.service` y `api/panel/customers`; §5.3 `OTPVerification.purpose` con `customer_email_change`; §6.2 Email Change Code; §7.9 editar datos y cambiar el correo; §8.10; §9.7; §10; §12.3. |
| 1.29 | 2026-12-23 | Fase 14 (DECISIONS A49): §4 `panel-transfers`, `transfer-settlement`, `panel-pin` y `daily-summary` services; §5 DailySummary, sin PlanDeliveryLink, TransferApproval ya no se crea; §6.2 Transfer Pending al panel y Daily Summary; §7.6 sin regeneración; §7.8 resumen en el cron; §7.9 transferencias; §8.4, §8.6, §8.9; §9.1 `PLAN_NOTICE_BUSINESS_DAYS`; §9.3; §9.7; §10; §12. |
| 1.28 | 2026-12-22 | Fase 13 (DECISIONS A48): §4 `initial-tests-jobs.service`, `test-guides` y `assets/guias/`; §5 InitialTest con `reminderDueOn`, `reminderSentAt` y `cancelledAt`; §6.2 Welcome con pruebas y Tests Request; §7.8 recordatorio y borrado en el cron; §7.9 filtro `pruebas`; §7.10 envío por correo; §8.8; §12.3. |
| 1.27 | 2026-12-22 | Fase 12 (DECISIONS A47): entidades InitialTest e InitialTestLink (§5), correo Initial Tests (§6.2), §7.10 pruebas iniciales, §8.8, §9.3, §9.4, §10 y §12. |
| 1.26 | 2026-12-22 | El botón de entrega de los correos abre la ficha del panel (DECISIONS A46): §5.3 PlanDeliveryLink ya no se crea; §7.8; §7.9 `?cliente=` al entrar; §8.6; §9.3. |
| 1.25 | 2026-12-22 | Fase 11, envío del plan en PDF (DECISIONS A45): §4 `plan-email.service`, `plan-file` y rutas `deliveries/email` y `deliveries/resend`; §5.3 entidad PlanEmail; §6.2 Plan Delivery; §7.9; §8.6; §9.5 excepción a "solo JSON"; §9.7 bloqueo temporal del PIN; §10; §12; §13. |
| 1.24 | 2026-12-21 | Fase 10, bloques de plan (DECISIONS A44): §5.3 entidad PlanBlock (se retiran `planDeliveredOn`, `deliveryRecordedAt` y `lastReminderAt` de ServicePeriod); §7.8 y §7.9 entregas con duración, corrección y retiro; §8.6; §12. |
| 1.23 | 2026-12-19 | Fase 9, panel de Ferro (DECISIONS A43): §4 grupo `(site)`, `panel`, `api/panel`, `proxy.ts`, `one-time-code`, `session`, `panel-auth` y `panel-customers` services, `session-cookie` y `panel-cookie`; §5.3 entidad AuthSession y `OTPVerification.purpose`; §7.8 el cron ya no envía recordatorios por cliente; §7.9 API del panel; §8.7; §9.1 `PANEL_LOGIN_EMAIL` (se quita `PLAN_DELIVERY_REMINDER_BUSINESS_DAYS`); §9.7 sesión del panel; §12.3. |
| 1.22 | 2026-12-11 | Comunidad HM (DECISIONS A42): §6.2 Welcome Email con el botón del grupo de WhatsApp; §6.4 y §9.1 `WHATSAPP_COMMUNITY_URL`, opcional en cualquier entorno. |
| 1.21 | 2026-12-04 | Fase 8 (DECISIONS A37): §4 `sitemap`, `robots`, `not-found`, `opengraph-image` y `scripts/og-image.sh`; §9.1 `CSP_MODE`, `DIRECT_DATABASE_URL` y clave restringida de Stripe; §9.5 CSP configurable; §11 migraciones en el deploy (`vercel-build`), cron solo en producción y guía `docs/LANZAMIENTO.md`. |
| 1.19 | 2026-11-27 | Fase 7B, cupones (DECISIONS A34): §4 `discount.service`; §5.3 Payment con `discountAmount` y `promotionCode` (pago de $0 solo con descuento), Subscription con `hasDiscount` y `promotionCode`; §6.1 `allow_promotion_codes` y `payment_method_collection: always`; §6.2 correos con descuento y Subscription Discount Ended; §7.4; §7.5 `no_payment_required` y facturas de $0 por descuento. Script `customer:change-email` (DECISIONS A35). |
| 1.18 | 2026-11-27 | Fase 7, portal y cancelación (DECISIONS A33): §4 página `suscripcion`, `portal` y `subscription-notifications` services; §6.2 correos de cancelación al pedirla y al terminar, de cambio de programa y de cancelación deshecha; §7.7 estados que abren el portal, respuestas, rate limit y detección de los cambios; §8.5. |
| 1.17 | 2026-11-26 | Reintentos de la suscripción (DECISIONS A32): §6.1 tres intentos en días seguidos en lugar de Smart Retries; §7.5 al último intento fallido la app cancela la suscripción y el contrato; §8.3 y §13. |
| 1.16 | 2026-11-26 | Fase 6, suscripciones (DECISIONS A31): §4 `subscription` y `stripe-subscription-webhook` services; §5.3 Payment con `stripeInvoiceId`/`stripePaymentIntentId` únicos solo entre pagos exitosos; §6.2 correos de renovación al cliente y Payment Failed; §7.4 `mode: "subscription"`; §7.5 estado leído de Stripe, periodo de la línea de la factura, reintentos, duplicados y cancelación. |
| 1.15 | 2026-11-26 | Webhooks en local (DECISIONS A30): §4 `stripe-listen` y `stripe-constants`; §9.1 en desarrollo la configuración se vuelve a leer en cada llamada. |
| 1.14 | 2026-11-26 | Formulario de pago de Checkout Studio (DECISIONS A29): §6.1 y §7.4 `ui_mode: form`, `returnUrl` en la respuesta, tarjeta guardada en Stripe y sin pedir el nombre. |
| 1.13 | 2026-11-26 | Mes con mes, sin pagos por adelantado (DECISIONS A28): §7.3 regla 3 (`409 active_period`), §5.3 `scheduled` solo por un pago tardío, §10. |
| 1.12 | 2026-11-25 | Formulario de pago incrustado (DECISIONS A27): §6.1 y §7.4 Embedded Checkout (`client_secret` y clave publicable en la respuesta); se quita `/pago/cancelado`. |
| 1.11 | 2026-11-25 | Fase 5, pago único con Stripe (DECISIONS A26): §4 `checkout`, `stripe-webhook`, `stripe-catalog` y `payment-notifications` services, script `stripe-sync` y páginas `/pago/exito` y `/pago/cancelado`; §6.1 productos y Prices por `lookup_key`; §7.4 body, reutilización de la sesión y respuestas; §7.5 bloqueo del evento, reintentos, cobro adicional y pago asíncrono fallido: el contrato sigue pendiente (B15, confirmado). |
| 1.6 | 2026-11-23 | §4: `program.service`; §5.3: Program con `displayOrder` y `updatedAt`, origen de los datos de la landing, formato de la referencia; §5.4: restricciones CHECK y transiciones compare-and-set (DECISIONS A14); WhatsApp de cualquier país en E.164 (DECISIONS A15). |

---

## 1. Introducción

### 1.1 Propósito
Este documento describe el diseño técnico de THE HYBRID METHOD: arquitectura, componentes, base de datos, integraciones externas, endpoints, flujos de procesamiento y consideraciones de seguridad.

Su objetivo es servir de guía para implementar el sistema según los requisitos del SRS.

### 1.2 Objetivo técnico
Construir una aplicación web que presente los servicios de THE HYBRID METHOD y gestione contrataciones, pagos, suscripciones y notificaciones, sin desarrollar una plataforma de entrenamiento.

---

## 2. Arquitectura general

### 2.1 Arquitectura propuesta
Se usará una arquitectura web basada en Next.js (App Router), con el backend integrado mediante Route Handlers.

La aplicación se comunicará con PostgreSQL mediante Prisma y usará servicios externos para pagos, correo electrónico y hosting.

### 2.2 Diagrama de arquitectura
```
                         CLIENTE
                            |
                            v
                      LANDING PAGE
                         Next.js
                            |
                            v
                      BACKEND / API
                         Next.js
                            |
          +-----------------+------------------+
          |                 |                  |
          v                 v                  v
       PRISMA            STRIPE             RESEND
          |          Checkout/Billing       Emails
          v                 |
      POSTGRESQL            |
         NEON               |
          ^                 |
          |                 v
          +-------- STRIPE WEBHOOKS
```

### 2.3 Componentes principales

| Componente | Responsabilidad |
|---|---|
| Frontend | Presentación visual y formularios |
| Backend | Lógica de negocio y validaciones |
| Prisma | Acceso a datos |
| PostgreSQL | Persistencia |
| Stripe | Pagos y suscripciones |
| Webhooks | Recepción de eventos de Stripe |
| Resend | Notificaciones por correo |
| Vercel | Despliegue y hosting |

### 2.4 Infraestructura propuesta
- Aplicación: Vercel.
- Base de datos: Neon, pendiente de confirmación.
- Dominio: GoDaddy o Vercel, pendiente de elección.
- Repositorio: GitHub.
- Variables sensibles: configuración de entorno en Vercel.

---

## 3. Stack tecnológico

| Tecnología | Uso |
|---|---|
| Next.js | Framework de frontend y backend |
| TypeScript | Lenguaje principal |
| Tailwind CSS | Estilos y diseño responsive |
| Zod | Validación de esquemas compartida entre cliente y servidor |
| PostgreSQL | Base de datos relacional |
| Prisma ORM | Consultas y gestión de modelos |
| Stripe Checkout | Interfaz segura de pago |
| Stripe Billing | Suscripciones y renovaciones |
| Stripe Webhooks | Eventos de pagos |
| Resend | Envío de correos |
| Vercel | Hosting y despliegue |
| Neon | Hosting de PostgreSQL (propuesto) |
| Vitest | Pruebas unitarias y de integración |

---

## 4. Estructura de la aplicación
```
the-hybrid-method/
├── prisma/
│   ├── schema.prisma
│   ├── seed.ts
│   └── migrations/
├── assets/guias/              # guías en PDF de las pruebas, adjuntas a los correos (Fase 13)
├── public/
│   ├── images/
│   ├── logos/
│   └── fonts/
├── scripts/
│   ├── hash-pin.ts
│   ├── stripe-sync.ts
│   ├── stripe-listen.ts      # webhooks en local (DECISIONS A30)
│   ├── change-email.ts       # cambia el correo de un cliente en la BD y en Stripe (DECISIONS A35)
│   └── og-image.sh           # genera la imagen para redes sociales (Fase 8)
├── src/
│   ├── proxy.ts                  # 307 a "Entrar" si una página del panel llega sin cookie (Fase 9)
│   ├── app/
│   │   ├── not-found.tsx         # página 404 (Fase 8), con el marco público
│   │   ├── sitemap.ts            # sitemap.xml y robots.txt desde APP_URL (Fase 8)
│   │   ├── robots.ts
│   │   ├── opengraph-image.png   # imagen para redes sociales, 1200×630 (Fase 8)
│   │   ├── panel/                # panel de Ferro (Fase 9): su propio marco, sin header ni footer públicos
│   │   │   ├── entrar/           # correo → código + PIN
│   │   │   └── (app)/            # clientes/ (lista con filtros y ficha [id]) y transferencias/ (Fase 14)
│   │   ├── (site)/               # páginas públicas con header y footer (el grupo no cambia las URLs)
│   │   │   ├── page.tsx
│   │   │   ├── programs/
│   │   │   ├── checkout/
│   │   │   ├── verify/
│   │   │   ├── payment/
│   │   │   ├── transfer/
│   │   │   │   └── confirm/[token]/  # solo enlaces de correos anteriores a la Fase 14
│   │   │   ├── pruebas/[token]/      # formulario de pruebas iniciales del cliente (Fase 12)
│   │   │   ├── recordatorios/[token]/  # dejar de recibir los recordatorios de renovación (Fase 16)
│   │   │   ├── confirmation/
│   │   │   ├── pago/
│   │   │   │   └── exito/            # regreso de Stripe Checkout (solo informa)
│   │   │   ├── suscripcion/          # "Administrar mi suscripción" → Customer Portal (Fase 7)
│   │   │   └── layout.tsx    # header, footer y botón de WhatsApp (SiteChrome)
│   │   └── api/
│   │       ├── customers/
│   │       ├── contracts/
│   │       ├── checkout/
│   │       ├── transfers/
│   │       ├── portal/
│   │       ├── initial-tests/    # save, submit (Fase 12)
│   │       ├── renewal-reminders/ # stop: baja de los recordatorios (Fase 16)
│   │       ├── panel/            # login/request, login/confirm, logout, logout-all, deliveries, deliveries/correct, deliveries/remove, deliveries/email, deliveries/resend, initial-tests/link, initial-tests/email, initial-tests/cancel, transfers/confirm, customers/update, customers/email/request, customers/email/confirm (Fases 9 a 15)
│   │       ├── cron/
│   │       ├── verification/
│   │       └── webhooks/
│   ├── components/
│   │   ├── layout/
│   │   ├── landing/
│   │   ├── programs/
│   │   ├── forms/
│   │   ├── checkout/
│   │   ├── subscription/      # flujo de "Administrar mi suscripción"
│   │   ├── panel/             # navegación, inicio de sesión y entrega del panel (Fase 9)
│   │   ├── renewal/           # baja de los recordatorios de renovación (Fase 16)
│   │   ├── tests/             # formulario y tabla de las pruebas iniciales (Fase 12)
│   │   └── shared/
│   ├── lib/
│   │   ├── prisma.ts
│   │   ├── stripe.ts
│   │   ├── stripe-constants.ts
│   │   ├── resend.ts
│   │   ├── validations.ts
│   │   ├── crypto.ts
│   │   ├── rate-limit.ts
│   │   ├── security-headers.ts   # encabezados de seguridad y CSP (Fase 7C)
│   │   ├── session-cookie.ts     # cookie de sesión genérica (Fase 9)
│   │   ├── panel-cookie.ts       # cookie del panel: __Host-hm_panel, 14 días (Fase 9)
│   │   └── config.ts
│   ├── services/
│   │   ├── customer.service.ts
│   │   ├── contract.service.ts
│   │   ├── payment.service.ts
│   │   ├── payment-notifications.service.ts
│   │   ├── checkout.service.ts
│   │   ├── stripe-webhook.service.ts             # pago único; despacha los eventos
│   │   ├── stripe-subscription-webhook.service.ts # invoice.* y customer.subscription.* (Fase 6)
│   │   ├── stripe-webhook-shared.ts
│   │   ├── stripe-catalog.service.ts
│   │   ├── subscription.service.ts               # copia local del estado de Stripe
│   │   ├── subscription-notifications.service.ts # avisos de cancelación y cambios (Fase 7)
│   │   ├── portal.service.ts                     # sesión del Customer Portal (Fase 7)
│   │   ├── discount.service.ts                   # cupones de Stripe en pagos y facturas (Fase 7B)
│   │   ├── transfer.service.ts
│   │   ├── transfer-approval.service.ts  # enlaces de correos anteriores a la Fase 14
│   │   ├── transfer-settlement.service.ts # registra el pago de una transferencia, desde el panel o un enlace (Fase 14)
│   │   ├── panel-transfers.service.ts # transferencias del panel: listas y confirmar con PIN (Fase 14)
│   │   ├── panel-pin.service.ts      # PIN dentro del panel, con bloqueo temporal (Fases 11, 14 y 15)
│   │   ├── daily-summary.service.ts  # resumen diario para Ferro (Fase 14)
│   │   ├── contract-request.service.ts
│   │   ├── service-period.service.ts
│   │   ├── delivery.service.ts
│   │   ├── plan-email.service.ts     # envío del plan en PDF, con PIN (Fase 11)
│   │   ├── initial-tests.service.ts  # pruebas iniciales: enlace, avance, envío y corrección (Fase 12)
│   │   ├── initial-tests-jobs.service.ts  # recordatorio y borrado a los 12 meses (Fase 13)
│   │   ├── renewal-reminder.service.ts  # recordatorios de renovación: a quién, envío, baja y ficha (Fase 16)
│   │   ├── places.service.ts         # cupo: quién ocupa un lugar y si cabe alguien más (Fase 17)
│   │   ├── waitlist.service.ts       # lista de espera: entrar, salir, turnos de 48 horas y su enlace (Fase 17)
│   │   ├── panel-waitlist.service.ts # lista de espera del panel: admitir, invitar y cambiar el cupo (Fase 17)
│   │   ├── cron.service.ts
│   │   ├── one-time-code.service.ts  # códigos de un solo uso por propósito (Fase 9)
│   │   ├── session.service.ts        # sesiones genéricas: crear, validar, cerrar (Fase 9)
│   │   ├── panel-auth.service.ts     # inicio de sesión de Ferro: correo autorizado + PIN (Fase 9)
│   │   ├── panel-customers.service.ts # lista y ficha de clientes del panel (Fase 9)
│   │   ├── panel-customer-edit.service.ts # editar nombre, WhatsApp y correo desde la ficha (Fase 15)
│   │   ├── verification.service.ts
│   │   ├── program.service.ts
│   │   ├── audit.service.ts
│   │   └── email.service.ts
│   ├── content/          # catálogo de programas y textos de la landing (DECISIONS A12)
│   ├── types/
│   └── utils/
├── .env.example
├── package.json
└── README.md
```

Esta estructura es una propuesta inicial y se puede ajustar durante la implementación sin cambiar las responsabilidades de los módulos.

---

## 5. Diseño de base de datos

### 5.1 Modelo conceptual
Entidades principales:
- Customer
- Program
- Contract
- Payment
- ServicePeriod
- Subscription
- TransferApproval
- PlanBlock
- PlanEmail
- DailySummary
- InitialTest
- InitialTestLink
- OTPVerification
- AuthSession
- WebhookEvent
- AuditLog

### 5.2 Relaciones principales
```
Customer ──1:N──> Contract
Customer ──1:N──> Subscription
Customer ──1:N──> OTPVerification   (customerId opcional: el correo puede ser nuevo)

Program  ──1:N──> Contract          (un programa tiene muchos contratos)
Program  ──1:N──> Subscription

Contract ──1:N──> Payment
Contract ──1:N──> ServicePeriod     (un periodo por cada mes pagado)
Contract ──1:0..1──> Subscription
Contract ──1:N──> TransferApproval  (un enlace vigente a la vez; los anteriores quedan invalidados)

Payment  ──1:0..1──> ServicePeriod  (cada pago exitoso abre un mes)
Program  ──1:N──> ServicePeriod     (programa de ese mes; en suscripciones puede cambiar)
Customer ──1:N──> PlanBlock         (planes entregados, uno detrás de otro)
Program  ──1:N──> PlanBlock
ServicePeriod ──1:N──> PlanBlock    (mes pagado en que se entregó)
PlanBlock ──1:N──> PlanEmail        (intentos de enviar su PDF)
Customer ──1:N──> InitialTest       (pruebas iniciales, con su historial)
Program  ──1:N──> InitialTest
InitialTest ──1:N──> InitialTestLink (enlaces del cliente a su formulario)
ServicePeriod ──1:0..3──> RenewalReminder (uno por tipo)

Subscription ──1:N──> Payment       (un Payment por cada factura pagada)

WebhookEvent                        registro independiente de eventos
AuditLog                            registro independiente de operaciones sensibles
DailySummary                        un registro por día del resumen enviado a Ferro
AuthSession                         sesiones del panel, independientes (subject = "panel:ferro")
```

### 5.3 Modelo de entidades

#### Customer
Guarda la información básica del cliente.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| fullName | String | Nombre completo |
| email | String (UNIQUE) | Correo electrónico normalizado (minúsculas, sin espacios) |
| whatsapp | String | Número de contacto en formato E.164, de cualquier país (DECISIONS A15) |
| stripeCustomerId | String? (UNIQUE) | ID del cliente en Stripe |
| renewalOptOutAt | DateTime? | Cuándo pidió no recibir los recordatorios de renovación (Fase 16) |
| createdAt | DateTime | Fecha de registro |
| updatedAt | DateTime | Última actualización |

El correo se normaliza antes de guardarlo y de buscarlo, para evitar duplicados. No hay campo de país.

#### Program
Guarda los programas disponibles.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| slug | String (UNIQUE) | Identificador legible (`hm-run`, `hm-strength`, `hm-complete`) |
| name | String | Nombre del programa |
| description | String | Descripción |
| monthlyPrice | Decimal | Precio mensual completo (pago único y transferencia) |
| subscriptionPrice | Decimal | Precio mensual con suscripción (`monthlyPrice` − 10 %, guardado ya redondeado; DECISIONS A18) |
| currency | String | Moneda (`MXN`) |
| stripePriceIdOneTime | String? | Price de Stripe de tipo `one_time` |
| stripePriceIdRecurring | String? | Price de Stripe de tipo `recurring` mensual |
| active | Boolean | Disponibilidad |
| displayOrder | Integer | Orden en la landing |
| createdAt | DateTime | Fecha de creación |
| updatedAt | DateTime | Última actualización |

La tabla se llena con el seed desde `src/content/programs.ts`; la landing lee de la BD los programas activos y toma del catálogo solo los textos editoriales (DECISIONS A14). El Price `one_time` debe valer `monthlyPrice` y el `recurring`, `subscriptionPrice`. El backend lo comprueba antes de crear un Checkout y registra un error si no coinciden. Los precios son finales (DECISIONS A18).

#### Contract
Representa una contratación específica.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| reference | String (UNIQUE) | Referencia única `HM-AAAA-NNNNNN` |
| customerId | String (FK) | Cliente |
| programId | String (FK) | Programa (N:1) |
| paymentType | Enum | `transfer` / `one_time` / `subscription` |
| status | Enum | Estado del contrato |
| amount | Decimal | Importe de la modalidad elegida, copiado del programa (`monthlyPrice` o `subscriptionPrice`) |
| currency | String | Moneda |
| stripeCheckoutSessionId | String? (UNIQUE) | Sesión de Checkout asociada |
| serviceStartDate | DateTime? | Inicio del periodo vigente (copia del ServicePeriod vigente) |
| serviceEndDate | DateTime? | Fin del periodo vigente (copia del ServicePeriod vigente) |
| lastActivityAt | DateTime | Última actividad mientras está pendiente: creación, reanudación o cambio (DECISIONS A20) |
| placeReservedUntil | DateTime? | Hasta cuándo aparta un lugar un pago con tarjeta sin terminar. Solo cuenta mientras está pendiente (Fase 17, DECISIONS A53) |
| createdAt | DateTime | Fecha de creación |
| updatedAt | DateTime | Última actualización |

Un cliente tiene como máximo un contrato `pending_payment` (índice único parcial sobre `customerId` `WHERE status = 'pending_payment'`).

Estados:

| Estado | Significado |
|---|---|
| `pending_payment` | Creado y esperando el pago (transferencia sin aprobar o Checkout sin completar). |
| `expired` | Pendiente vencido tras 7 días sin actividad. Ya no se reutiliza (DECISIONS A20). |
| `scheduled` | Pagado, pero el mes empieza al terminar el periodo vigente del cliente. Ya no se paga por adelantado (DECISIONS A28): solo ocurre con un pago tardío confirmado mientras el cliente tiene un mes vigente (A20). |
| `active` | Pago confirmado y mes en curso: `serviceStartDate ≤ now < serviceEndDate`. |
| `completed` | Terminó el periodo pagado sin renovación (pago único o transferencia). |
| `payment_failed` | Suscripción con un cobro vencido (`past_due`/`unpaid`) o pago asíncrono fallido. El servicio está suspendido. |
| `cancelled` | Suscripción cancelada; no se recorta un periodo ya pagado. |

Transiciones permitidas (solo mediante `contract.service`):

```
pending_payment ──> active          (pago confirmado)
pending_payment ──> scheduled       (pago confirmado con un periodo vigente: pago tardío, A28)
pending_payment ──> expired         (7 días sin actividad)
expired         ──> active | scheduled  (pago tardío: se respeta y se audita)
scheduled       ──> active          (llega la fecha de inicio)
active          ──> completed       (pago único o transferencia: terminó el mes)
active          ──> payment_failed  (suscripción: falló la renovación)
payment_failed  ──> active          (se pagó el reintento)
active | payment_failed ──> cancelled  (suscripción)
```

Que el pago se hizo queda en `Payment.status = succeeded` y en `ServicePeriod.paidAt`. Cada mes va de la fecha de pago al mismo día del mes siguiente (DECISIONS A19); en suscripciones, es el periodo de la factura pagada, y cada `invoice.paid` crea un ServicePeriod y extiende `serviceEndDate`. `scheduled → active`, `active → completed` y `pending_payment → expired` se calculan al leer (`effectiveContractStatus`) y el cron diario los persiste. La fecha de entrega del plan no cambia ningún estado.

#### Payment
Guarda cada transacción.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| contractId | String (FK) | Contrato asociado |
| subscriptionId | String? (FK) | Suscripción asociada |
| method | Enum | `transfer` / `stripe_one_time` / `stripe_subscription` |
| stripePaymentIntentId | String? (UNIQUE entre los `succeeded`) | Payment Intent |
| stripeInvoiceId | String? (UNIQUE entre los `succeeded`) | Factura de Stripe |
| amount | Decimal | Lo que se cobró (después del cupón). Puede ser 0 solo con un `discountAmount` (cortesía, DECISIONS A34) |
| discountAmount | Decimal? | Descuento de un cupón de Stripe en este cobro (Fase 7B) |
| promotionCode | String? | Código que escribió el cliente (p. ej. `VERANO20`), si Stripe lo informó |
| currency | String | Moneda |
| status | Enum | Estado del pago |
| paidAt | DateTime? | Fecha de pago |
| createdAt | DateTime | Fecha de registro |

Estados: `pending`, `succeeded`, `failed`, `refunded`.

Cada renovación crea un Payment nuevo; los existentes nunca se sobrescriben. Cada intento de cobro fallido también es un Payment (`failed`); como los reintentos cobran la misma factura con el mismo Payment Intent, las restricciones UNIQUE sobre `stripeInvoiceId` y `stripePaymentIntentId` son índices parciales `WHERE status = 'succeeded'` (DECISIONS A31): siguen siendo una segunda barrera contra pagos exitosos duplicados.

#### ServicePeriod
Un mes pagado (DECISIONS A19). Las entregas del plan están en PlanBlock.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| contractId | String (FK) | Contrato |
| paymentId | String (FK, UNIQUE) | Pago que abrió el mes |
| programId | String (FK) | Programa de ese mes (en suscripciones puede cambiar desde el portal) |
| sequence | Integer | Número de mes dentro del contrato (1, 2, …); UNIQUE con `contractId`. La ficha del panel y el correo de renovación a Ferro no lo usan: numeran los meses por cliente (DECISIONS A44) |
| paidAt | DateTime | Fecha de pago |
| startDate | DateTime | Inicio del mes: la fecha de pago, o el fin del periodo vigente del cliente si el pago tardío llegó con un mes vigente (en suscripciones, el inicio del periodo de la factura) |
| endDate | DateTime | Mismo día del mes siguiente (último día del mes si no existe) |
| remindRenewal | Boolean | `true` por defecto. `false` en los meses que ya habían terminado al publicar la Fase 16 (lo marcó la migración): nunca llevan recordatorios de renovación (DECISIONS A51) |
| createdAt | DateTime | Creación |
| updatedAt | DateTime | Última actualización |

Restricciones: `endDate > startDate`.

#### PlanBlock
Un plan entregado y las semanas que cubre (Fase 10, DECISIONS A44). Solo referencia: no cambia estados, periodos ni cobros.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| customerId | String (FK) | Cliente |
| servicePeriodId | String (FK) | Mes pagado en que se entregó |
| programId | String (FK) | Programa de ese mes |
| deliveredOn | Date | Día de la entrega |
| weeks | Integer? | Duración, de 1 a 12. Nula solo en las entregas anteriores a la Fase 10, hasta que Ferro la complete |
| startsOn | Date | Primer día: el de la entrega, o el siguiente al fin del bloque anterior si se adelantó |
| endsOn | Date? | Último día, inclusive: `startsOn` + `weeks` × 7 − 1 |
| recordedAt | DateTime | Cuándo se registró |
| correctedAt | DateTime? | Última corrección |
| removedAt | DateTime? | Cuándo se quitó; un bloque quitado se conserva pero no cuenta |
| updatedAt | DateTime | Última actualización |

Restricciones (CHECK): `weeks` de 1 a 12; `startsOn ≥ deliveredOn`; `endsOn` coincide con la duración. El bloque más reciente es el de mayor `deliveredOn` (y `recordedAt` si empatan) entre los no quitados. `services/delivery.service.ts` bloquea la fila del cliente (`FOR UPDATE`) antes de cada cambio, porque los bloques se encadenan.

#### PlanEmail
Un intento de enviar el plan en PDF por correo (Fase 11, DECISIONS A45). No guarda el PDF ni el mensaje.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| planBlockId | String (FK) | Entrega a la que corresponde |
| fileName | String | Nombre del archivo que recibe el cliente |
| sentAt | DateTime? | Cuándo lo aceptó Resend |
| failedAt | DateTime? | Cuándo falló |
| createdAt | DateTime | Cuándo se intentó (se crea antes de enviar) |

Restricción (CHECK): no puede tener `sentAt` y `failedAt` a la vez. Sin ninguno de los dos, no se supo el resultado. La ficha muestra el último que salió y, si el intento más reciente no salió, el aviso.

#### Subscription
Guarda la información de las suscripciones recurrentes.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| customerId | String (FK) | Cliente |
| programId | String (FK) | Programa |
| contractId | String (FK, UNIQUE) | Contrato inicial |
| stripeSubscriptionId | String (UNIQUE) | ID de Stripe |
| status | Enum | Estado |
| currentPeriodStart | DateTime? | Inicio del periodo |
| currentPeriodEnd | DateTime? | Fin del periodo |
| cancelAtPeriodEnd | Boolean | Cancelación al final del periodo |
| hasDiscount | Boolean | Tiene un cupón vigente; al perderlo se avisa (DECISIONS A34) |
| promotionCode | String? | Código del cupón vigente |
| endedByFailedPayment | Boolean | Se canceló porque ningún cobro pasó: su lugar se guarda 7 días (Fase 17, DECISIONS A53) |
| createdAt | DateTime | Fecha de creación |
| updatedAt | DateTime | Última actualización |

Estados: `incomplete`, `active`, `past_due`, `canceled`, `unpaid`.

Stripe es la fuente principal del estado de facturación. La base de datos local mantiene una copia sincronizada mediante webhooks.

#### TransferApproval
Controla los enlaces privados para confirmar transferencias. **Ya no se crean** (Fase 14, DECISIONS A49): se confirma en el panel. La tabla se conserva para los correos ya enviados.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| contractId | String (FK) | Contrato |
| tokenHash | String (UNIQUE) | Hash SHA-256 del token |
| expiresAt | DateTime | Expiración (por defecto, 7 días) |
| pinAttempts | Integer | Intentos con PIN incorrecto |
| usedAt | DateTime? | Fecha en que se usó para aprobar |
| invalidatedAt | DateTime? | Fecha de invalidación (exceso de intentos, cambio de la contratación o pago confirmado en el panel) |
| approvedBy | String? | Identidad del aprobador (`"ferro"`) |
| createdAt | DateTime | Creación |

Un token es válido solo si `usedAt`, `invalidatedAt` son nulos, `expiresAt > now` y `pinAttempts < 5`.

#### InitialTest
Las pruebas iniciales que se le piden a un cliente (Fase 12, DECISIONS A47).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| customerId | String (FK) | Cliente |
| programId | String (FK) | Programa cuyas pruebas se piden |
| status | Enum | `draft` (con o sin avance) o `submitted` |
| results | Json | Valores por campo: tiempos en segundos, cargas en libras y fechas `AAAA-MM-DD` |
| comment | String? | Comentario del cliente, hasta 500 caracteres |
| submittedAt | DateTime? | Primer envío; las correcciones no lo cambian |
| correctedAt | DateTime? | Última corrección |
| reminderDueOn | Date? | Día del recordatorio: 2 días naturales después del pago. Nulo si las pidió Ferro a mano (Fase 13) |
| reminderSentAt | DateTime? | Cuándo se mandó el recordatorio |
| cancelledAt | DateTime? | Ferro canceló el enlace: ya no se esperan. Se limpia al crear otro |
| createdAt | DateTime | Cuándo se pidieron; si fue con el pago, la fecha de pago |
| updatedAt | DateTime | Última actualización |

Restricciones (CHECK): `submitted` si y solo si tiene `submittedAt`; `correctedAt` exige `submittedAt`. Los campos de cada programa, sus etiquetas y sus límites están en `src/content/initial-tests.ts`; una clave ya usada no cambia de significado.

#### InitialTestLink
Enlace del cliente a su formulario. No es de un solo uso: sirve hasta que vence.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| initialTestId | String (FK) | Pruebas que abre; se borra con ellas |
| tokenHash | String (UNIQUE) | Hash SHA-256 del token |
| expiresAt | DateTime | Expiración (30 días, `INITIAL_TEST_LINK_TTL_DAYS`) |
| createdAt | DateTime | Creación |

#### DailySummary
Un registro por día del resumen que recibe Ferro (Fase 14, DECISIONS A49).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| date | Date (UNIQUE) | Día en `America/Mexico_City`; evita dos resúmenes el mismo día |
| needPlan | Integer | Clientes que necesitan plan |
| waitingTests | Integer | Clientes que no han enviado sus pruebas |
| pendingTransfers | Integer | Transferencias por confirmar |
| sentAt | DateTime? | Cuándo salió el correo |
| createdAt | DateTime | Creación, antes de enviar |

#### RenewalReminder
Un recordatorio de renovación de un mes pagado (Fase 16, DECISIONS A51). La fila se crea antes de enviar.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| servicePeriodId | String (FK) | Mes pagado que termina |
| kind | Enum | `before_end`, `after_3_days` o `after_7_days`; UNIQUE con `servicePeriodId`, para que cada uno salga una sola vez |
| tokenHash | String (UNIQUE) | Hash SHA-256 del token del enlace de baja |
| expiresAt | DateTime | Expiración del enlace (90 días, `RENEWAL_OPT_OUT_TTL_DAYS`) |
| sentAt | DateTime? | Cuándo salió. Nulo: no se supo el resultado |
| createdAt | DateTime | Creación |

#### PlaceQuota
El cupo (Fase 17, DECISIONS A53). Una sola fila (`id = 1`): `clients` (10), `friends` (5) y `updatedAt`.

#### WaitlistEntry
La lista de espera (Fase 17, DECISIONS A53). El orden es el de `createdAt`. Una sola entrada abierta (`waiting` u `offered`) por cliente (índice UNIQUE parcial).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| customerId, programId | String (FK) | Cliente y programa elegido |
| paymentType | Enum | Forma de pago elegida |
| status | Enum | `waiting` → `offered` → `joined`, `expired` o `left`. Una entrada cerrada no se reabre |
| kind | Enum | `client` o `friend`: de qué cupo sale el lugar apartado |
| tokenHash | String? (UNIQUE) | Hash SHA-256 del token del correo |
| offeredAt, offerExpiresAt | DateTime? | Cuándo se apartó y hasta cuándo (48 horas) |
| closedAt | DateTime? | Cuándo salió de la lista |
| createdAt, updatedAt | DateTime | Desde cuándo espera y última actualización |

#### FriendInvitation
Un amigo que invitó Ferro (Fase 17, DECISIONS A53): `email` normalizado, `joinedAt` (cuando paga) y `createdAt`. Una sola abierta por correo. Quitarla borra la fila.

#### OTPVerification
Códigos de un solo uso enviados a un correo: la verificación de los clientes, el inicio de sesión del panel (A43) y el cambio de correo de un cliente (A50).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| customerId | String? (FK) | Cliente asociado, si ya existe |
| purpose | Enum | `customer_verification` (por defecto), `panel_login` o `customer_email_change` (este, además, solo vale para el `customerId` con que se pidió). Un código solo vale para su propósito; solo vale el más reciente de cada correo y propósito |
| email | String | Correo normalizado |
| codeHash | String | HMAC-SHA256 del correo y el código, con una clave derivada de `OTP_SESSION_SECRET` (DECISIONS A16) |
| expiresAt | DateTime | Expiración (10 minutos) |
| attempts | Integer | Intentos (máximo 5) |
| verifiedAt | DateTime? | Fecha de verificación |
| createdAt | DateTime | Creación |

#### AuthSession
Sesiones iniciadas (Fase 9, DECISIONS A43). Genérica: hoy solo las del panel de Ferro (`subject = "panel:ferro"`).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| subject | String | De quién es la sesión (`panel:ferro`) |
| tokenHash | String (UNIQUE) | SHA-256 del token de 32 bytes; el token solo vive en la cookie |
| expiresAt | DateTime | Vencimiento (14 días desde que se entra; no se alarga con el uso) |
| revokedAt | DateTime? | Cuándo se cerró (cerrar sesión o cerrar todas) |
| lastSeenAt | DateTime? | Último uso (se actualiza cada 5 minutos como mucho) |
| ip | String? | IP al entrar |
| userAgent | String? | User-agent al entrar (máximo 512 caracteres) |
| createdAt | DateTime | Creación |

Una sesión vale si `revokedAt` es nulo y `expiresAt > now`. CHECK: `expiresAt > createdAt`. El cron diario borra las vencidas o cerradas hace más de 30 días.

#### WebhookEvent
Registra los eventos recibidos de Stripe.

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| stripeEventId | String (UNIQUE) | ID único del evento |
| eventType | String | Tipo de evento |
| status | Enum | `received` / `processed` / `failed` / `ignored` |
| error | String? | Detalle del error, si lo hubo |
| processedAt | DateTime? | Fecha de procesamiento |
| createdAt | DateTime | Fecha de recepción |

La restricción UNIQUE de `stripeEventId` evita que un evento se procese dos veces.

#### AuditLog
Registra las operaciones sensibles (confirmación de transferencias, intentos fallidos de PIN, cancelaciones, cambios manuales).

| Campo | Tipo | Descripción |
|---|---|---|
| id | String / UUID | Identificador |
| action | String | Acción (`transfer.approved`, `transfer.pin_failed`, `summary.failed`, `plan.delivered`, `plan.corrected`, `plan.removed`, `plan.emailed`, `plan.email_failed`, `plan.pin_failed`, `tests.link_created`, `tests.links_cancelled`, `tests.submitted`, `tests.corrected`, `tests.notification_failed`, `tests.request_failed`, `tests.reminder_failed`, `tests.purged`, `admin.login`, `admin.login_failed`, `admin.logout`, …) |
| actor | String | Quién la hizo (`ferro`, `customer:<id>`, `system`, `stripe`) |
| entityType | String | Entidad afectada |
| entityId | String | ID de la entidad |
| ip | String? | IP de origen |
| userAgent | String? | User-agent |
| metadata | Json? | Datos adicionales, sin información sensible |
| createdAt | DateTime | Fecha |

#### RateLimitBucket
Contadores de rate limit de ventana fija (DECISIONS A16). Viven en la BD porque en Vercel cada instancia tiene su propia memoria.

| Campo | Tipo | Descripción |
|---|---|---|
| key | String (PK) | `<alcance>:<HMAC del identificador>`; la IP o el correo nunca se guardan en claro |
| count | Integer | Solicitudes en la ventana actual (≥ 1) |
| windowStart | DateTime | Inicio de la ventana actual |

Se actualiza con un único `INSERT … ON CONFLICT DO UPDATE` (atómico). Los contadores viejos se purgan con `purgeRateLimitBuckets()` (cron diario, Fase 8).

### 5.4 Consideraciones de integridad
- Los identificadores principales deben ser únicos.
- Las referencias de contratos tienen una restricción UNIQUE y se generan de forma segura ante concurrencia con la secuencia `contract_reference_seq`: `HM-<año en America/Mexico_City>-<consecutivo de 6 dígitos o más>`, sin reinicio anual (DECISIONS A14).
- Restricciones CHECK en la BD: correo normalizado, WhatsApp en E.164, importes positivos (un pago de $0 solo con un descuento que lo cubra, A34), moneda ISO de 3 letras, formato de la referencia, periodo de servicio coherente y límites de intentos (DECISIONS A14).
- Las transiciones de estado del contrato son compare-and-set (`UPDATE … WHERE status IN (…)`), así que dos procesos simultáneos no pueden aplicar la misma transición dos veces.
- Los importes se guardan como `Decimal`, nunca como `float`.
- Las relaciones usan claves foráneas.
- Los registros de pago nunca se sobrescriben cuando hay una renovación; cada renovación crea un Payment y un ServicePeriod.
- Un solo contrato `pending_payment` por cliente (índice único parcial). Al buscar pendientes, primero se vencen en la misma transacción los que llevan 7 días sin actividad.
- Los eventos de Stripe conservan una referencia única.
- Los estados solo cambian mediante operaciones controladas por los servicios de negocio, y los cambios relacionados (Payment + Contract + TransferApproval + AuditLog) se hacen en una sola transacción.

---

## 6. Diseño de integraciones

### 6.1 Stripe
Stripe procesa los pagos y administra las suscripciones. Se usarán:
- Stripe Checkout en modo `payment` para pagos únicos (`stripePriceIdOneTime`), con el formulario de pago incrustado en la landing (`ui_mode: form`, configurado en Checkout Studio; DECISIONS A27, A29).
- Stripe Checkout en modo `subscription` para suscripciones mensuales (`stripePriceIdRecurring`).
- Stripe Billing para los ciclos recurrentes.
- Stripe Webhooks para sincronizar los eventos con la aplicación.

Cada programa tiene en Stripe un Product con dos Prices: uno `one_time` por `monthlyPrice` y uno `recurring` mensual por `subscriptionPrice` (10 % menos; DECISIONS A18). El Product usa el slug como id y los Prices se identifican con `lookup_key` (`<slug>_one_time`, `<slug>_recurring`). `npm run stripe:sync` los crea o actualiza y guarda sus IDs en `programs`; un precio que cambia crea un Price nuevo y archiva el anterior (DECISIONS A26).

Las suscripciones cobran mes con mes desde el primer pago, el comportamiento normal de Stripe (DECISIONS A19).

**Configuración en el Dashboard de Stripe:**
- Reintentos de cobro (DECISIONS A32): programación personalizada con **2 reintentos, 1 día después del intento anterior** (tres intentos en tres días seguidos), sin Smart Retries. Si todos fallan, **cancelar la suscripción**. La app también la cancela al recibir el último intento fallido (§7.5).
- Customer Portal (§7.7): cancelación al final del periodo; cambio entre los tres Price recurrentes sin prorrateo; actualización del método de pago.

Solo el backend crea las sesiones de Checkout. El navegador nunca decide importes ni Price IDs. La sesión incluye `metadata.contractId` y `client_reference_id` para relacionar los eventos con el contrato.

### 6.2 Resend
Resend envía los correos electrónicos.

| Plantilla | Destinatario | Evento |
|---|---|---|
| Verification Code | Cliente | Solicitud de verificación de correo |
| Email Change Code | Correo nuevo del cliente | Ferro pide cambiar su correo desde la ficha: código para dárselo a Ferro por WhatsApp, sin el nombre ni otros datos del cliente (Fase 15, DECISIONS A50) |
| Purchase Confirmation | Cliente | Pago inicial exitoso |
| Welcome Email | Cliente | Activación del servicio (incluye "Ferro te entregará tu plan en 3 a 5 días hábiles", a partir del pago o, si se piden pruebas, de que las envía, y, si `WHATSAPP_COMMUNITY_URL` está configurada, el botón "Unirme a la comunidad HM", DECISIONS A42). Si con ese pago se piden pruebas: siguientes pasos, guía adjunta y botón "Registrar mis pruebas" (DECISIONS A48) |
| Tests Request | Cliente | Enlace a sus pruebas y guía adjunta: cambio de programa al renovar, recordatorio único o envío desde el panel; con el plazo de entrega a partir de que envía sus resultados (Fase 13, DECISIONS A48) |
| Renewal Reminder | Cliente | Recordatorio de renovación (§7.8): 3 días antes de que termine su mes, o 3 y 7 días después. Botón "Renovar mi mes" (no en el de antes), "Escribirle a Ferro" y, al pie, el enlace para dejar de recibirlos (Fase 16, DECISIONS A51) |
| Place Offer | Cliente | Hay un lugar para él: hasta cuándo, "Continuar con mi pago" y "Ya no me interesa". Si Ferro lo admitió como amigo, los pasos para pagar $0 (Fase 17, DECISIONS A53) |
| Friend Invitation | Amigo de Ferro | Tiene un lugar apartado: inscribirse con ese mismo correo y los pasos para pagar $0, sin escribir el código del cupón (Fase 17, DECISIONS A53) |
| Plan Delivery | Cliente | Ferro envía o reenvía el plan desde el panel: fechas del bloque, mensaje, PDF adjunto y botón "Contactar a Ferro por WhatsApp" (Fase 11, DECISIONS A45) |
| Initial Tests | Entrenador | El cliente envió o corrigió sus pruebas: tabla de resultados (con el valor anterior de lo que cambió), comentario, ficha del panel y WhatsApp del cliente (Fase 12, DECISIONS A47) |
| Transfer Pending | Entrenador | Nueva transferencia pendiente, o el cliente cambió la que tenía: datos y botón a `/panel/transferencias`, sin token (DECISIONS A49) |
| Daily Summary | Entrenador | Resumen diario (§7.8): cuántos clientes necesitan plan, cuántos no han enviado sus pruebas y cuántas transferencias hay por confirmar, con un enlace al panel (Fase 14, DECISIONS A49) |
| Payment Received | Entrenador | Cada pago confirmado (pago único, transferencia, primer pago de suscripción): datos completos del cliente y de la compra, y botón "Registrar entrega del plan" |
| Renewal Successful | Entrenador | Renovación exitosa: los mismos datos y su propio botón de entrega |
| Subscription Renewed | Cliente | Renovación exitosa: programa, importe y nuevo periodo (RF-08; DECISIONS A31) |
| Payment Failed | Cliente y entrenador | Primer cobro fallido de una renovación: servicio suspendido; al cliente, el enlace de Stripe para pagar con otra tarjeta. Los reintentos no repiten el aviso |
| Subscription Cancelled | Cliente y entrenador | Al pedir la cancelación en el portal: el servicio sigue hasta el final del periodo, con la fecha (DECISIONS A33). Al terminar la suscripción (contrato `cancelled`): aviso de fin, con un texto propio si fue por los cobros fallidos (A32) |
| Subscription Plan Changed | Cliente y entrenador | Cambio de programa en el portal: el programa nuevo, su importe y desde cuándo aplica (la siguiente renovación) (A33) |
| Subscription Reactivated | Cliente y entrenador | El cliente deshizo la cancelación en el portal: la fecha del siguiente cobro (A33) |
| Subscription Discount Ended | Cliente y entrenador | La suscripción perdió su cupón (Ferro lo quitó o terminó su duración): el precio y la fecha del siguiente cobro. No se envía si ya tiene la cancelación programada (A34) |

Con un cupón (Fase 7B), Purchase Confirmation, Payment Received, Subscription Renewed y Renewal Successful muestran el precio, el descuento con su código y lo cobrado, o "Cortesía (sin costo)" si fue del 100 %.
| Transfer Confirmed | Cliente | Transferencia confirmada |

El remitente ya está definido; se verifica en Resend junto con el dominio (Fase 8). En desarrollo, si no hay `RESEND_API_KEY`, los correos se registran en la consola.

Fuera de producción (staging, previews y local con `RESEND_API_KEY`), todos los correos, también los de Ferro, van solo a `STAGING_EMAIL_TO`, con `[Prueba → destinatario original]` al inicio del asunto. Sin esa variable no se envía ninguno: el envío falla como si Resend lo rechazara y el registro lo dice. Producción la ignora (DECISIONS A52).

Un fallo al enviar un correo nunca revierte una operación de pago ya confirmada: se registra y se puede reintentar.

### 6.3 Neon y PostgreSQL
Neon aloja PostgreSQL (DECISIONS A17). La conexión se hace mediante:
```
DATABASE_URL=
```
Prisma usa esta conexión. La cuenta y el entorno de producción deben configurarse antes del despliegue final.

### 6.4 WhatsApp
No se implementará la integración con la WhatsApp Business API. Se usará un enlace `wa.me` con el número oficial de Ferro (`FERRO_WHATSAPP_NUMBER`) y un mensaje prellenado que incluya el nombre del programa, la referencia del contrato y un texto de contacto.

La landing se prerenderiza en el build, así que lee solo `FERRO_WHATSAPP_NUMBER` (`getWhatsAppNumber()` en `src/lib/config.ts`) sin exigir los demás secretos; si falta, oculta los enlaces de WhatsApp (DECISIONS A12).

El número oficial ya está disponible y se carga en la variable de entorno de Vercel.

El correo de bienvenida puede invitar al grupo de WhatsApp de la comunidad HM con el enlace de invitación de `WHATSAPP_COMMUNITY_URL` (solo `https://chat.whatsapp.com/<código>`). Es opcional en cualquier entorno: sin él, el botón no aparece (DECISIONS A42).

---

## 7. Diseño de API
Los endpoints siguientes son la interfaz interna de la aplicación. Todos validan la entrada con Zod.

### 7.1 Verificación de correo
**`POST /api/verification/request`** — Solicita un código OTP.

Request:
```json
{
  "email": "cliente@email.com"
}
```
Response (siempre la misma, exista o no el correo):
```json
{
  "success": true,
  "message": "Si el correo es válido, recibirás un código."
}
```
- Genera un código de 6 dígitos, guarda su hash, expira en 10 minutos. Solo vale el código más reciente de cada correo.
- Reenvío limitado a uno cada 60 segundos; rate limit por correo (5 códigos por hora) y por IP (20 por hora). Al exceder un límite responde 429 con `retryAfterSeconds` (no revela si el correo existe).
- Si el correo no se puede enviar, responde 502 para que el cliente lo intente de nuevo.

**`POST /api/verification/confirm`** — Valida el código.

Request:
```json
{
  "email": "cliente@email.com",
  "code": "123456"
}
```
Response:
```json
{
  "success": true
}
```
- Máximo 5 intentos por código. Al verificarlo se marca `verifiedAt` y el código queda inutilizable.
- Si es incorrecto responde 400 con `invalid_code` y `remainingAttempts`; si venció, ya se usó o no existe, `code_expired`; con 5 intentos, `too_many_attempts`. Rate limit: 30 intentos por IP y 15 por correo cada 15 minutos.
- Si es correcto, el servidor emite una **sesión de verificación**: una cookie `httpOnly`, `Secure`, `SameSite=Lax`, firmada con `OTP_SESSION_SECRET` (HMAC-SHA256), que contiene el correo verificado y dura 30 minutos. En producción se llama `__Host-hm_verification`.
- Ningún endpoint que cree contratos o muestre datos privados funciona sin esta sesión.

### 7.2 Clientes
**`POST /api/customers`** — Crea al cliente o lo asocia a uno existente. **Requiere la sesión de verificación**; el correo se toma de la sesión, no del body.

Request:
```json
{
  "fullName": "Nombre del cliente",
  "whatsapp": "+52XXXXXXXXXX"
}
```
Response:
```json
{
  "success": true,
  "customerId": "customer_id"
}
```
Si el correo ya existe, se reutiliza el Customer y se actualizan `fullName` y `whatsapp`. No se acepta el campo `country`.

### 7.3 Contratos
**`POST /api/contracts`** — Crea una contratación. Requiere la sesión de verificación, y el `customerId` debe corresponder al correo de la sesión.

Request:
```json
{
  "customerId": "customer_id",
  "programId": "program_id",
  "paymentType": "transfer"
}
```
Response:
```json
{
  "success": true,
  "contractId": "contract_id",
  "reference": "HM-2026-000001",
  "status": "pending_payment"
}
```
El servidor determina el importe a partir del programa guardado y de la modalidad.

**Reglas antes de crear cualquier contrato** (también en `/api/checkout` y `/api/transfers`; DECISIONS A20), dentro de una transacción con el `pg_advisory_xact_lock` del cliente:
1. Vencer los pendientes del cliente con más de 7 días sin actividad.
2. Si el cliente tiene una suscripción en `incomplete`, `active`, `past_due` o `unpaid`, responder `409 subscription_active` (la página ofrece el portal).
3. Si tiene un contrato `pending_payment`:
   - Del mismo programa y modalidad: reutilizarlo (misma referencia), actualizar `lastActivityAt` y, si es transferencia sin enlace vigente, generar uno nuevo y avisar a Ferro.
   - De otro programa o modalidad: responder `409 pending_contract_exists` con el resumen del pendiente (programa, modalidad, importe, referencia) para que la página pregunte "¿continuar o cambiar?". La elección vuelve en el mismo endpoint con `pendingAction: "continue" | "change"`.
   - Con `change`: actualizar ese contrato (programa, modalidad, importe de la BD), invalidar su enlace de transferencia o expirar su Checkout en Stripe, y escribir `contract.pending_changed` en AuditLog.
4. Mes con mes, sin pagos por adelantado (DECISIONS A28): si tiene un mes pagado sin terminar (`scheduled` o `active`, de pago único o transferencia, con `serviceEndDate > now`), responder `409 active_period` con `activeUntil` (fin de ese mes). Se revisa antes que el pendiente. El siguiente mes se paga a partir del día en que termina.

`POST /api/transfers` (y en la Fase 5 `/api/checkout`) responde 201 al crear un contrato y 200 al reutilizar, retomar o cambiar el pendiente, con `outcome` (`created`, `reused`, `continued`, `changed`). Implementado en `contract-request.service` (DECISIONS A25).

**`GET /api/contracts/pending`**: requiere la sesión de verificación. Devuelve el resumen del pendiente del cliente de esa sesión, si existe. Nunca recibe un correo ni una referencia como parámetro.

### 7.4 Checkout
**`POST /api/checkout`** — Crea una sesión de Stripe Checkout. Requiere la sesión de verificación.

Request (igual que `POST /api/transfers` más `mode`; el correo sale de la sesión y el Price y el importe, de la BD; DECISIONS A26):
```json
{
  "fullName": "Nombre del cliente",
  "whatsapp": { "country": "MX", "number": "55 1234 5678" },
  "program": "hm-run",
  "privacyAccepted": true,
  "mode": "payment",
  "pendingAction": "continue"
}
```
Valores permitidos para `mode`: `payment` (Fase 5) y `subscription` (Fase 6). `pendingAction` es opcional. La respuesta repite `mode`.

En modo `subscription` (DECISIONS A31) el contrato es `subscription` por `subscriptionPrice`, la sesión usa el Price `recurring` y lleva `subscription_data.metadata.contractId` (Stripe la copia a cada factura); no lleva `payment_intent_data` ni `saved_payment_method_options`. Una sesión abierta se reutiliza solo si es del mismo modo y Price.

Response (201 al crear el contrato; 200 al reutilizar, retomar o cambiar el pendiente):
```json
{
  "success": true,
  "clientSecret": "cs_..._secret_...",
  "publishableKey": "pk_...",
  "returnUrl": "https://<dominio>/pago/exito",
  "reference": "HM-2026-000001",
  "status": "pending_payment",
  "outcome": "created"
}
```
El backend valida el programa, su disponibilidad, el Price correspondiente y que su importe coincida con `monthlyPrice` (`payment`) o `subscriptionPrice` (`subscription`), antes de crear el contrato. Aplica las reglas de §7.3, crea o reutiliza el contrato `pending_payment` y guarda `stripeCheckoutSessionId`.
- Un pendiente reutilizado conserva su sesión si sigue abierta y cobra el mismo Price; si venció, se abre otra con la misma referencia. Si ya se completó y Stripe todavía no avisa (pago asíncrono), responde `409 payment_in_progress`.
- "Cambiar" invalida el enlace de transferencia o expira la sesión anterior en Stripe.
- El cliente de Stripe se crea una sola vez y se guarda en `Customer.stripeCustomerId`.
- Respuestas de error: `401` sin sesión; `400` datos inválidos; `409` reglas de §7.3 o `payment_in_progress`; `422 program_unavailable`; `503 payments_unavailable` (sin Stripe, Price ausente o distinto, o error de Stripe). Rate limit: 10 por IP por hora.
- La sesión usa el formulario de pago incrustado (`ui_mode: form`, DECISIONS A29): el navegador lo monta con `stripe.initCheckoutFormSdk` usando `clientSecret` y `publishableKey` (del mismo modo que la clave secreta; si no, 503) y confirma el pago con `returnUrl`. Al pagar, lleva al cliente a `/pago/exito`, que solo informa. No pide el nombre (ya está en el registro) y permite guardar la tarjeta en Stripe.
- Cupones (Fase 7B, DECISIONS A34): la sesión lleva `allow_promotion_codes: true` en los dos modos y el formulario muestra el campo de código; el navegador nunca manda un importe ni un descuento: Stripe valida el código y calcula el descuento. La página escucha el evento `change` del SDK para mostrar el descuento y el total. En modo `subscription`, `payment_method_collection: "if_required"`: con un total de $0 no se pide tarjeta. Si el cupón que dejó el total en $0 termina (`once` o `repeating`), el navegador manda su texto en `couponCode`, el servidor lee la duración en Stripe y responde otra sesión con `discounts` y `payment_method_collection: "always"` (`cardRequired: true`; DECISIONS A54). Una sesión abierta de antes de ese cambio no se reutiliza.

- Cupo (Fase 17, §7.12): sin lugar, `409 no_place`. La sesión vence a los 31 minutos (`expires_at`) y aparta el lugar 36 minutos. Con `savedData: true` en lugar de `fullName`, `whatsapp` y `privacyAccepted`, usa los datos guardados del correo de la sesión.

### 7.5 Webhooks de Stripe
**`POST /api/webhooks/stripe`** — Recibe los eventos de Stripe.

Eventos que se escuchan (una sola fuente de verdad por flujo):

| Flujo | Evento | Acción |
|---|---|---|
| Pago único | `checkout.session.completed` | Si `payment_status = paid` o `no_payment_required` (cupón del 100 %, A34): crear el Payment y el ServicePeriod, y activar el contrato (o `scheduled` si es un pago tardío con un mes vigente). Si es `unpaid` (pago asíncrono), esperar. |
| Pago único | `checkout.session.async_payment_succeeded` | Igual que el anterior con `paid`. |
| Pago único | `checkout.session.async_payment_failed` | Registrar el Payment fallido. El contrato sigue `pending_payment` (nunca se activó) y el cliente puede reintentar; se le avisa (DECISIONS A26, B15). |
| Suscripción | `checkout.session.completed` (modo subscription) | Solo relacionar `stripeSubscriptionId` con el contrato; **no** crea el Payment. |
| Suscripción | `invoice.paid` | **Única fuente de Payments** (primer pago y renovaciones). Crea el Payment y el ServicePeriod con el periodo de la línea de la suscripción en la factura y el programa del Price facturado; activa (`pending_payment`/`expired`), extiende (`active`) o reactiva (`payment_failed`) el contrato. En renovaciones, Renewal Successful (Ferro) y Subscription Renewed (cliente). Una factura de importe 0 no abre un mes, salvo que sea por un descuento (`total_discount_amounts`, cortesía o mes gratis, A34). |
| Suscripción | `invoice.payment_failed` | Registrar cada intento como Payment fallido. En una renovación de un contrato `active`, pasarlo a `payment_failed` (servicio suspendido) y avisar una vez (cliente y Ferro). En el último intento (`next_payment_attempt = null`; el tercero, DECISIONS A32), cancelar la suscripción en Stripe si sigue viva y pasar el contrato a `cancelled`. Si falla el primer pago, el contrato sigue pendiente. |
| Suscripción | `customer.subscription.created` / `updated` / `deleted` | Solo sincronizar Subscription (estado, periodo, `cancelAtPeriodEnd`, programa). Si Stripe la cancela, el contrato `active`/`payment_failed` pasa a `cancelled`. |

Todos los eventos de suscripción vuelven a leer la suscripción en Stripe (`subscriptions.retrieve`) con el contrato bloqueado y copian su estado actual, así que una entrega fuera de orden no deja un estado viejo (DECISIONS A31). El contrato se encuentra por la Subscription ya ligada o por `metadata.contractId`. Una segunda suscripción del mismo contrato no se guarda: su cobro se registra sin abrir un mes y se avisa a Ferro para cancelarla.

No se escuchan `payment_intent.succeeded` ni `payment_intent.payment_failed`.

Pasos del procesamiento:
1. Verificar la firma del webhook con `STRIPE_WEBHOOK_SECRET` usando el body crudo (400 si falla; 503 si falta el secreto).
2. Insertar el evento en WebhookEvent (`ON CONFLICT DO NOTHING`) y, en una transacción, bloquear su fila (`FOR UPDATE`); si ya está `processed` o `ignored`, responder 200 sin procesarlo.
3. Recuperar y bloquear el contrato o la suscripción asociada.
4. Actualizar los registros en la misma transacción.
5. Marcar el evento como `processed` (o `ignored` si no es de esta tabla). Si algo falla, se revierte todo, el evento queda `failed` y se responde 500 para que Stripe lo reintente.
6. Después de confirmar, enviar las notificaciones: al cliente, Purchase Confirmation y Welcome (primer pago); a Ferro, Payment Received o Renewal Successful con el botón de entrega.

El Payment guarda el importe que cobró Stripe; si no coincide con el contrato, se respeta y se audita. Con un cupón (A34) guarda también el descuento y el código, se audita `stripe.discount_applied` y la comparación usa el precio antes del descuento. Un cobro para un contrato que ya estaba pagado se registra sin abrir otro mes y se avisa a Ferro para que lo revise en Stripe (DECISIONS A26).

Si el contrato estaba `expired`, el pago se respeta igual y se audita `contract.paid_after_expiry` (DECISIONS A20).

Los eventos se procesan de forma idempotente y toleran entregas repetidas o fuera de orden. El pago nunca se confirma desde la página de éxito del navegador.

### 7.6 Transferencias
**`POST /api/transfers`** — Crea una transferencia pendiente. Requiere la sesión de verificación.

Request (el correo se toma de la sesión, no del body; el importe sale del programa en la BD):
```json
{
  "fullName": "Nombre del cliente",
  "whatsapp": { "country": "MX", "number": "55 1234 5678" },
  "program": "hm-run",
  "privacyAccepted": true
}
```

Response:
```json
{
  "success": true,
  "reference": "HM-2026-000001",
  "status": "pending_payment"
}
```
En una transacción crea o asocia el Customer (como `POST /api/customers`), crea el contrato `pending_payment` y escribe AuditLog (`transfer.requested`). Después envía el correo Transfer Pending a Ferro con el enlace `${APP_URL}/panel/transferencias`, donde la confirma (§7.9); si falla, el contrato se conserva y se registra `transfer.notification_failed`. La respuesta también incluye el programa, el importe y el enlace `wa.me` prellenado (RF-10).

Aplica las reglas de §7.3 (un solo pendiente por cliente, vencimiento, suscripción activa, mes vigente). Un doble envío dentro de la misma sesión devuelve el mismo contrato sin reenviar el correo (DECISIONS A16). Rate limit: 10 por IP por hora.

Lo que sigue solo atiende los enlaces de correos anteriores a la Fase 14, hasta que vencen (DECISIONS A49).

**`GET /transfer/confirm/[token]`** — Página privada para que Ferro revise la transferencia.

- **Solo lectura**: no modifica el contrato ni el token.
- Muestra: cliente, correo, programa, importe, método de pago, referencia y estado actual.
- Incluye un campo de PIN y los botones "Sí, confirmar pago" y "No, regresar". "No, regresar" no envía nada al servidor.
- Encabezados: `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `Cache-Control: no-store`.
- Si el token expiró, ya se usó o fue invalidado, muestra el mensaje correspondiente y, si sigue sin pagarse, un botón a las transferencias del panel.

**`POST /api/transfers/confirm`** — Confirma la transferencia. Es la única acción posible: no existe `reject`.

Request:
```json
{
  "token": "secure_random_token",
  "pin": "******"
}
```
Comportamiento:
1. Calcula el hash del token y busca un TransferApproval válido.
2. Verifica el PIN contra `FERRO_APPROVAL_PIN_HASH`. Si es incorrecto, incrementa `pinAttempts`, escribe la auditoría y responde con error; con 5 errores, invalida el token.
3. Verifica que el contrato siga en `pending_payment` o en `expired` (pago tardío: se respeta y se audita `contract.paid_after_expiry`, DECISIONS A20).
4. En una sola transacción: marca `usedAt` y `approvedBy = "ferro"`, crea el Payment (`method = transfer`, `succeeded`), el ServicePeriod (un mes desde la confirmación), pasa el contrato a `active` (o `scheduled`) y escribe AuditLog (IP, user-agent).
5. Después de la transacción, envía Transfer Confirmed y Welcome al cliente y Payment Received (con el botón de entrega) a Ferro.

Está protegido contra reenvíos y solicitudes duplicadas: un token usado o un contrato ya activo se rechazan sin efectos.

Cada intento se cuenta (compare-and-set sobre `pinAttempts`) antes de comparar el PIN, así que con solicitudes simultáneas no se prueban más de 5 PIN por enlace; si el PIN es correcto, ese intento se descuenta al aprobar. Rate limit: 20 por IP cada 15 minutos (DECISIONS A23).

Respuestas: `200` con `reference`, `status`, `serviceStartDate` y `serviceEndDate`; `400` datos inválidos (sin token o sin PIN); `403 invalid_pin` con `remainingAttempts`; `404 link_unavailable` (token inexistente); `410 link_unavailable` con `reason` `expired`, `used` o `invalidated` (también al quinto PIN incorrecto); `409 contract_not_pending`; `503` si falta `FERRO_APPROVAL_PIN_HASH`.

Cupo (Fase 17, §7.12): sin lugar, `409 no_place`. También acepta `savedData: true`, como `/api/checkout`.

### 7.7 Suscripciones y Customer Portal
**`POST /api/portal`**: requiere la sesión de verificación y no recibe body. Busca el `stripeCustomerId` del cliente de esa sesión y responde con la URL de una sesión del Stripe Customer Portal (`return_url` = la landing, `locale: es-419`). Si el cliente no tiene una suscripción, responde lo mismo que si no existiera, sin revelar nada (DECISIONS A33):
- Abre el portal con una suscripción `active`, `past_due` o `unpaid` (también con la cancelación programada, para deshacerla).
- Respuestas: `200 { url }`; `401` sin sesión; `404 subscription_not_found` (correo desconocido, sin suscripción, `incomplete` o `canceled`, siempre el mismo mensaje); `429`; `503 portal_unavailable` (sin Stripe o si Stripe falla). Rate limit: 10 por IP por hora. Se audita `portal.session_created`.
- Se llega desde la página `/suscripcion` (correo → código → portal), enlazada en el pie de página y en los correos de la suscripción, y desde el aviso de `409 subscription_active` del formulario, que abre el portal directo porque el correo ya está verificado.

En el portal (DECISIONS A21), el cliente puede:
- Cancelar, con efecto al final del periodo.
- Cambiar de programa entre los tres Price recurrentes, sin prorrateo. Aplica en la siguiente renovación.
- Actualizar su tarjeta.

El sistema se entera por `customer.subscription.updated/deleted`: sincroniza Subscription y, al cancelarse, pasa el contrato a `cancelled` y envía Subscription Cancelled al cliente y a Ferro. No hay endpoints propios de cancelación ni de consulta de suscripciones.

Avisos de los cambios (DECISIONS A33): cada evento de la suscripción compara la fila Subscription de antes y de después de copiar el estado de Stripe. Si `cancelAtPeriodEnd` pasa a `true` (por `cancel_at_period_end` o `cancel_at`), se avisa la cancelación programada; si vuelve a `false`, la cancelación deshecha; si cambia el programa, el cambio de programa. Solo para contratos `active` o `payment_failed` y nunca en la primera sincronización (el alta). Como el primer evento que ve un cambio lo copia, los siguientes ya no lo ven: un evento repetido o fuera de orden no repite el aviso. El motivo del fin sale de `cancellation_details.reason` (`payment_failed` → texto de cobros fallidos). Los correos se envían después de confirmar la transacción.

### 7.8 Entrega del plan
Solo registra un dato de referencia (DECISIONS A19, A44): un PlanBlock por entrega. El botón "Registrar entrega del plan" de Payment Received y Renewal Successful abre la ficha del cliente, `${APP_URL}/panel/clientes/[id]`, donde se registra (§7.9, DECISIONS A46). `deliveredOn` no puede ser futuro (en `America/Mexico_City`) ni anterior al día de `paidAt` ni a la entrega del bloque previo; `weeks`, de 1 a 12. Los días del bloque los calcula `utils/plan-block.ts`, con la fila del cliente bloqueada. No cambia estados, periodos ni cobros, y no envía correos.

**`GET /api/cron/daily`**: lo llama Vercel Cron una vez al día. Exige `Authorization: Bearer ${CRON_SECRET}`. Ejecuta tareas idempotentes:
- Vencer los pendientes (`pending_payment → expired`).
- Persistir `scheduled → active` y `active → completed`.
- Purgar los códigos de un solo uso vencidos hace más de un día y las sesiones del panel vencidas o cerradas hace más de 30 días.
- Desde la Fase 9 **no** envía el recordatorio por cliente de entrega pendiente (DECISIONS B20 d, A43): los pendientes se ven en el panel.
- Purgar `rate_limit_buckets`.
- Borrar las pruebas iniciales (y sus enlaces) de quien terminó su último mes pagado hace 12 meses o más, con `tests.purged` (Fase 13).
- Mandar el recordatorio de las pruebas iniciales (Fase 13): `reminderDueOn` ya llegó, sin enviar, sin cancelar, sin recordatorio previo, con un mes pagado que no ha terminado y sin plan posterior. Marca `reminderSentAt` antes de enviar; solo lo deshace si Resend rechazó el correo, y entonces se intenta al día siguiente.
- Mandar los recordatorios de renovación (Fase 16, DECISIONS A51), antes del resumen. Para cada cliente se toma su último mes pagado (el que termina más tarde): si es de pago único o transferencia, `remindRenewal` es verdadero, no pidió la baja, no tiene una transferencia pendiente ni una suscripción sin cerrar, sale el que toque ese día (`utils/renewal-reminder.ts`: −3, +3 o +7 días naturales, con hasta 2 días de retraso). Se decide y se crea la fila RenewalReminder en una transacción con el mismo `pg_advisory_xact_lock` de las contrataciones; el correo sale después. La fila solo se borra si Resend lo rechazó. Un fallo se audita (`renewal.reminder_failed`) y no detiene a los demás clientes. La respuesta incluye `renewalsReminded`.
- Avanzar la lista de espera (Fase 17, §7.12), después de vencer los pendientes: cierra los turnos vencidos y ofrece los lugares libres. La respuesta incluye `placesOffered`.
- Mandar el resumen diario a Ferro (Fase 14, DECISIONS A49), al final: solo en días hábiles y solo si algún conteo es mayor que cero. Los conteos son los del panel (`listPanelCustomers`, `countPendingTransfers`). Crea la fila DailySummary (`date` UNIQUE) antes de enviar; solo la borra si Resend rechazó el correo. Un fallo se audita (`summary.failed`) y no hace fallar el cron. La respuesta incluye `summarySent`.

Los días hábiles (sin sábados, domingos ni los días de descanso obligatorio de la LFT, art. 74) están en `src/utils/business-calendar.ts`; el panel los usa para contar los días que un cliente lleva esperando su plan. `vercel.json` programa el cron a las 14:05 UTC (8:05 en Ciudad de México) (DECISIONS A25).

### 7.9 Panel de Ferro (Fases 9 a 17, DECISIONS B20, A43, A44, A45, A49, A50, A51, A53)
Solo Ferro. Todas las respuestas llevan `Cache-Control: no-store`; `/panel` y `/api/panel` además `X-Robots-Tag: noindex, nofollow` y `Referrer-Policy: no-referrer` (`next.config.ts`). Las rutas `POST` exigen `application/json`, salvo las dos que envían un PDF (§9.5).

**`POST /api/panel/login/request`** `{ "email": "…" }` → `200 { message }` para cualquier correo, también si el correo no se pudo enviar (queda en el log). Solo `PANEL_LOGIN_EMAIL` recibe un código (`OTPVerification.purpose = panel_login`, 10 minutos, 5 intentos). Rate limit: 10 por hora por IP; por correo, 1 cada 60 s y 5 por hora, contados igual para cualquier correo (`429`).

**`POST /api/panel/login/confirm`** `{ "email", "code", "pin" }`. El PIN se compara (bcrypt, `FERRO_APPROVAL_PIN_HASH`) dentro del mismo intento del código: un PIN incorrecto cuenta como intento y no gasta el código. Si los tres son correctos: crea la AuthSession, escribe `admin.login` y pone la cookie (§9.7) → `200 { expiresAt }`. Cualquier fallo → `400 invalid_login` con el mismo mensaje, y `admin.login_failed` con el motivo (`invalid`, `expired`, `too_many_attempts`, `unauthorized_email`), sin el correo. Sin hash del PIN → `503`. Rate limit: 20 por IP y 10 por correo cada 15 minutos.

**`POST /api/panel/logout`** → cierra la sesión de la cookie (si existe; `admin.logout`, `this_device`) y borra la cookie. Siempre `200`.

**`POST /api/panel/logout-all`** (exige sesión) → cierra todas las sesiones del panel (`admin.logout`, `all_devices`, cuántas) y borra la cookie → `200 { closed }`.

**`POST /api/panel/deliveries`** (exige sesión) `{ "customerId": "uuid", "latestBlockId": "uuid" | null, "deliveredOn": "2026-12-18", "weeks": 4 }` → crea un PlanBlock con las reglas de §7.8 y `plan.delivered` con `source: "panel"`. El mes pagado (y su programa) es el último que ya había empezado el día de la entrega. `latestBlockId` es el bloque más reciente que mostraba la ficha: si ya no lo es (doble clic, otra pestaña), responde `409 stale_block` y no registra nada. `200` con el bloque.

**`POST /api/panel/deliveries/correct`** (exige sesión) `{ "blockId", "deliveredOn", "weeks" }` → corrige el bloque más reciente, recalcula sus días y escribe `plan.corrected` con los valores de antes y después. También completa la duración de las entregas anteriores a la Fase 10.

**`POST /api/panel/deliveries/remove`** (exige sesión) `{ "blockId" }` → marca `removedAt` en el bloque más reciente y escribe `plan.removed`.

Las tres: sin PIN (solo guardan un dato de referencia); `404` si el cliente o el bloque no existe, `409 stale_block` si el bloque no es el más reciente, `422 invalid_date`. Rate limit compartido: 120 por IP cada 15 minutos.

**`POST /api/panel/deliveries/email`** (exige sesión y PIN, Fase 11) → registra la entrega y envía su PDF. `multipart/form-data` con el encabezado `X-HM-Panel` y dos campos: `data` (JSON con lo de `/deliveries` más `message` y `pin`) y `file`. Orden: rate limit, sesión, tamaño declarado, datos, archivo (hasta 4 MB, `%PDF-` al inicio y `%%EOF` al final), PIN. Después, en una transacción, crea el PlanBlock y el PlanEmail; al terminar envía el correo y anota `sentAt` o `failedAt` con `plan.emailed` o `plan.email_failed`. `200` con el bloque y `emailed`: `false` si el correo falló (la entrega sí quedó).

**`POST /api/panel/deliveries/resend`** (exige sesión y PIN, Fase 11) → igual, con `data` = `{ "blockId", "message", "pin" }`: envía el PDF del bloque más reciente, por primera vez o de nuevo. `200 { emailed: true }`, `502 email_failed` si no salió, `409 missing_duration` si al bloque le falta la duración.

Las dos, además de los errores de las otras tres: `400`/`422 invalid_file`, `413 file_too_large`, `403 invalid_pin` con `remainingAttempts`, `429 pin_locked` con `retryAfterSeconds` (§9.7). Rate limit: 40 por IP cada 15 minutos.

**`POST /api/panel/transfers/confirm`** (exige sesión y PIN, Fase 14) `{ "contractId", "programSlug", "amount": "1200.00", "pin" }` → registra el pago de una transferencia pendiente o vencida. `programSlug` y `amount` son los que mostraba la lista y solo se comparan con la BD: si ya no coinciden, `409 stale_transfer`. Todo se comprueba antes de contar el intento de PIN y otra vez dentro de la transacción, con el contrato bloqueado. La transacción es la de §7.6 (Payment, ServicePeriod, estado, `transfer.approved` con `source: "panel"`) e invalida los enlaces que tuviera el contrato; después salen los mismos correos. `200` con `reference`, `status`, `serviceStartDate` y `serviceEndDate`; `404`; `409 contract_not_pending`; `403 invalid_pin` con `remainingAttempts`; `429 pin_locked` (§9.7); `503` sin hash del PIN. Usa el rate limit compartido del panel. No existe `reject`.

**`POST /api/panel/customers/update`** (exige sesión, Fase 15) `{ "customerId", "fullName", "whatsapp": { "country": "MX", "number": "55 1234 5678" } }` → guarda el nombre y el WhatsApp (E.164) con las validaciones del formulario y escribe `customer.updated` con los campos que cambiaron, sin los valores. Sin PIN. `200 { changed }`; sin cambios no escribe nada. Cualquier otro campo se ignora. Usa el rate limit compartido del panel. Si el cliente tiene `stripeCustomerId`, al final de la transacción cambia `name` y `phone` en Stripe; si falla, no se guarda nada: `502 stripe_failed`.

**`POST /api/panel/customers/email/request`** (exige sesión, Fase 15) `{ "customerId", "email" }` → manda un código al correo nuevo (`purpose = customer_email_change`, 10 minutos, 5 intentos). `422 invalid_email` si es igual al actual, `409 email_in_use` si es de otro cliente, `502 email_failed` si no salió. Rate limit: 20 por hora por IP; por correo nuevo, 1 cada 60 s y 5 por hora.

**`POST /api/panel/customers/email/confirm`** (exige sesión y PIN, Fase 15) `{ "customerId", "email", "code", "pin" }` → comprueba el PIN y después, en una transacción, consume el código, bloquea al cliente, cambia el correo, escribe `customer.email_changed` (`source: "panel"`, sin los correos) y, al final, lo cambia en Stripe. Si Stripe falla se revierte todo, también el uso del código: `502 stripe_failed`. `200 { email }`; `400 invalid_code` con `remainingAttempts`, `code_expired` o `too_many_attempts`; `403 invalid_pin`; `409 email_in_use`; `429 pin_locked` (§9.7); `503` sin hash del PIN.

Las tres responden `404` si el cliente no existe.

**`POST /api/panel/waitlist/…`** (exigen sesión, Fase 17, DECISIONS A53):
- `admit` `{ "entryId", "friend", "confirmOver" }` → aparta un lugar 48 horas y manda el correo. `200 { expiresAt }`.
- `invite` `{ "email", "confirmOver" }` → invita a un amigo. Rate limit: 20 por hora por IP. `409 cannot_invite` si ya está invitado o en la lista, `409 already_has_place` si ya tiene un lugar.
- `uninvite` `{ "invitationId" }` → quita la invitación.
- `quota` `{ "clients", "friends", "pin" }` → cambia el cupo (de 0 a 200). `200 { offered }`: cuántos avisos salieron. `403 invalid_pin` y `429 pin_locked` como en §9.7.

`409 quota_full` si se pasa del cupo sin `confirmOver`; `409 stale_waitlist` si la lista ya cambió; `502 email_failed` si el correo se rechazó, y entonces nada queda apartado. La página es `GET /panel/lista-de-espera`.

Sin una sesión válida (sin cookie, alterada, vencida o cerrada), toda ruta que la exige responde `401 session_required`, sin datos, y borra la cookie.

**Páginas.** `GET /panel/entrar` (si ya hay sesión, lleva a Clientes; con `?cliente=<uuid>`, a la ficha de ese cliente, también después de entrar: `utils/panel-links.ts` ignora cualquier valor que no sea un UUID; con `?seccion=transferencias`, a Transferencias); `GET /panel` → `/panel/clientes`; `GET /panel/clientes?filtro=pendientes|pruebas|activos|inactivos|todos&q=…`, `GET /panel/clientes/[id]` y `GET /panel/transferencias?estado=pendientes|vencidas|confirmadas` (vencidas y confirmadas, los últimos 90 días). Cada página valida la sesión contra la BD antes de leer datos (`requirePanelPageSession`) y si no hay una válida redirige a `/panel/entrar` (desde una ficha, con su `?cliente=`; desde Transferencias, con `?seccion=`); `src/proxy.ts` además responde `307` a esas páginas cuando llegan sin cookie. Definiciones de los filtros y orden en DECISIONS A43, A44 y A48 (`panel-customers.service`, con la lógica pura en `utils/panel-customer-list.ts` y `utils/plan-block.ts`). Clientes manda a todos los clientes que pagaron y `components/panel/CustomerList` filtra y busca en el navegador mientras Ferro escribe, actualizando la URL con `history.replaceState`; `filtro` y `q` solo fijan la vista inicial.

**Recordatorios de renovación en la ficha** (Fase 16): `summarizeRenewal` usa la misma regla que el cron. Cada uno está enviado, programado (con su día), por salir en el próximo cron, sin enviar (ya no aplica) o sin confirmar; con aviso si el cliente pidió la baja, si están en pausa por una transferencia o si su mes terminó antes de la Fase 16. Con suscripción no se muestra.

### 7.10 Pruebas iniciales (Fases 12 y 13, DECISIONS A47, A48)
**Cuándo se piden.** `createServicePeriod` crea el InitialTest en la misma transacción que el mes pagado cuando ese mes es el "Mes 1" del cliente (`numberCustomerMonths`). El enlace se crea después, al mandar el correo (`createTestsInvitation`). Las pruebas del mes vigente son las más recientes del mismo programa pedidas desde ese "Mes 1" (`firstMonthOf`, `currentTests`); se esperan si no se enviaron, no se cancelaron y no hay un plan posterior.

**`POST /api/panel/initial-tests/email`** (exige sesión, sin PIN) `{ "customerId" }` → crea un enlace como `/link` y se lo manda al cliente con la guía. No devuelve el enlace. `404`, `409 no_current_month`, `409 already_submitted` si ya las envió, `502 email_failed`. Rate limit: el de las acciones del panel y 5 por cliente cada hora.

**`POST /api/panel/initial-tests/link`** (exige sesión, sin PIN) `{ "customerId" }` → crea un enlace al formulario del programa del mes vigente: `200 { url, programName, expiresAt }`. Reutiliza las pruebas de ese programa que todavía se pueden llenar o corregir; si no hay, crea unas nuevas. `404` si el cliente no existe, `409 no_current_month` si no tiene un mes vigente. Rate limit: el de las acciones del panel.

**`POST /api/panel/initial-tests/cancel`** (exige sesión, sin PIN) `{ "customerId" }` → vence en ese momento todos los enlaces vigentes del cliente (`expiresAt = now`) y marca `cancelledAt` en las pruebas que no ha enviado, sin borrarlas: deja de estar en "Esperando pruebas". Repetirlo no hace nada. `404` si el cliente no existe.

**`GET /pruebas/[token]`** → página del cliente, de solo lectura: formulario, resultados enviados o aviso de que ya tiene su plan. Solo muestra el nombre de pila, el programa y sus resultados. `noindex`, `no-referrer` y `no-store`.

**`POST /api/initial-tests/save`** `{ "token", "results", "comment" }` → guarda el avance. `results` lleva el texto de cada campo; se aceptan vacíos, pero lo escrito debe ser válido. `409 already_submitted` si ya se habían enviado.

**`POST /api/initial-tests/submit`** (mismo body) → envía los resultados completos o los corrige. Sin cambios respecto a lo enviado no hace nada ni manda correo.

Las dos responden `200 { form }` con el formulario actualizado; `400 invalid_input` con `fields` (`results.<campo>`, `comment`); `404 link_unavailable` si el enlace no existe o venció (misma respuesta); `409 plan_delivered` si ya recibió su plan. Rate limit: 60 por IP cada 15 minutos y, en `submit`, 10 por enlace cada hora.

### 7.11 Dejar de recibir los recordatorios de renovación (Fase 16, DECISIONS A51)
**`GET /recordatorios/[token]`** → página de solo lectura con el botón "Dejar de recibirlos", o el aviso de que ya no los recibe. No muestra ningún dato del cliente. `noindex`, `no-referrer` y `no-store`.

**`POST /api/renewal-reminders/stop`** `{ "token" }` → guarda `Customer.renewalOptOutAt` y escribe `renewal.opted_out`. `200`; repetirlo responde lo mismo y no cambia nada. `404 link_unavailable` si el enlace no existe o venció (misma respuesta). Rate limit: 30 por IP cada 15 minutos.

### 7.12 Cupo y lista de espera (Fase 17, DECISIONS A53)
**Cupo.** `readPlaces` calcula los lugares ocupados y apartados, uno por persona; si alguien tiene varios motivos cuenta el primero: `active`, `renewing`, `invited`, `offered`, `transfer`, `paying`. Es de amigo si su último pago fue de $0 con un cupón. Todo lo que reparte lugares corre en una transacción con el mismo candado (`lockPlaces`). `/api/checkout` y `/api/transfers` ofrecen antes los lugares libres a la lista y después comprueban `assertPlace`: pasa quien ya tiene un lugar, o quien cabe si nadie espera. Si no, `409 no_place` con `waiting` (`{ programSlug, programName, paymentType }` de su entrada, o `null`), sin guardar nada.

**`POST /api/waitlist`** (sesión de verificación): los campos del formulario, menos el correo, más `paymentType` (`transfer`, `one_time` o `subscription`) → entra a la lista, o cambia su elección si ya estaba. `409 already_has_place` si ya tiene un lugar.

**`POST /api/waitlist/leave`** (sesión de verificación) `{}` → sale de la lista. Repetirlo responde lo mismo.

**`GET /lugar/[token]`** y **`GET /lugar/[token]/salir`** → solo lectura. Muestran el nombre de pila, el programa y la fecha límite; nunca el correo ni el WhatsApp. `noindex`, `no-referrer` y `no-store`.

**`POST /api/waitlist/continue`** `{ "token" }` → manda un código al correo de quien tiene el lugar. `200 { email }`. Después sigue el flujo normal con `savedData: true`.

**`POST /api/waitlist/decline`** `{ "token" }` → sale de la lista y el lugar pasa a la siguiente persona.

Las dos últimas: `404 offer_unavailable` si el enlace no existe, venció o ya se usó. Rate limit de las cuatro: 30 por IP cada 15 minutos.

`advanceWaitlist` cierra los turnos vencidos y ofrece los lugares libres, en orden. Corre en cada solicitud de contratación, después de cada webhook de Stripe, al salir alguien, al cambiar el cupo y en el cron.

---

## 8. Flujos técnicos

### 8.1 Verificación de correo (común a todos los flujos)
```
Formulario (nombre, correo, WhatsApp, programa, privacidad)
  |
  v
POST /api/verification/request  -> respuesta idéntica exista o no el correo
  |
  v
Cliente escribe el código
  |
  v
POST /api/verification/confirm  -> cookie de sesión de verificación (30 min)
  |
  v
POST /api/customers             -> crea o asocia el Customer
  |
  v
Selección de método de pago
```

### 8.2 Pago único
```
Sesión verificada
  |
  v
POST /api/checkout (mode=payment)
  |--> Contract (pending_payment)
  v
Stripe Embedded Checkout (payment, en la landing)
  |
  v
Cliente paga
  |
  v
Webhook checkout.session.completed / async_payment_succeeded
  |
  v
Validar firma + idempotencia
  |
  v
[Transacción] Payment(succeeded) + ServicePeriod (1 mes desde el pago) + Contract -> active
  |
  +--> Purchase Confirmation + Welcome (cliente)
  +--> Payment Received con botón de entrega (Ferro) -> §8.6
```

### 8.3 Suscripción mensual
```
Sesión verificada
  |
  v
POST /api/checkout (mode=subscription)
  |--> Contract (pending_payment)
  v
Stripe Checkout (subscription)
  |
  +--> checkout.session.completed -> vincular stripeSubscriptionId
  +--> customer.subscription.*    -> sincronizar Subscription
  |
  v
invoice.paid (primera factura)
  |--> Payment(succeeded) + ServicePeriod + Contract -> active
  |--> Purchase Confirmation + Welcome (cliente), Payment Received con botón de entrega (Ferro)
  |
Al cumplirse un mes del pago: renovación automática
  |
  +--> invoice.paid
  |       +--> Payment nuevo + ServicePeriod nuevo
  |       +--> Extender serviceEndDate
  |       +--> Renewal Successful con botón de entrega (Ferro)
  |
  +--> invoice.payment_failed
          +--> Payment(failed)
          +--> Contract -> payment_failed (servicio suspendido)
          +--> Payment Failed (cliente y Ferro)
          +--> Reintento diario (3 intentos en días seguidos, A32): si se paga -> invoice.paid (arriba)
                              si falla el 3.º -> cancelar en Stripe + Contract cancelled
```

### 8.4 Transferencia bancaria y aprobación
```
Sesión verificada
  |
  v
POST /api/transfers
  |--> Contract (pending_payment) + referencia
  |--> Transfer Pending (Ferro, con enlace al panel)
  v
Pantalla de transferencia pendiente
  |--> Botón WhatsApp (programa + referencia)
  v
Cliente transfiere -> Ferro verifica en su banco
  |
  v
Ferro abre /panel/transferencias (sin sesión, entrar primero)
  |
  +--> "Cancelar" -> no se envía nada; sigue pending_payment
  |
  +--> PIN + "Sí, confirmar pago"
          |
          v
       POST /api/panel/transfers/confirm { contractId, programSlug, amount, pin }
          |
          +--> el cliente la cambió -> 409 stale_transfer; se recarga la lista
          +--> PIN incorrecto -> 403; a los 5 seguidos, 15 minutos de bloqueo
          |
          v
       [Transacción] Payment + ServicePeriod + Contract -> active + AuditLog
          |
          +--> Transfer Confirmed + Welcome (cliente)
          +--> Payment Received con botón de entrega (Ferro)
```

### 8.5 Cancelación de suscripción
```
Cliente -> /suscripcion -> verificación OTP -> POST /api/portal -> Stripe Customer Portal
  -> cancela (al final del periodo) / cambia de plan / actualiza tarjeta / deshace la cancelación
  -> customer.subscription.updated -> sincronizar Subscription
       -> cancelación programada: Subscription Cancelled "terminará el …" (cliente y Ferro); contrato sigue active
       -> cambio de programa o cancelación deshecha: su aviso (cliente y Ferro)
  -> al final del periodo: customer.subscription.deleted -> Contract cancelled
       -> Subscription Cancelled "terminó" (cliente y Ferro)
```

### 8.6 Entrega del plan (solo referencia)
```
Pago confirmado (cualquier método) -> ServicePeriod
  |--> Payment Received / Renewal Successful (Ferro): datos del cliente + botón "Registrar entrega del plan"
  v
Ferro entrega el plan por WhatsApp o correo (3 a 5 días hábiles desde el pago o, si se pidieron, desde que llegan las pruebas)
  |
  v
Botón del correo (o Clientes) -> ficha del cliente en el panel (sin sesión, entrar primero)
  |
  v
"Registrar entrega": fecha (hoy por defecto) + duración -> POST /api/panel/deliveries (§7.9) -> PlanBlock
Con "Enviar el plan por correo" (Fase 11): PDF + mensaje + PIN -> POST /api/panel/deliveries/email
  -> PlanBlock + PlanEmail -> correo al cliente -> si falla, la ficha avisa y ofrece "Intentar de nuevo".
El cliente vuelve a "Pendientes de plan" cuando a su último bloque le quedan 3 días hábiles o menos
(`PLAN_NOTICE_BUSINESS_DAYS`) y cuenta en el resumen diario (§8.9). Nada de esto cambia periodos ni cobros.
```

### 8.7 Inicio de sesión del panel (Fase 9)
```
/panel/entrar -> correo -> POST /api/panel/login/request (misma respuesta para cualquier correo)
  |--> solo PANEL_LOGIN_EMAIL: código de 6 dígitos por correo (10 min)
  v
código + PIN -> POST /api/panel/login/confirm
  |-- fallo: 400 invalid_login (mismo mensaje), admin.login_failed
  v
AuthSession (hash del token, 14 días) + cookie __Host-hm_panel -> /panel/clientes
  |
  v
Cada página y cada /api/panel/* valida la sesión contra la BD -> sin sesión: /panel/entrar o 401
Cerrar sesión / cerrar todas -> revokedAt -> la cookie deja de servir al momento
```

### 8.8 Pruebas iniciales (Fases 12 y 13)
1. El pago del "Mes 1" pide las pruebas y el cliente recibe el enlace en la bienvenida (o en Tests Request, si cambió de programa al renovar). A los 2 días, un recordatorio. Ferro puede reenviarlo desde la ficha.
2. El cliente guarda avance las veces que quiera y envía los resultados completos.
3. Cada escritura bloquea la fila del cliente (`FOR UPDATE`), igual que las entregas, y vuelve a comprobar que no haya recibido su plan: una entrega sin quitar, registrada después de pedir las pruebas y con fecha de ese día o posterior.
4. Después de la transacción, Ferro recibe el correo. Si falla, se registra (`tests.notification_failed`) y los resultados siguen en la ficha.
5. La bitácora guarda qué campos cambiaron, nunca los valores.

### 8.9 Resumen diario (Fase 14)
```
Cron 8:05 -> ¿día hábil? -> contar: necesitan plan, sin pruebas, transferencias por confirmar
  |-- fin de semana, festivo o todo en cero: nada
  v
DailySummary (una fila por fecha) -> ya existe: nada
  |
  v
Daily Summary (Ferro) -> enviado: sentAt
  |-- Resend lo rechazó: se borra la fila (se puede repetir ese día) + summary.failed
```

### 8.10 Cambio de correo de un cliente (Fase 15)
```
Ficha -> correo nuevo -> POST /api/panel/customers/email/request -> código al correo nuevo (10 min)
  |--> el cliente le da el código a Ferro por WhatsApp
  v
código + PIN -> POST /api/panel/customers/email/confirm -> PIN incorrecto: 403, no gasta el código
  |
  v
Transacción: código -> correo en la BD -> bitácora -> correo en Stripe
  |-- Stripe falla: no cambia nada y el código sigue sirviendo
```
La transacción espera a Stripe hasta 25 s; la llamada tiene 8 s por intento y un reintento, para no cancelar la BD con Stripe ya cambiado. Si Stripe aplicó el cambio pero no se recibió su respuesta, repetir la operación lo deja igual en los dos lados.

### 8.11 Recordatorios de renovación (Fase 16)
```
Cron 8:05 -> último mes pagado de cada cliente -> ¿toca hoy? (−3, +3 o +7 días; hasta 2 de retraso)
  |-- renovó, transferencia por confirmar, suscripción, baja o mes anterior a la fase: nada
  v
RenewalReminder (una fila por mes y tipo) -> ya existe: nada
  |
  v
Renewal Reminder (cliente) -> enviado: sentAt
  |-- Resend lo rechazó: se borra la fila (se intenta al día siguiente) + renewal.reminder_failed
  |-- otro fallo: la fila se queda sin sentAt y no se repite
```

### 8.12 Lista de espera (Fase 17)
```
Continuar al pago -> candado del cupo -> ¿tiene lugar o cabe?
  |-- sí: contratación normal
  |-- no: 409 no_place, sin guardar nada -> "Unirme a la lista" -> WaitlistEntry waiting
Se libera un lugar -> primera entrada waiting -> offered (48 h) + Place Offer
  |-- Resend lo rechazó: vuelve a waiting y se intenta con la siguiente
  |-- "Continuar con mi pago": código al correo -> pago -> joined
  |-- "Ya no me interesa" (POST) -> left -> siguiente persona
  |-- 48 horas sin pagar -> expired -> siguiente persona
```

---

## 9. Seguridad

### 9.1 Variables de entorno
`.env.example`:
```
DATABASE_URL=

STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=

RESEND_API_KEY=
RESEND_FROM_EMAIL=
FERRO_NOTIFICATION_EMAIL=
STAGING_EMAIL_TO=
FERRO_WHATSAPP_NUMBER=
WHATSAPP_COMMUNITY_URL=

APP_URL=
FERRO_APPROVAL_PIN_HASH=
OTP_SESSION_SECRET=
PENDING_CONTRACT_TTL_DAYS=7
PLAN_NOTICE_BUSINESS_DAYS=3
CRON_SECRET=
PANEL_LOGIN_EMAIL=
CSP_MODE=
DIRECT_DATABASE_URL=
```
`WHATSAPP_COMMUNITY_URL` (invitación al grupo de la comunidad HM, §6.4) y `PANEL_LOGIN_EMAIL` (único correo que entra al panel, §9.7; sin ella nadie entra ni se pueden confirmar transferencias) son opcionales en cualquier entorno; si están definidas, se validan. `CSP_MODE` (`report-only` por defecto o `enforce`, §9.5) y `DIRECT_DATABASE_URL` (conexión directa de Neon para
`prisma migrate deploy`, §11.3) son opcionales en cualquier entorno y no los lee `config.ts` (DECISIONS A37).
`STRIPE_SECRET_KEY` acepta una clave secreta (`sk_…`) o restringida (`rk_…`); en producción, Vercel usa una
restringida (PLAN, Fase 8).
`STAGING_EMAIL_TO` (§6.2) es opcional y solo cuenta fuera del sitio real, que se reconoce por `VERCEL_ENV=production` o, si Vercel no la expone, por una clave live de Stripe (DECISIONS A52).
Los valores reales nunca se suben al repositorio. `src/lib/config.ts` valida al iniciar que existan las variables obligatorias.
En producción todas las variables son obligatorias salvo `PENDING_CONTRACT_TTL_DAYS` (7 por defecto), `PLAN_NOTICE_BUSINESS_DAYS` (3 por defecto, de 1 a 10) y las opcionales de arriba (`TRANSFER_LINK_TTL_DAYS` se quitó en la Fase 14); en desarrollo y pruebas son opcionales para poder trabajar sin claves reales (modo desarrollo de cada servicio). Una variable definida siempre se valida en formato. La validación se ejecuta al arrancar el servidor (`src/instrumentation.ts`), no durante `next build` (DECISIONS A9). En producción y pruebas la configuración validada se guarda en memoria; en desarrollo se vuelve a leer en cada llamada para tomar los cambios de `.env.local` sin reiniciar (DECISIONS A30).

### 9.2 Stripe
- Verificar la firma de todos los webhooks.
- No confiar en importes enviados por el frontend.
- Crear las sesiones de Checkout solo desde el backend.
- Usar idempotencia (WebhookEvent y claves de idempotencia en las llamadas a Stripe).
- No guardar información completa de tarjetas.
- Comprobar el estado del pago antes de activar el servicio.

### 9.3 Enlaces privados y PIN de aprobación
Las transferencias se confirman en el panel: hace falta la sesión (código al correo + PIN) y otra vez el PIN (§9.7, DECISIONS A49). Las reglas siguientes son de los enlaces de correos anteriores, que ya no se crean.

El token del enlace de transferencia (TransferApproval):
- Se genera con 32 bytes aleatorios criptográficamente seguros.
- Es único y se guarda solo como hash SHA-256.
- Expira en 7 días.
- Es de un solo uso y se invalida al confirmar (también desde el panel), si el cliente cambia la contratación o tras 5 PIN incorrectos.

El PIN de aprobación:
- Lo conoce solo Ferro: de 6 a 12 dígitos, sin dígitos repetidos ni secuencias. Se guarda solo como hash bcrypt (costo 12) en `FERRO_APPROVAL_PIN_HASH`, generado con `npm run hash-pin` (en los archivos `.env` los `$` van escapados, DECISIONS A23).
- Se compara en tiempo constante (la función de verificación de bcrypt).
- Es un segundo factor: la sesión del panel o el enlace es lo que Ferro *tiene* (su correo) y el PIN lo que *sabe*. Un enlace reenviado, filtrado o abierto por un escáner de correo no basta para aprobar.

Abrir el enlace es solo lectura; confirmar requiere un POST explícito con el PIN. Los escáneres automáticos de enlaces no pueden aprobar transferencias. Si el enlace expira, el contrato sigue pendiente y se confirma en el panel.

El botón de entrega del plan abre el panel, que exige la sesión (DECISIONS A46). El resumen diario tampoco lleva enlaces de acción.

El enlace de las pruebas iniciales (InitialTestLink) usa el mismo tipo de token (32 bytes, solo el hash) y vence a los 30 días. Es la excepción a "un solo uso": con él se guarda avance, se envía y se corrige. Solo da acceso a esas pruebas (DECISIONS A47).

El enlace de baja de los recordatorios (RenewalReminder) también usa ese tipo de token y vence a los 90 días. Lo único que permite es dejar de recibirlos, con un POST explícito: abrirlo, también un escáner de correo, no cambia nada (DECISIONS A51).

El enlace del lugar apartado (WaitlistEntry) usa ese tipo de token y vale 48 horas. Con él solo se puede pedir un código al correo del cliente o, con un POST explícito, dejar el lugar; no contrata ni muestra sus datos (DECISIONS A53).

### 9.4 Verificación de correo
- Códigos de 6 dígitos guardados como hash, 10 minutos de vigencia, máximo 5 intentos, un solo uso.
- La respuesta al pedir un código no revela si el correo existe.
- Rate limit por correo y por IP en la solicitud y en la confirmación, guardado en PostgreSQL (`rate_limit_buckets`, DECISIONS A16). Las pruebas iniciales tienen los suyos (§7.10).
- El hash del código es un HMAC con una clave del servidor: con solo un millón de códigos posibles, un SHA-256 simple se podría invertir si se filtrara la BD.
- La sesión de verificación es una cookie firmada, `httpOnly`, `Secure`, `SameSite=Lax`, de 30 minutos.

### 9.5 Protección de endpoints
Los endpoints deben validar:
- Los datos de entrada (Zod).
- La identidad y la autorización (sesión de verificación o token + PIN).
- El estado actual del contrato o la suscripción.
- Los límites de intentos en operaciones sensibles.
- Las reglas de negocio antes de modificar registros.

Además (Fase 7C, DECISIONS A36):
- **Encabezados en todas las rutas** (`src/lib/security-headers.ts`, `next.config.ts`): `Strict-Transport-Security` (dos años, sin `includeSubDomains`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` (los enlaces privados mantienen `no-referrer`), `Permissions-Policy` (sin cámara, micrófono ni ubicación; sin tocar `payment`, que usan Apple Pay y Google Pay del formulario de Stripe) y sin `X-Powered-By`.
- **CSP**: permite el sitio, Stripe.js, el formulario de pago de Stripe y la hoja de estilos de Inter que ese formulario descarga de Google Fonts (`connect-src`), y prohíbe iframes de otros sitios (`frame-ancestors 'none'`). Va en modo `Report-Only` salvo con `CSP_MODE=enforce`, que la vuelve obligatoria (DECISIONS A37): primero en staging y, después de revisar ahí que la consola no muestra violaciones en los tres flujos de pago, en producción. Se aplica en el build.
- **Todas las rutas `POST` exigen `application/json`** (también `/api/portal`, que no tiene body): junto con la cookie `SameSite=Lax`, impide que un formulario de otro sitio las llame (CSRF). Excepción (Fase 11, DECISIONS A45): las dos rutas que envían el plan reciben `multipart/form-data`, porque en base64 un PDF de 4 MB no cabe en el límite de 4.5 MB de Vercel; exigen el encabezado `X-HM-Panel`, que tiene el mismo efecto (obliga a una verificación previa CORS).
- **IP de los rate limits**: el primer valor de `x-forwarded-for`, que Vercel sobrescribe para que el cliente no pueda falsificarlo. Si la app se aloja en otro lugar, hay que revisar `getClientIp`.

### 9.6 Protección de datos
Se pide y guarda solo la información necesaria para prestar el servicio y procesar la contratación. La política de privacidad y las condiciones de contratación deben estar accesibles desde el formulario y desde el footer. Los registros de auditoría y de errores no deben incluir códigos, tokens ni PIN. Los códigos de verificación (OTP) se borran en el cron diario un día después de vencer (A36): guardan el correo de personas que quizá nunca se inscribieron.

### 9.7 Sesión del panel (Fase 9, DECISIONS B20 a, A43)
- Dos factores para entrar: el código de un solo uso al correo autorizado (lo que Ferro *tiene*) y su PIN (lo que *sabe*). Los 5 intentos de cada código cuentan código y PIN juntos.
- Ninguna respuesta revela cuál es el correo autorizado ni qué factor falló.
- Token de sesión de 32 bytes aleatorios; en la BD solo su SHA-256 (AuthSession). Cookie `__Host-hm_panel` (`hm_panel` en desarrollo, donde no hay HTTPS), `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, 14 días.
- Cerrar sesión o cerrar todas las sesiones marca `revokedAt`: la cookie robada deja de servir al momento.
- La autorización la hace cada página y cada ruta contra la BD; el `proxy.ts` solo redirige sin cookie (optimista). El layout del panel no lee la sesión (no se vuelve a ejecutar en cada navegación).
- Las piezas genéricas (`one-time-code`, `session`, `session-cookie`) no saben nada de Ferro; un inicio de sesión de clientes (fuera de alcance) las reutilizaría con otro propósito y otro `subject`.
- Confirmar una transferencia sigue pidiendo el PIN aunque haya sesión (B20 b), y enviar un plan (Fase 11, A45) y cambiar el correo de un cliente (Fase 15, A50) también.
- PIN dentro del panel (`panel-pin.service`), al enviar un plan, confirmar una transferencia o cambiar el correo de un cliente: cada intento se cuenta antes de comparar (`reserveAttempt`, en `rate_limit_buckets`). Con 5 incorrectos seguidos se bloquea esa operación 15 minutos desde el último; insistir no alarga el bloqueo y un PIN correcto borra la cuenta. Enviar planes, confirmar transferencias y cambiar correos llevan cuentas separadas, cada una para todo el panel, y no bloquean nada más.

---

## 10. Manejo de errores

| Situación | Comportamiento esperado |
|---|---|
| Datos inválidos | Rechazar la solicitud y devolver los errores de validación |
| Sin sesión de verificación | Rechazar (401) y pedir que se verifique el correo |
| Código OTP incorrecto o expirado | Rechazar, indicar los intentos restantes, permitir reenvío |
| Programa inexistente o inactivo | Rechazar la contratación |
| Importe de Stripe distinto de `monthlyPrice` o `subscriptionPrice` | No crear el Checkout, registrar el error y avisar al usuario |
| Error al crear el Checkout | Informar al usuario y registrar el error |
| Pago fallido | Registrar el fallo y actualizar el estado |
| Webhook duplicado | Ignorar el procesamiento repetido (responder 200) |
| Firma de webhook inválida | Rechazar el evento (400) |
| Token expirado o invalidado | Mostrar que el enlace no es válido, conservar el contrato pendiente y llevar a las transferencias del panel |
| Token ya usado | Rechazar una nueva confirmación |
| PIN incorrecto | Rechazar, registrar en auditoría e incrementar intentos; con 5, invalidar el token |
| Contrato ya activo | Evitar una nueva activación |
| Bloque que ya no es el más reciente | `409 stale_block`; volver a cargar la ficha |
| Falla el correo con el plan | La entrega queda registrada; la ficha avisa y ofrece "Intentar de nuevo" |
| 5 PIN incorrectos en el panel | `429 pin_locked`: esa operación (enviar planes, confirmar transferencias o cambiar correos) se bloquea 15 minutos; el resto del panel sigue |
| El cliente cambió la transferencia que Ferro iba a confirmar | `409 stale_transfer`; volver a cargar la lista |
| El correo nuevo de un cliente ya es de otro | `409 email_in_use`; no cambia nada |
| Stripe falla al editar los datos de un cliente | `502 stripe_failed`; tampoco cambian en la BD. Si era el correo, el código sigue sirviendo |
| Falla el resumen diario | Se registra; las demás tareas del cron siguen |
| Falla un recordatorio de renovación | Se registra y siguen los demás clientes; se repite al día siguiente solo si Resend lo rechazó |
| PDF no válido o de más de 4 MB | Rechazar sin registrar la entrega ni gastar un intento de PIN |
| Pruebas iniciales incompletas o no válidas | Rechazar con el error de cada campo, sin guardar nada |
| Corregir las pruebas después de recibir el plan | `409 plan_delivered`; solo se muestran los resultados |
| Falla el correo con las pruebas | Los resultados quedan guardados y se ven en la ficha; se registra el fallo |
| Cliente con suscripción activa intenta contratar | `409 subscription_active`; ofrecer el portal |
| Cliente con otro pendiente | `409 pending_contract_exists`; preguntar si continúa o cambia |
| Cliente con un mes pagado que todavía no termina | `409 active_period` con la fecha en que termina (DECISIONS A28) |
| Pago confirmado de un contrato vencido | Respetar el pago y auditar `contract.paid_after_expiry` |
| Error de correo | Registrar el fallo y permitir un reintento controlado, sin revertir el pago |
| Error de base de datos | Registrar el error sin exponer información sensible |

---

## 11. Despliegue

### 11.1 Entornos
- Desarrollo local.
- Pruebas / staging.
- Producción.

Cada entorno tiene sus propias variables y credenciales (Stripe en modo test fuera de producción).

### 11.2 Despliegue en Vercel
La aplicación se despliega en Vercel conectando el repositorio de GitHub. Se configuran:
- Variables de entorno.
- Dominio.
- Configuración de producción.
- Integración con PostgreSQL.
- Endpoints de webhook de Stripe.
- Cron diario `GET /api/cron/daily` (§7.8), protegido con `CRON_SECRET`. Vercel solo corre los cron en producción;
  en staging se llama a mano con el secreto.

Los pasos concretos (paneles de Vercel, Neon, Stripe, Resend y GoDaddy) están en `docs/LANZAMIENTO.md`.

### 11.3 Migraciones
Prisma Migrate administra los cambios del esquema. Las migraciones se prueban antes de aplicarlas a producción (en staging, que tiene su propia base). En Vercel, el script `vercel-build` (`prisma migrate deploy && next build`) aplica las migraciones pendientes antes de cada build; si una falla, el deploy falla y sigue en línea el anterior. Usa `DIRECT_DATABASE_URL` si está definida (la conexión directa de Neon, porque las migraciones no funcionan a través del pooler) y si no `DATABASE_URL` (DECISIONS A37).

### 11.4 Dominio y correo
El dominio se compra en GoDaddy (DECISIONS A17). Sus DNS se apuntan a Vercel y se agregan los registros de Resend (SPF, DKIM) para verificar el remitente.

---

## 12. Pruebas

### 12.1 Pruebas funcionales
- Registro de cliente nuevo y asociación de cliente existente.
- Verificación de correo (código correcto, incorrecto, expirado, reenvío).
- Selección de programa.
- Validación del formulario.
- Creación de pago único.
- Creación de suscripción.
- Renovación automática.
- Registro de pagos exitosos.
- Registro de pagos fallidos.
- Creación de transferencia pendiente.
- Generación de referencia.
- Confirmación manual de transferencia con PIN.
- "No, regresar" no cambia el contrato.
- Enlace expirado.
- Transferencias en el panel: qué sale en cada lista, días esperando, confirmar, pago tardío, contratación cambiada y dos confirmaciones a la vez.
- Resumen diario: quién cuenta, días sin pendientes, fines de semana y festivos, que no se duplique y correo que falla.
- Recordatorios de renovación: cada fecha y sus límites, pagar entre un correo y otro, transferencia por confirmar, suscripción, inactivos anteriores a la fase, cron repetido o simultáneo, correo que falla y lo que muestra la ficha.
- Enlace de un solo uso.
- Envío de correos.
- Cancelación y cambio de plan desde el portal (webhooks).
- Transiciones válidas e inválidas de estados del contrato.
- Periodos: un mes desde la fecha de pago, fin de mes en meses cortos, pago tardío con un mes vigente (`scheduled`).
- Registro de la entrega: fecha futura o anterior al pago rechazada, y doble registro sin cambios.
- Bloques de plan: fin del bloque, entrega adelantada, día del aviso con fines de semana y festivos, corregir y quitar solo el más reciente, dos registros a la vez, y qué cliente está pendiente de plan.
- Envío del plan: con y sin PDF, correo que falla, reenvío, envío sin confirmar, doble clic y que ni el PDF ni el mensaje queden guardados.
- Pruebas iniciales: formatos, límites y campos por programa, antigüedad de la marca, avance, envío, corrección hasta el plan, dos envíos a la vez y correo que falla.
- Transferencia confirmada sobre un contrato vencido (pago tardío).
- Cupo y lista de espera: último lugar con solicitudes simultáneas, renovaciones con el cupo lleno, días 7 y 8, turno vencido, admitir fuera de turno y sobre el cupo, cambiar el cupo, amigos con y sin cupón, invitaciones y permisos del panel.
- Pendiente reutilizado, cambiado y vencido; pago tardío; mes vigente (sin pagos por adelantado); suscripción activa.
- Precio de suscripción con 10 % de descuento.

### 12.2 Pruebas de integración
Interacciones con:
- Stripe Checkout.
- Stripe Billing (con test clocks para renovaciones).
- Stripe Webhooks (con Stripe CLI).
- Resend.
- PostgreSQL.

### 12.3 Pruebas de seguridad
- Webhooks con firma inválida.
- Webhooks duplicados y fuera de orden.
- Tokens expirados, usados o invalidados.
- Cron sin `CRON_SECRET` o con uno incorrecto.
- `GET /api/contracts/pending` y `POST /api/portal` sin sesión o con la sesión de otro correo.
- PIN incorrecto e invalidación tras 5 intentos.
- Intentos de confirmación sin PIN o sin token.
- Crear contratos sin sesión de verificación.
- Enumeración de correos (respuesta idéntica).
- Acceso a información de clientes sin verificación.
- Manipulación de precios desde el frontend.
- Panel (Fase 9): código y PIN correctos, incorrectos, vencido, reutilizado, de otro propósito y de otro correo; rate limit; respuestas idénticas para el correo autorizado y cualquier otro; sesión vencida, cerrada y cookie alterada; cada ruta de `/api/panel` sin sesión responde `401` sin datos y cada página redirige a `/panel/entrar`.
- Envío del plan (Fase 11): sin sesión, sin el encabezado `X-HM-Panel`, PIN incorrecto, bloqueo temporal (y que el resto del panel siga), solicitudes simultáneas, archivo que no es PDF y archivo grande.
- Pruebas iniciales (Fase 12): crear el enlace sin sesión, enlace inventado o vencido, rate limit, comentario escapado en el correo y ningún valor en la bitácora.
- Pedir las pruebas (Fase 13): cada caso en que se piden o no, recordatorio único también con dos ejecuciones simultáneas, filtros con y sin pruebas, borrado a los 12 meses y envío desde el panel sin sesión.
- Transferencias en el panel (Fase 14): sin sesión, PIN incorrecto, bloqueo temporal, importe o programa distinto del de la BD, enlace anterior invalidado y sin acción `reject`.
- Editar clientes (Fase 15): sin sesión, PIN y código incorrectos, código vencido, reutilizado, de otro cliente o de otro propósito, correo de otro cliente, fallo de Stripe sin cambios a medias, confirmaciones simultáneas y ningún valor en la bitácora.
- Baja de los recordatorios (Fase 16): abrir el enlace no cambia nada; enlace inventado, vencido y repetido; ningún token en la bitácora.

### 12.4 Pruebas de interfaz
- Diseño responsive.
- Formularios en celular.
- Paso de verificación de código.
- Navegación.
- Botones de contratación.
- Pantalla de pago pendiente.
- Pantalla de confirmación de transferencia.
- Transferencias del panel en celular y escritorio.
- Formulario de pruebas iniciales en celular.
- Aviso de registro pendiente (continuar o cambiar).
- Mensajes de error y éxito.

---

## 13. Decisiones técnicas pendientes

| # | Decisión | Estado / implicación técnica |
|---|---|---|
| 1 | Proveedor de PostgreSQL | **Definido:** Neon. |
| 2 | Productos y precios de Stripe | **Definido:** Price `one_time` por `monthlyPrice` y `recurring` por `subscriptionPrice` (−10 %). Faltan los Price IDs de producción. |
| 3 | Correo de notificaciones de Ferro | **Definido.** Variable de entorno en Vercel. |
| 4 | Dominio | **Definido:** GoDaddy. Pendiente de compra; afecta DNS, `APP_URL` y Resend. |
| 5 | Remitente de Resend | **Definido.** Se verifica con el dominio. |
| 6 | Periodos de servicio | **Definido:** un mes desde la fecha de pago (ServicePeriod); la entrega del plan es solo referencia (§7.8). |
| 7 | Reintentos y suspensión | **Definido:** tres intentos en días seguidos (A32); `payment_failed` suspende el servicio; si los tres fallan, se cancela. |
| 8 | Mecanismo de cancelación | **Definido:** Stripe Customer Portal con OTP (§7.7). |
| 9 | Nuevas contrataciones con un periodo vigente | **Definido** en §7.3. |
| 10 | WhatsApp oficial de Ferro | **Definido.** Variable de entorno en Vercel. |
| 11 | Expiración de enlaces privados | **Definido:** 7 días, un solo uso, invalidación tras 5 PIN incorrectos. Ya no se crean: las transferencias se confirman en el panel (A49). |
| 12 | Política de privacidad y condiciones | Borrador publicado (DECISIONS A22). Faltan los datos del responsable y la revisión legal. |

### 13.1 Decisiones ya establecidas
- Arquitectura Next.js + TypeScript.
- PostgreSQL como motor de base de datos.
- Prisma como ORM.
- Stripe para pagos y suscripciones.
- Resend para correos.
- Vercel para hosting.
- Servicio contratado por periodos de un mes desde la fecha de pago.
- Renovación automática mensual de las suscripciones.
- Suscripción con 10 % de descuento sobre el precio del programa.
- Verificación de correo por OTP obligatoria antes de cualquier contratación.
- Transferencias confirmadas manualmente por Ferro con enlace + PIN; sin acción de rechazo.
- Estados del contrato sin `paid`.
- `invoice.paid` como única fuente de pagos de suscripción.
- Comunicación deportiva por WhatsApp.
- Sin cuentas tradicionales ni dashboard de atletas. El único inicio de sesión es el del panel de Ferro, sin contraseña (A43).
- Sin aprobación de clientes.
- La web no genera ni guarda planes de entrenamiento: Ferro sube el PDF desde su panel y solo se envía por correo (A45).
- Sin módulo automatizado de reembolsos en el MVP.

---

## 14. Consideraciones de escalabilidad y mantenimiento
La arquitectura debe permitir agregar funcionalidades futuras sin alterar el flujo principal de contratación.

Posibles extensiones futuras (fuera del MVP):
- Panel administrativo.
- Historial de contrataciones para clientes.
- Automatización de WhatsApp.
- Gestión avanzada de reembolsos.
- Gestión de programas y precios desde un panel.
- Reportes de ventas y suscripciones.

---

## 15. Glosario técnico

| Término | Definición |
|---|---|
| API | Interfaz que permite la comunicación entre componentes. |
| ORM | Herramienta para interactuar con la base de datos mediante objetos. |
| Webhook | Evento que un servicio externo envía a un endpoint. |
| Checkout Session | Sesión de pago alojada por Stripe. |
| Payment Intent | Objeto de Stripe que representa un intento de pago. |
| Price | Objeto de Stripe con el importe y el tipo de cobro (único o recurrente). |
| Subscription | Objeto que representa una suscripción recurrente. |
| Idempotencia | Protección que evita ejecutar varias veces la misma operación. |
| OTP | Código temporal de verificación. |
| Sesión de verificación | Cookie firmada que demuestra que el correo se verificó recientemente. |
| PIN de aprobación | Secreto de Ferro que se necesita, junto con el enlace, para confirmar transferencias. |
| Token | Cadena segura que autoriza una operación específica. |
| Migration | Cambio versionado del esquema de la base de datos. |

---

*Fin del documento — SDD v1.3*
