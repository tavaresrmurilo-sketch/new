import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { peekEmailToken } from "@/lib/auth/email-tokens";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { firstName } from "@/lib/email/templates";
import { GuardianDecisionForm } from "../auth-forms";

export const metadata: Metadata = { title: "Autorização do responsável", robots: { index: false } };

export default async function GuardianPage({ searchParams }: PageProps<"/responsavel">) {
  const token = (await searchParams).token;
  const pending = typeof token === "string" ? await peekEmailToken(token, "responsavel") : null;
  const [teen] = pending ? await db.select({ name: users.name }).from(users).where(eq(users.id, pending.userId)).limit(1) : [];
  return (
    <div>
      <h1 className="num text-[38px] font-bold uppercase leading-none tracking-tight">Autorização do responsável</h1>
      {pending && teen ? (
        <>
          <p className="mt-3 text-base leading-relaxed text-muted">
            <strong className="text-fg">{firstName(teen.name)}</strong> criou uma conta no PROJECT 2027 e indicou este e-mail como o do pai, mãe ou responsável legal.
          </p>
          <div className="mt-6 space-y-3 rounded-2xl border border-line bg-surface px-4 py-4 text-sm leading-relaxed text-muted">
            <p className="font-semibold text-fg">O que o app faz</p>
            <p>Organiza rotina, treinos, alimentação, hidratação, sono e hábitos, com lembretes no celular. É gratuito.</p>
            <p className="font-semibold text-fg">Quais dados ficam guardados</p>
            <p>
              E-mail, data de nascimento e o que for registrado no app: treinos, refeições, sono, hidratação, hábitos, humor, dores, anotações e, se informados,
              alergias, limitações físicas, peso e altura. São dados de saúde, usados só para o app funcionar. Ao autorizar, você concorda com esse uso.
            </p>
            <p className="font-semibold text-fg">Proteções para menores de 18 anos</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Sem metas de emagrecimento, dietas restritivas ou contagem de calorias.</li>
              <li>Sono de referência de 8 a 10 horas e treinos com foco em técnica e progressão gradual.</li>
              <li>Nenhum dado é enviado ao assistente de inteligência artificial externo.</li>
              <li>Os dados podem ser exportados ou apagados a qualquer momento.</li>
            </ul>
            <p>
              Leia os{" "}
              <Link href="/termos" target="_blank" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link href="/privacidade" target="_blank" className="font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
                Política de Privacidade
              </Link>
              .
            </p>
          </div>
          <div className="mt-6">
            <GuardianDecisionForm token={token as string} />
          </div>
        </>
      ) : (
        <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-muted" role="status">
          Este link expirou ou já foi usado. Se precisar, peça para o adolescente reenviar o pedido pelo app (Ajustes › Perfil).
        </p>
      )}
    </div>
  );
}
