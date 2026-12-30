/**
 * Política de privacidad y condiciones de contratación (DECISIONS A22, A40). Se publican sin marca
 * de borrador por decisión de la marca; sigue siendo recomendable que las revise un abogado.
 * Las reglas de negocio que se describen aquí salen del SRS v1.7 (RF-18, RF-19, RF-21, RF-22, RN-09,
 * RN-13): si cambian, actualizar también este texto.
 */

export type LegalSection = {
  heading: string;
  paragraphs?: readonly string[];
  items?: readonly string[];
};

export type LegalDocument = {
  title: string;
  updatedAt: string;
  intro: string;
  sections: readonly LegalSection[];
};

/** Datos del responsable y de contacto (DECISIONS A40). */
export const LEGAL_CONTACT = {
  responsible: "Fernando Daniel González Cárdenas",
  address:
    "Bunker Studio, El Escorial, Carretera Nacional km 269, C.P. 64988, Monterrey, Nuevo León",
  email: "ferro@hybrid-method.mx",
} as const;

/** El plan también se puede enviar en PDF por correo, a través de Resend (DECISIONS A45). Pruebas iniciales: A48. */
const UPDATED_AT = "22 de diciembre de 2026";

/** Recordatorios de renovación (DECISIONS A51) y lista de espera (A53). */
const PRIVACY_UPDATED_AT = "30 de diciembre de 2026";

export const PRIVACY_POLICY: LegalDocument = {
  title: "Política de privacidad",
  updatedAt: PRIVACY_UPDATED_AT,
  intro:
    "En THE HYBRID METHOD (by Ferro Fits) cuidamos tus datos personales. Este aviso explica qué datos pedimos, para qué los usamos y cómo puedes ejercer tus derechos.",
  sections: [
    {
      heading: "Responsable",
      paragraphs: [
        `El responsable del tratamiento de tus datos es ${LEGAL_CONTACT.responsible}, con domicilio en ${LEGAL_CONTACT.address}. Para cualquier tema de privacidad, escríbenos a ${LEGAL_CONTACT.email}.`,
      ],
    },
    {
      heading: "Datos que pedimos",
      items: [
        "Nombre completo.",
        "Correo electrónico.",
        "Número de WhatsApp.",
        "El programa que contratas, la modalidad de pago y el historial de tus pagos y periodos de servicio.",
        "Si entras a la lista de espera: el programa y la forma de pago que elegiste, desde cuándo esperas y si te apartamos un lugar, además de tu nombre, correo y WhatsApp.",
        "Si tu entrenador te invita: tu correo, que él registra para apartarte un lugar.",
        "Los resultados de tus pruebas iniciales, según tu programa: tiempos, fecha de tu marca de 5 km y cargas, y el comentario que quieras agregar.",
      ],
      paragraphs: [
        "No guardamos los datos de tu tarjeta: los procesa directamente Stripe. El resto de tu información deportiva (objetivos, experiencia, lesiones, disponibilidad) lo compartes con tu entrenador por WhatsApp después de contratar, y no se guarda en este sitio.",
      ],
    },
    {
      heading: "Para qué los usamos",
      items: [
        "Verificar tu correo y registrar tu contratación.",
        "Procesar tus pagos y, si te suscribes, tus renovaciones.",
        "Enviarte confirmaciones, avisos de pago y el inicio de cada mes de servicio.",
        "Recordarte por correo, si pagas mes a mes con pago único o transferencia, que tu mes está por terminar o ya terminó. Puedes dejar de recibir estos recordatorios con el enlace al final de cada uno; seguirás recibiendo los correos de tus pagos y tu plan.",
        "Avisarte por correo cuando haya un lugar para ti, si entraste a la lista de espera o tu entrenador te invitó. Puedes salir de la lista desde la página o con el enlace del aviso.",
        "Preparar tu plan de entrenamiento con los resultados de tus pruebas iniciales y, si no los has enviado, recordártelo por correo una vez.",
        "Contactarte por WhatsApp para preparar tu plan de entrenamiento, y entregártelo por WhatsApp o por correo.",
      ],
      paragraphs: ["No usamos tus datos para publicidad de terceros ni los vendemos."],
    },
    {
      heading: "Con quién los compartimos",
      paragraphs: [
        "Solo con los proveedores que necesitamos para prestar el servicio, que los tratan por nuestra cuenta: Stripe (pagos), Resend (envío de correos), Vercel (alojamiento del sitio) y Neon (base de datos). Algunos de ellos pueden almacenar los datos fuera de México.",
        "Si tu entrenador te envía tu plan de entrenamiento en PDF por correo, el archivo pasa por Resend, que puede conservar una copia del correo según sus propias políticas. Nosotros no guardamos el archivo: solo su nombre y la fecha de envío.",
        "Tu entrenador ve los resultados de tus pruebas en su panel privado y los recibe por correo, también a través de Resend.",
      ],
    },
    {
      heading: "Cuánto tiempo los guardamos",
      paragraphs: [
        "Mientras tengas una relación con nosotros y, después, el tiempo que exijan las obligaciones fiscales y legales aplicables.",
        `Los resultados de tus pruebas iniciales se borran de nuestra base de datos 12 meses después de que termina tu último mes pagado, o antes si nos lo pides a ${LEGAL_CONTACT.email}.`,
      ],
    },
    {
      heading: "Tus derechos",
      paragraphs: [
        `Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso (derechos ARCO), así como revocar tu consentimiento, escribiendo a ${LEGAL_CONTACT.email}. Te responderemos en los plazos que marca la ley.`,
      ],
    },
    {
      // DECISIONS A38: solo cookies necesarias, sin banner. Si se agrega analítica o publicidad
      // (Google Analytics, Meta Pixel…), hace falta pedir consentimiento antes y actualizar esto.
      heading: "Cookies",
      items: [
        "Sesión de verificación (nuestra): se guarda cuando verificas tu correo con el código y dura 30 minutos. Sirve para recordar que ya lo verificaste mientras contratas o administras tu suscripción. Solo contiene tu correo, firmado para que no se pueda alterar.",
        "Sesión del panel (nuestra): solo la recibe el entrenador cuando entra a su panel privado; los clientes y visitantes no la reciben.",
        "Cookies de Stripe: se guardan solo en el paso de pago con tarjeta y sirven para prevenir fraudes. Las administra Stripe según su propia política de privacidad.",
      ],
      paragraphs: [
        "Son las únicas cookies del sitio y son necesarias para prestarte el servicio. No usamos cookies de analítica, de publicidad ni para seguirte en otros sitios.",
      ],
    },
    {
      heading: "Cambios a este aviso",
      paragraphs: [
        "Si este aviso cambia, publicaremos la nueva versión en esta página con su fecha de actualización.",
      ],
    },
  ],
};

