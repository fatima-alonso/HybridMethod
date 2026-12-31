# THE HYBRID METHOD
## Software Requirements Specification (SRS)

| | |
|---|---|
| **Versión** | 1.23 |
| **Estado** | Actualizado para desarrollo |
| **Producto** | THE HYBRID METHOD / by Ferro Fits |
| **Tipo de sistema** | Landing page informativa y plataforma básica de contratación y pagos |

### Historial de cambios
| Versión | Fecha | Cambios |
|---|---|---|
| 1.3 | — | Borrador actualizado para desarrollo. |
| 1.4 | 2026-11-23 | Se incorporan las decisiones de `docs/DECISIONS.md` (A1–A8): verificación de correo obligatoria antes de contratar, confirmación de transferencias con enlace + PIN, eliminación de la acción de rechazo, mismo precio para el pago único y la suscripción, y expiración de enlaces definida. |
| 1.5 | 2026-11-23 | RF-05: se define el formato permitido del número de WhatsApp (DECISIONS A11). |
| 1.6 | 2026-11-23 | RF-04/RF-05: WhatsApp de cualquier país con selector de lada (México por defecto), validado por país y guardado en E.164 (DECISIONS A15, reemplaza a A11). |
| 1.23 | 2026-12-30 | RN-16: una suscripción de $0 pide tarjeta solo si el descuento termina (DECISIONS A54). |
| 1.22 | 2026-12-30 | Fase 17 (DECISIONS B27, A53): RF-30 cupo de clientes y de amigos, y lista de espera; RF-06, RF-14, RF-17, RF-25, RF-29, §2.1, §10 y §12. |
| 1.21 | 2026-12-29 | Fase 16 (DECISIONS B26, A51): RF-29 recordatorios de renovación para pago único y transferencia, y cómo dejar de recibirlos; RF-14, RF-25, §2.1, §10 y §12. |
| 1.20 | 2026-12-23 | Fase 15, parte 1 (DECISIONS B25, A50): el entrenador edita el nombre, el WhatsApp y el correo de un cliente desde su ficha (RF-15, RF-16, RF-25, §3.3 y §12). |
| 1.19 | 2026-12-23 | Fase 14 (DECISIONS B20, B21, A49): las transferencias se confirman en el panel con el PIN (RF-09, RF-11, RF-12, RF-13, RF-20, RN-04, §9.3); RF-28 resumen diario; RF-23 sin los botones de entrega con enlace; §2, §10, §12 y §13. |
| 1.18 | 2026-12-22 | Fase 13 (DECISIONS B21, A48): RF-27 cuándo se piden las pruebas, recordatorio y borrado a los 12 meses; RF-14 correos con el enlace; RF-25 "Esperando pruebas"; RF-23 y RN-07 desde cuándo cuenta la entrega del plan. |
| 1.17 | 2026-12-22 | Fase 12 (DECISIONS B21, A47): RF-27 formulario de pruebas iniciales por programa; RF-13, RF-25, RN-06, §2, §3, §10 y §12. |
| 1.16 | 2026-12-22 | El botón del correo de compra abre la ficha del cliente en el panel (DECISIONS A46): RF-20, RF-23, §2 y §10. |
| 1.15 | 2026-12-22 | Fase 11 (DECISIONS B20, B21, A45): RF-26 envío del plan en PDF por correo desde el panel, con el PIN; RF-14, RF-25, RN-07, §1, §2, §3.3 y §10. |
| 1.14 | 2026-12-21 | Fase 10 (DECISIONS B21, A44): RF-23 la entrega del plan lleva duración (1 a 12 semanas) y forma bloques, con corrección y retiro del más reciente; RF-25 "Pendientes de plan" según los bloques y ficha con los planes entregados; RN-07 y §10. |
| 1.13 | 2026-12-19 | Fase 9 (DECISIONS B20, A43): RF-24 inicio de sesión de Ferro con código de un solo uso y PIN; RF-25 panel de clientes (pendientes de plan, activos, inactivos, búsqueda, ficha y registro de la entrega); RF-23 sin el recordatorio diario por cliente; §2 y §3.3: el panel solo para Ferro deja de estar fuera del alcance. |
| 1.12 | 2026-12-11 | RF-14 y §11: el correo de bienvenida invita al grupo de WhatsApp de la comunidad HM cuando el enlace está configurado (DECISIONS A42). |
| 1.11 | 2026-11-27 | Fase 7B (DECISIONS A34): RN-16 cupones de descuento de Stripe en el pago único y la suscripción, incluidas las cortesías del 100 %; RF-07 y RF-08 los mencionan; avisos de descuento terminado. |
| 1.10 | 2026-11-27 | Fase 7 (DECISIONS A33): RF-13, RF-14 y §9.4: la cancelación se confirma al pedirla y se avisa al terminar; avisos de cambio de programa y de cancelación deshecha al cliente y al entrenador; acceso a "Administrar mi suscripción" desde el pie de página, los correos de la suscripción y el aviso de suscripción activa. |
| 1.9 | 2026-11-26 | RF-18: tres intentos de cobro en días seguidos; si ninguno pasa, la suscripción y el contrato se cancelan (DECISIONS A32). |
| 1.8 | 2026-11-26 | Mes con mes, sin pagos por adelantado (DECISIONS A28): RF-21, RF-22 y RN-08. |
| 1.7 | 2026-11-24 | Respuestas de Ferro (DECISIONS A17–A22): precios finales y 10 % de descuento en suscripción (reemplaza RN-13); cobro mes con mes desde la fecha de pago y registro informativo de la fecha de entrega del plan, con recordatorios a Ferro (RF-22, RF-23); suspensión por pago fallido; cancelación y cambio de plan con el Stripe Customer Portal; un solo contrato pendiente por cliente, vencimiento a los 7 días y pago por adelantado del siguiente mes (RF-21); borrador de privacidad y condiciones. |

---

## 1. Introducción

### 1.1 Propósito
Este documento define los requisitos funcionales, los no funcionales y las reglas de negocio para el desarrollo de la landing page de THE HYBRID METHOD.

Su objetivo es establecer con claridad el comportamiento esperado del sistema antes de empezar la implementación.

### 1.2 Descripción general
THE HYBRID METHOD es un servicio de entrenamiento personalizado enfocado en fuerza, running y rendimiento híbrido, dirigido por Ferro Fits.

La landing page permitirá a los visitantes conocer la marca, consultar los programas disponibles, revisar sus precios y contratar un servicio mediante transferencia bancaria o pago en línea.

El sistema registrará clientes, contratos, pagos y suscripciones, y enviará notificaciones automáticas al cliente y al entrenador.

La comunicación posterior a la contratación y la entrega de los planes de entrenamiento se harán directamente por WhatsApp, fuera del sistema. El entrenador también puede enviar el plan en PDF por correo desde su panel (RF-26).

### 1.3 Objetivos del producto
- Presentar la marca y sus servicios de forma profesional.
- Convertir visitantes en clientes.
- Permitir la contratación de programas.
- Procesar pagos únicos y suscripciones recurrentes.
- Registrar clientes, contratos y transacciones.
- Automatizar confirmaciones y notificaciones por correo.
- Notificar al entrenador sobre nuevas contrataciones y renovaciones.
- Permitir contratar sin crear una cuenta.

---

## 2. Alcance del sistema

