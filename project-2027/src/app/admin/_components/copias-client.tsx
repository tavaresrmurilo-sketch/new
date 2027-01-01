"use client";

import { Check, ChevronDown, Circle, CircleAlert, CircleCheck, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { Button, buttonClasses, type ButtonVariant } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import type { CopyFileId, CopyLine, CopyStep, CopyStepId } from "@/lib/admin/copy-steps";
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
type Lines = CopyStep["lines"];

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
function ReadyFile({ file, title, children, what, saved, onSaved }: { file: File; title: string; children: ReactNode; what: string; saved: boolean; onSaved: () => void }) {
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
      setNote({ ok: false, text: closed ? "A janela foi fechada antes de guardar. Toque de novo para escolher onde salvar." : `O aparelho não abriu as opções de salvar. Use “Baixar ${what}”.` });
    }
  }

  const downloadButton = (variant: ButtonVariant) => (
    <Button key="baixar" variant={variant} size="sm" onClick={save}>
      Baixar {what}
    </Button>
  );
  const shareButton = (label: string, variant: ButtonVariant) => (
    <Button key="guardar" variant={variant} size="sm" onClick={() => void send()}>
      {label}
    </Button>
  );
  const first: ButtonVariant = saved ? "secondary" : "primary";
  return (
    <li className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden />
        <div className="min-w-0 space-y-1 text-sm leading-relaxed text-muted">
          <p className="font-semibold text-fg">{title}</p>
          <p>{children}</p>
          <p className="break-all font-mono text-xs text-fg">{file.name}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {share === "arquivos" ? [shareButton(`Guardar ${what} em Arquivos`, first), downloadButton("secondary")] : [downloadButton(first), share === "compartilhar" && shareButton(`Enviar ${what} para…`, "secondary")]}
      </div>
      {note && (
        <p className={cn("text-[13px] leading-relaxed", note.ok ? "text-muted" : "font-medium text-danger")} role={note.ok ? "status" : "alert"}>
          {note.text}
        </p>
      )}
    </li>
  );
}

/* ----------------------- Etapa 1: criar e guardar os dois ----------------------- */

/** 125 bits, sem letras que se confundem: cabe em qualquer gerenciador de senhas. */
function randomPassphrase(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(25)), (b) => alphabet[b % 32]);
  return Array.from({ length: 5 }, (_, i) => chars.slice(i * 5, i * 5 + 5).join("")).join("-");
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

