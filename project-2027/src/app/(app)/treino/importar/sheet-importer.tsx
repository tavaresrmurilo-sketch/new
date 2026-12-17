"use client";

import { Camera, ClipboardPaste, FileText, Loader2, PencilLine, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { recognizeImage } from "@/lib/client/ocr";
import { cn } from "@/lib/cn";
import { WEEKDAY_OPTIONS } from "@/lib/labels";
import { matchExercise, type MatchCandidate } from "@/lib/training/exercise-match";
import { parseWorkoutText, type ParsedSheet } from "@/lib/training/sheet-parser";
import { extractPdfText, readSheetWithAI, saveImportedSheets, type ImportPayload } from "./actions";

type DraftExercise = { key: string; name: string; sets: string; reps: string; loads: string; rest: string; notes: string; guessed: boolean };
type DraftSheet = { key: string; name: string; focus: string; weekdays: number[]; time: string; exercises: DraftExercise[] };

let counter = 0;
const newKey = () => `k${++counter}`;
const kg = (n: number) => String(n).replace(".", ",");
const allSame = (list: string[]) => list.every((v) => v === list[0]);

function toDraft(sheets: ParsedSheet[]): DraftSheet[] {
  return sheets.map((s) => ({
    key: newKey(),
    name: s.name,
    focus: s.focus,
    weekdays: s.weekdays,
    time: "",
    exercises: s.exercises.map((e) => {
      const reps = e.scheme.map((x) => x.reps);
      const loads = e.scheme.map((x) => (x.loadKg === null ? "" : kg(x.loadKg)));
      return {
        key: newKey(),
        name: e.name,
        sets: String(e.scheme.length),
        reps: allSame(reps) ? reps[0]! : reps.join("/"),
        loads: loads.every((l) => !l) ? "" : allSame(loads) ? loads[0]! : loads.join("/"),
        rest: e.restSeconds === null ? "60" : String(e.restSeconds),
        notes: e.notes,
        guessed: e.guessed,
      };
    }),
  }));
}

const emptyExercise = (): DraftExercise => ({ key: newKey(), name: "", sets: "3", reps: "10", loads: "", rest: "60", notes: "", guessed: false });
const emptySheet = (index: number): DraftSheet => ({ key: newKey(), name: `Treino ${String.fromCharCode(65 + index)}`, focus: "", weekdays: [], time: "", exercises: [emptyExercise()] });

/** Rascunho revisado → dados para salvar (séries uma a uma). */
function toPayload(draft: DraftSheet[]): ImportPayload {
  return {
    sheets: draft.map((s) => ({
      name: s.name,
      focus: s.focus,
      weekdays: s.weekdays,
      reminderTime: s.time,
      exercises: s.exercises.map((e) => {
        const count = Math.min(12, Math.max(1, Number(e.sets) || 1));
        const reps = e.reps.split("/").map((r) => r.trim()).filter(Boolean);
        const loads = e.loads.split("/").map((l) => l.trim());
        return {
          name: e.name,
          scheme: Array.from({ length: count }, (_, i) => {
            const raw = loads[i] ?? loads[loads.length - 1] ?? "";
            const n = Number(raw.replace(",", ".").replace(/[^\d.]/g, ""));
            return { reps: reps[i] ?? reps[reps.length - 1] ?? "10", loadKg: raw && Number.isFinite(n) && n > 0 ? n : null };
          }),
          restSeconds: e.rest === "" ? null : Math.min(600, Math.max(0, Number(e.rest) || 0)),
          notes: e.notes,
        };
      }),
    })),
  };
}

const fieldClass = "h-11 w-full min-w-0 rounded-xl border border-line bg-surface-2 px-3 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-none";

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Não foi possível abrir a imagem."));
    reader.readAsDataURL(file);
  });
}

/**
 * Importação de fichas: texto colado, foto ou captura de tela (lida no próprio aparelho), PDF ou
 * cadastro do zero. Tudo cai na mesma revisão: nada é salvo antes de a pessoa conferir.
 */