### 2.1 Funcionalidades incluidas
1. Landing page informativa.
2. Presentación del entrenador y su metodología.
3. Presentación de los programas de entrenamiento.
4. Visualización de precios.
5. Formulario básico de registro.
6. Verificación del correo electrónico mediante código OTP antes de contratar.
7. Selección del método de pago.
8. Integración con Stripe.
9. Registro de transferencias bancarias pendientes de confirmación.
10. Confirmación manual de transferencias por parte del entrenador, desde su panel y con su PIN.
11. Gestión de suscripciones y renovaciones automáticas.
12. Registro de clientes, contratos y pagos.
13. Notificaciones por correo electrónico.
14. Reconocimiento de clientes recurrentes mediante verificación de correo.
15. Cancelación de suscripciones y cambio de programa en el Stripe Customer Portal, con acceso por OTP.
17. Registro informativo de la fecha de entrega y la duración de cada plan por parte del entrenador; los pendientes se ven en su panel.
16. Acceso directo a WhatsApp para contactar al entrenador.
18. Panel solo para el entrenador, con inicio de sesión sin contraseña (código de un solo uso a su correo y su PIN), para ver a sus clientes y registrar la entrega de los planes (RF-24, RF-25), enviarles el plan en PDF por correo (RF-26) y confirmar transferencias (RF-11).
19. Formulario de pruebas iniciales por programa, que el cliente llena con un enlace personal y el entrenador ve en su panel (RF-27).
20. Resumen diario por correo al entrenador con lo que tiene pendiente (RF-28).
21. Recordatorios de renovación por correo a quien paga con pago único o transferencia, que el cliente puede dejar de recibir (RF-29).
22. Cupo de clientes y de amigos, con lista de espera (RF-30).

### 2.2 Funcionalidades fuera del alcance
El sistema no incluirá:
- Plataforma de entrenamiento o dashboard para atletas.
- Cuentas tradicionales con contraseña.
- Seguimiento del rendimiento deportivo.
- Calendarios de entrenamiento.
- Cuestionarios deportivos durante la contratación. Las pruebas iniciales se registran después del pago, en su propio formulario (RF-27).
- Aprobación manual de clientes.
- Generación o almacenamiento de archivos PDF con rutinas. El entrenador sube el PDF que él preparó y el sistema solo lo envía por correo (RF-26).
- Automatización de la comunicación por WhatsApp.
- Administración de entrenadores.
- Gestión automatizada de reembolsos.
- Cuentas o inicio de sesión para clientes. El único inicio de sesión es el del panel del entrenador (RF-24).
- Administración de varios usuarios del panel: solo entra el entrenador.

Salvo los resultados de las pruebas iniciales (RF-27), Ferro recopilará directamente por WhatsApp, después del pago, los cuestionarios deportivos, objetivos, experiencia, lesiones, disponibilidad y demás información necesaria para preparar el entrenamiento.

---

## 3. Usuarios del sistema

### 3.1 Visitante
Persona que entra a la landing page para conocer los servicios.

Puede:
- Consultar información.
- Revisar programas y precios.
- Consultar las preguntas frecuentes.
- Iniciar una contratación.

### 3.2 Cliente
Persona que completa el formulario, verifica su correo y contrata un programa.

Puede:
- Proporcionar sus datos.
- Verificar su correo electrónico con un código.
- Seleccionar un programa.
- Elegir un método de pago.
- Completar el pago.
- Recibir confirmaciones por correo.
- Contactar al entrenador por WhatsApp.
- Registrar y corregir los resultados de sus pruebas iniciales (RF-27).
- Administrar su suscripción (cancelar, cambiar de programa, actualizar su tarjeta) en el Stripe Customer Portal.

### 3.3 Entrenador (Ferro)
Responsable de administrar las contrataciones y prestar el servicio.

Recibe notificaciones sobre:
- Nuevas contrataciones.
- Transferencias pendientes.
- Transferencias confirmadas.
- Pagos exitosos.
- Renovaciones exitosas.
- Pagos fallidos.
- Cancelaciones de suscripciones.
- Pruebas iniciales recibidas o corregidas.

Entra a su panel (RF-24) para ver a sus clientes activos, inactivos y pendientes de plan, y registra en el sistema la fecha en que entrega cada plan desde la ficha del cliente, que también se abre con el botón del correo de compra (RF-23, RF-25). Ahí también corrige los datos de contacto del cliente.

En el caso de las transferencias, verifica manualmente que recibió el dinero y confirma el pago en su panel con su PIN personal.

---

## 4. Descripción general del producto

### 4.1 Identidad visual
La interfaz deberá respetar la identidad visual de THE HYBRID METHOD.

| Elemento | Especificación |
|---|---|
| Negro | `#111111` |
| Off-white | `#F5F3EE` |
| Volt Orange | `#FF6A00` |
| Estilo | Premium, deportivo y editorial |
| Tipografía | Sans-serif, con encabezados fuertes y condensados |
| Fotografía | Imágenes reales de entrenamiento y deporte |

La distribución visual propuesta es 70% negro, 20% off-white y 10% naranja.

Se usarán el logotipo y el wordmark oficiales.

### 4.2 Estructura de la landing page
La página deberá incluir las siguientes secciones:
1. **Home / Hero:** presentación principal y llamada a la acción.
2. **About Me:** presentación de Ferro y su experiencia.
3. **Our Programs:** explicación de los programas disponibles.
4. **How It Works:** explicación del proceso de contratación y entrenamiento.
5. **Pricing:** precios y modalidades de contratación.
6. **Athlete Application / Registration:** formulario básico de contratación.
7. **FAQ & Contact:** preguntas frecuentes y medios de contacto.

La marca proporcionará o aprobará el contenido y las imágenes definitivas.

---

## 5. Programas y precios
El sistema deberá presentar tres programas:

| Programa | Descripción | Pago único / transferencia | Suscripción mensual (−10 %) |
|---|---|---|---|
| HM RUN | Running performance, resistencia, ritmos y eficiencia. | $1,200 MXN | $1,080 MXN |
| HM STRENGTH | Fuerza, hipertrofia y composición corporal. | $1,500 MXN | $1,350 MXN |
| HM COMPLETE | Fuerza, running, HYROX y rendimiento híbrido. | $1,800 MXN | $1,620 MXN |

Los programas están dirigidos a atletas principiantes, intermedios y avanzados.

**Descuento por suscripción:** la suscripción mensual tiene un 10 % de descuento en todos los programas. La transferencia y el pago único pagan el precio completo (DECISIONS A18).

**Precios finales:** los importes anteriores son el precio total que paga el cliente (DECISIONS A18). La página deberá mostrar los dos precios de cada programa. No se deberá cobrar una comisión adicional por pagar con tarjeta.

En Stripe, cada programa tiene un Price `one_time` con el precio completo y un Price `recurring` mensual con el precio de suscripción.

---

## 6. Requisitos funcionales

### RF-01. Visualización de la landing page
El sistema deberá mostrar información sobre THE HYBRID METHOD, el entrenador, los programas, los precios, la metodología y los medios de contacto.

### RF-02. Visualización de programas
El sistema deberá presentar los tres programas disponibles con su descripción y precio.

### RF-03. Selección de programa
El usuario deberá poder seleccionar un programa para iniciar su contratación.

Si el usuario llega al formulario desde la llamada a la acción de un programa, ese programa deberá aparecer preseleccionado.

