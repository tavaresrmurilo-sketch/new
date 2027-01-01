import "server-only";
import { appUrl } from "@/lib/env";

/**
 * Deixa acordado o servidor das telas, para quem abre o app depois de um tempo parado não esperar ele ligar.
 *
 * Na hospedagem, as telas rodam numa função e as rotas internas (/api) em outra, e cada uma dorme alguns minutos
 * depois do último uso. A visita pede a tela de entrar de dentro da hospedagem, pela mesma região e pela mesma porta
 * de entrada (middleware) de quem usa o app no Brasil, e sem sessão: não consulta nem acorda o banco.
 *
 * Só a visita opcional de 5 em 5 minutos (/api/cron/telas) chama esta função. A dos lembretes, de 15 em 15, sempre
 * encontraria as telas dormindo: ligar mais um servidor a cada visita dobraria o gasto de processador dela, que tem
 * limite por mês no plano gratuito (ver README, "Servidor sempre acordado").
 */
export async function wakeScreens(): Promise<boolean> {
  const base = appUrl();
  if (!process.env.VERCEL || !base) return false;
  try {
    const res = await fetch(`${base}/entrar`, {
      headers: { "user-agent": "nexvita-agendador" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel();
    return res.status < 400;
  } catch {
    return false; // aquecer é só um adiantamento: sem ele, a tela abre do mesmo jeito, mais devagar
  }
}
