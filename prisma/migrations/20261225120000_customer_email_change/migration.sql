-- Fase 15 (DECISIONS A50): códigos para comprobar el correo nuevo de un cliente. Solo agrega un valor;
-- la versión anterior de la app sigue funcionando mientras se publica.
ALTER TYPE "OneTimeCodePurpose" ADD VALUE 'customer_email_change';