export function SheetImporter({ library, ai }: { library: MatchCandidate[]; ai: { available: boolean; reason: string | null } }) {
  const [source, setSource] = useState<"texto" | "imagem" | "pdf" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<{ label: string; progress: number } | null>(null);
  const [useAi, setUseAi] = useState(false);
  const [draft, setDraft] = useState<DraftSheet[] | null>(null);
  const [unrecognized, setUnrecognized] = useState<string[]>([]);
  const [saving, startSaving] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  function read(content: string) {
    const result = parseWorkoutText(content);
    setUnrecognized(result.unrecognized);
    if (result.sheets.length === 0) {
      toast.error("Nenhum exercício reconhecido. Confira o texto ou use “Começar do zero”.");
      return;
    }
    setDraft(toDraft(result.sheets));
  }

  async function onImage(file: File) {
    if (!file.type.startsWith("image/")) return toast.error("Escolha uma imagem (foto ou captura de tela).");
    try {
      if (useAi && ai.available) {
        setBusy({ label: "Enviando para a IA ler a ficha…", progress: 0.3 });
        const dataUrl = await readAsDataUrl(file);
        const result = await readSheetWithAI(dataUrl);
        if (!result.ok) throw new Error(result.error);
        setText("");
        setUnrecognized([]);
        setDraft(toDraft(result.data!.sheets));
        return;
      }
      setBusy({ label: "Preparando o leitor…", progress: 0 });
      const recognized = await recognizeImage(file, (label, progress) => setBusy({ label, progress }));
      setText(recognized.trim());
      read(recognized);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler a imagem.");
    } finally {
      setBusy(null);
    }
  }

  async function onPdf(file: File) {
    setBusy({ label: "Lendo o PDF…", progress: 0.5 });
    try {
      const fd = new FormData();
      fd.set("arquivo", file);
      const result = await extractPdfText(fd);
      if (!result.ok) throw new Error(result.error);
      setText(result.data!.text);
      read(result.data!.text);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ler o PDF.");
    } finally {
      setBusy(null);
    }
  }

  const sources = [
    { key: "texto" as const, icon: ClipboardPaste, title: "Colar texto", text: "Copie a ficha de outro app, do WhatsApp ou de um e-mail." },
    { key: "imagem" as const, icon: Camera, title: "Foto ou captura de tela", text: "Lida no próprio celular: a imagem não sai do aparelho." },
    { key: "pdf" as const, icon: FileText, title: "Arquivo PDF", text: "PDF com texto (de apps de academia ou do personal)." },
  ];

  if (draft) {
    return (
      <ImportReview
        draft={draft}
        setDraft={setDraft}
        library={library}
        unrecognized={unrecognized}
        saving={saving}
        onBack={() => setDraft(null)}
        onSave={() =>
          startSaving(async () => {
            const result = await saveImportedSheets(toPayload(draft));
            if (result && !result.ok) toast.error(result.error);
          })
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        {sources.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setSource(s.key)}
            aria-pressed={source === s.key}
            className={cn(
              "flex items-start gap-3 rounded-card border p-4 text-left transition-colors",
              source === s.key ? "border-accent-line bg-accent-soft" : "border-line bg-surface hover:border-line-strong",
            )}
          >
            <s.icon className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
            <span>
              <span className="block text-[15px] font-semibold text-fg">{s.title}</span>
              <span className="mt-0.5 block text-sm text-muted">{s.text}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setUnrecognized([]);
            setDraft([emptySheet(0)]);
          }}
          className="flex items-start gap-3 rounded-card border border-line bg-surface p-4 text-left transition-colors hover:border-line-strong"
        >
          <PencilLine className="mt-0.5 size-5 shrink-0 text-accent-bright" aria-hidden />
          <span>
            <span className="block text-[15px] font-semibold text-fg">Começar do zero</span>
            <span className="mt-0.5 block text-sm text-muted">Digite as fichas A, B, C... exercício por exercício.</span>
          </span>
        </button>
      </div>

      {source === "imagem" && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-4">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            id="ficha-imagem"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImage(file);
              e.target.value = "";
            }}
          />
          <label htmlFor="ficha-imagem" className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white">
            <Camera className="size-5" aria-hidden /> Escolher foto ou captura de tela
          </label>
          <p className="text-xs leading-relaxed text-dim">
            Dica: foto de frente, com boa luz e a ficha inteira. Capturas de tela de outros apps funcionam melhor que fotos de papel. A primeira leitura baixa o leitor
            (cerca de 5 MB).
          </p>
          {ai.available ? (
            <label className="flex items-start gap-2 text-sm text-muted">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="mt-1 size-4 accent-[var(--color-accent)]" />
              <span>
                <Sparkles className="mr-1 inline size-3.5 text-accent-bright" aria-hidden />
                Ler com IA (mais precisa em fotos difíceis). A imagem é enviada ao provedor de IA configurado, só para esta leitura, e não fica guardada.
              </span>
            </label>
          ) : (
            ai.reason && <p className="text-xs text-dim">Leitura com IA: {ai.reason}</p>
          )}
        </div>
      )}

      {source === "pdf" && (
        <div className="space-y-3 rounded-card border border-line bg-surface p-4">
          <input
            type="file"
            accept="application/pdf"
            className="sr-only"
            id="ficha-pdf"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onPdf(file);
              e.target.value = "";
            }}
          />
          <label htmlFor="ficha-pdf" className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white">
            <FileText className="size-5" aria-hidden /> Escolher PDF (até 4 MB)
          </label>
          <p className="text-xs text-dim">O texto do PDF é lido no servidor do app e o arquivo não é guardado. PDF escaneado (só imagem)? Use a opção de foto.</p>
        </div>
      )}

      {busy && (
        <div role="status" className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 text-sm text-fg">
          <Loader2 className="size-5 animate-spin text-accent-bright" aria-hidden />
          <span className="flex-1">{busy.label}</span>
          {busy.progress > 0 && <span className="tabular-nums text-muted">{Math.round(busy.progress * 100)}%</span>}
        </div>
      )}

      {(source === "texto" || text) && (
        <div className="space-y-3">
          <label htmlFor="ficha-texto" className="block text-sm font-semibold text-fg">
            {source === "texto" ? "Cole o texto da ficha" : "Texto reconhecido (corrija se precisar)"}
          </label>
          <textarea
            id="ficha-texto"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            maxLength={20_000}
            placeholder={"Treino A - Peito e tríceps (seg e qui)\nSupino reto 4x10 30kg desc 90s\nSupino inclinado halteres 3x12/10/8 14/16/18kg\n\nTreino B - Costas\nPuxada frontal 4x10 50kg"}
            className="w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 font-mono text-sm leading-relaxed text-fg placeholder:text-dim focus:border-accent focus:outline-none"
          />
          <button type="button" onClick={() => read(text)} disabled={!text.trim()} className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white disabled:opacity-50">
            Ler ficha e revisar
          </button>
        </div>
      )}
    </div>
  );
}

