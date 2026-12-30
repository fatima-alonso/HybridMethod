# THE HYBRID METHOD — instrucciones para Claude

Landing page + plataforma básica de contratación y pagos para THE HYBRID METHOD (by Ferro Fits),
servicio de entrenamiento personalizado de fuerza, running y rendimiento híbrido.

## Documentos de referencia (fuente de verdad)
- `docs/SRS.md` — requisitos (RF-xx), reglas de negocio (RN-xx), no funcionales (RNF-xx). SRS v1.22.
- `docs/SDD.md` — arquitectura, modelo de datos, API, flujos, seguridad. SDD v1.33.
- `docs/PLAN.md` — fases de desarrollo y su estado.
- `docs/DECISIONS.md` — registro de decisiones (A1–A12, A14–A37 y A42–A53 ya están integradas en el SRS/SDD; A13, A38, A39 y A40 son de contenido; A41, de configuración de los servicios) y pendientes.

Para el diseño técnico, el SDD es la referencia principal. Cuando se tome una decisión nueva,
se registra en DECISIONS.md y se actualizan el SRS/SDD en el mismo PR.
Si algo del código contradice los documentos, ganan los documentos. Si los documentos se contradicen
entre sí o algo no está definido, **no inventes la regla**: pregunta, o implementa detrás de una
configuración y regístralo en `docs/DECISIONS.md`.

## Stack
Next.js (App Router, Route Handlers) · TypeScript estricto · Tailwind CSS · PostgreSQL (Neon) ·
Prisma · Stripe Checkout + Billing + Webhooks · Resend · Vercel. Validación con Zod. Pruebas con Vitest.

## Estructura
Seguir la estructura de la sección 4 del SDD (`src/app`, `src/components`, `src/lib`,
`src/services`, `src/types`, `src/utils`, `prisma/`). Separar presentación, lógica de negocio
(`services/`), acceso a datos e integraciones externas (RNF-06). Los cambios de estado de
contratos, pagos y suscripciones solo ocurren dentro de `services/`.

## Reglas que nunca se rompen
- El navegador nunca decide importes ni Price IDs: el servidor los toma de la BD (SDD 6.1, 9.2).
- Dinero en `Decimal`, nunca `float`.
- Verificar la firma de todos los webhooks de Stripe; procesarlos de forma idempotente
  (`WebhookEvent.stripeEventId` UNIQUE). No confirmar pagos desde la página de éxito.
- El servicio solo se activa tras un pago confirmado (Stripe o confirmación manual de Ferro).
- Tokens y OTP: aleatorios criptográficamente seguros, guardar solo el hash, con expiración,
  un solo uso.
- Las transferencias se confirman en el panel (DECISIONS A49): ver la lista, o abrir un enlace de un correo anterior, es
  solo lectura; confirmar requiere un POST explícito con el PIN de Ferro. No existe la acción `reject`.
- No se crea ningún contrato sin una verificación OTP del correo en la sesión.
- El enlace de las pruebas iniciales del cliente es la excepción a "un solo uso": sirve hasta que vence, para guardar
  avance y corregir (DECISIONS A47).
- Los recordatorios de renovación salen una sola vez cada uno y nunca a quien pidió no recibirlos; abrir el enlace de baja
  no cambia nada, se confirma con un POST (DECISIONS A51).
- El correo de un cliente es su identidad: desde el panel solo cambia con el PIN y un código enviado al correo nuevo
  (DECISIONS A50). Pagos, contratos y fechas no se editan.
- Fuera de producción ningún correo va a su destinatario: todos llegan a `STAGING_EMAIL_TO` y, sin ella, no sale ninguno.
  Todo correo se envía con `sendEmail` (DECISIONS A52).
- El cupo se revisa en el servidor, dentro de la transacción y con `lockPlaces`; nunca es un contador. Sin lugar no se guarda
  ni se cobra nada, pero un pago ya hecho siempre se respeta (DECISIONS A53).
- El código del cupón de amigos no se escribe en el código, las pruebas, los documentos ni los PR: el repositorio es público.
- Enviar un plan pide el PIN aunque haya sesión. El PDF no se guarda (DECISIONS A45).
- Panel de Ferro (`/panel`, DECISIONS A43): solo entra `PANEL_LOGIN_EMAIL` con código de un solo uso + PIN. Cada
  página y cada ruta de `/api/panel` valida la sesión contra la BD (no basta el layout ni el `proxy.ts`).
- Nunca exponer datos de un cliente solo por conocer su correo.
- No guardar datos de tarjeta. No subir secretos: usar variables de entorno y mantener
  `.env.example` actualizado.

## Fuera de alcance (no construir)
Dashboard de atletas, cuentas con contraseña, cuentas o inicio de sesión de clientes, cuestionarios deportivos
(salvo el formulario de pruebas iniciales, DECISIONS A47),
generar o guardar PDFs de rutinas (Ferro sube el suyo y solo se envía por correo, DECISIONS A45), API de WhatsApp (solo enlaces `wa.me` y la invitación al grupo de la comunidad,
DECISIONS A42), reembolsos automáticos. El único panel es el de Ferro (Fases 9 a 15, DECISIONS B20, A43).

## Identidad visual
Negro `#111111` (70%) · Off-white `#F5F3EE` (20%) · Volt Orange `#FF6A00` (10%).
Estilo premium, deportivo y editorial; sans-serif con encabezados fuertes y condensados.
Mobile-first. Textos de la interfaz en español salvo los nombres de sección definidos en el SRS 4.2
el titular y subtítulo del hero (DECISIONS A13) y los textos de marca de About Me (DECISIONS A24).

## Forma de trabajar
- Trabaja una fase de `docs/PLAN.md` a la vez; al terminar, marca su estado en el plan.
- Cada fase incluye pruebas de lo que toca e indica en el PR qué RF/RN cubre.
- Sin claves reales, los servicios externos deben funcionar en modo desarrollo
  (p. ej. el servicio de correo registra en consola si falta `RESEND_API_KEY`).
- Antes de terminar: `npm run lint`, `npm run typecheck` y `npm test` sin errores.