### RF-04. Formulario de registro
El sistema deberá solicitar los siguientes datos:

| Campo | Obligatorio |
|---|---|
| Nombre completo | Sí |
| Correo electrónico | Sí |
| Número de WhatsApp / teléfono | Sí |
| Programa seleccionado | Sí |
| Aceptación de la política de privacidad | Sí |

No se pedirá información deportiva ni otros datos (por ejemplo, el país) durante este proceso. El selector de lada del WhatsApp solo sirve para leer el número y no se guarda como país del cliente (DECISIONS A15).

### RF-05. Validación del formulario
El sistema deberá:
- Validar los campos obligatorios.
- Validar el formato del correo electrónico.
- Validar que el número de contacto sea válido para el país elegido en el selector de lada (México por defecto; se acepta cualquier país). Se aceptan espacios, guiones, puntos y paréntesis como separadores, y el número se guarda en formato internacional E.164 (DECISIONS A15).
- Comprobar la aceptación de la política de privacidad.
- Evitar registros incompletos.

### RF-06. Selección del método de pago
Una vez verificado el correo (RF-15), el sistema deberá permitir seleccionar una de estas modalidades:
1. Transferencia bancaria.
2. Pago único mediante Stripe.
3. Suscripción mensual mediante Stripe.

Si no hay lugares, al continuar no se cobra ni se guarda nada y se ofrece la lista de espera (RF-30).

### RF-07. Pago único mediante Stripe
El sistema deberá permitir que el cliente haga un pago único mediante Stripe Checkout.

Una vez confirmado el pago, deberá:
- Registrar la transacción.
- Registrar el contrato.
- Activar el periodo de servicio: un mes desde la fecha de pago (RF-22).
- Enviar un correo de confirmación al cliente.
- Enviar al entrenador el correo de compra con los datos del cliente y el botón para registrar la entrega del plan (RF-23).

El cliente puede escribir un código de descuento en el formulario de pago (RN-16). Un código del 100 % (cortesía) activa el servicio igual que un pago.

### RF-08. Suscripción mensual mediante Stripe
El sistema deberá permitir contratar un programa mediante una suscripción mensual.

La suscripción deberá:
- Renovarse automáticamente cada mes.
- Cobrar mes con mes desde la fecha del primer pago, sin depender de la fecha de entrega del plan (RF-22).
- Registrar cada pago exitoso.
- Prestar el servicio solo mientras los pagos estén al corriente.
- Notificar al entrenador por correo cada vez que se complete una renovación.
- Enviar al cliente los correos de contratación y renovación.

La suscripción seguirá renovándose hasta que se cancele.

El cliente puede escribir un código de descuento al suscribirse (RN-16). El descuento aplica en las renovaciones que indique el código; cuando termina, o si el entrenador lo quita, el cliente y el entrenador reciben un aviso con el precio del siguiente cobro.

### RF-09. Transferencia bancaria
Cuando el cliente seleccione transferencia bancaria, el sistema deberá:
1. Registrar al cliente o asociar la contratación al cliente existente.
2. Crear un contrato en estado `pending_payment`.
3. Generar una referencia única de contratación.
4. Registrar el programa y el importe.
5. Enviar una notificación al correo del entrenador con un enlace a las transferencias de su panel.
6. Mostrar una pantalla de transferencia pendiente.
7. Permitir que el cliente contacte al entrenador por WhatsApp.

La pantalla deberá mostrar la referencia de contratación y las instrucciones disponibles para hacer el pago.

El entrenador enviará los datos bancarios al cliente directamente por WhatsApp.

### RF-10. Contacto por WhatsApp desde la transferencia
La pantalla de transferencia pendiente deberá incluir un botón para abrir WhatsApp.

El mensaje deberá generarse con información del contexto, por ejemplo:

> Hola Ferro, acabo de solicitar mi inscripción a HM Run. Mi referencia es HM-2026-000001. Quería avisarte sobre mi transferencia.

Se usará el número oficial de WhatsApp del entrenador, pendiente de configurar.

### RF-11. Confirmación manual de transferencias
El entrenador revisa y confirma las transferencias en la sección **Transferencias** de su panel (RF-24, DECISIONS A49), con tres listas:
- **Por confirmar:** las pendientes, la más antigua primero, con cliente, correo, programa, importe, referencia, días esperando y un botón de WhatsApp.
- **Vencidas:** las de los últimos 90 días que vencieron sin pago (RF-21). Si el dinero llegó tarde, se pueden confirmar.
- **Confirmadas:** los pagos por transferencia de los últimos 90 días. Solo lectura.

"Confirmar pago" pregunta si recibió ese importe de ese cliente y pide el **PIN de aprobación**, aunque haya sesión:
- **Sí, confirmar pago:** envía la confirmación junto con el PIN.
- **Cancelar:** no envía nada al sistema.

Abrir la página no confirma nada. La confirmación solo se ejecuta cuando el entrenador escribe un PIN válido y selecciona explícitamente "Sí, confirmar pago".

Tras 5 PIN incorrectos seguidos, las confirmaciones se bloquean 15 minutos; el resto del panel sigue funcionando.

El contrato sigue en `pending_payment` mientras el entrenador no lo apruebe. No existe una acción de rechazo.

### RF-12. Activación después de la confirmación
Cuando el entrenador confirme una transferencia, el sistema deberá:
- Validar la sesión del panel (o el enlace, si es de un correo anterior a DECISIONS A49).
- Validar el PIN del entrenador.
- Verificar que el programa y el importe sigan siendo los que veía el entrenador. Si el cliente los cambió, no se confirma y se vuelve a mostrar la lista.
- Verificar que el contrato siga pendiente de pago (`pending_payment`, o `expired` si venció sin pagarse: el pago se respeta, RF-21).
- Registrar el pago como exitoso.
- Registrar quién confirmó el pago y cuándo.
- Invalidar los enlaces de confirmación que tuviera el contrato.
- Cambiar el contrato a `active` y activar el periodo de servicio: un mes desde la fecha de confirmación (RF-22).
- Enviar al cliente un correo de confirmación y bienvenida.
- Enviar al entrenador el correo de compra con el botón para registrar la entrega del plan (RF-23).

### RF-13. Notificaciones al entrenador
El sistema deberá enviar un correo al entrenador cuando ocurra alguno de estos eventos:
- Nueva contratación por transferencia, o cambio de la que estaba pendiente (con un enlace a las transferencias del panel).
- Cada pago confirmado (pago único, transferencia, primer pago y renovaciones de la suscripción): correo de compra con los datos del cliente y el botón para registrar la entrega del plan (RF-23).
- Pago fallido.
- Cancelación de suscripción: cuando el cliente la pide y cuando termina (DECISIONS A33).
- Cambio de programa de una suscripción y cancelación deshecha (DECISIONS A33).
- Confirmación manual de una transferencia.
- Pruebas iniciales enviadas o corregidas por un cliente (RF-27).
- Resumen diario de pendientes (RF-28).

La dirección de correo definitiva ya está disponible y deberá agregarse a la configuración del sistema.

