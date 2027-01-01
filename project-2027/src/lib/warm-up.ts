import "server-only";
import { appUrl } from "@/lib/env";

/** Sessão que não existe: a tela é preparada e a resposta é "vá para Entrar", sem dado de ninguém. */
const NOBODY = "p27_session=visita-do-agendador";

/**
 * Deixa acordado o servidor das telas.
 *
 * Na hospedagem, as telas rodam numa função e as rotas internas (/api) em outra, e cada uma dorme alguns minutos
 * depois do último uso. A visita do agendador só chegava à segunda: quem abria o app esperava a primeira ligar e
 * carregar o código, mais de 1 segundo. Agora a própria visita pede a tela Hoje de dentro da hospedagem, pela mesma
 * região e pela mesma porta de entrada (middleware) de quem usa o app no Brasil.
 *
 * - "completa": a tela Hoje, com uma consulta ao banco (que a visita de 15 em 15 minutos já acordou).
 * - "leve": só a tela de entrar. Não acorda o banco, que tem cota gratuita de horas por mês.
 */
export async function wakeScreens(mode: "completa" | "leve" = "completa"): Promise<boolean> {
  const base = appUrl();
  if (!process.env.VERCEL || !base) return false;
  try {
    const res = await fetch(`${base}${mode === "leve" ? "/entrar" : "/hoje"}`, {
      headers: { "user-agent": "nexvita-agendador", ...(mode === "completa" ? { cookie: NOBODY } : {}) },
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