export const TERMS: LegalDocument = {
  title: "Condiciones de contratación",
  updatedAt: UPDATED_AT,
  intro:
    "Estas condiciones aplican a la contratación de los programas de THE HYBRID METHOD (by Ferro Fits) desde este sitio.",
  sections: [
    {
      heading: "El servicio",
      paragraphs: [
        "Cada programa es un servicio de entrenamiento personalizado por periodos de un mes. Tu entrenador te contacta por WhatsApp para conocer tus objetivos y te entrega tu plan de entrenamiento por ese medio o por correo.",
      ],
    },
    {
      heading: "Precios y formas de pago",
      items: [
        "Los precios publicados están en pesos mexicanos y son el total que pagas.",
        "Puedes pagar por transferencia bancaria, con un pago único con tarjeta o con una suscripción mensual con tarjeta.",
        "La suscripción mensual tiene un 10 % de descuento sobre el precio del programa.",
        "Si tienes un código de descuento, escríbelo en el formulario de pago con tarjeta (pago único o suscripción). No aplica a la transferencia. En la suscripción, el descuento se suma al 10 % y dura lo que indique el código; cuando termina, se cobra el precio normal y te avisamos por correo antes del siguiente cobro.",
        "No cobramos comisiones adicionales por pagar con tarjeta.",
      ],
    },
    {
      heading: "Tu mes de servicio",
      paragraphs: [
        "Tu mes de servicio empieza el día en que se confirma tu pago y termina el mismo día del mes siguiente. Tu siguiente pago corresponde al cumplirse ese mes. Si pagas por adelantado tu siguiente mes, este empieza cuando termina el actual.",
        "Tu entrenador te entrega el plan de entrenamiento por WhatsApp o por correo de 3 a 5 días hábiles después de que se confirma tu pago. Si te pedimos pruebas iniciales (al empezar, al cambiar de programa o al regresar después de un mes o más), ese plazo cuenta desde que envías tus resultados.",
        "Una transferencia se considera pagada cuando tu entrenador confirma que la recibió.",
      ],
    },
    {
      heading: "Suscripción mensual",
      items: [
        "Se cobra automáticamente cada mes, en la misma fecha del primer pago, hasta que la canceles.",
        "Si el cobro de una renovación falla, se intenta de nuevo una vez al día, hasta 3 días seguidos en total. Mientras haya un pago pendiente, el servicio se suspende. Si ninguno de los intentos se completa, la suscripción se cancela y termina tu programación.",
        'Puedes cancelarla, cambiar de programa o actualizar tu tarjeta desde "Administrar mi suscripción", después de verificar tu correo. La cancelación aplica al final del periodo pagado y no pierdes los días que ya pagaste. Un cambio de programa aplica en la siguiente renovación.',
      ],
    },
    {
      heading: "Contrataciones pendientes",
      paragraphs: [
        "Si inicias una contratación y no la pagas, queda pendiente con su referencia. Si no hay actividad en 7 días, vence y tendrás que iniciar una nueva.",
      ],
    },
    {
      heading: "Reembolsos",
      paragraphs: [
        `No hay reembolsos automáticos. Si tienes algún problema con tu pago o tu servicio, escríbele a tu entrenador por WhatsApp o a ${LEGAL_CONTACT.email} y lo revisaremos contigo. Estas condiciones no limitan los derechos que te reconoce la legislación de protección al consumidor.`,
      ],
    },
    {
      heading: "Contacto",
      paragraphs: [
        `El servicio lo presta ${LEGAL_CONTACT.responsible}, con domicilio en ${LEGAL_CONTACT.address}. Para dudas sobre estas condiciones, escríbenos a ${LEGAL_CONTACT.email} o por WhatsApp.`,
      ],
    },
  ],
};
