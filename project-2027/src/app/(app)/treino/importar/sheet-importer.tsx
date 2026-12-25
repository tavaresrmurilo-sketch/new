"use client";

import { AlertTriangle, Camera, ClipboardPaste, FileText, History, Images, Loader2, PencilLine, Sparkles } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { shrinkImage } from "@/lib/client/images";
import { clearImportDraft, useImportDraft } from "@/lib/client/import-draft";
import { cn } from "@/lib/cn";
import type { MatchCandidate } from "@/lib/training/exercise-match";
import { appendPages, emptySheet, toDraft, toPayload, type DraftSheet, type SavedSheet } from "@/lib/training/sheet-draft";
import type { TextLine } from "@/lib/training/sheet-layout";
import { headingOf, parseWorkoutText, type LooseLine } from "@/lib/training/sheet-parser";
import { reviewReading } from "@/lib/training/sheet-review";
import { sheetVocabulary } from "@/lib/training/sheet-words";
import { readSheetWithAI, saveImportedSheets } from "./actions";
import { ImportReview, type Source } from "./import-review";
import type { Picture } from "./photo-strip";

/** O que está em revisão. Fica também guardado no aparelho, sem as fotos, para não se perder. */
export type ImportState = { from: Source; sheets: DraftSheet[]; loose: LooseLine[]; original: string; legibility: number | null; lines: number; pages: number };

