"use client";

import { AlertTriangle, ChevronRight, FileStack, Loader2, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { WEEKDAY_OPTIONS } from "@/lib/labels";
import type { MatchCandidate } from "@/lib/training/exercise-match";
import {
  addLoose,
  canJoin,
  changeExercise,
  checksOf,
  emptyExercise,
  emptySheet,
  isPending,
  joinRepeated,
  MAX_SHEETS,
  moveExercise,
  problemOf,
  removeExercise,
  twinOf,
  type DraftSheet,
  type SavedSheet,
} from "@/lib/training/sheet-draft";
import type { LooseLine } from "@/lib/training/sheet-parser";
import { ExerciseCard, fieldClass, type CardActions } from "./exercise-card";
import type { Picture } from "./photo-strip";

export type Source = "texto" | "foto" | "pdf" | "ia" | "zero";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const ON_DEVICE: Record<Source, string | null> = {
  texto: null,
  zero: null,
  foto: "Lida no seu aparelho: a imagem não foi enviada.",
  pdf: "Lido no seu aparelho: o arquivo não foi enviado.",
  ia: "Lida pela IA, com a sua permissão. Confira com atenção: a IA também erra.",
};

/** Nitidez da foto, pela certeza média do leitor (0 a 100). */
const sharpness = (n: number) => (n >= 88 ? { text: "boa", tone: "text-ok" } : n >= 76 ? { text: "regular", tone: "text-warn" } : { text: "difícil", tone: "text-danger" });

/** Revisão do que foi lido: a pessoa confere, corrige e só então salva. */
export function ImportReview({
  draft,
  setDraft,
  from,
  loose,
  setLoose,
  original,
  legibility,
  pictures,
  library,
  saved,
  saving,
  error,
  more,
  onBack,
  onSave,
}: {
  draft: DraftSheet[];
  setDraft: (change: (draft: DraftSheet[]) => DraftSheet[]) => void;
  from: Source;
  loose: LooseLine[];
  setLoose: (loose: LooseLine[]) => void;
  original: string;
  legibility: number | null;
  pictures: Array<Picture | null>;
  library: MatchCandidate[];
  /** Fichas que a conta já tem, para avisar quando a importada é igual a uma delas. */
  saved: SavedSheet[];
  saving: boolean;
  /** Por que não salvou, dito pelo servidor. Fica na tela até a próxima tentativa. */
  error: string | null;
  /** Botão de ler mais uma página (fotos e PDFs). */
  more: ReactNode;
  onBack: () => void;
  onSave: () => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(from === "zero" ? draft.flatMap((s) => s.exercises.map((e) => e.key)) : []));
  const [problem, setProblem] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const goTo = useRef<string | null>(null);
  const read = from !== "zero";
  const checks = useMemo(() => draft.map(checksOf), [draft]);
  const twins = useMemo(() => draft.map((_, i) => twinOf(draft, i, saved)), [draft, saved]);
  const total = draft.reduce((n, s) => n + s.exercises.length, 0);
  const doubtful = checks.flat().filter(isPending).length;
  /** Tudo que falta conferir, na ordem da tela: fichas repetidas e exercícios com dúvida. */
  const pending = draft.flatMap((s, i) => [...(twins[i] ? [`ficha-${s.key}`] : []), ...s.exercises.filter((_, n) => isPending(checks[i]![n]!)).map((e) => `exercicio-${e.key}`)]);

  // Leva a tela até um exercício que acabou de abrir, entrar na lista ou precisar de atenção.
  useEffect(() => {
    if (!goTo.current) return;
    const target = document.getElementById(goTo.current);
    goTo.current = null;
    target?.scrollIntoView({ block: target.tagName === "SECTION" ? "start" : "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  const goToElement = (id: string) => {
    goTo.current = id;
    setOpen((now) => new Set(now));
  };
  const show = (key: string) => {
    goTo.current = `exercicio-${key}`;
    setOpen((now) => new Set(now).add(key));
  };

  const updateSheet = (key: string, patch: Partial<DraftSheet>) => setDraft((d) => d.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  const actions: CardActions = {
    change: (key, patch, field) => {
      setProblem(null);
      setDraft((d) => {
        const doubts = d.flatMap((s) => s.exercises).find((e) => e.key === key)?.doubts ?? [];
        return changeExercise(d, key, field ? { ...patch, doubts: doubts.filter((x) => x.field !== field) } : patch);
      });
    },
    confirm: (key) => setDraft((d) => changeExercise(d, key, { checked: true })),
    remove: (key) => setDraft((d) => removeExercise(d, key)),
    join: (key) => setDraft((d) => joinRepeated(d, key)),
    keepTwice: (key) => setDraft((d) => changeExercise(d, key, { twice: true })),
    move: (key, sheet) => {
      setDraft((d) => moveExercise(d, key, sheet));
      goToElement(`exercicio-${key}`);
    },
    toggle: (key, opened) =>
      setOpen((now) => {
        const next = new Set(now);
        if (opened) next.add(key);
        else next.delete(key);
        return next;
      }),
  };

  function add(line: LooseLine) {
    const added = addLoose(draft, line);
    setDraft(() => added.draft);
    setLoose(loose.filter((l) => l !== line));
    show(added.key);
  }

  function save() {
    const wrong = problemOf(draft);
    setProblem(wrong?.text ?? null);
    if (wrong) {
      if (wrong.exercise) show(wrong.exercise);
      else if (wrong.sheet) goToElement(`ficha-${wrong.sheet}`);
      return;
    }
    if (pending.length > 0 && !ask) return setAsk(true);
    setAsk(false);
    onSave();
  }

  const nitidez = legibility === null ? null : sharpness(legibility);
  return (
    <div className="space-y-5">
      <section className="rounded-card border border-accent-line bg-accent-soft px-4 py-3.5 text-sm text-fg" aria-label="Resultado da leitura">
        <p role="status">
          <strong className="font-semibold">Confira antes de salvar.</strong> {plural(draft.length, "ficha", "fichas")} e {plural(total, "exercício", "exercícios")}. Nada é salvo até você confirmar.
        </p>
        {read && total > 0 && (
          <>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${((total - doubtful) / total) * 100}%` }} />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
              <span>
                <strong className="num font-semibold text-fg">
                  {total - doubtful} de {total}
                </strong>{" "}
                sem dúvidas
              </span>
              {nitidez && (
                <span>
                  Nitidez da foto: <strong className={cn("font-semibold", nitidez.tone)}>{nitidez.text}</strong>
                </span>
              )}
            </p>
            {nitidez?.text === "difícil" && <p className="mt-1.5 text-[13px] text-muted">Se puder, tire outra foto mais de perto, de frente e com boa luz.</p>}
          </>
        )}
        {ON_DEVICE[from] && (
          <p className="mt-2 flex gap-1.5 text-xs text-muted">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent-bright" aria-hidden /> {ON_DEVICE[from]}
          </p>
        )}
        {pending.length > 0 && (
          <button type="button" onClick={() => goToElement(pending[0]!)} className={buttonClasses("secondary", "sm", "mt-3 min-h-10")}>
            <AlertTriangle className="size-3.5 text-warn" aria-hidden /> Ver {pending.length === 1 ? "o que falta conferir" : `a 1ª de ${pending.length} dúvidas`}
            <ChevronRight className="size-3.5" aria-hidden />
          </button>
        )}
      </section>

      {(original || pictures.some(Boolean)) && (
        <details className="rounded-card border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-fg">Ver a ficha original</summary>
          {pictures.map(
            (p, i) =>
              p && (
                <div key={p.url} className="mt-3 max-h-[70vh] overflow-auto rounded-xl border border-line bg-white" tabIndex={0} role="region" aria-label={`Página ${i + 1} da ficha original`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- imagem local, só na memória do aparelho */}
                  <img src={p.url} alt={`Página ${i + 1} da ficha original`} width={p.width} height={p.height} className="h-auto w-full min-w-[640px]" />
                </div>
              ),
          )}
          {original && <pre className="mt-3 max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-2 p-3 font-mono text-xs leading-relaxed text-muted">{original}</pre>}
        </details>
      )}

      {loose.length > 0 && (
        <details className="rounded-card border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-semibold text-fg">{plural(loose.length, "linha não reconhecida", "linhas não reconhecidas")}</summary>
          <p className="mt-2 text-xs text-dim">Costumam ser o nome da academia, a data ou recados. Se alguma for um exercício, adicione.</p>
          <ul className="mt-1 divide-y divide-line">
            {loose.map((l) => (
              <li key={`${l.line}-${l.text}`} className="flex items-center gap-2 py-1">
                <span className="min-w-0 flex-1 break-words font-mono text-xs text-muted">{l.text}</span>
                <button type="button" onClick={() => add(l)} className={buttonClasses("ghost", "sm", "min-h-10 shrink-0 text-accent-bright")} aria-label={`Adicionar como exercício: ${l.text.slice(0, 60)}`}>
                  <Plus className="size-3.5" aria-hidden /> Adicionar
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {draft.map((sheet, i) => {
        const twin = twins[i];
        return (
          <section key={sheet.key} id={`ficha-${sheet.key}`} className="scroll-mt-24 space-y-3 rounded-card border border-line bg-surface p-3.5 sm:p-4" aria-label={`Ficha ${sheet.name}`}>
            <SheetHeader sheet={sheet} removable={draft.length > 1} startOpen={!read} onChange={(patch) => updateSheet(sheet.key, patch)} onRemove={() => setDraft((d) => d.filter((s) => s.key !== sheet.key))} />
            {twin && (
              <div className="space-y-2.5 rounded-2xl border border-warn/40 bg-warn-soft px-3.5 py-3 text-[13px] text-fg">
                <p className="flex gap-2">
                  <FileStack className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
                  <span>
                    {twin.where === "importacao" ? (
                      <>Tem os mesmos exercícios de “{twin.name}”, desta importação. A mesma página pode ter sido lida duas vezes.</>
                    ) : (
                      <>
                        Você já tem uma ficha com estes exercícios:{" "}
                        <Link href={`/treino/fichas/${twin.id}`} className="font-semibold text-accent-bright underline-offset-2 hover:underline">
                          {twin.name}
                        </Link>
                        . Ao salvar, esta entra como outra ficha, e a atual continua como está.
                      </>
                    )}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {draft.length > 1 && (
                    <button type="button" onClick={() => setDraft((d) => d.filter((s) => s.key !== sheet.key))} className={buttonClasses("secondary", "sm", "min-h-10")}>
                      Não importar esta
                    </button>
                  )}
                  <button type="button" onClick={() => updateSheet(sheet.key, { keep: true })} className={buttonClasses("ghost", "sm", "min-h-10")}>
                    Importar assim mesmo
                  </button>
                </div>
              </div>
            )}
            <ol className="space-y-2">
              {sheet.exercises.map((ex, n) => {
                const situation = checks[i]![n]!;
                return (
                  <ExerciseCard
                    key={ex.key}
                    exercise={ex}
                    index={n}
                    sheet={{ name: sheet.name, count: sheet.exercises.length }}
                    others={draft.filter((s) => s.key !== sheet.key).map((s) => ({ key: s.key, name: s.name }))}
                    situation={situation}
                    joinable={situation.kind === "repetido" && canJoin(sheet.exercises[situation.of]!, ex)}
                    open={open.has(ex.key)}
                    read={read}
                    picture={(ex.strip && pictures[ex.strip.page]) ?? null}
                    library={library}
                    actions={actions}
                  />
                );
              })}
            </ol>
            <button
              type="button"
              onClick={() => {
                const added = emptyExercise();
                updateSheet(sheet.key, { exercises: [...sheet.exercises, added] });
                show(added.key);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold text-accent-bright hover:bg-accent-soft"
            >
              <Plus className="size-4" aria-hidden /> Adicionar exercício
            </button>
          </section>
        );
      })}

      <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
        {more}
        {draft.length < MAX_SHEETS && (
          <button
            type="button"
            onClick={() => {
              const added = emptySheet(draft);
              setDraft((d) => [...d, added]);
              show(added.exercises[0]!.key);
            }}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong text-[15px] font-semibold text-muted hover:border-accent-line hover:text-fg"
          >
            <Plus className="size-4" aria-hidden /> Adicionar outra ficha
          </button>
        )}
      </div>

      <div className="sticky bottom-[calc(80px+env(safe-area-inset-bottom))] z-20 space-y-2.5 rounded-[1.25rem] border border-line-strong bg-surface-2/95 p-3 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-xl lg:bottom-5">
        {(problem ?? error) && (
          <p role="alert" className="flex gap-2 px-1 text-[13px] text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {problem ?? error}
          </p>
        )}
        {ask && pending.length > 0 ? (
          <>
            <p role="alert" className="px-1 text-[13px] text-fg">
              Ainda há {plural(pending.length, "dúvida", "dúvidas")} para conferir. Você também pode corrigir depois, na própria ficha.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setAsk(false);
                  goToElement(pending[0]!);
                }}
                className={buttonClasses("secondary", "md", "h-12 flex-1 px-3")}
              >
                Conferir
              </button>
              <button type="button" onClick={save} disabled={saving} className={buttonClasses("primary", "md", "h-12 flex-[1.4] px-3")}>
                Salvar assim mesmo
              </button>
            </div>
          </>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={onBack} className={buttonClasses("ghost", "md", "h-12 px-4")}>
              Voltar
            </button>
            <button type="button" onClick={save} disabled={saving || draft.length === 0} className={buttonClasses("primary", "md", "h-12 flex-1")}>
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {saving ? "Salvando…" : draft.length === 1 ? "Salvar ficha" : `Salvar ${draft.length} fichas`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SheetHeader({ sheet, removable, startOpen, onChange, onRemove }: { sheet: DraftSheet; removable: boolean; startOpen: boolean; onChange: (patch: Partial<DraftSheet>) => void; onRemove: () => void }) {
  const [editing, setEditing] = useState(startOpen);
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1 px-1 pt-1.5">
          <h2 className="truncate text-lg font-semibold tracking-tight text-fg">{sheet.name || "Ficha sem nome"}</h2>
          {(sheet.focus || sheet.time) && <p className="truncate text-[13px] text-muted">{[sheet.focus, sheet.time].filter(Boolean).join(" · ")}</p>}
        </div>
        <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)} className={buttonClasses("ghost", "icon")} aria-label={`Editar nome, foco e horário de ${sheet.name || "ficha"}`}>
          <Pencil className="size-4" aria-hidden />
        </button>
        {removable && (
          <button type="button" onClick={onRemove} className={buttonClasses("ghost", "icon", "hover:text-danger")} aria-label={`Remover a ficha ${sheet.name}`}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {editing && (
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem]">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Nome da ficha</span>
            <input value={sheet.name} onChange={(e) => onChange({ name: e.target.value })} maxLength={80} required className={fieldClass} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Foco (opcional)</span>
            <input value={sheet.focus} onChange={(e) => onChange({ focus: e.target.value })} maxLength={160} className={fieldClass} placeholder="Ex.: Peito e tríceps" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-muted">Horário (opcional)</span>
            <input type="time" value={sheet.time} onChange={(e) => onChange({ time: e.target.value })} className={fieldClass} />
          </label>
        </div>
      )}
      <fieldset className="px-1">
        <legend className="mb-1.5 text-xs font-medium text-muted">Dias de treino (opcional)</legend>
        <div className="grid max-w-md grid-cols-7 gap-1 sm:gap-1.5">
          {WEEKDAY_OPTIONS.map((d) => {
            const day = Number(d.value);
            const on = sheet.weekdays.includes(day);
            return (
              <button
                key={d.value}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ weekdays: on ? sheet.weekdays.filter((x) => x !== day) : [...sheet.weekdays, day] })}
                className={cn("h-10 rounded-full text-[13px] font-semibold", on ? "bg-accent text-white" : "bg-surface-3 text-muted")}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