function ImportReview({
  draft,
  setDraft,
  library,
  unrecognized,
  saving,
  onBack,
  onSave,
}: {
  draft: DraftSheet[];
  setDraft: (d: DraftSheet[]) => void;
  library: MatchCandidate[];
  unrecognized: string[];
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
}) {
  const updateSheet = (key: string, patch: Partial<DraftSheet>) => setDraft(draft.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const updateExercise = (sheetKey: string, key: string, patch: Partial<DraftExercise>) =>
    setDraft(draft.map((s) => (s.key === sheetKey ? { ...s, exercises: s.exercises.map((e) => (e.key === key ? { ...e, ...patch } : e)) } : s)));
  const total = draft.reduce((t, s) => t + s.exercises.length, 0);

  return (
    <div className="space-y-5">
      <div className="rounded-card border border-accent-line bg-accent-soft px-4 py-3 text-sm text-fg" role="status">
        <strong className="font-semibold">Confira antes de salvar.</strong> {draft.length} {draft.length === 1 ? "ficha" : "fichas"} e {total} {total === 1 ? "exercício" : "exercícios"}. Corrija o que precisar: nada é salvo até você confirmar.
      </div>
      {unrecognized.length > 0 && (
        <details className="rounded-card border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-fg">{unrecognized.length} {unrecognized.length === 1 ? "linha não reconhecida" : "linhas não reconhecidas"}</summary>
          <ul className="mt-2 space-y-1 text-muted">
            {unrecognized.map((l, i) => (
              <li key={i} className="font-mono text-xs">
                {l}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-dim">Se alguma for um exercício, adicione-o abaixo.</p>
        </details>
      )}

      {draft.map((sheet) => (
        <section key={sheet.key} className="space-y-3 rounded-card border border-line bg-surface p-4" aria-label={`Ficha ${sheet.name}`}>
          <div className="flex items-start gap-2">
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Nome da ficha</span>
                <input value={sheet.name} onChange={(e) => updateSheet(sheet.key, { name: e.target.value })} maxLength={80} required className={fieldClass} />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-muted">Foco (opcional)</span>
                <input value={sheet.focus} onChange={(e) => updateSheet(sheet.key, { focus: e.target.value })} maxLength={160} className={fieldClass} placeholder="Ex.: Peito e tríceps" />
              </label>
            </div>
            {draft.length > 1 && (
              <button type="button" onClick={() => setDraft(draft.filter((s) => s.key !== sheet.key))} className="mt-6 flex size-11 items-center justify-center rounded-xl text-dim hover:bg-surface-2 hover:text-danger" aria-label={`Remover a ficha ${sheet.name}`}>
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-muted">Dias</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS.map((d) => {
                  const day = Number(d.value);
                  const on = sheet.weekdays.includes(day);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={on}
                      onClick={() => updateSheet(sheet.key, { weekdays: on ? sheet.weekdays.filter((x) => x !== day) : [...sheet.weekdays, day] })}
                      className={cn("h-10 min-w-11 rounded-full px-3 text-[13px] font-semibold", on ? "bg-accent text-white" : "bg-surface-3 text-muted")}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-muted">Horário (opcional)</span>
              <input type="time" value={sheet.time} onChange={(e) => updateSheet(sheet.key, { time: e.target.value })} className={cn(fieldClass, "w-32")} />
            </label>
          </div>

          <ol className="space-y-3">
            {sheet.exercises.map((ex, i) => {
              const match = ex.name.trim().length >= 3 ? matchExercise(ex.name, library) : null;
              return (
                <li key={ex.key} className="rounded-2xl border border-line bg-surface-2/60 p-3">
                  <div className="flex items-start gap-2">
                    <span className="num mt-2 w-6 shrink-0 text-center text-sm font-bold text-muted">{i + 1}</span>
                    <div className="min-w-0 flex-1 space-y-2">
                      <input aria-label={`Exercício ${i + 1} da ${sheet.name}`} value={ex.name} onChange={(e) => updateExercise(sheet.key, ex.key, { name: e.target.value })} placeholder="Nome do exercício, como na ficha" maxLength={80} className={fieldClass} />
                      <p className="text-xs text-dim">{match ? `Com demonstração (${match.name})` : ex.name.trim().length >= 3 ? "Exercício novo, com o nome da sua ficha" : ""}</p>
                      {/* Celular: 2 colunas (cargas e repetições por série, como "20/22,5/25", precisam de espaço); telas maiores: 4. */}
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[4.5rem_1fr_1fr_5.5rem]">
                        <label className="min-w-0">
                          <span className="mb-1 block text-[11px] text-muted">Séries</span>
                          <input value={ex.sets} onChange={(e) => updateExercise(sheet.key, ex.key, { sets: e.target.value.replace(/\D/g, "").slice(0, 2), guessed: false })} inputMode="numeric" className={cn(fieldClass, "text-center", ex.guessed && "border-warn")} aria-label={`Séries de ${ex.name || `exercício ${i + 1}`}`} />
                        </label>
                        <label className="min-w-0">
                          <span className="mb-1 block text-[11px] text-muted">Repetições</span>
                          <input value={ex.reps} onChange={(e) => updateExercise(sheet.key, ex.key, { reps: e.target.value })} placeholder="10 ou 12/10/8" maxLength={60} className={cn(fieldClass, "text-center")} aria-label={`Repetições de ${ex.name || `exercício ${i + 1}`}`} />
                        </label>
                        <label className="min-w-0">
                          <span className="mb-1 block text-[11px] text-muted">Carga (kg)</span>
                          <input value={ex.loads} onChange={(e) => updateExercise(sheet.key, ex.key, { loads: e.target.value.replace(/[^\d.,/]/g, "") })} placeholder="20 ou 20/25/30" maxLength={60} inputMode="decimal" className={cn(fieldClass, "text-center")} aria-label={`Carga de ${ex.name || `exercício ${i + 1}`}`} />
                        </label>
                        <label className="min-w-0">
                          <span className="mb-1 block text-[11px] text-muted">Descanso (s)</span>
                          <input value={ex.rest} onChange={(e) => updateExercise(sheet.key, ex.key, { rest: e.target.value.replace(/\D/g, "").slice(0, 3) })} inputMode="numeric" className={cn(fieldClass, "text-center")} aria-label={`Descanso de ${ex.name || `exercício ${i + 1}`} em segundos`} />
                        </label>
                      </div>
                      {ex.guessed && <p className="text-xs text-warn">Número de séries não encontrado: confira (usamos 3).</p>}
                      <input value={ex.notes} onChange={(e) => updateExercise(sheet.key, ex.key, { notes: e.target.value })} placeholder="Observações do instrutor (opcional)" maxLength={500} className={fieldClass} aria-label={`Observações de ${ex.name || `exercício ${i + 1}`}`} />
                    </div>
                    <button
                      type="button"
                      onClick={() => updateSheet(sheet.key, { exercises: sheet.exercises.filter((e) => e.key !== ex.key) })}
                      disabled={sheet.exercises.length <= 1}
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl text-dim hover:bg-surface-3 hover:text-danger disabled:opacity-30"
                      aria-label={`Remover ${ex.name || `exercício ${i + 1}`}`}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={() => updateSheet(sheet.key, { exercises: [...sheet.exercises, emptyExercise()] })} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold text-accent-bright hover:bg-surface-2">
            <Plus className="size-4" /> Adicionar exercício
          </button>
        </section>
      ))}

      {draft.length < 8 && (
        <button type="button" onClick={() => setDraft([...draft, emptySheet(draft.length)])} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-[15px] font-semibold text-fg hover:bg-surface">
          <Plus className="size-4" /> Adicionar outra ficha
        </button>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={onBack} className="min-h-12 rounded-2xl px-4 text-[15px] font-semibold text-muted hover:bg-surface-2 sm:flex-1">
          Voltar
        </button>
        <button type="button" onClick={onSave} disabled={saving} className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-[15px] font-semibold text-white disabled:opacity-60 sm:flex-[2]">
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {draft.length === 1 ? "Salvar ficha" : `Salvar ${draft.length} fichas`}
        </button>
      </div>
    </div>
  );
}
