/**
 * Gera o par de chaves VAPID usado nas notificações push.
 * Uso: npm run vapid   → copie as linhas para a Vercel (Settings → Environment Variables)
 * e para o .env.local. Gere uma única vez: trocar as chaves desativa as inscrições existentes.
 */
import { generateVAPIDKeys } from "web-push";

const { publicKey, privateKey } = generateVAPIDKeys();
console.log("# Notificações push (VAPID) — guarde a chave privada em segredo");
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("# Opcional: contato do responsável (URL https do app ou mailto:)");
console.log("# VAPID_SUBJECT=https://seu-app.vercel.app");