type Problem = { n: number; title: string; text: string };
const nextProblem = (title: string, text: string) => (last: Problem | null): Problem => ({ n: (last?.n ?? 0) + 1, title, text });

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** O que criar agora: o que falta já vem marcado. */
function WhatToCreate({ lines, want, can, onChange }: { lines: Lines; want: Record<CopyFileId, boolean>; can: Record<CopyFileId, boolean>; onChange: (file: CopyFileId, on: boolean) => void }) {
  const [keys, database] = lines;
  const hint: Record<CopyFileId, string> = {
    chaves: !can.chaves
      ? "Para criar, cadastre o ADMIN_SETUP_TOKEN na Vercel e publique de novo."
      : keys.done
        ? `O que foi ${keys.detail.replace(/\.$/, "")} continua valendo. Marque só se você não encontra o arquivo ou a senha dele.`
        : `Guarda as chaves do servidor, trancadas com uma senha sua. ${sentence(keys.detail)}`,
    banco: !can.banco
      ? "Para criar, cadastre a DATA_ENCRYPTION_KEY na Vercel e publique de novo."
      : `Guarda todas as contas e registros, e só abre com o arquivo das chaves. ${sentence(database.detail)}`,
  };
  return (
    <fieldset className="space-y-2">
      <legend className="num mb-1.5 text-base font-bold text-fg">O que criar agora</legend>
      {lines.map(({ file, label }) => (
        <label key={file} className={cn("flex items-start gap-3 rounded-2xl border p-3.5", want[file] ? "border-accent-line bg-accent-soft" : "border-line", !can[file] && "opacity-70")}>
          <input type="checkbox" className="tick mt-0.5" checked={want[file]} disabled={!can[file]} onChange={(e) => onChange(file, e.target.checked)} />
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-fg">{label}</span>
            <span className="block text-[13px] leading-relaxed text-muted">{hint[file]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** A senha nasce aqui, vai para o app de senhas e é pedida de novo na conferência: é lá que se prova que ela foi guardada. */
function FilePassphrase({ value, kept, onChange, onKept }: { value: string; kept: boolean; onChange: (value: string) => void; onKept: (kept: boolean) => void }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  function generate() {
    const fresh = randomPassphrase();
    onChange(fresh);
    void copyText(fresh).then(setCopied);
  }
  return (
    <div className="space-y-3">
      <Field
        label="Senha do arquivo das chaves"
        htmlFor="key-pass"
        hint="Pode ser a gerada aqui ou outra sua, com pelo menos 16 caracteres. Sem ela, ninguém abre o arquivo, nem o app. Se a tela recarregar, é só colar de novo."
      >
        <SecretInput
          id="key-pass"
          what="a senha do arquivo"
          startVisible
          maxLength={200}
          value={value}
          onChange={(e) => {
            setCopied(null);
            onChange(e.target.value);
          }}
        />
      </Field>
      <Button variant="secondary" size="sm" onClick={generate}>
        {value ? "Gerar outra e copiar" : "Gerar e copiar a senha"}
      </Button>
      {copied !== null && (
        <p className="text-[13px] leading-relaxed text-muted" role="status">
          {copied ? "Senha copiada. Abra o seu app de senhas, crie um item novo, cole e volte para cá." : "O aparelho não deixou copiar: toque na senha acima, segure e copie. Depois guarde no seu app de senhas."}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm leading-relaxed text-fg">
        <input type="checkbox" className="tick mt-0.5" checked={kept} onChange={(e) => onKept(e.target.checked)} />
        Já guardei esta senha no meu app de senhas, longe dos arquivos.
      </label>
    </div>
  );
}

function CreateCopies({ guarded, lines, can, onDone }: { guarded: Guarded; lines: Lines; can: Record<CopyFileId, boolean>; onDone: () => void }) {
  // O que falta já vem marcado. Com tudo pronto, o mais comum é a cópia semanal do banco.
  const [want, setWant] = useState<Record<CopyFileId, boolean>>(() => ({ chaves: can.chaves && !lines[0].done, banco: can.banco && (!lines[1].done || lines[0].done) }));
  const [passphrase, setPassphrase] = useState("");
  const [kept, setKept] = useState(false);
  const [token, setToken] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [ready, setReady] = useState<Partial<Record<CopyFileId, File>>>({});
  const [saved, setSaved] = useState<Partial<Record<CopyFileId, boolean>>>({});
  const keep = (file: CopyFileId, made: File) => {
    setReady((r) => ({ ...r, [file]: made }));
    setSaved((s) => ({ ...s, [file]: false }));
  };

  function missing(): string | null {
    if (!want.chaves && !want.banco) return "Marque o que você quer criar.";
    if (!want.chaves) return null;
    if (!passphrase.trim()) return "Gere a senha do arquivo ou cole a que você guardou.";
    if (passphrase.trim().length < 16) return "A senha precisa ter pelo menos 16 caracteres.";
    if (!token.trim()) return "Cole o token do servidor.";
    if (passphrase.trim() === token.trim()) return "A senha e o token estão iguais: um deles foi colado no campo errado.";
    return kept ? null : "Guarde a senha no seu app de senhas e marque a confirmação: sem ela, o arquivo não abre.";
  }

  async function createDatabase() {
    setProblem(null);
    setProgress("Reunindo os registros do banco…");
    const copy = await guarded(() => requestDatabaseCopy((bytes) => setProgress(`Recebendo a cópia do banco… ${size(bytes)}`)));
    if (!copy.ok) setProblem(nextProblem("A cópia do banco não foi criada", copy.error));
    else {
      setProgress("Conferindo se a cópia chegou inteira…");
      const digest = await sha256(copy.data);
      const arrived = await guarded(() => databaseCopyArrivedAction(digest));
      if (arrived.ok) keep("banco", copy.data);
      else setProblem(nextProblem("A cópia do banco não foi criada", arrived.error));
    }
    setProgress(null);
  }

  async function create() {
    const gap = missing();
    if (gap) return setProblem(nextProblem("Nada foi criado ainda", gap));
    setProblem(null);
    if (want.chaves) {
      setProgress("Criando o arquivo das chaves e testando se ele abre…");
      const data = new FormData();
      data.set("passphrase", passphrase);
      data.set("token", token);
      const made = await guarded(() => createKeyCopyAction(data));
      if (!made.ok) {
        setProgress(null);
        return setProblem(nextProblem("Nada foi criado ainda", made.error));
      }
      keep("chaves", new File([made.data.html], made.data.fileName, { type: "text/html" }));
      setToken("");
    }
    if (want.banco) await createDatabase();
    else setProgress(null);
  }

  const problemBox = problem && !progress && (
    <Result key={problem.n} ok={false} title={problem.title}>
      {problem.text}
    </Result>
  );

  if (ready.chaves || ready.banco) {
    const files = [ready.chaves && "chaves", ready.banco && "banco"].filter(Boolean) as CopyFileId[];
    const allSaved = files.every((f) => saved[f]);
    return (
      <div className="max-w-md space-y-4">
        <div>
          <p className="text-[15px] font-semibold text-fg" role="status">
            {files.length === 2 ? "Os dois arquivos estão prontos. Agora guarde cada um." : "O arquivo está pronto. Agora guarde-o."}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {files.length === 2
              ? "Eles ficam só nesta tela até você guardar. Prefira lugares diferentes, como o iCloud Drive para as chaves e o computador para o banco."
              : ready.banco
                ? "Ele fica só nesta tela até você guardar. Prefira um lugar diferente do arquivo das chaves."
                : "Ele fica só nesta tela até você guardar. Escolha um lugar fora do app, longe da senha."}{" "}
            {ready.banco && "A cópia do banco tem dados pessoais de todo mundo: não envie a ninguém."}
          </p>
        </div>
        <ul className="space-y-3" aria-label="Arquivos prontos">
          {ready.chaves && (
            <ReadyFile key={ready.chaves.name} file={ready.chaves} title="Arquivo das chaves" what="as chaves" saved={Boolean(saved.chaves)} onSaved={() => setSaved((s) => ({ ...s, chaves: true }))}>
              O servidor já abriu este arquivo com a sua senha.
            </ReadyFile>
          )}
          {ready.banco && (
            <ReadyFile key={ready.banco.name} file={ready.banco} title="Cópia do banco" what="o banco" saved={Boolean(saved.banco)} onSaved={() => setSaved((s) => ({ ...s, banco: true }))}>
              Chegou inteira, com {size(ready.banco.size)}.
            </ReadyFile>
          )}
        </ul>
        {progress && <Busy>{progress}</Busy>}
        {problemBox}
        {!progress && want.banco && !ready.banco && <Button onClick={() => void createDatabase()}>Tentar de novo a cópia do banco</Button>}
        {ready.chaves && <CopyPassphrase value={passphrase.trim()} label="Senha do arquivo das chaves (fica aqui só até você sair desta tela)" />}
        {!progress && (
          <div className="flex flex-wrap gap-2">
            <Button variant={allSaved ? "primary" : "secondary"} onClick={onDone}>
              Já guardei: conferir agora
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setReady({});
                setProblem(null);
              }}
            >
              Criar de novo
            </Button>
          </div>
        )}
      </div>
    );
  }
  return (
    <form
      noValidate
      className="max-w-md space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!progress) void create();
      }}
    >
      <WhatToCreate lines={lines} want={want} can={can} onChange={(file, on) => setWant((w) => ({ ...w, [file]: on }))} />
      {want.chaves && (
        <>
          <FilePassphrase
            value={passphrase}
            kept={kept}
            onKept={setKept}
            onChange={(value) => {
              setPassphrase(value);
              setKept(false);
            }}
          />
          <Field label="Token do servidor" htmlFor="key-token" hint="O ADMIN_SETUP_TOKEN que você guardou. Todos os administradores recebem um aviso por e-mail.">
            <SecretInput id="key-token" what="o token" maxLength={300} value={token} onChange={(e) => setToken(e.target.value)} />
          </Field>
        </>
      )}
      {problemBox}
      {progress ? <Busy>{progress}</Busy> : <Button type="submit">{want.chaves && want.banco ? "Criar os dois arquivos" : want.chaves ? "Criar o arquivo das chaves" : "Criar a cópia do banco"}</Button>}
    </form>
  );
}

/* ----------------------- Etapa 2: conferir os dois juntos ----------------------- */

const CHECK_LABEL: Record<string, string> = {
  igual: "igual à do servidor",
  diferente: "diferente da do servidor",
  falta_na_copia: "falta nesta cópia",
  so_na_copia: "não está mais no servidor",
};

type Picked = { file: File; createdAt: string };
type Outcome = { ok: boolean; title: string; text: string; keys?: Array<{ name: string; state: string }> };

/** Um campo só para os dois arquivos: o app reconhece qual é qual, juntos ou um de cada vez. */
function CheckCopies({ guarded, lines, goBack }: { guarded: Guarded; lines: Lines; goBack: () => void }) {
  const [picked, setPicked] = useState<Partial<Record<CopyFileId, Picked>>>({});
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [outcome, setOutcome] = useState<Partial<Record<CopyFileId, Outcome>>>({});
  const settled = (file: CopyFileId, result: Outcome) => setOutcome((o) => ({ ...o, [file]: result }));
  const allDone = lines.every((l) => l.done);

  async function pick(list: File[]) {
    setProblem(null);
    const found: typeof picked = {};
    const strange: string[] = [];
    for (const file of list) {
      try {
        const kind = await copyFileKind(file);
        if (kind.kind === "outro") strange.push(`“${file.name}” não é uma cópia do ${APP_NAME}.`);
        else found[kind.kind] = { file, createdAt: kind.createdAt };
      } catch {
        strange.push(UNREADABLE);
      }
    }
    setPicked((p) => ({ ...p, ...found }));
    setOutcome((o) => ({ ...(found.chaves ? {} : { chaves: o.chaves }), ...(found.banco ? {} : { banco: o.banco }) }));
    if (strange.length > 0) setProblem(nextProblem("Arquivo não reconhecido", `${[...new Set(strange)].join(" ")} Os nomes começam com ${FILE_PREFIX}-chaves e ${FILE_PREFIX}-banco (ou ${FORMER_FILE_PREFIX}, nas cópias antigas).`));
  }

  async function check() {
    setProblem(null);
    if (!picked.chaves && !picked.banco) return setProblem(nextProblem("Nada foi conferido ainda", "Escolha os arquivos que você guardou."));
    if (picked.chaves && !passphrase.trim()) return setProblem(nextProblem("Nada foi conferido ainda", "Cole a senha que você guardou para o arquivo das chaves."));
    setOutcome({});
    if (picked.chaves) {
      setBusy("Abrindo o arquivo das chaves e comparando com o servidor…");
      const data = new FormData();
      data.set("file", picked.chaves.file);
      data.set("passphrase", passphrase);
      const result = await guarded(() => checkKeyCopyAction(data));
      if (!result.ok) settled("chaves", { ok: false, title: "Arquivo das chaves: ainda não está conferido", text: result.error });
      else {
        const { complete, madeHere, createdAt, items } = result.data;
        settled("chaves", {
          ok: complete,
          title: complete ? "Arquivo das chaves: completo e atual" : "Arquivo das chaves: não tem todas as chaves em uso",
          text: complete
            ? `Criado em ${when(createdAt)}, abre com a sua senha e tem todas as chaves em uso.`
            : madeHere
              ? "As chaves do servidor mudaram depois dele. Crie outro na etapa 1."
              : "Ele não foi criado neste painel: pode ser um arquivo da prévia. Escolha o que você criou aqui ou crie outro na etapa 1.",
          keys: items,
        });
        if (complete) setPassphrase("");
      }
    }
    if (picked.banco) {
      setBusy("Conferindo a cópia do banco…");
      // O resumo é calculado no próprio aparelho (o arquivo não é enviado); o servidor diz se ele é íntegro.
      const result = await sha256(picked.banco.file)
        .then((digest) => guarded(() => checkDatabaseCopyAction(digest)))
        .catch((): CopyResult<never> => ({ ok: false, error: UNREADABLE }));
      if (result.ok) settled("banco", { ok: true, title: "Cópia do banco: inteira", text: `É a cópia de ${when(result.data.createdAt)}, com ${result.data.rows.toLocaleString("pt-BR")} registros.` });
      else settled("banco", { ok: false, title: "Cópia do banco: ainda não está conferida", text: result.error });
    }
    setBusy(null);
  }

  const shown = (["chaves", "banco"] as const).flatMap((file) => (outcome[file] ? [{ file, ...outcome[file] }] : []));
  const left = lines.filter((l) => !l.done && !picked[l.file]);
  const failed = shown.some((o) => !o.ok);
  return (
    <form
      noValidate
      className="max-w-md space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void check();
      }}
    >
      <p className="text-sm leading-relaxed text-muted">Escolha os arquivos no lugar em que você guardou, os dois juntos ou um de cada vez. O app reconhece qual é qual.</p>
      <div>
        <input
          id="copy-files"
          type="file"
          multiple
          accept=".html,text/html,.p27,application/octet-stream"
          disabled={Boolean(busy)}
          className="peer sr-only"
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            // Escolher o mesmo arquivo de novo também conta como escolha.
            e.target.value = "";
            if (list.length > 0) void pick(list);
          }}
        />
        <label htmlFor="copy-files" className={cn(buttonClasses("secondary"), "cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent", busy && "pointer-events-none opacity-60")}>
          {picked.chaves || picked.banco ? "Trocar ou completar os arquivos" : "Escolher os arquivos"}
        </label>
        <ul className="mt-3 space-y-1.5 text-[13px] leading-relaxed" aria-label="Arquivos escolhidos">
          {lines.map(({ file, label, done }) => {
            const chosen = picked[file];
            return (
              <li key={file} className="flex items-start gap-2 text-muted">
                {chosen ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-dim" aria-hidden />}
                <span>
                  <span className="font-semibold text-fg">{label}</span>: {chosen ? `escolhido, de ${when(chosen.createdAt)}.` : done ? "já está conferido." : "falta escolher."}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      {(picked.chaves || !lines[0].done) && (
        <Field label="Senha do arquivo das chaves" htmlFor="key-check-pass" hint="Traga do seu app de senhas: é a prova de que ela foi guardada.">
          <SecretInput id="key-check-pass" what="a senha do arquivo" maxLength={200} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        </Field>
      )}
      {problem && !busy && (
        <Result key={problem.n} ok={false} title={problem.title}>
          {problem.text}
        </Result>
      )}
      {busy ? (
        <Busy>{busy}</Busy>
      ) : (
        <Button type="submit" variant={shown.length > 0 && !failed ? "secondary" : "primary"}>
          Conferir
        </Button>
      )}
      {!busy &&
        shown.map((o) => (
          <Result key={o.file} ok={o.ok} title={o.title}>
            <p>{o.text}</p>
            {o.keys && (
              <ul className="mt-2 space-y-1 text-[13px]" aria-label="Resultado da conferência">
                {o.keys.map((k) => (
                  <li key={k.name}>
                    <span className="break-all font-mono text-xs text-fg">{k.name}</span>: {CHECK_LABEL[k.state]}
                  </li>
                ))}
              </ul>
            )}
          </Result>
        ))}
      {!busy && shown.length > 0 && allDone && <p className="text-sm font-semibold text-fg">Acabou: as duas cópias estão guardadas e conferidas.</p>}
      {!busy && shown.length > 0 && !failed && left.length > 0 && <p className="text-sm font-semibold text-fg">Falta escolher e conferir: {left.map((l) => l.label.toLowerCase()).join(" e ")}.</p>}
      {!busy && failed && (
        <Button variant="secondary" onClick={goBack}>
          Voltar à etapa 1 para criar outro
        </Button>
      )}
    </form>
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

/** A situação de cada arquivo, sempre à vista, mesmo com a etapa fechada. */
function StepLine({ line }: { line: CopyLine }) {
  const Icon = line.done ? CircleCheck : Circle;
  return (
    <span className="mt-1 flex items-start gap-2 text-[13px] leading-relaxed text-muted" data-file={line.file} data-done={line.done ? "sim" : "nao"}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", line.done ? "text-ok" : "text-dim")} aria-hidden />
      <span className="min-w-0">
        <span className="font-semibold text-fg">{line.label}</span>: {line.detail}
        {line.problem && <span className="mt-0.5 block font-medium text-danger">{line.problem}</span>}
      </span>
    </span>
  );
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
  steps: [save: CopyStep, check: CopyStep];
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

  const [save, check] = steps;
  const content: Record<CopyStepId, ReactNode> = {
    guardar: <CreateCopies guarded={guarded} lines={save.lines} can={{ chaves: canCreateKeys, banco: canCreateDatabase }} onDone={() => goTo("conferir")} />,
    conferir: <CheckCopies guarded={guarded} lines={check.lines} goBack={() => goTo("guardar")} />,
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
          <div className="mt-2.5 grid grid-cols-2 gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finished} aria-label="Etapas concluídas">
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
                    {s.lines.map((l) => (
                      <StepLine key={l.file} line={l} />
                    ))}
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
