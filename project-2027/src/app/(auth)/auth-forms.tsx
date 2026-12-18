"use client";

import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { ADULT_AGE, ageOn, MIN_AGE } from "@/lib/profile-options";
import {
  completeGoogleSignup,
  confirmEmailAction,
  guardianDecisionAction,
  loginAction,
  registerAction,
  requestResetAction,
  resendPendingVerification,
  resetPasswordAction,
} from "./actions";

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function PasswordInput({ autoComplete, id, name = "password" }: { autoComplete: string; id: string; name?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input id={id} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete} required className="pr-12" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-dim hover:text-fg"
        aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={loginAction} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Senha" htmlFor="password">
        <PasswordInput id="password" autoComplete="current-password" />
      </Field>
      <p className="-mt-1 text-right text-sm">
        <Link href="/recuperar-senha" className={linkClass}>
          Esqueci minha senha
        </Link>
      </p>
      <SubmitButton size="lg" className="mt-2 w-full">
        Entrar
      </SubmitButton>
    </ActionForm>
  );
}

/** Botão do login com Google (só é exibido quando o Google está configurado no servidor). */
export function GoogleButton({ next, label = "Continuar com Google" }: { next?: string; label?: string }) {
  const href = next ? `/api/auth/google?next=${encodeURIComponent(next)}` : "/api/auth/google";
  return (
    <a
      href={href}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-line-strong bg-surface-2 text-[15px] font-semibold text-fg transition-colors hover:border-accent-line hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {label}
    </a>
  );
}

export function OrDivider() {
  return (
    <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider text-dim" aria-hidden>
      <span className="h-px flex-1 bg-line" /> ou <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export function ResetRequestForm() {
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-sm leading-relaxed text-fg" role="status">
          Se houver uma conta com este e-mail, você vai receber um link em alguns minutos. O link vale por 1 hora e só o mais recente funciona. Confira também a caixa de spam.
        </p>
        <button type="button" onClick={() => setSent(false)} className="w-full text-center text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
          Não chegou? Pedir outro link
        </button>
      </div>
    );
  }
  return (
    <ActionForm action={requestResetAction} className="space-y-4" onSuccess={() => setSent(true)}>
      <Field label="E-mail da conta" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Enviar link
      </SubmitButton>
    </ActionForm>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetPasswordAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="Nova senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números.">
        <PasswordInput id="password" autoComplete="new-password" />
      </Field>
      <Field label="Confirmar nova senha" htmlFor="confirm">
        <PasswordInput id="confirm" name="confirm" autoComplete="new-password" />
      </Field>
      <p className="text-xs text-dim">Ao salvar, todos os aparelhos conectados à conta são desconectados.</p>
      <SubmitButton size="lg" className="w-full">
        Salvar nova senha
      </SubmitButton>
    </ActionForm>
  );
}

export function ConfirmEmailForm({ token }: { token: string }) {
  return (
    <ActionForm action={confirmEmailAction}>
      <input type="hidden" name="token" value={token} />
      <SubmitButton size="lg" className="w-full">
        Confirmar meu e-mail
      </SubmitButton>
    </ActionForm>
  );
}

export function ResendPendingForm() {
  return (
    <ActionForm action={async () => resendPendingVerification()}>
      <SubmitButton variant="secondary" className="w-full">
        Reenviar o link
      </SubmitButton>
    </ActionForm>
  );
}

export function GuardianDecisionForm({ token }: { token: string }) {
  const [result, setResult] = useState<"autorizado" | "recusado" | null>(null);
  const [panelUrl, setPanelUrl] = useState<string | null>(null);
  const [refusing, setRefusing] = useState(false);
  if (result === "autorizado") {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl border border-accent-line bg-accent-soft px-4 py-3 text-sm text-fg" role="status">
          Autorização registrada. Obrigado!
        </p>
        {panelUrl && (
          <div className="rounded-2xl border border-line bg-surface px-4 py-4 text-sm leading-relaxed text-muted">
            <p className="font-semibold text-fg">Painel da família (opcional)</p>
            <p className="mt-1">
              Defina as permissões da conta, revogue acessos de profissionais, veja o tempo de uso por dia e, se precisar, peça a exclusão da conta. Conversas, diário, refeições, treinos e sono
              continuam privados do adolescente.
            </p>
            <a href={panelUrl} className="mt-3 inline-flex h-11 items-center rounded-2xl bg-accent px-4 text-sm font-semibold text-white hover:brightness-110">
              Criar meu acesso ao painel
            </a>
          </div>
        )}
      </div>
    );
  }
  if (result === "recusado") {
    return <p className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-fg" role="status">A conta e todos os dados foram excluídos.</p>;
  }
  return (
    <ActionForm
      action={guardianDecisionAction}
      className="space-y-3"
      onSuccess={(r) => {
        const data = (r as { data?: { decision?: "autorizado" | "recusado"; panelUrl?: string } }).data;
        if (data?.panelUrl) setPanelUrl(data.panelUrl);
        if (data?.decision) setResult(data.decision);
      }}
    >
      <input type="hidden" name="token" value={token} />
      {!refusing ? (
        <>
          <SubmitButton size="lg" className="w-full" name="decision" value="autorizo">
            Autorizo o uso
          </SubmitButton>
          <button type="button" onClick={() => setRefusing(true)} className="h-12 w-full rounded-2xl text-sm font-semibold text-muted hover:text-fg">
            Não autorizo
          </button>
        </>
      ) : (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm leading-relaxed text-fg">Sem a sua autorização, a conta e todos os dados dela serão excluídos agora. Confirma?</p>
          <SubmitButton variant="danger" className="w-full" name="decision" value="nao_autorizo">
            Sim, excluir a conta
          </SubmitButton>
          <button type="button" onClick={() => setRefusing(false)} className="h-11 w-full rounded-2xl text-sm font-semibold text-muted hover:text-fg">
            Voltar
          </button>
        </div>
      )}
    </ActionForm>
  );
}

