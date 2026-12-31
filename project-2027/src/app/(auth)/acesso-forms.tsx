"use client";

import { ChevronLeft, Mail, Plus, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { toast } from "sonner";
import { BirthDateField } from "@/components/features/birth-date-field";
import { EmailDoubt, GuardianEmailField, type Doubt } from "@/components/features/email-doubt";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { BACK_LINK } from "@/components/ui/back-link";
import { Checkbox, Field, Input } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { APP_NAME } from "@/lib/brand";
import { suggestEmail } from "@/lib/email-typo";
import { ADULT_AGE, ageOn, MIN_AGE } from "@/lib/profile-options";
import { completeSignupAction, requestCodeAction, verifyCodeAction, type CodeRequested } from "./acesso-actions";

const noSubscribe = () => () => {};
const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
const deviceToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const linkClass = "font-semibold text-accent-bright underline-offset-2 hover:underline";
const RESEND_SECONDS = 45;
/** A cada nova tentativa, tira da tela os avisos da anterior (ex.: "Código incorreto" depois de acertar). */
const clearNotices = () => {
  toast.dismiss();
};

/** Campo-isca: invisível para pessoas; robôs costumam preenchê-lo. */
function Honeypot() {
  return (
    <div aria-hidden className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden">
      <label htmlFor="website">Site</label>
      <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
    </div>
  );
}

/**
 * Entrar ou criar conta com um código de 6 dígitos enviado ao e-mail. Quem já tem conta entra
 * direto; quem é novo segue para um formulário curto (data de nascimento e aceites).
 */
export function EmailCodeForm({ intent, formToken, next, referralCode }: { intent: "entrar" | "cadastro"; formToken: string; next?: string; referralCode?: string }) {
  const [step, setStep] = useState<"email" | "codigo">("email");
  const [email, setEmail] = useState("");
  const [masked, setMasked] = useState("");
  const [onlyAccounts, setOnlyAccounts] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  /** Endereço que a pessoa já confirmou, para não perguntar de novo. */
  const confirmed = useRef("");

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const onSent = (result: FormResult) => {
    const data = result.ok ? (result.data as CodeRequested | undefined) : undefined;
    if (!data) return;
    setEmail(data.email);
    setMasked(data.masked);
    setOnlyAccounts(Boolean(data.onlyAccounts));
    setCooldown(RESEND_SECONDS);
    setStep("codigo");
    return data;
  };

  /** Segura o envio uma única vez quando o endereço parece ter um erro de digitação. */
  const holdIfOdd = (event: FormEvent) => {
    const typed = emailInput.current?.value.trim() ?? "";
    const suggestion = typed === confirmed.current ? null : suggestEmail(typed);
    if (!suggestion) return setDoubt(null);
    event.preventDefault();
    event.stopPropagation();
    setDoubt({ typed, suggestion });
  };
  const chooseEmail = (value: string) => {
    if (!emailInput.current) return;
    emailInput.current.value = value;
    confirmed.current = value;
    setDoubt(null);
    emailInput.current.form?.requestSubmit();
  };

  if (step === "email") {
    return (
      <div onSubmitCapture={holdIfOdd}>
        <ActionForm action={requestCodeAction} onSuccess={onSent} onSubmitStart={clearNotices} keepOpen className="space-y-4">
          <input type="hidden" name="formToken" value={formToken} />
          <Honeypot />
          <Field label="E-mail" htmlFor="email">
            <Input
              ref={emailInput}
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              autoFocus
              defaultValue={email}
              onChange={() => setDoubt(null)}
              placeholder="voce@email.com"
            />
          </Field>
          {doubt && <EmailDoubt {...doubt} onChoose={chooseEmail} />}
          <SubmitButton size="lg" className="w-full">
            <Mail className="size-4" aria-hidden /> {intent === "cadastro" ? "Criar conta com e-mail" : "Receber código de acesso"}
          </SubmitButton>
          <p className="flex items-start gap-2 text-[13px] leading-relaxed text-dim">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            Enviamos um código de 6 dígitos para o seu e-mail. Sem senha para lembrar.
          </p>
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        {intent === "cadastro" && <p className="eyebrow mb-1.5">Passo 2 de 3</p>}
        <h2 className="text-lg font-semibold text-fg">Digite o código</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted" role="status">
          {onlyAccounts ? (
            <>
              Se <strong className="text-fg">{masked}</strong> já tem conta, o código chega em instantes e vale por 10 minutos. Os cadastros por e-mail chegaram ao limite de hoje: para criar uma conta,
              volte amanhã.
            </>
          ) : (
            <>
              Enviamos um código para <strong className="text-fg">{masked}</strong>. Ele vale por 10 minutos. Confira também o spam.
            </>
          )}
        </p>
      </div>
      <ActionForm action={verifyCodeAction} onSubmitStart={clearNotices} keepOpen className="space-y-4" id="form-codigo">
        <input type="hidden" name="email" value={email} />
        {next && <input type="hidden" name="next" value={next} />}
        {referralCode && <input type="hidden" name="referralCode" value={referralCode} />}
        <label htmlFor="code" className="sr-only">
          Código de 6 dígitos
        </label>
        <input
          id="code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 -]*"
          maxLength={7}
          required
          autoFocus
          placeholder="000000"
          aria-describedby="code-hint"
          onChange={(e) => {
            // Ao completar os 6 dígitos (digitados ou colados), confere sozinho.
            const digits = e.currentTarget.value.replace(/\D/g, "");
            if (digits.length === 6) e.currentTarget.form?.requestSubmit();
          }}
          className="h-16 w-full rounded-xl border border-line-strong bg-surface text-center font-mono text-[28px] font-bold tracking-[0.45em] text-fg placeholder:text-dim/50 focus:border-accent focus:outline-2 focus:-outline-offset-1 focus:outline-accent-line"
        />
        <p id="code-hint" className="sr-only">
          O código tem 6 números. Ao completar, ele é conferido automaticamente.
        </p>
        <SubmitButton size="lg" className="w-full">
          {intent === "cadastro" ? "Continuar" : "Entrar"}
        </SubmitButton>
      </ActionForm>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <button type="button" onClick={() => setStep("email")} className={BACK_LINK}>
          <ChevronLeft className="size-5" aria-hidden /> Usar outro e-mail
        </button>
        <ActionForm
          action={requestCodeAction}
          onSuccess={(r) => {
            toast.success(onSent(r)?.onlyAccounts ? "Pedido recebido." : "Enviamos um novo código.");
          }}
          onSubmitStart={clearNotices}
          keepOpen
        >
          <input type="hidden" name="formToken" value={formToken} />
          <input type="hidden" name="email" value={email} />
          <SubmitButton variant="ghost" size="sm" disabled={cooldown > 0}>
            {cooldown > 0 ? `Reenviar em ${cooldown} s` : "Reenviar código"}
          </SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}

/**
 * Último passo de quem é novo (código ou Google): data de nascimento, peso e altura opcionais,
 * aceites e, de 13 a 17 anos, o responsável. Objetivos, dieta e treinos ficam para depois.
 */
export function CompleteSignupForm({
  via,
  email,
  needsCode,
  referralCode,
}: {
  via: "codigo" | "google";
  email: string;
  needsCode: boolean;
  referralCode?: string | null;
}) {
  const timezone = useSyncExternalStore(noSubscribe, deviceTimezone, () => "");
  const today = useSyncExternalStore(noSubscribe, deviceToday, () => "");
  const [birthDate, setBirthDate] = useState("");
  const [showBody, setShowBody] = useState(false);
  const [showReferral, setShowReferral] = useState(false);
  const age = today ? ageOn(birthDate, today) : null;
  const minor = age !== null && age >= MIN_AGE && age < ADULT_AGE;

  return (
    <ActionForm action={completeSignupAction} onSubmitStart={clearNotices} className="space-y-5">
      <input type="hidden" name="via" value={via} />
      <input type="hidden" name="timezone" value={timezone} />
      <p className="text-sm text-muted">
        Conta de <strong className="break-all text-fg">{email}</strong>
      </p>

      <BirthDateField hint="Para adaptar as recomendações à sua idade." minAge={MIN_AGE} tooYoung={`O ${APP_NAME} é para pessoas a partir de ${MIN_AGE} anos.`} onChange={setBirthDate} />

      {showBody ? (
        <div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Peso (kg) · opcional" htmlFor="weightKg">
              <Input id="weightKg" name="weightKg" inputMode="decimal" autoComplete="off" placeholder="Ex.: 70" maxLength={6} />
            </Field>
            <Field label="Altura (cm) · opcional" htmlFor="heightCm">
              <Input id="heightCm" name="heightCm" inputMode="numeric" autoComplete="off" placeholder="Ex.: 170" maxLength={3} />
            </Field>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-dim">
            {minor
              ? "Ficam só para você. Para menores de 18 anos, o app não usa peso em metas nem comparações."
              : "Ajudam a sugerir a meta de água. Você pode deixar em branco e mudar depois em Ajustes."}
          </p>
        </div>
      ) : (
        <button type="button" onClick={() => setShowBody(true)} className="-mt-3 mb-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-go hover:underline">
          <Plus className="size-4" aria-hidden /> Adicionar peso e altura (opcional)
        </button>
      )}

      {minor && (
        <div className="space-y-3 rounded-2xl border border-accent-line bg-accent-soft/40 px-4 py-4">
          <p className="text-sm font-semibold text-fg">Autorização do responsável</p>
          <p className="text-[13px] leading-relaxed text-muted">
            Como você tem menos de 18 anos, enviamos um pedido de autorização para o seu pai, mãe ou responsável. Depois ele pode criar um acesso ao painel da família.
          </p>
          <GuardianEmailField label="E-mail do responsável" />
          <Checkbox id="guardianConsent" name="guardianConsent" required label="Meu pai, mãe ou responsável legal está ciente e de acordo com o uso do app." />
        </div>
      )}

      {needsCode && (
        <Field label="Código de convite" htmlFor="code" hint="O cadastro está protegido por convite no momento.">
          <Input id="code" name="code" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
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
      </div>

      {referralCode ? (
        <>
          <input type="hidden" name="referralCode" value={referralCode} />
          <p className="text-xs text-dim">Você chegou por um convite. Obrigado!</p>
        </>
      ) : showReferral ? (
        <Field label="Código de convite de um amigo (opcional)" htmlFor="referralCode">
          <Input id="referralCode" name="referralCode" maxLength={12} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="uppercase" />
        </Field>
      ) : (
        <button type="button" onClick={() => setShowReferral(true)} className="-mt-3 mb-1 inline-flex min-h-11 items-center text-[13px] font-semibold text-muted hover:text-fg">
          Tenho um código de convite
        </button>
      )}

      <SubmitButton size="lg" className="w-full">
        Criar minha conta
      </SubmitButton>
      <p className="text-center text-xs leading-relaxed text-dim">Depois, o app mostra por onde começar: objetivos, treino, alimentação e lembretes.</p>
    </ActionForm>
  );
}
