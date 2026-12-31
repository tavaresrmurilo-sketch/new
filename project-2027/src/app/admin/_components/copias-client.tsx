"use client";

import { Check, ChevronDown, CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import type { CopyStep, CopyStepId } from "@/lib/admin/copy-steps";
import { copyFileKind } from "@/lib/backup/file-kind";
import { APP_NAME, FILE_PREFIX, FORMER_FILE_PREFIX } from "@/lib/brand";
import { isOutdated, OUTDATED_SENTENCE } from "@/lib/client/notices";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/copy-text";
import { checkDatabaseCopyAction, checkKeyCopyAction, createKeyCopyAction, databaseCopyArrivedAction, type CopyResult } from "../copias-actions";
import { useIdentityPrompt, type IdentityMethods } from "./identity-prompt";

const OFFLINE = "Não foi possível falar com o servidor. Confira a conexão e tente de novo: o que você fez aqui continua na tela.";
const UNREADABLE = "Não foi possível ler o arquivo. Se ele está no iCloud Drive, abra o app Arquivos, espere o arquivo baixar e escolha de novo.";

const when = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
const noSubscribe = () => () => {};

/** Faz o pedido e, se faltar confirmar a identidade, pede ali mesmo e repete. Nunca lança erro. */
type Guarded = <T>(call: () => Promise<CopyResult<T>>) => Promise<CopyResult<T>>;
type StepProps = { guarded: Guarded; goTo: (step: CopyStepId) => void };

/* ---------------------------------- Peças --------------------------------- */

/** Resultado que fica na tela até a próxima tentativa. */
function Result({ ok, title, children }: { ok: boolean; title: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <div ref={ref} role={ok ? "status" : "alert"} className={cn("flex scroll-mb-28 scroll-mt-32 items-start gap-3 rounded-2xl border p-4 text-sm leading-relaxed", ok ? "border-leaf-line bg-ok-soft" : "border-danger-line bg-danger-soft")}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", ok ? "text-ok" : "text-danger")} aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold text-fg">{title}</p>
        {children && <div className="text-muted">{children}</div>}
      </div>
    </div>
  );
}

function Busy({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2.5 text-sm font-medium text-muted" role="status">
      <Spinner /> {children}
    </p>
  );
}

/** Campo de senha ou token com o botão para ver o que foi colado. */
function SecretInput({ startVisible = false, what, ...props }: Omit<ComponentProps<typeof Input>, "type"> & { startVisible?: boolean; what: string }) {
  const [visible, setVisible] = useState(startVisible);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cn("pr-12", visible && "font-mono text-[15px]")} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="absolute right-1.5 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-xl text-dim hover:text-fg"
        aria-label={`${visible ? "Ocultar" : "Mostrar"} ${what}`}
      >
        {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

function CopyPassphrase({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState<"sim" | "nao" | null>(null);
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-surface-2 p-4">
      <p className="text-[13px] font-medium text-muted">{label}</p>
      <p className="select-all break-all font-mono text-[15px] text-fg" data-passphrase>
        {value}
      </p>
      <Button variant="secondary" size="sm" onClick={() => void copyText(value).then((ok) => setCopied(ok ? "sim" : "nao"))}>
        {copied === "sim" ? "Senha copiada" : "Copiar senha"}
      </Button>
      {copied === "nao" && <p className="text-[13px] text-muted">O aparelho não deixou copiar: toque na senha acima, segure e copie.</p>}
    </div>
  );
}

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function canShare(file: File): boolean {
  try {
    return navigator.canShare?.({ files: [file] }) ?? false;
  } catch {
    return false;
  }
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Arquivo pronto: guardar no app de arquivos do aparelho ou baixar. Diz o que aconteceu em cada caso. */
function SaveFile({ file, downloadLabel, onSaved }: { file: File; downloadLabel: string; onSaved: () => void }) {
  const share = useSyncExternalStore(noSubscribe, () => (canShare(file) ? (isIos() ? "arquivos" : "compartilhar") : "nao"), () => "nao");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function save() {
    download(file);
    setNote({ ok: true, text: isIos() ? "Se o Safari perguntar, toque em Baixar. O arquivo fica no app Arquivos, na pasta Downloads." : "O arquivo está na pasta de downloads deste aparelho." });
    onSaved();
  }
  async function send() {
    setNote(null);
    try {
      await navigator.share({ files: [file] });
      setNote({ ok: true, text: "Pronto. Confira se o arquivo aparece no lugar que você escolheu." });
      onSaved();
    } catch (error) {
      const closed = error instanceof Error && error.name === "AbortError";
      setNote({ ok: false, text: closed ? "A janela foi fechada antes de guardar. Toque de novo para escolher onde salvar." : `O aparelho não abriu as opções de salvar. Use “${downloadLabel}”.` });
    }
  }

  const downloadButton = (variant: ButtonVariant) => (
    <Button key="baixar" variant={variant} onClick={save}>
      {downloadLabel}
    </Button>
  );
  const shareButton = (label: string, variant: ButtonVariant) => (
    <Button key="guardar" variant={variant} onClick={() => void send()}>
      {label}
    </Button>
  );
  return (
    <div className="space-y-3">
      <p className="break-all rounded-xl bg-surface-2 px-3 py-2 font-mono text-[13px] text-fg">{file.name}</p>
      <div className="flex flex-wrap gap-2">
        {share === "arquivos" ? [shareButton("Salvar em Arquivos", "primary"), downloadButton("secondary")] : [downloadButton("primary"), share === "compartilhar" && shareButton("Enviar para…", "secondary")]}
      </div>
      {note && (
        <p className={cn("text-[13px] leading-relaxed", note.ok ? "text-muted" : "font-medium text-danger")} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
    </div>
  );
}

/** Escolhe um arquivo guardado e diz na hora qual é, antes de conferir. */
function PickFile({ id, label, hint, wanted, disabled, onPick }: { id: string; label: string; hint?: string; wanted: "chaves" | "banco"; disabled?: boolean; onPick: (file: File | null) => void }) {
  const [about, setAbout] = useState<{ ok: boolean; text: string } | null>(null);

  async function pick(file: File | undefined) {
    setAbout(null);
    onPick(null);
    if (!file) return;
    try {
      const found = await copyFileKind(file);
      if (found.kind === wanted) {
        setAbout({ ok: true, text: `Arquivo ${wanted === "chaves" ? "das chaves" : "do banco"} criado em ${when(found.createdAt)}.` });
        onPick(file);
      } else if (found.kind === "outro") {
        setAbout({ ok: false, text: `Este arquivo não é uma cópia do ${APP_NAME}. Procure o que começa com ${FILE_PREFIX}-${wanted} (ou ${FORMER_FILE_PREFIX}-${wanted}, nas cópias antigas).` });
      } else {
        setAbout({ ok: false, text: wanted === "chaves" ? "Este é o arquivo do banco. Escolha o das chaves, que termina em .html." : "Este é o arquivo das chaves. Escolha o do banco, que termina em .p27." });
      }
    } catch {
      setAbout({ ok: false, text: UNREADABLE });
    }
  }

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <input
        id={id}
        type="file"
        accept={wanted === "chaves" ? ".html,text/html" : ".p27,application/octet-stream"}
        disabled={disabled}
        className="block min-h-11 w-full text-sm text-muted file:mr-3 file:h-11 file:rounded-xl file:border-0 file:bg-surface-3 file:px-4 file:text-sm file:font-semibold file:text-fg"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {about && (
        <p className={cn("mt-2 text-[13px] font-medium leading-relaxed", about.ok ? "text-fg" : "text-danger")} role={about.ok ? "status" : "alert"}>
          {about.text}
        </p>
      )}
    </Field>
  );
}

/* --------------------------------- Etapas --------------------------------- */

/** 125 bits, sem letras que se confundem: cabe em qualquer gerenciador de senhas. */
function randomPassphrase(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(25)), (b) => alphabet[b % 32]);
  return Array.from({ length: 5 }, (_, i) => chars.slice(i * 5, i * 5 + 5).join("")).join("-");
}

function CreateKeys({ guarded, goTo }: StepProps) {
  const [generated, setGenerated] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);

  const problem = !passphrase.trim()
    ? "Cole a senha que você guardou para o arquivo."
    : passphrase.trim().length < 16
      ? "A senha precisa ter pelo menos 16 caracteres."
      : !token.trim()
        ? "Cole o token do servidor."
        : passphrase.trim() === token.trim()
          ? "A senha e o token estão iguais: um deles foi colado no campo errado."
          : null;

  async function create() {
    setError(problem);
    if (problem) return;
    setBusy(true);
    const data = new FormData();
    data.set("passphrase", passphrase);
    data.set("token", token);
    const result = await guarded(() => createKeyCopyAction(data));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setFile(new File([result.data.html], result.data.fileName, { type: "text/html" }));
    setSaved(false);
    setToken("");
  }

  if (file) {
    return (
      <div className="space-y-4">
        <Result ok title="Arquivo criado e testado">
          O servidor já abriu este arquivo com a sua senha. Agora guarde-o fora do app, por exemplo no iCloud Drive, longe da senha.
        </Result>
        <SaveFile file={file} downloadLabel="Baixar as chaves" onSaved={() => setSaved(true)} />
        <CopyPassphrase value={passphrase.trim()} label="Senha deste arquivo (fica aqui só até você sair desta tela)" />
        <div className="flex flex-wrap gap-2">
          <Button variant={saved ? "primary" : "secondary"} onClick={() => goTo("conferir-chaves")}>
            Já guardei: conferir agora
          </Button>
          <Button variant="ghost" onClick={() => setFile(null)}>
            Criar outro arquivo
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      noValidate
      className="max-w-md space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void create();
      }}
    >
      <p className="text-sm leading-relaxed text-muted">O arquivo guarda as chaves do servidor, trancadas com uma senha que só você conhece. Comece guardando a senha: sem ela, ninguém abre o arquivo, nem o app.</p>
      <div className="space-y-3">
        <p className="text-sm font-semibold text-fg">Primeiro, a senha do arquivo</p>
        {generated ? (
          <CopyPassphrase value={generated} label="Copie, abra o seu app de senhas, crie um item novo e cole. Depois volte para cá." />
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setGenerated(randomPassphrase())}>
            Gerar uma senha forte
          </Button>
        )}
        <Field
          label="Cole aqui a senha que você guardou"
          htmlFor="key-pass"
          hint={generated && passphrase.trim() === generated ? "É a senha gerada acima." : "Pode ser a gerada acima ou outra sua, com pelo menos 16 caracteres. Se a tela recarregar, é só colar de novo."}
        >
          <SecretInput id="key-pass" what="a senha do arquivo" startVisible maxLength={200} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </Field>
      </div>
      <Field label="Depois, o token do servidor" htmlFor="key-token" hint="O ADMIN_SETUP_TOKEN que você guardou. Todos os administradores recebem um aviso por e-mail.">
        <SecretInput id="key-token" what="o token" maxLength={300} value={token} onChange={(e) => setToken(e.target.value)} />
      </Field>
      {error && !busy && (
        <Result key={error} ok={false} title="O arquivo não foi criado">
          {error}
        </Result>
      )}
      {busy ? <Busy>Criando o arquivo e testando se ele abre…</Busy> : <Button type="submit">Criar o arquivo</Button>}
    </form>
  );
}

