import "server-only";

/** Envio de notificações pelo navegador. Importe com `await import(...)`: ver push.ts. */
export { sendNotification, setVapidDetails } from "web-push";