### RF-14. Notificaciones al cliente
El sistema deberá enviar:
- El código de verificación de correo.
- La confirmación de compra.
- El correo de bienvenida, con el aviso de que Ferro entregará el plan en 3 a 5 días hábiles (desde el pago o, si se piden pruebas, desde que las envía; RN-07) y, si está configurado, el botón para unirse al grupo de WhatsApp de la comunidad HM (DECISIONS A42). Si se le piden pruebas iniciales, también los siguientes pasos, la guía en PDF de su programa y el botón "Registrar mis pruebas" (RF-27).
- Las pruebas iniciales de su programa nuevo, si cambió de programa al renovar su suscripción, y un solo recordatorio si no las ha enviado (RF-27).
- Su plan de entrenamiento en PDF, cuando el entrenador lo envía desde el panel (RF-26).
- La confirmación de pago.
- La confirmación de cancelación de la suscripción, al pedirla (con la fecha en que termina el servicio), y el aviso cuando la suscripción termina (DECISIONS A33).
- Avisos sobre renovaciones y pagos fallidos.
- Recordatorios de renovación, si paga con pago único o transferencia: antes de que termine su mes y después, si no ha renovado (RF-29).
- El aviso de que hay un lugar para él, si está en la lista de espera, y la invitación a los amigos del entrenador (RF-30).
- Avisos de cambio de programa y de cancelación deshecha en el portal (DECISIONS A33).

### RF-15. Verificación de correo y clientes recurrentes
Antes de crear cualquier contratación, el sistema deberá verificar el correo electrónico del cliente con un código OTP enviado a ese correo. **La verificación se hará siempre**, tanto si el correo ya está registrado como si no.

- La respuesta del sistema al pedir el código deberá ser la misma exista o no el correo, para que no se pueda averiguar qué correos están registrados.
- Si el correo corresponde a un cliente existente, después de verificarlo la nueva contratación se asociará a ese cliente y se actualizarán su nombre y WhatsApp si cambiaron.
- Si el correo no existe, se creará el cliente después de verificarlo.
- No se usará un sistema tradicional de usuario y contraseña.
- No se mostrará información privada sin una verificación previa.
- Si un cliente necesita cambiar de correo, lo cambia el entrenador desde su panel, después de comprobar con un código que el correo nuevo es del cliente (RF-25, DECISIONS A50). Su historial se conserva.

### RF-16. Registro de clientes y contratos
El sistema deberá guardar los datos básicos de los clientes, sus programas, contratos, métodos de pago y el estado de sus suscripciones.

El entrenador puede corregir el nombre, el WhatsApp y el correo de un cliente (RF-25). Los pagos, importes, contratos y fechas no se editan.

### RF-17. Renovaciones
El sistema deberá registrar cada renovación exitosa como un nuevo pago asociado a la suscripción correspondiente.

Cada renovación exitosa deberá generar una notificación al entrenador.

Quien ya tiene un lugar renueva aunque el cupo esté lleno (RF-30).

### RF-18. Pagos fallidos
El sistema deberá registrar los intentos de cobro fallidos y actualizar el estado de la suscripción.

Si el cobro de una renovación falla, se intenta de nuevo una vez al día: **tres intentos en tres días seguidos** (el día de la renovación y los dos siguientes). Mientras haya un pago vencido, el servicio queda suspendido. Si un reintento se paga, el servicio se reanuda. Si ninguno de los tres pasa, la suscripción se cancela y termina la programación del cliente: el contrato pasa a `cancelled` (DECISIONS A32, reemplaza los Smart Retries de A19).

### RF-19. Cancelación de suscripciones
El cliente podrá cancelar su suscripción en el Stripe Customer Portal, al que entra después de verificar su correo con un código (DECISIONS A21).

La cancelación se aplica al final del periodo: impide las renovaciones futuras sin quitar el servicio ya pagado. En el mismo portal, el cliente puede cambiar de programa (el cambio aplica en la siguiente renovación) y actualizar su tarjeta.

### RF-20. Enlaces privados de confirmación
Las transferencias se confirman en el panel (RF-11) y los correos ya no llevan un enlace de confirmación (DECISIONS A49). Los enlaces de correos anteriores siguen funcionando hasta que vencen:
- Son únicos, con tokens seguros, y solo se guarda el hash del token.
- Expiran a los 7 días y son de un solo uso.
- Abrirlos es solo lectura; confirmar pide el PIN y una acción explícita.
- Se invalidan después de la confirmación (también desde el panel), si el cliente cambia la contratación y después de 5 intentos con un PIN incorrecto.

Si un enlace ya no sirve, su página lleva al panel. No se generan enlaces nuevos.

El botón de entrega del plan (RF-23) no usa un enlace seguro: abre la ficha del cliente en el panel, que exige la sesión del entrenador (DECISIONS A46).

### RF-21. Contrataciones posteriores
Reglas para un cliente que vuelve a contratar (DECISIONS A20):
- **Un solo contrato pendiente por cliente.** Si ya tiene uno del mismo programa y modalidad, se reutiliza su referencia. Si es de otro programa o modalidad, la página le avisa que se encontró un registro pendiente y le pregunta si quiere continuar con él o cambiarlo. Si lo cambia, se actualiza el mismo contrato y conserva su referencia.
- **Vencimiento.** Un contrato pendiente vence tras 7 días sin actividad (configurable). Un contrato vencido ya no se reutiliza. Si aun así llega un pago real (una transferencia que Ferro confirma o un pago de Stripe que se confirma tarde), se respeta y el contrato se activa.
- **Mes con mes, sin pagos por adelantado** (DECISIONS A28). Con un mes de pago único o transferencia que todavía no termina, el cliente no puede contratar otro: paga su siguiente mes, del mismo programa o de otro, a partir del día en que termina el vigente. Si aun así llega un pago real tardío de un contrato que ya existía, se respeta y ese mes empieza cuando termina el vigente.
- **Con suscripción activa** no se puede crear otra contratación: el cambio de programa se hace en el portal (RF-19).

### RF-22. Periodos de servicio y fechas de pago
Cada pago confirmado da un mes de servicio que **empieza en la fecha de pago** y termina el mismo día del mes siguiente (o el último día de ese mes si el día no existe). Así aplica a todos los métodos: con la suscripción, el siguiente cobro llega al cumplirse un mes del pago anterior; con pago único o transferencia, el siguiente mes se paga cuando se cumple un mes del pago (DECISIONS A19).

No se paga por adelantado (RF-21). Solo si se confirma un pago tardío mientras el cliente tiene un mes vigente, ese mes nuevo empieza cuando termina el vigente.

La fecha de entrega del plan no cambia el periodo ni los cobros.

### RF-23. Registro de la entrega del plan
El entrenador entrega el primer plan de 3 a 5 días hábiles después del pago o, si se pidieron pruebas iniciales (RF-27), después de que el cliente las envía (DECISIONS A48). Cada plan cubre un **bloque** de 1 a 12 semanas, que no tiene que coincidir con el mes pagado. El sistema guardará la fecha de entrega y la duración **solo como dato de referencia** (DECISIONS A19, A44): no cambian el periodo ni los cobros.