const CHECK_LABEL: Record<string, string> = {
  igual: "igual à do servidor",
  diferente: "diferente da do servidor",
  falta_na_copia: "falta nesta cópia",
  so_na_copia: "não está mais no servidor",
};

type KeyCheckData = Extract<Awaited<ReturnType<typeof checkKeyCopyAction>>, { ok: true }>["data"];

function CheckKeys({ guarded, goTo, databaseDone, allDone }: StepProps & { databaseDone: boolean; allDone: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ n: number; text: string } | null>(null);
  const [checked, setChecked] = useState<KeyCheckData | null>(null);
  const failed = (text: string) => setError((e) => ({ n: (e?.n ?? 0) + 1, text }));

  async function check() {
    setError(null);
    setChecked(null);
    if (!file) return failed("Escolha o arquivo das chaves que você guardou.");
    if (!passphrase.trim()) return failed("Cole a senha que você guardou para este arquivo.");
    setBusy(true);
    const data = new FormData();
    data.set("file", file);
    data.set("passphrase", passphrase);
    const result = await guarded(() => checkKeyCopyAction(data));
    setBusy(false);
    if (!result.ok) return failed(result.error);
    setChecked(result.data);
    if (result.data.complete) setPassphrase("");
  }

  return (
    <form
      noValidate
      className="max-w-md space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void check();
      }}
    >
      <p className="text-sm leading-relaxed text-muted">Escolha o arquivo no lugar em que você guardou e cole a senha a partir do seu app de senhas. O servidor abre o arquivo e compara cada chave, sem mostrar nenhum valor.</p>
      <PickFile id="key-file" label="Arquivo das chaves" hint="Termina em .html. No iPhone, procure em Arquivos." wanted="chaves" disabled={busy} onPick={setFile} />
      <Field label="Senha do arquivo" htmlFor="key-check-pass">
        <SecretInput id="key-check-pass" what="a senha do arquivo" maxLength={200} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
      </Field>
      {busy ? (
        <Busy>Abrindo o arquivo e comparando as chaves…</Busy>
      ) : (
        <Button type="submit" variant={checked?.complete ? "secondary" : "primary"}>
          Conferir
        </Button>
      )}
      {error && !busy && (
        <Result key={error.n} ok={false} title="Ainda não está conferido">
          {error.text}
        </Result>
      )}
      {checked && (
        <Result ok={checked.complete} title={checked.complete ? "Cópia completa e atual" : "Este arquivo não tem todas as chaves em uso"}>
          <p>
            {checked.complete
              ? `O arquivo criado em ${when(checked.createdAt)} abre com a sua senha e tem todas as chaves em uso. Guarde os dois em lugares separados.`
              : checked.madeHere
                ? "As chaves do servidor mudaram depois dele. Crie outro arquivo na etapa 1."
                : "Ele não foi criado neste painel: pode ser um arquivo da prévia. Escolha o que você criou aqui ou crie outro na etapa 1."}
          </p>
          <ul className="mt-2 space-y-1 text-[13px]" aria-label="Resultado da conferência">
            {checked.items.map((i) => (
              <li key={i.name}>
                <span className="break-all font-mono text-xs text-fg">{i.name}</span>: {CHECK_LABEL[i.state]}
              </li>
            ))}
          </ul>
        </Result>
      )}
      {checked?.complete && !databaseDone && <Button onClick={() => goTo("criar-banco")}>Próxima etapa: cópia do banco</Button>}
      {checked?.complete && allDone && <p className="text-sm font-semibold text-fg">Acabou: as quatro etapas estão concluídas.</p>}
      {checked && !checked.complete && <Button onClick={() => goTo("criar-chaves")}>Criar outro arquivo</Button>}
    </form>
  );
}

