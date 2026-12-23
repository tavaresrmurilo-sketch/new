"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ActionForm, SubmitButton, type FormResult } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { copyText } from "@/lib/copy-text";
import { checkDatabaseCopyAction, checkKeyCopyAction, createKeyCopyAction } from "../copias-actions";

const summaryClass = "inline-flex min-h-10 cursor-pointer list-none items-center font-semibold text-accent-bright underline underline-offset-2 marker:content-none";
const noSubscribe = () => () => {};

/** O aparelho sabe compartilhar arquivos? (No iPhone, é o caminho para "Salvar em Arquivos".) */
function useCanShareFiles(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return navigator.canShare?.({ files: [new File(["x"], "x.html", { type: "text/html" })] }) ?? false;
      } catch {
        return false;
      }
    },
    () => false,
  );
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

/** Arquivo pronto: baixar ou mandar para o app de arquivos do aparelho. */
function SaveFile({ file, label, children }: { file: File; label: string; children: React.ReactNode }) {
  const canShare = useCanShareFiles();
  return (
    <div className="space-y-3 rounded-2xl border border-accent-line bg-accent-soft p-4" role="status">
      <p className="text-sm font-semibold text-fg">{children}</p>
      <p className="break-all text-[13px] text-muted">{file.name}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClasses("primary", "md")} onClick={() => download(file)}>
          {label}
        </button>
        {canShare && (
          <button type="button" className={buttonClasses("secondary", "md")} onClick={() => void navigator.share({ files: [file] }).catch(() => undefined)}>
            Salvar em Arquivos
          </button>
        )}
      </div>
    </div>
  );
}

/** 125 bits, sem letras que se confundem: cabe em qualquer gerenciador de senhas. */
function randomPassphrase(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const chars = Array.from(crypto.getRandomValues(new Uint8Array(25)), (b) => alphabet[b % 32]);
  return Array.from({ length: 5 }, (_, i) => chars.slice(i * 5, i * 5 + 5).join("")).join("-");
}

export function CreateKeyCopyForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [generated, setGenerated] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");

  function onSuccess(result: FormResult) {
    const data = result.ok ? (result.data as { html: string; fileName: string } | undefined) : undefined;
    if (!data) return;
    setFile(new File([data.html], data.fileName, { type: "text/html" }));
    router.refresh();
  }

  if (file) {
    return (
      <SaveFile file={file} label="Baixar as chaves">
        Guarde o arquivo e a senha em lugares separados (por exemplo: arquivo no iCloud Drive, senha no gerenciador de senhas). Depois, confira a cópia abaixo.
      </SaveFile>
    );
  }
  return (
    <details className="text-sm" name="copia-das-chaves">
      <summary className={summaryClass}>Criar cópia das chaves</summary>
      <ActionForm action={createKeyCopyAction} onSuccess={onSuccess} keepOpen className="mt-3 max-w-md space-y-4">
        <Field label="Senha do arquivo" htmlFor="key-pass" hint="Pelo menos 16 caracteres. Sem ela, ninguém abre a cópia: nem você, nem o app.">
          <Input id="key-pass" name="passphrase" type={generated ? "text" : "password"} autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={16} maxLength={200} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} className={generated ? "font-mono text-sm" : undefined} />
        </Field>
        <button
          type="button"
          className="text-sm font-semibold text-accent-bright underline underline-offset-2"
          onClick={() => {
            const value = generated && generated === passphrase ? generated : randomPassphrase();
            setGenerated(value);
            setPassphrase(value);
            setConfirm(value);
            void copyText(value).then((copied) => (copied ? toast.success("Senha copiada. Guarde-a agora no seu gerenciador de senhas.") : toast.info("Selecione a senha acima e copie. Guarde-a agora no seu gerenciador de senhas.")));
          }}
        >
          {generated && generated === passphrase ? "Copiar a senha" : "Gerar senha"}
        </button>
        <Field label="Repita a senha" htmlFor="key-pass-2">
          <Input id="key-pass-2" name="confirm" type={generated ? "text" : "password"} autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={200} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={generated ? "font-mono text-sm" : undefined} />
        </Field>
        <Field label="Token do servidor" htmlFor="key-token" hint="O ADMIN_SETUP_TOKEN que você guardou. Todos os administradores recebem um aviso por e-mail.">
          <Input id="key-token" name="token" type="password" autoComplete="off" spellCheck={false} required maxLength={300} />
        </Field>
        <SubmitButton>Criar cópia cifrada</SubmitButton>
      </ActionForm>
    </details>
  );
}