- Al registrar una entrega, el entrenador indica la fecha (hoy por defecto) y la duración: 3, 4, 5, 6 semanas u otra. Antes de guardar, el sistema le muestra qué días cubre el plan y cuándo aparecerá el cliente en "Pendientes de plan".
- El bloque empieza el día de la entrega. Si el plan se entrega antes de que termine el bloque anterior, empieza al día siguiente de que ese termine.
- Con un plan en curso que todavía no está por terminar, la ficha ofrece "Adelantar siguiente plan" en lugar del botón "Registrar entrega".
- La fecha no puede ser futura, anterior al día del pago ni anterior a la entrega del bloque previo.
- **Desde el panel** (RF-25): registra la entrega en la ficha del cliente. Solo en el bloque más reciente puede **corregir** la fecha o la duración, o **quitar** el registro, con una confirmación. Todo queda en la bitácora.
- **Desde el correo de compra:** después de cada pago confirmado, el entrenador recibe un correo con todos los datos del cliente y de la compra, y un botón **"Registrar entrega del plan"**. El botón abre la ficha de ese cliente en el panel (DECISIONS A46); si no hay una sesión iniciada, primero pide entrar y después abre esa ficha. Abrirlo no registra nada.
- Ya no se envía un recordatorio diario por cliente (DECISIONS A43): los pendientes se ven en el panel y el resumen diario dice cuántos son (RF-28).

### RF-24. Inicio de sesión del entrenador
Solo el entrenador entra al panel (`/panel`), sin contraseña (DECISIONS B20, A43).

- Escribe su correo y recibe un código de 6 dígitos de un solo uso, válido 10 minutos. Lo escribe junto con su PIN personal (el mismo de las transferencias).
- Solo un correo, definido en la configuración, puede entrar. Cualquier otro correo recibe la misma respuesta y ningún código. Si algo falla al entrar (correo, código o PIN), la respuesta es la misma y no dice qué falló.
- Cada código admite 5 intentos entre código y PIN, y hay límites de códigos por hora y de intentos por dispositivo.
- La sesión dura 14 días en su dispositivo. Puede cerrar la sesión de ese dispositivo o todas sus sesiones.
- Sin una sesión válida, ninguna página ni operación del panel muestra datos de clientes. Las páginas del panel no se indexan.
- Los inicios de sesión, los intentos fallidos y los cierres de sesión quedan registrados.

### RF-25. Panel de clientes
En el panel, el entrenador ve a sus clientes sin depender del correo (DECISIONS B20, A43).

- **Filtros:** Pendientes de plan (con un mes pagado vigente y sin ningún plan, o cuyo último plan ya terminó o termina en 3 días hábiles o menos, valor configurable; no incluye a quien falta de enviar sus pruebas), Esperando pruebas (se le pidieron sus pruebas iniciales y no las ha enviado; se resalta desde 5 días hábiles, DECISIONS A48), Activos (mes pagado vigente; incluye a los de los dos filtros anteriores), Inactivos (pagaron alguna vez y hoy no tienen un mes vigente) y Todos. Quien nunca pagó no aparece.
- Búsqueda por nombre o correo mientras se escribe, sin botón de buscar (palabras a medias, sin importar acentos). Cada cliente muestra programa, modalidad, fin del mes pagado, cómo va su plan (días hábiles esperándolo o cuándo termina) y un botón de WhatsApp.
- **Ficha del cliente:** contacto, planes entregados (fecha, duración y días que cubre cada uno), estado de la suscripción, meses pagados (numerados seguidos aunque cada pago único o transferencia sea otra contratación; la cuenta vuelve a 1 si el cliente cambia de programa o regresa después de un mes o más sin mes pagado), pagos y contratos esperando pago.
- Desde la ficha registra las entregas del plan, y corrige o quita la más reciente (RF-23). También envía el plan en PDF (RF-26).
- La ficha muestra los resultados de las pruebas iniciales, con el historial de las anteriores, también al registrar una entrega (RF-27).
- La ficha muestra los recordatorios de renovación del último mes pagado: cuáles se enviaron, cuál sigue y si el cliente pidió no recibirlos (RF-29).
- **Lista de espera:** lugares ocupados y apartados, la lista en orden, admitir, invitar a un amigo y cambiar el cupo (RF-30).
- **Editar datos de contacto** (DECISIONS A50): el nombre y el WhatsApp, con las mismas validaciones del formulario, y el correo. El correo pide el PIN y un código de un solo uso enviado al correo nuevo, que el cliente le da al entrenador. Los tres cambian también en Stripe, si el cliente está ahí; si Stripe falla, no cambia nada. No se puede usar el correo de otro cliente. Queda registrado qué dato cambió, sin los valores.
- Funciona en celular y en escritorio.

### RF-26. Envío del plan en PDF
Al registrar una entrega en la ficha, el entrenador puede enviarle el plan al cliente por correo (DECISIONS B20, B21, A45).

- La casilla "Enviar el plan por correo" viene marcada. Pide el PDF (hasta 4 MB), un mensaje opcional y el PIN, aunque haya sesión. Sin la casilla solo se registra la entrega, sin PIN.
- El cliente recibe un correo con las fechas del plan, el mensaje, el PDF adjunto y un botón para contactar al entrenador por WhatsApp.
- Si el correo falla, la entrega queda registrada y la ficha avisa que el plan no se envió, con un botón para intentarlo de nuevo.
- El sistema no guarda el PDF ni el mensaje. La ficha muestra la fecha y el nombre del último archivo enviado. "Reenviar plan" pide subirlo otra vez.
- Solo se envía el plan de la entrega más reciente, y solo si tiene duración.
- El archivo debe ser un PDF por su contenido, no solo por su nombre.
- Con un PIN incorrecto no se registra ni se envía nada. Tras 5 seguidos, los envíos se bloquean 15 minutos; el resto del panel sigue funcionando.
- Los envíos, los fallos y los PIN incorrectos quedan en la bitácora.

### RF-27. Pruebas iniciales
El cliente registra los resultados de sus pruebas en la página, con un enlace personal y sin cuenta (DECISIONS B21, A47, A48).

**Cuándo se piden.** Con el pago, a un cliente nuevo, a quien cambia de programa (las del programa nuevo) y a quien regresa después de un mes o más sin mes pagado. Quien paga mes con mes no las repite. El cliente recibe el enlace por correo y, si a los 2 días naturales del pago no las ha enviado, un solo recordatorio.

**Mientras se esperan,** el cliente está en "Esperando pruebas" y no en "Pendientes de plan". Sale al enviarlas, al recibir su plan, si el entrenador cancela el enlace o al terminar su mes pagado. En un cambio de programa, el plan nuevo toca cuando llegan las pruebas y el plan vigente está por terminar.


| Programa | Pruebas |
|---|---|
| HM RUN | Tiempo de 5 km y fecha de la marca |
| HM STRENGTH | Carga en 5 repeticiones de sentadilla, press de banca, peso muerto con barra hexagonal y overhead press |
| HM COMPLETE | Las de HM RUN, RowErg y SkiErg (1,000 m) y las cuatro cargas |

- Todos los campos son obligatorios para enviar. Los tiempos van en minutos y segundos, y las cargas en libras, con un convertidor opcional desde kilos. El sistema calcula el ritmo medio de los 5 km.
- La marca de 5 km puede tener como máximo 2 semanas.
- El cliente puede guardar su avance y volver con el mismo enlace. El entrenador solo recibe los resultados completos.
- Puede agregar un comentario opcional (hasta 500 caracteres). El formulario le pide no incluir información médica.
- Después de enviarlos ve sus resultados y puede corregirlos hasta que recibe su plan.
- El entrenador recibe un correo con la tabla de resultados, el comentario, un botón a la ficha y otro al WhatsApp del cliente. Si el cliente corrige, el correo dice qué cambió.
- El entrenador también puede mandarle el enlace por correo, o crearlo para copiarlo, desde la ficha de un cliente con un mes pagado vigente. El enlace vence a los 30 días y se puede crear otro, que abre las mismas pruebas. También puede cancelarlo: deja de funcionar, sin borrar lo que el cliente guardó o envió.
- Los resultados se borran 12 meses después de que termina el último mes pagado del cliente, o antes si lo pide.
- Un enlace inválido o vencido no muestra ningún dato. La página nunca muestra el correo ni el WhatsApp del cliente, y no se indexa.