const NOTHING_FOUND = "Nenhum exercício reconhecido.";
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const when = (at: number) => new Date(at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/**
 * Importação de fichas: texto colado, fotos e capturas de tela, PDF (com texto ou digitalizado) ou
 * cadastro do zero. Fotos e PDFs são lidos no próprio aparelho, e tudo cai na mesma revisão: nada é
 * salvo antes de a pessoa conferir.
 */
export function SheetImporter({ userId, library, saved, ai }: { userId: string; library: MatchCandidate[]; saved: SavedSheet[]; ai: { available: boolean; reason: string | null } }) {
  const [source, setSource] = useState<"texto" | "imagem" | "pdf" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<{ label: string; share: number | null } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [useAi, setUseAi] = useState(false);
  const [state, setState] = useState<ImportState | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [pictures, setPictures] = useState<Array<Picture | null>>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const reading = useRef<AbortController | null>(null);
  const finished = useRef(false);
  const next = useRef<HTMLDivElement>(null);
  const kept = useImportDraft(userId, state);
  const vocabulary = useMemo(() => sheetVocabulary(library.map((e) => e.name)), [library]);

  // Sair da tela interrompe a leitura, solta as fotos da memória e, se a ficha foi salva, apaga o rascunho.
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      reading.current?.abort();
      for (const url of urls.current) URL.revokeObjectURL(url);
      if (finished.current) clearImportDraft(userId);
    },
    [userId],
  );

  // A opção escolhida abre logo abaixo dela: traz para a tela o que ficou escondido pela barra de baixo.
  const failed = errors.length > 0;
  useEffect(() => {
    if (source) next.current?.scrollIntoView({ block: "nearest" });
  }, [source, failed]);

  function review(shown: ImportState, photos: Array<Picture | null>) {
    setState(shown);
    setPictures(photos);
    setErrors([]);
    setSaveError(null);
    setReviewing(true);
    window.scrollTo({ top: 0 });
  }

  /** Texto → fichas. Devolve false quando não há nenhum exercício. */
  function read(content: string, from: Source, { lines = null, photos = [], legibility = null, add = false }: { lines?: TextLine[] | null; photos?: Array<Picture | null>; legibility?: number | null; add?: boolean } = {}): boolean {
    const result = parseWorkoutText(content);
    if (result.sheets.length === 0) return false;
    const sheets = toDraft(reviewReading(result, lines, vocabulary));
    const count = content.split("\n").length;
    if (!add || !state) {
      review({ from, sheets, loose: result.unrecognized, original: content.trim(), legibility, lines: count, pages: photos.length }, photos);
      return true;
    }
    // Sem título antes do primeiro exercício: a página continua a ficha anterior.
    const first = result.sheets[0]!.exercises[0]?.lines[0] ?? 0;
    const titled = content.split("\n").slice(0, first).some((l) => headingOf(l) !== null);
    review(
      {
        from: state.from,
        sheets: appendPages(state.sheets, sheets, { titled, lines: state.lines, pages: state.pages }),
        loose: [...state.loose, ...result.unrecognized.map((l) => ({ ...l, line: l.line + state.lines }))],
        original: `${state.original}\n\n${content.trim()}`,
        legibility: legibility === null || state.legibility === null ? (legibility ?? state.legibility) : Math.round((legibility + state.legibility) / 2),
        lines: state.lines + count,
        pages: state.pages + photos.length,
      },
      [...Array.from({ length: state.pages }, (_, i) => pictures[i] ?? null), ...photos],
    );
    return true;
  }

  async function readWithAi(files: File[], signal: AbortSignal) {
    const sheets = [];
    for (const [i, file] of files.entries()) {
      setBusy({ label: files.length > 1 ? `A IA está lendo a imagem ${i + 1} de ${files.length}…` : "A IA está lendo a ficha…", share: i / files.length || null });
      const dataUrl = await shrinkImage(file, 1600).catch(() => {
        throw new Error("Não foi possível abrir a imagem. Faça uma captura de tela dela e tente de novo.");
      });
      const result = await readSheetWithAI(dataUrl);
      signal.throwIfAborted();
      if (!result.ok) throw new Error(result.error);
      sheets.push(...result.data!.sheets);
    }
    review({ from: "ia", sheets: toDraft(reviewReading({ sheets, unrecognized: [] }, null, vocabulary)), loose: [], original: "", legibility: null, lines: 0, pages: 0 }, []);
  }

  async function onFiles(list: FileList | null, { add = false }: { add?: boolean } = {}) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setErrors([]);
    setText("");
    setBusy({ label: "Abrindo o arquivo…", share: null });
    try {
      if (useAi && ai.available && !add && files.every((f) => f.type.startsWith("image/"))) return await readWithAi(files, controller.signal);
      const { MAX_FILES, readSheetFiles } = await import("@/lib/client/sheet-files");
      const chosen = files.slice(0, MAX_FILES);
      const reading = await readSheetFiles(chosen, vocabulary, { signal: controller.signal, onStatus: (s) => !controller.signal.aborted && setBusy(s) });
      const problems = [...reading.problems, ...(files.length > MAX_FILES ? [`Dá para ler até ${MAX_FILES} arquivos por vez: os outros ${files.length - MAX_FILES} ficaram de fora.`] : [])];
      const content = reading.lines.map((l) => l.text).join("\n");
      const photos = reading.pages.map((p) => {
        if (!p.picture) return null;
        const url = URL.createObjectURL(p.picture);
        urls.current.push(url);
        return { url, width: p.width, height: p.height };
      });
      const found = read(content, reading.legibility === null ? "pdf" : "foto", { lines: reading.lines, photos, legibility: reading.legibility, add });
      if (!found) {
        // O que foi lido fica à mão: às vezes basta corrigir o texto.
        if (content.trim() && !add) setText(content.trim());
        setErrors([...problems, ...(problems.length === 0 || content.trim() ? [`${NOTHING_FOUND} ${content.trim() && !add ? "Corrija o texto abaixo e toque em “Ler ficha e revisar”, ou tente uma foto mais nítida." : "Tente uma foto mais nítida, de frente e com a ficha inteira."}`] : [])]);
      } else setErrors(problems);
    } catch (error) {
      if (!controller.signal.aborted) setErrors([messageOf(error, "Não foi possível ler o arquivo.")]);
    } finally {
      if (reading.current === controller) {
        reading.current = null;
        setBusy(null);
      }
    }
  }

  function cancel() {
    reading.current?.abort();
    reading.current = null;
    setBusy(null);
  }

  function save() {
    if (!state) return;
    setSaveError(null);
    finished.current = true;
    startSaving(async () => {
      try {
        const result = await saveImportedSheets(toPayload(state.sheets));
        if (result && !result.ok) {
          finished.current = false;
          setSaveError(result.error);
        }
      } catch (error) {
        // O redirecionamento para a ficha salva também chega por aqui.
        if (error && typeof error === "object" && "digest" in error) throw error;
        finished.current = false;
        setSaveError("Não foi possível salvar. Verifique a conexão e tente de novo: a revisão continua aqui.");
      }
    });
  }

  const status = busy && (
    <div className="rounded-card border border-line bg-surface p-4 text-sm text-fg">
      <div className="flex items-center gap-3">
        <Loader2 className="size-5 shrink-0 animate-spin text-accent-bright" aria-hidden />
        <span className="flex-1" role="status">
          {busy.label}
        </span>
        <button type="button" onClick={cancel} className={buttonClasses("ghost", "sm", "min-h-10")}>
          Cancelar
        </button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Andamento da leitura" aria-valuemin={0} aria-valuemax={100} aria-valuenow={busy.share === null ? undefined : Math.round(busy.share * 100)}>
        <div className={cn("h-full rounded-full bg-accent transition-[width] duration-300", busy.share === null && "w-1/4 animate-pulse")} style={busy.share === null ? undefined : { width: `${Math.max(4, busy.share * 100)}%` }} />
      </div>
    </div>
  );
  const alert = errors.length > 0 && (
    <div role="alert" className="flex gap-2.5 rounded-card border border-danger-line bg-danger-soft px-4 py-3 text-sm text-fg">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
      <div className="space-y-1">
        {errors.map((e) => (
          <p key={e}>{e}</p>
        ))}
      </div>
    </div>
  );

  if (state && reviewing) {
    return (
      <div className="space-y-5">
        {alert}
        <ImportReview
          key={state.from}
          draft={state.sheets}
          setDraft={(change) => setState((s) => s && { ...s, sheets: change(s.sheets) })}
          from={state.from}
          loose={state.loose}
          setLoose={(loose) => setState((s) => s && { ...s, loose })}
          original={state.original}
          legibility={state.legibility}
          pictures={pictures}
          library={library}
          saved={saved}
          saving={saving}
          error={saveError}
          more={
            (state.from === "foto" || state.from === "pdf") &&
            (status || (
              <FileButton id="mais-paginas" accept="image/*,application/pdf" onFiles={(f) => void onFiles(f, { add: true })} look="dashed">
                <Images className="size-4" aria-hidden /> Ler mais uma página
              </FileButton>
            ))
          }
          onBack={() => {
            setErrors([]);
            setReviewing(false);
          }}
          onSave={save}
        />
      </div>
    );
  }

  const sources = [
    { key: "texto" as const, icon: ClipboardPaste, title: "Colar texto", text: "Copie a ficha de outro app, do WhatsApp ou de um e-mail." },
    { key: "imagem" as const, icon: Camera, title: "Foto ou captura de tela", text: "Lida no próprio celular: a imagem não sai do aparelho." },
    { key: "pdf" as const, icon: FileText, title: "Arquivo PDF", text: "Com texto ou digitalizado, também lido no aparelho." },
  ];
  const pausedAt = state ? null : kept.saved;
  const paused = state ?? kept.saved?.state ?? null;

  // O próximo passo aparece logo abaixo da opção escolhida, com o andamento e os avisos no mesmo lugar.
  const panel = (
    <div ref={next} className="scroll-mb-28 space-y-3 sm:col-span-2">
      {status}
      {alert}
      {source === "imagem" && !busy && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-4">
          <div className="grid gap-2 pointer-coarse:grid-cols-2">
            <FileButton id="ficha-camera" accept="image/*" camera onFiles={(f) => void onFiles(f)} look="secondary" className="hidden pointer-coarse:flex">
              <Camera className="size-5" aria-hidden /> Tirar foto
            </FileButton>
            <FileButton id="ficha-imagem" accept="image/*,application/pdf" onFiles={(f) => void onFiles(f)}>
              <Images className="size-5 shrink-0" aria-hidden /> <span>Escolher foto<span className="sr-only pointer-fine:not-sr-only"> ou captura de tela</span></span>
            </FileButton>
          </div>
          <p className="text-xs leading-relaxed text-dim">
            Pode escolher várias fotos: elas são lidas na ordem. Melhor resultado com a folha inteira, de frente e com boa luz. A primeira leitura baixa o leitor (cerca de 5 MB).
          </p>
          {ai.available ? (
            <label className="flex items-start gap-2 text-sm text-muted">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="mt-1 size-4 accent-[var(--color-accent)]" />
              <span>
                <Sparkles className="mr-1 inline size-3.5 text-accent-bright" aria-hidden />
                Ler com IA (para fotos muito difíceis). A imagem é enviada ao provedor de IA configurado, só para esta leitura, e não fica guardada.
              </span>
            </label>
          ) : (
            ai.reason && <p className="text-xs text-dim">Leitura com IA: {ai.reason}</p>
          )}
        </div>
      )}
      {source === "pdf" && !busy && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-4">
          <FileButton id="ficha-pdf" accept="application/pdf,image/*" onFiles={(f) => void onFiles(f)}>
            <FileText className="size-5" aria-hidden /> Escolher PDF (até 20 MB)
          </FileButton>
          <p className="text-xs leading-relaxed text-dim">
            O PDF é lido no próprio aparelho e não é enviado ao app. O digitalizado (só imagem) leva alguns segundos por página, e a primeira leitura baixa o leitor (cerca de 5 MB).
          </p>
        </div>
      )}
      {(source === "texto" || text) && !busy && (
        <div className="space-y-3">
          <label htmlFor="ficha-texto" className="block text-sm font-semibold text-fg">
            {source === "texto" ? "Cole o texto da ficha" : "Texto reconhecido (corrija se precisar)"}
          </label>
          <textarea
            id="ficha-texto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            maxLength={20_000}
            placeholder={"Treino A - Peito e tríceps (seg e qui)\nSupino reto 4x10 30kg desc 90s\nSupino inclinado halteres 3x12/10/8 14/16/18kg\n\nTreino B - Costas\nPuxada frontal 4x10 50kg"}
            className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 font-mono text-base leading-relaxed text-fg placeholder:text-dim focus:border-accent focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={() => {
              if (!read(text, "texto")) setErrors([`${NOTHING_FOUND} Cada exercício precisa do nome e das séries, como em “Supino reto 4x10 30kg”. Você também pode usar “Começar do zero”.`]);
            }}
            disabled={!text.trim()}
            className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white disabled:opacity-50"
          >
            Ler ficha e revisar
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {paused && !busy && (
        <div className="rounded-card border border-accent-line bg-accent-soft p-4 text-sm text-fg">
          <p className="flex gap-2.5">
            <History className="mt-0.5 size-4 shrink-0 text-accent-bright" aria-hidden />
            <span>
              <strong className="font-semibold">Você tem uma importação para terminar.</strong> {paused.sheets.length} {paused.sheets.length === 1 ? "ficha" : "fichas"}
              {pausedAt ? `, de ${when(pausedAt.at)}` : ""}. Ela está guardada só neste aparelho.
            </span>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => review(paused, state ? pictures : [])} className={buttonClasses("secondary", "sm", "min-h-10")}>
              Continuar a revisão
            </button>
            <button
              type="button"
              onClick={() => {
                setState(null);
                setPictures([]);
                kept.forget();
              }}
              className={buttonClasses("ghost", "sm", "min-h-10")}
            >
              Descartar
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-flow-row-dense sm:grid-cols-2">
        {sources.map((s) => (
          <Fragment key={s.key}>
            <button
              type="button"
              onClick={() => {
                setSource(s.key);
                setErrors([]);
                // Já vai baixando o leitor de PDF enquanto a pessoa escolhe o arquivo.
                if (s.key === "pdf") void import("unpdf").catch(() => {});
              }}
              aria-pressed={source === s.key}
              disabled={busy !== null}
              className={cn(
                "flex items-start gap-3 rounded-card border p-4 text-left transition-colors disabled:opacity-50",
                source === s.key ? "border-accent-line bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
              )}
            >
              <s.icon className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
              <span>
                <span className="block text-[15px] font-semibold text-fg">{s.title}</span>
                <span className="mt-0.5 block text-sm text-muted">{s.text}</span>
              </span>
            </button>
            {source === s.key && panel}
          </Fragment>
        ))}
        <button
          type="button"
          onClick={() => review({ from: "zero", sheets: [emptySheet([])], loose: [], original: "", legibility: null, lines: 0, pages: 0 }, [])}
          disabled={busy !== null}
          className="flex items-start gap-3 rounded-card border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong disabled:opacity-50"
        >
          <PencilLine className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
          <span>
            <span className="block text-[15px] font-semibold text-fg">Começar do zero</span>
            <span className="mt-0.5 block text-sm text-muted">Digite as fichas A, B, C... exercício por exercício.</span>
          </span>
        </button>
      </div>
    </div>
  );
}

const LOOKS = {
  primary: "bg-accent text-white",
  secondary: "bg-surface-3 text-fg hover:bg-surface-4",
  dashed: "border border-dashed border-line-strong text-muted hover:border-accent-line hover:text-fg",
};

/** Botão que abre a escolha de arquivos (ou a câmera, no celular). */
function FileButton({ id, accept, camera = false, look = "primary", className, onFiles, children }: { id: string; accept: string; camera?: boolean; look?: keyof typeof LOOKS; className?: string; onFiles: (files: FileList | null) => void; children: ReactNode }) {
  return (
    <div className={cn("flex", className)}>
      <input
        type="file"
        id={id}
        accept={accept}
        multiple={!camera}
        capture={camera ? "environment" : undefined}
        className="peer sr-only"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className={cn("flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-2 text-[15px] font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent-bright", LOOKS[look])}
      >
        {children}
      </label>
    </div>
  );
}