const CHECK_LABEL: Record<string, string> = {
  igual: "igual à do servidor",
  diferente: "diferente da do servidor",
  falta_na_copia: "falta nesta cópia",
  so_na_copia: "não está mais no servidor",
};

export function CheckKeyCopyForm() {
  const router = useRouter();
  const [items, setItems] = useState<Array<{ name: string; state: string }>>([]);
  const [complete, setComplete] = useState(false);
  return (
    <details className="text-sm" name="copia-das-chaves">
      <summary className={summaryClass}>Conferir a cópia guardada</summary>
      <ActionForm
        action={checkKeyCopyAction}
        keepOpen
        className="mt-3 max-w-md space-y-4"
        onSubmitStart={() => setItems([])}
        onSuccess={(result) => {
          const data = result.ok ? (result.data as { items: Array<{ name: string; state: string }>; complete: boolean } | undefined) : undefined;
          setItems(data?.items ?? []);
          setComplete(Boolean(data?.complete));
          router.refresh();
        }}
      >
        <p className="text-[13px] text-muted">Escolha o arquivo que você guardou e digite a senha dele. A comparação é feita no servidor, sem mostrar nenhum valor.</p>
        <Field label="Arquivo da cópia" htmlFor="key-file">
          <input id="key-file" name="file" type="file" accept=".html,text/html" required className="block w-full text-sm text-muted" />
        </Field>
        <Field label="Senha do arquivo" htmlFor="key-check-pass">
          <Input id="key-check-pass" name="passphrase" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={200} />
        </Field>
        <SubmitButton variant="secondary">Conferir</SubmitButton>
      </ActionForm>
      {items.length > 0 && (
        <div className="mt-4 rounded-2xl border border-line bg-surface-2 p-4" role="status">
          <p className="text-sm font-semibold text-fg">{complete ? "Cópia completa e atual." : "Esta cópia não tem todas as chaves em uso: crie outra."}</p>
          <ul className="mt-2 space-y-1 text-[13px] text-muted" aria-label="Resultado da conferência">
            {items.map((i) => (
              <li key={i.name}>
                <span className="font-mono text-xs text-fg">{i.name}</span>: {CHECK_LABEL[i.state]}
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}

/** Pede o arquivo cifrado ao servidor e entrega para salvar. */
export function DownloadDatabaseCopy() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  async function create() {
    setBusy(true);
    setFile(null);
    try {
      const res = await fetch("/api/admin/copia-do-banco", { method: "POST" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(body?.error ?? "Não foi possível criar a cópia agora.");
        return;
      }
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "project-2027-banco.p27";
      setFile(new File([await res.blob()], name, { type: "application/octet-stream" }));
      router.refresh();
    } catch {
      toast.error("A cópia não chegou inteira. Verifique a conexão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {file && <SaveFile file={file} label="Baixar o banco">Guarde este arquivo longe do arquivo das chaves e confira a cópia abaixo.</SaveFile>}
      <button type="button" className={buttonClasses(file ? "secondary" : "primary", "md")} disabled={busy} onClick={() => void create()}>
        {busy ? <Spinner /> : file ? "Criar outra cópia" : "Criar cópia do banco"}
      </button>
    </div>
  );
}

/** Calcula o resumo do arquivo no próprio aparelho (nada é enviado) e pergunta ao servidor se ele é íntegro. */
export function CheckDatabaseCopy() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function check(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
      const answer = await checkDatabaseCopyAction(Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join(""));
      setResult(answer.ok ? { ok: true, text: answer.message ?? "Arquivo íntegro." } : { ok: false, text: answer.error });
      if (answer.ok) router.refresh();
    } catch {
      setResult({ ok: false, text: "Não foi possível ler o arquivo neste aparelho." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Field label="Conferir uma cópia do banco já guardada" htmlFor="db-file" hint="O arquivo não sai do aparelho: só o resumo dele é comparado.">
        <input id="db-file" type="file" accept=".p27,application/octet-stream" disabled={busy} className="block w-full text-sm text-muted" onChange={(e) => void check(e.target.files?.[0])} />
      </Field>
      {(busy || result) && (
        <p className={`text-sm font-semibold ${result && !result.ok ? "text-danger" : "text-fg"}`} role="status">
          {busy ? "Conferindo…" : result?.text}
        </p>
      )}
    </div>
  );
}