### RF-28. Resumen diario
El entrenador recibe un correo corto con lo que tiene pendiente (DECISIONS B21, A49):
- De lunes a viernes a las 8:05 (Ciudad de México), sin días festivos, y solo si hay algo pendiente. Como máximo uno por día.
- Dice cuántos clientes necesitan plan, cuántos no han enviado sus pruebas iniciales y cuántas transferencias hay por confirmar: las mismas cuentas que muestra el panel.
- Lleva un solo enlace, al panel. No incluye datos de clientes ni enlaces que hagan algo por sí solos.

### RF-29. Recordatorios de renovación
Quien paga con pago único o transferencia recibe correos automáticos para que no se le pase renovar (DECISIONS B26, A51):
- **Tres por mes pagado, como máximo:** 3 días antes de que termine, y 3 y 7 días después si no ha renovado. El entrenador no hace nada.
- El de antes avisa desde qué día puede pagar y no lleva botón de renovar, porque no se paga por adelantado (RF-21). Los otros dos llevan "Renovar mi mes", que abre el formulario con su programa elegido. Los tres llevan "Escribirle a Ferro".
- **No se envían** a quien ya pagó otro mes, tiene una transferencia por confirmar o tiene su última contratación con suscripción, ni a quien ya estaba inactivo cuando empezaron a funcionar.
- Cada uno sale una sola vez. Si un día no se pudo enviar, puede salir hasta 2 días después; más tarde ya no. Nunca salen dos el mismo día.
- **Dejar de recibirlos:** cada correo lleva al final un enlace a una página donde el cliente lo confirma con un botón; abrir el enlace no cambia nada. Vale también para los meses siguientes y solo quita estos recordatorios: las confirmaciones de pago y el plan siguen llegando.
- El último dice que su lugar se guarda hasta el final de ese día (RF-30).

### RF-30. Cupo y lista de espera
El entrenador trabaja con un número limitado de personas (DECISIONS B27, A53): al inicio, 10 clientes y, aparte, 5 amigos con un cupón de cortesía.
- **Ocupan un lugar,** uno por persona: quien tiene un mes pagado vigente; quien no ha renovado, hasta el final del día 7 después de que terminó su mes; quien tiene una transferencia por confirmar o está pagando con tarjeta; quien tiene un lugar apartado, y el amigo invitado que no ha pagado. Quien canceló su suscripción lo libera al terminar su mes pagado.
- **Sin lugares,** el cliente llena sus datos, verifica su correo y elige cómo pagar como siempre. Al continuar se le dice que no hay lugares, antes de abrir ningún formulario de pago, y puede unirse a la lista o regresar. Regresar no guarda nada.
- **Al liberarse un lugar,** se aparta 48 horas para la primera persona de la lista y le llega un correo para continuar, sin llenar sus datos otra vez; solo confirma su correo con un código. Si no paga a tiempo, sale de la lista y sigue la siguiente. Nadie nuevo se adelanta a la lista.
- **Salir de la lista:** desde la página o con "Ya no me interesa" en el correo. Abrir ese enlace no cambia nada; se confirma con un botón.
- **Admitir:** el entrenador puede apartarle un lugar a quien quiera, aunque no sea su turno o el cupo esté lleno; la ventana se lo advierte. Si es su amigo, lo marca y usa un lugar de amigos.
- **Invitar a un amigo:** el entrenador registra su correo y se aparta un lugar de amigos. Al verificar ese mismo correo, el amigo pasa directo al pago. Puede quitar la invitación.
- **Amigos:** el cupón se escribe solo en Stripe, al pagar. Quien paga $0 con un cupón ocupa un lugar de amigos; los demás, uno de clientes. Los correos explican los pasos sin escribir el código.
- **Cambiar el cupo** pide el PIN. Si sube, se avisa a quienes siguen en la lista; si baja, nadie pierde su lugar.
- Un pago ya hecho siempre se respeta, aunque se pase del cupo.

---

## 7. Reglas de negocio

**RN-01. Contratación directa.** El cliente podrá seleccionar un programa y contratarlo directamente, después de verificar su correo. No existirá un proceso de aprobación de clientes.

**RN-02. Duración del servicio.** Cada mes pagado da un periodo de servicio de un mes calendario desde la fecha de pago (RF-22).

**RN-03. Renovación automática.** Las suscripciones se renovarán automáticamente cada mes hasta que el cliente las cancele.

**RN-04. Transferencias.** Una transferencia solo se considerará pagada después de que Ferro confirme que la recibió, en su panel y con su PIN.

**RN-05. Activación del servicio.** El servicio solo podrá activarse después de confirmar un pago exitoso, ya sea por Stripe o por la confirmación manual de una transferencia.

**RN-06. Comunicación deportiva.** Ferro recopilará la información deportiva del cliente por WhatsApp después de la contratación, salvo los resultados de las pruebas iniciales, que el cliente registra en la página (RF-27).

**RN-07. Entrega del entrenamiento.** Ferro preparará y enviará los planes de entrenamiento directamente por WhatsApp, o en PDF por correo desde su panel (RF-26), de 3 a 5 días hábiles después del pago o, si se pidieron pruebas iniciales (RF-27), después de que el cliente las envía, y registrará en el sistema la fecha de entrega y la duración de cada plan como dato de referencia (RF-23).

**RN-08. Cambios de programa.** Los cambios de programa respetan el periodo ya pagado: con pago único o transferencia, al terminar su mes el cliente paga el siguiente con el nuevo programa; con suscripción, el cambio se hace en el portal y aplica en la siguiente renovación (RF-21).

**RN-09. Reembolsos.** La primera versión no incluye un módulo automatizado de reembolsos. Si Ferro autoriza un reembolso, se gestionará manualmente y se cancelará la suscripción recurrente cuando corresponda. La política definitiva deberá cumplir con la normativa aplicable y no deberá interpretarse como una renuncia a los derechos legales del consumidor.

**RN-10. Seguridad de pagos.** El sistema no guardará números completos de tarjeta ni códigos CVV. El procesamiento de tarjetas es responsabilidad de Stripe.

**RN-11. Prevención de duplicados.** Los eventos de Stripe deberán procesarse de forma idempotente para no duplicar pagos, contratos, activaciones ni notificaciones.

**RN-12. Verificación previa.** No se creará ningún contrato sin una verificación vigente del correo del cliente.

**RN-13. Descuento por suscripción.** La suscripción mensual cuesta un 10 % menos que el precio del programa. La transferencia y el pago único pagan el precio completo. El servidor toma siempre los dos importes de la BD (DECISIONS A18).

**RN-14. Suspensión por falta de pago.** Mientras una suscripción tenga un pago vencido, el servicio se suspende (RF-18).

**RN-15. Contratos pendientes.** Un cliente tiene como máximo un contrato pendiente de pago, que vence tras 7 días sin actividad (RF-21).