const hex = (digest: ArrayBuffer) => Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (file: Blob) => hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
const size = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`);

/** Pede o arquivo cifrado ao servidor, mostrando quanto já chegou. */
async function requestDatabaseCopy(onProgress: (bytes: number) => void): Promise<CopyResult<File>> {
  const res = await fetch("/api/admin/copia-do-banco", { method: "POST" });
  if (!res.ok || !res.body) {
    const body = (await res.json().catch(() => null)) as { error?: string; reason?: "identidade" } | null;
    return { ok: false, error: body?.error ?? "O servidor não conseguiu criar a cópia agora. Tente de novo em alguns minutos.", reason: body?.reason };
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `${FILE_PREFIX}-banco.p27`;
  const parts: BlobPart[] = [];
  let received = 0;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parts.push(value);
      received += value.byteLength;
      onProgress(received);
    }
  } catch {
    return { ok: false, error: "A conexão caiu no meio e o arquivo não chegou inteiro. Tente de novo." };
  }
  return { ok: true, data: new File(parts, name, { type: "application/octet-stream" }) };
}

function CreateDatabase({ guarded, goTo }: StepProps) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);

  async function create() {
    setError(null);
    setFile(null);
    setSaved(false);
    setProgress("O servidor está reunindo os registros…");
    const copy = await guarded(() => requestDatabaseCopy((bytes) => setProgress(`Recebendo o arquivo… ${size(bytes)}`)));
    if (copy.ok) {
      setProgress("Conferindo se o arquivo chegou inteiro…");
      const digest = await sha256(copy.data);
      const arrived = await guarded(() => databaseCopyArrivedAction(digest));
      if (arrived.ok) setFile(copy.data);
      else setError(arrived.error);
    } else setError(copy.error);
    setProgress(null);
  }

  return (
    <div className="max-w-md space-y-4">
      <p className="text-sm leading-relaxed text-muted">Reúne todas as contas e registros em um arquivo cifrado, que só abre com o arquivo das chaves. Tem dados pessoais de todo mundo: não envie a ninguém.</p>
      {file && (
        <>
          <Result ok title="Cópia criada, e chegou inteira">
            São {size(file.size)}. Agora guarde o arquivo fora do app, longe do arquivo das chaves.
          </Result>
          <SaveFile file={file} downloadLabel="Baixar o banco" onSaved={() => setSaved(true)} />
          <Button variant={saved ? "primary" : "secondary"} onClick={() => goTo("conferir-banco")}>
            Já guardei: conferir agora
          </Button>
        </>
      )}
      {error && (
        <Result ok={false} title="A cópia não foi criada">
          {error}
        </Result>
      )}
      {progress ? (
        <Busy>{progress}</Busy>
      ) : (
        <Button className="block" variant={file ? "ghost" : "primary"} onClick={() => void create()}>
          {file ? "Criar outra cópia" : "Criar cópia do banco"}
        </Button>
      )}
    </div>
  );
}

/** O resumo do arquivo é calculado no próprio aparelho (nada é enviado); o servidor diz se ele é íntegro. */
function CheckDatabase({ guarded, allDone }: StepProps & { allDone: boolean }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ n: number; ok: boolean; text: string } | null>(null);

  async function check(file: File | null) {
    if (!file) return setResult(null);
    setBusy(true);
    const answer = await sha256(file)
      .then((digest) => guarded(() => checkDatabaseCopyAction(digest)))
      .catch((): CopyResult<never> => ({ ok: false, error: UNREADABLE }));
    setResult((r) => ({ n: (r?.n ?? 0) + 1, ok: answer.ok, text: answer.ok ? `É a cópia de ${when(answer.data.createdAt)}, com ${answer.data.rows.toLocaleString("pt-BR")} registros.` : answer.error }));
    setBusy(false);
  }

  return (
    <div className="max-w-md space-y-4">
      <PickFile id="db-file" label="Arquivo do banco que você guardou" hint="Termina em .p27. Ele não sai do aparelho: só o resumo dele é comparado." wanted="banco" disabled={busy} onPick={(file) => void check(file)} />
      {busy && <Busy>Conferindo o arquivo…</Busy>}
      {result && !busy && (
        <Result key={result.n} ok={result.ok} title={result.ok ? "O arquivo guardado está inteiro" : "Ainda não está conferido"}>
          <p>{result.text}</p>
          {result.ok && allDone && <p className="mt-1 font-semibold text-fg">Acabou: as quatro etapas estão concluídas.</p>}
        </Result>
      )}
    </div>
  );
}

/* ------------------------------- Passo a passo ----------------------------- */

/** A confirmação feita há pouco ainda vale? Muda sozinha quando vence, sem recarregar a tela. */
function useStillConfirmed(until: number | null): boolean {
  const [expired, setExpired] = useState<number | null>(null);
  useEffect(() => {
    if (until === null) return;
    const timer = setTimeout(() => setExpired(until), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  return until !== null && expired !== until;
}

const isRedirect = (error: unknown) => typeof error === "object" && error !== null && "digest" in error;

export function CopiesFlow({
  steps,
  headline,
  nextDatabaseCopy,
  identity,
  canCreateKeys,
  canCreateDatabase,
}: {
  steps: CopyStep[];
  headline: string;
  /** Data em que a cópia do banco pede uma nova (com tudo em dia). */
  nextDatabaseCopy: string | null;
  identity: { methods: IdentityMethods; until: number | null; untilText: string | null };
  canCreateKeys: boolean;
  canCreateDatabase: boolean;
}) {
  const router = useRouter();
  const { ask, prompt } = useIdentityPrompt(identity.methods);
  const confirmed = useStillConfirmed(identity.until);
  const [open, setOpen] = useState<CopyStepId | null>(() => steps.find((s) => !s.done)?.id ?? null);
  const finished = steps.filter((s) => s.done).length;

  const guarded: Guarded = useCallback(
    async (call) => {
      try {
        let result = await call();
        if (!result.ok && result.reason === "identidade") {
          if (!(await ask())) return { ok: false, error: "A identidade não foi confirmada, então nada foi feito. O que você já preencheu continua aqui: tente de novo quando quiser." };
          result = await call();
        }
        // A situação das etapas (inclusive a última recusa) vem do servidor.
        router.refresh();
        return result;
      } catch (error) {
        return { ok: false, error: isRedirect(error) ? "A sua sessão terminou. Entre de novo para continuar." : isOutdated(error) ? OUTDATED_SENTENCE : OFFLINE };
      }
    },
    [ask, router],
  );
  const goTo = useCallback((step: CopyStepId) => {
    setOpen(step);
    requestAnimationFrame(() => document.getElementById(step)?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, []);

  const content: Record<CopyStepId, ReactNode> = {
    "criar-chaves": canCreateKeys ? <CreateKeys guarded={guarded} goTo={goTo} /> : <p className="text-sm text-muted">Para criar o arquivo, cadastre o ADMIN_SETUP_TOKEN na Vercel e publique de novo.</p>,
    "conferir-chaves": <CheckKeys guarded={guarded} goTo={goTo} databaseDone={steps.some((s) => s.id === "criar-banco" && s.done)} allDone={finished === steps.length} />,
    "criar-banco": canCreateDatabase ? <CreateDatabase guarded={guarded} goTo={goTo} /> : <p className="text-sm text-muted">Para criar a cópia do banco, cadastre a DATA_ENCRYPTION_KEY na Vercel e publique de novo.</p>,
    "conferir-banco": <CheckDatabase guarded={guarded} goTo={goTo} allDone={finished === steps.length} />,
  };

  return (
    <div className="space-y-4">
      {finished === steps.length ? (
        <div className="flex items-start gap-3 rounded-2xl border border-leaf-line bg-ok-soft p-4" role="status">
          <CircleCheck className="mt-0.5 size-6 shrink-0 text-ok" aria-hidden />
          <div>
            <p className="text-lg font-semibold tracking-tight text-fg">{headline}</p>
            <p className="mt-0.5 text-sm text-muted">
              Está tudo pronto: não há nada a repetir.{nextDatabaseCopy && ` A partir de ${nextDatabaseCopy}, vale fazer uma cópia nova do banco. A das chaves só muda se as chaves mudarem.`}
            </p>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-lg font-semibold tracking-tight text-fg" role="status">
            {headline}
          </p>
          <div className="mt-2.5 grid grid-cols-4 gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finished} aria-label="Etapas concluídas">
            {steps.map((s) => (
              <span key={s.id} className={cn("h-1.5 rounded-full", s.done ? "bg-ok" : "bg-surface-4")} />
            ))}
          </div>
        </div>
      )}

      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
        <p>{confirmed ? `Identidade confirmada até ${identity.untilText}.` : "Ao criar ou conferir, o app pede para confirmar que é você."}</p>
        {!confirmed && (
          <Button variant="soft" size="sm" onClick={() => void ask()}>
            Confirmar agora
          </Button>
        )}
      </div>

      <ol className="-mx-4 -mb-4 divide-y divide-line overflow-hidden rounded-b-[var(--radius-card)] border-t border-line">
        {steps.map((s, i) => {
          const expanded = open === s.id;
          return (
            <li key={s.id} id={s.id} className="scroll-mt-28" data-step={s.id} data-done={s.done ? "sim" : "nao"}>
              <h3>
                <button type="button" aria-expanded={expanded} aria-controls={`${s.id}-conteudo`} onClick={() => setOpen(expanded ? null : s.id)} className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-surface-2">
                  <span className={cn("num mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-sm font-bold", s.done ? "border-ok bg-ok text-bg" : "border-line-strong text-muted")}>
                    {s.done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-fg">
                      {s.title}
                      <span className="sr-only">{s.done ? " (concluída)" : " (falta fazer)"}</span>
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-relaxed text-muted">{s.detail}</span>
                    {s.problem && <span className="mt-1 block text-[13px] font-medium leading-relaxed text-danger">{s.problem}</span>}
                  </span>
                  <ChevronDown className={cn("mt-1.5 size-4 shrink-0 text-dim transition-transform", expanded && "rotate-180")} aria-hidden />
                </button>
              </h3>
              {/* Escondido, e não removido: arquivo pronto e texto digitado não se perdem ao abrir outra etapa. */}
              <div id={`${s.id}-conteudo`} hidden={!expanded} className="px-4 pb-6 pt-1">
                {content[s.id]}
              </div>
            </li>
          );
        })}
      </ol>
      {prompt}
    </div>
  );
}