const linkClass = "font-semibold text-accent-bright underline-offset-2 hover:underline";

/** Campos de idade + aceites (cadastro com senha e pelo Google). */
function AgeAndConsents({ emailMode }: { emailMode: boolean }) {
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState("");
  const age = today ? ageOn(birthDate, today) : null;
  const minor = age !== null && age >= MIN_AGE && age < ADULT_AGE;
  const tooYoung = age !== null && age < MIN_AGE;
  return (
    <>
      <Field
        label="Data de nascimento"
        htmlFor="birthDate"
        hint={tooYoung ? `O PROJECT 2027 é para pessoas a partir de ${MIN_AGE} anos.` : "Usada para adaptar as recomendações à sua idade."}
      >
        <Input
          id="birthDate"
          name="birthDate"
          type="date"
          required
          min="1900-01-01"
          max={today || undefined}
          autoComplete="bday"
          value={birthDate}
          onChange={(e) => setBirthDate(e.target.value)}
        />
      </Field>
      {minor && emailMode && (
        <Field label="E-mail do seu pai, mãe ou responsável" htmlFor="guardianEmail" hint="Enviamos um link para a pessoa responsável confirmar a autorização.">
          <Input id="guardianEmail" name="guardianEmail" type="email" inputMode="email" autoComplete="off" required />
        </Field>
      )}
      <div className="space-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
        <Checkbox
          id="acceptTerms"
          name="acceptTerms"
          required
          label={
            <>
              Li e aceito os{" "}
              <Link href="/termos" target="_blank" className={linkClass}>
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link href="/privacidade" target="_blank" className={linkClass}>
                Política de Privacidade
              </Link>
              .
            </>
          }
        />
        <Checkbox
          id="healthConsent"
          name="healthConsent"
          required
          label="Autorizo o uso dos meus dados de saúde (alimentação, treinos, sono, hidratação e bem-estar) só para personalizar o app. Posso exportar ou apagar tudo quando quiser."
        />
        {minor && (
          <Checkbox
            id="guardianConsent"
            name="guardianConsent"
            required
            label="Tenho menos de 18 anos e meu pai, mãe ou responsável legal está ciente e de acordo com o uso do app."
          />
        )}
      </div>
    </>
  );
}

export function GoogleSignupForm({ name, email, needsCode, emailMode }: { name: string; email: string; needsCode: boolean; emailMode: boolean }) {
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  return (
    <ActionForm action={completeGoogleSignup} className="space-y-4">
      <input type="hidden" name="timezone" value={timezone} />
      <Field label="E-mail (confirmado pelo Google)" htmlFor="google-email">
        <Input id="google-email" value={email} readOnly disabled />
      </Field>
      <Field label="Seu nome" htmlFor="name">
        <Input id="name" name="name" defaultValue={name} autoComplete="given-name" required minLength={2} maxLength={60} />
      </Field>
      {needsCode && (
        <Field label="Código de convite" htmlFor="code" hint="O cadastro está protegido por convite no momento.">
          <Input id="code" name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
      )}
      <AgeAndConsents emailMode={emailMode} />
      <SubmitButton size="lg" className="mt-2 w-full">
        Criar conta
      </SubmitButton>
    </ActionForm>
  );
}

export function RegisterForm({
  needsCode,
  formToken,
  emailMode = false,
  referralCode,
}: {
  needsCode: boolean;
  formToken: string;
  emailMode?: boolean;
  /** Código de quem convidou (link de convite aberto neste navegador), já preenchido. */
  referralCode?: string;
}) {
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");

  return (
    <ActionForm action={registerAction} className="space-y-4">
      <input type="hidden" name="formToken" value={formToken} />
      <input type="hidden" name="timezone" value={timezone} />
      {/* Campo-isca: invisível para pessoas; robôs costumam preenchê-lo. */}
      <div aria-hidden className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
        <label htmlFor="website">Site</label>
        <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      <Field label="Seu nome" htmlFor="name">
        <Input id="name" name="name" autoComplete="given-name" required minLength={2} maxLength={60} />
      </Field>
      <Field label="E-mail" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
      </Field>
      <Field label="Senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números.">
        <PasswordInput id="password" autoComplete="new-password" />
      </Field>
      {needsCode && (
        <Field label="Código de convite" htmlFor="code" hint="O cadastro está protegido por convite no momento.">
          <Input id="code" name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </Field>
      )}
      <AgeAndConsents emailMode={emailMode} />
      <Field label="Código de indicação (opcional)" htmlFor="referralCode" hint={referralCode ? "Você chegou por um convite. Obrigado!" : "Se alguém te convidou, digite o código de 8 letras e números."}>
        <Input
          id="referralCode"
          name="referralCode"
          defaultValue={referralCode}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className="uppercase"
        />
      </Field>
      <SubmitButton size="lg" className="mt-2 w-full">
        Criar conta grátis
      </SubmitButton>
    </ActionForm>
  );
}