**RN-16. Cupones de descuento.** El entrenador crea cupones y códigos promocionales en Stripe; el cliente los escribe en el formulario de pago con tarjeta (pago único o suscripción) y Stripe calcula el descuento. La transferencia no lleva cupones. En la suscripción el cupón se acumula con su 10 % de descuento y dura lo que indique (un cobro, varios meses o siempre). Un cupón del 100 % es una cortesía: el servicio se activa y se renueva igual, sin costo, y no se pide tarjeta, salvo en una suscripción cuyo descuento termina, porque después se cobra (DECISIONS A54). El sistema registra en cada pago el descuento y el código (DECISIONS A34).

---

## 8. Requisitos no funcionales

### RNF-01. Seguridad
- Todas las comunicaciones deberán usar HTTPS.
- Las claves API deberán guardarse como variables de entorno.
- Los enlaces privados deberán usar tokens seguros.
- Los códigos OTP y el PIN del entrenador deberán guardarse solo como hash y tener un límite de intentos.
- Los endpoints sensibles deberán validar permisos y estados.
- Los webhooks de Stripe deberán verificar su firma.
- Los datos personales deberán protegerse contra accesos no autorizados.

### RNF-02. Rendimiento
La landing page deberá estar optimizada para cargar rápido y funcionar con fluidez en celulares y computadoras.

### RNF-03. Disponibilidad
El sistema deberá usar servicios de hosting administrados que mantengan la aplicación disponible y gestionen los errores de infraestructura.

### RNF-04. Compatibilidad
La interfaz deberá funcionar en las versiones actuales de los navegadores principales y adaptarse a distintos tamaños de pantalla.

### RNF-05. Usabilidad
El proceso de contratación deberá ser sencillo y claro, y requerir la menor cantidad de pasos posible. La verificación de correo deberá hacerse en un solo paso, con un código corto y la opción de reenviarlo.

### RNF-06. Mantenibilidad
El código deberá estar organizado por módulos y responsabilidades, con separación entre presentación, lógica de negocio, acceso a datos e integraciones externas.

### RNF-07. Integridad de datos
El sistema deberá mantener relaciones consistentes entre clientes, contratos, pagos y suscripciones.

### RNF-08. Privacidad
El sistema deberá pedir solo la información necesaria para completar la contratación y deberá tener una política de privacidad y condiciones de contratación accesibles. No deberá revelar si un correo está registrado.

---

## 9. Flujos principales

### 9.1 Flujo de pago único
1. El visitante consulta los programas.
2. Selecciona un programa.
3. Completa el formulario.
4. El sistema envía un código de verificación a su correo.
5. El cliente escribe el código y el sistema lo verifica.
6. El cliente selecciona pago único.
7. El sistema crea o asocia al cliente.
8. El sistema crea el contrato en `pending_payment`.
9. El cliente completa el pago en Stripe Checkout.
10. Stripe notifica el resultado al backend mediante un webhook.
11. El sistema verifica el evento y registra el pago.
12. El sistema cambia el contrato a `active`: un mes desde la fecha de pago.
13. Se envía el correo de bienvenida al cliente.
14. El entrenador recibe el correo de compra con el botón para registrar la entrega del plan.
15. Cuando entrega el plan, abre con ese botón la ficha del cliente en su panel y registra la fecha y la duración. Mientras no lo haga, el cliente aparece en "Pendientes de plan".

### 9.2 Flujo de suscripción mensual
1. El visitante selecciona un programa.
2. Completa el formulario.
3. Verifica su correo con el código recibido.
4. Selecciona suscripción mensual.
5. El sistema crea o asocia al cliente y crea el contrato.
6. Se crea la sesión de Stripe Checkout en modo suscripción.
7. El cliente completa el pago.
8. Stripe notifica el resultado mediante un webhook.
9. El sistema registra la suscripción y el primer pago.
10. Se activa el servicio: un mes desde la fecha de pago.
11. El cliente recibe la confirmación y la bienvenida.
12. El entrenador recibe el correo de compra con el botón para registrar la entrega del plan.
13. Al cumplirse un mes del pago, Stripe hace la renovación automática.
14. Cada renovación exitosa se registra y el entrenador recibe otro correo de compra con su botón de entrega.
15. Si un cobro falla, el servicio se suspende hasta que se pague.

### 9.3 Flujo de transferencia bancaria
1. El visitante selecciona un programa.
2. Completa el formulario.
3. Verifica su correo con el código recibido.
4. Selecciona transferencia bancaria.
5. El sistema crea o asocia al cliente y crea el contrato en `pending_payment`.
6. Se genera una referencia única.
7. Se envía al entrenador un correo con un enlace a las transferencias de su panel.
8. El cliente ve la pantalla de transferencia pendiente.
9. El cliente contacta a Ferro por WhatsApp.
10. Ferro le da los datos bancarios.
11. El cliente hace la transferencia y puede enviar su comprobante por WhatsApp.
12. Ferro verifica el movimiento en su banco.
13. Ferro abre Transferencias en su panel (si no hay sesión, primero entra).
14. Elige la transferencia y "Confirmar pago"; el sistema le pregunta si recibió ese importe de ese cliente.
15. Ferro escribe su PIN y selecciona "Sí, confirmar pago". Si cancela, no pasa nada y el contrato sigue pendiente.
16. El sistema registra el pago, activa el servicio (un mes desde la confirmación) y envía los correos correspondientes, incluido el correo de compra a Ferro con el botón de entrega del plan.

### 9.4 Flujo de cancelación
1. El cliente entra a "Administrar mi suscripción" (página `/suscripcion`, enlazada en el pie de página y en los correos de la suscripción; o el botón del aviso de suscripción activa, DECISIONS A33).
2. Verifica su correo con un código.
3. El sistema identifica su suscripción y abre el Stripe Customer Portal.
4. El cliente cancela en el portal.
5. Stripe detiene las renovaciones al final del periodo vigente.
6. El sistema actualiza el estado mediante webhooks.
7. El cliente recibe una confirmación con la fecha en que termina su servicio, y el entrenador una notificación.
8. Al final del periodo la suscripción termina: el contrato se cancela y el cliente y el entrenador reciben un aviso (DECISIONS A33).

---

## 10. Datos que manejará el sistema
El sistema deberá guardar información de:
- Clientes.
- Programas.
- Contratos.
- Pagos.
- Periodos de servicio (fecha de pago, inicio y fin de cada mes).
- Planes entregados (fecha de entrega, duración y días que cubre cada uno, como referencia).
- Suscripciones.
- Confirmaciones manuales de transferencia.
- Verificaciones de correo electrónico.
- Eventos de webhook.
- Envíos del plan por correo: nombre del archivo, fecha y resultado. El PDF y el mensaje no se guardan (RF-26).
- Pruebas iniciales: resultados, comentario y fechas de envío, corrección, recordatorio y cancelación, hasta 12 meses después del último mes pagado (RF-27).
- Resúmenes diarios enviados: fecha y cuántos pendientes había, sin datos de clientes (RF-28).
- Recordatorios de renovación enviados: a qué mes corresponden y cuándo salieron, y si el cliente pidió no recibirlos (RF-29).
- Lista de espera: programa, forma de pago, fechas y lugar apartado; correos de los amigos invitados (hasta que se quita la invitación); y el cupo (RF-30).
- Registros de auditoría de operaciones sensibles.

La estructura técnica y las relaciones se especifican en el SDD.

---

## 11. Integraciones externas

| Servicio | Función |
|---|---|
| Stripe Checkout | Procesamiento de pagos únicos y suscripciones |
| Stripe Billing | Renovaciones y administración de suscripciones |
| Stripe Webhooks | Notificación de eventos de pago |
| Resend | Envío de correos electrónicos |
| PostgreSQL | Persistencia de datos |
| Neon | Proveedor de PostgreSQL |
| Vercel | Hosting de la aplicación |
| GoDaddy | Proveedor del dominio |
| WhatsApp | Comunicación directa entre cliente y entrenador |

La comunicación por WhatsApp será mediante enlaces de contacto y la invitación al grupo de la comunidad HM (DECISIONS A42). El MVP no incluye integración con la API de WhatsApp.

---

## 12. Criterios de aceptación generales
La primera versión se considerará funcional cuando:
1. La landing page muestre correctamente la información de la marca.
2. Se puedan consultar los tres programas.
3. El formulario valide y registre los datos.
4. No se pueda contratar sin verificar el correo, y la verificación no revele si un correo ya existe.
5. Se pueda iniciar un pago único con Stripe.
6. Se pueda iniciar una suscripción mensual con Stripe.
7. Las suscripciones se renueven automáticamente.
8. Los webhooks registren correctamente los pagos.
9. Las transferencias se puedan registrar como pendientes.
10. Ferro pueda confirmar transferencias en su panel, con su PIN y una acción explícita.
11. Los clientes reciban los correos de confirmación y bienvenida.
12. Ferro pueda registrar la fecha de entrega y la duración de cada plan y vea en su panel los planes pendientes, y pueda enviar el plan en PDF por correo con su PIN.
13. Solo Ferro pueda entrar a su panel, con un código de un solo uso a su correo y su PIN, y sin sesión no se muestre ningún dato de clientes.
14. Ferro reciba notificaciones de nuevas contrataciones y renovaciones exitosas.
15. Los datos se guarden correctamente.
16. La interfaz funcione en celulares y computadoras.
17. No haga falta crear una cuenta tradicional para contratar.
18. El cliente pueda registrar y corregir sus pruebas iniciales hasta recibir su plan, y Ferro las reciba por correo y las vea en su panel.
19. Ferro reciba un solo resumen por día hábil, y solo si tiene pendientes.
20. Ferro pueda corregir los datos de contacto de un cliente, y el correo solo cambie con su PIN y un código enviado al correo nuevo.
21. Quien paga mes a mes reciba sus recordatorios de renovación una sola vez cada uno, y pueda dejar de recibirlos.
22. Sin lugares, no se cobre a nadie y pueda entrar a la lista de espera; dos personas no tomen el mismo lugar, y las renovaciones no dependan del cupo.

---

## 13. Decisiones de implementación

### 13.1 Stack tecnológico

| Componente | Tecnología |
|---|---|
| Framework | Next.js |
| Lenguaje | TypeScript |
| Estilos | Tailwind CSS |
| Base de datos | PostgreSQL |
| ORM | Prisma |
| Proveedor de PostgreSQL | Neon |
| Pagos | Stripe Checkout y Billing |
| Correos | Resend |
| Hosting | Vercel |

### 13.2 Estado de las decisiones pendientes

| # | Decisión | Estado |
|---|---|---|
| 1 | Proveedor de PostgreSQL | **Definido:** Neon. |
| 2 | Productos, precios e impuestos | **Definido:** precios finales; suscripción con 10 % de descuento; un Price `one_time` y uno `recurring` por programa. Faltan los Price IDs de producción. |
| 3 | Correo de notificaciones de Ferro | **Definido.** Se carga en las variables de entorno. |
| 4 | Dominio definitivo | **Definido:** GoDaddy. Pendiente de compra y configuración (Fase 8). |
| 5 | Remitente de Resend | **Definido.** Se verifica con el dominio (Fase 8). |
| 6 | Fechas de los periodos de servicio | **Definido:** un mes desde la fecha de pago en todos los métodos; la entrega del plan es solo referencia (RF-22, RF-23). |
| 7 | Reintentos y suspensión por pagos fallidos | **Definido:** tres intentos en días seguidos; servicio suspendido mientras haya un pago vencido; si ninguno pasa, se cancela (RF-18, DECISIONS A32). |
| 8 | Mecanismo de cancelación | **Definido:** Stripe Customer Portal con OTP, al final del periodo (RF-19). |
| 9 | Nuevas contrataciones con un periodo vigente | **Definido** en RF-21. |
| 10 | Número de WhatsApp oficial de Ferro | **Definido.** Se carga en las variables de entorno. |
| 11 | Expiración de enlaces privados | **Definido:** las transferencias se confirman en el panel y ya no se crean enlaces (DECISIONS A49). Los enviados antes vencen a los 7 días, son de un solo uso y se invalidan tras 5 PIN incorrectos. |
| 12 | Política de privacidad y condiciones de contratación | Hay un borrador publicado. Faltan los datos del responsable y la revisión legal. |

### 13.3 Otras decisiones y consideraciones
- **Renovación automática:** confirmada. Las suscripciones se renuevan cada mes hasta que se cancelan.
- **Verificación de correo:** obligatoria antes de cualquier contratación, sea el correo nuevo o ya registrado.
- **Confirmación de transferencias:** en el panel de Ferro, con su sesión y su PIN personal. No existe la acción de rechazo; el contrato sigue pendiente hasta que se apruebe.
- **Precio final:** los precios publicados son el total que paga el cliente (DECISIONS A18).
- **Reembolsos:** el MVP no tendrá un flujo automatizado. Los reembolsos que Ferro autorice se gestionarán manualmente y se registrarán internamente.
- **Cuentas de servicios externos:** crear las cuentas necesarias no bloquea el proyecto.

---

## 14. Glosario

| Término | Definición |
|---|---|
| Landing page | Página web informativa y de conversión. |
| Cliente | Persona que contrata un programa. |
| Programa | Servicio de entrenamiento que ofrece THE HYBRID METHOD. |
| Contrato | Registro de una contratación específica. |
| Suscripción | Contratación recurrente con renovación automática. |
| Pago único | Transacción que se hace una sola vez. |
| Transferencia pendiente | Pago que espera la confirmación manual. |
| Entrega del plan | Día en que Ferro entrega el plan de entrenamiento. Se guarda como referencia. |
| Bloque de plan | Semanas que cubre un plan entregado (de 1 a 12). |
| Periodo de servicio | Un mes pagado, desde la fecha de pago hasta el mismo día del mes siguiente. |
| Webhook | Notificación que un servicio externo envía a nuestro backend. |
| OTP | Código temporal para verificar la identidad mediante el correo electrónico. |
| PIN de aprobación | Código secreto que solo conoce Ferro y que se necesita para confirmar transferencias y para entrar a su panel. |
| Panel | Sección privada de la página donde Ferro ve a sus clientes (RF-24, RF-25). |
| Cupo | Cuántos clientes y cuántos amigos puede tener el entrenador a la vez (RF-30). |
| ORM | Herramienta para interactuar con la base de datos mediante código. |
| Idempotencia | Propiedad que evita procesar dos veces la misma operación. |

---

*Fin del documento — SRS v1.7*
