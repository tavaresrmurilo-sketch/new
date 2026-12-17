import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import type { PeriodReport } from "@/lib/data/reports";
import { formatDateShort, formatDuration, weekdayOf, weekdayShort } from "@/lib/dates";
import { pdfSafe, reportHighlights } from "@/lib/reports";
import { formatKg } from "@/lib/training/progress";

/**
 * Relatório em PDF (A4), feito no servidor só com texto, números e gráficos simples desenhados
 * (sem imagens externas). As fontes padrão do PDF cobrem o português (acentos e cedilha).
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 48;
const ACCENT = rgb(0.031, 0.502, 0.541); // #08808a
const INK = rgb(0.09, 0.1, 0.12);
const MUTED = rgb(0.38, 0.41, 0.45);
const LINE = rgb(0.86, 0.88, 0.9);
const SOFT = rgb(0.93, 0.97, 0.97);

type Ctx = { doc: PDFDocument; page: PDFPage; y: number; font: PDFFont; bold: PDFFont; pages: PDFPage[] };

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) line = next;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

function newPage(ctx: Ctx): void {
  ctx.page = ctx.doc.addPage([A4.w, A4.h]);
  ctx.pages.push(ctx.page);
  ctx.y = A4.h - M;
}

function ensure(ctx: Ctx, height: number): void {
  if (ctx.y - height < M + 24) newPage(ctx);
}

function text(ctx: Ctx, value: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; x?: number; width?: number; gap?: number } = {}): void {
  const size = opts.size ?? 10.5;
  const font = opts.bold ? ctx.bold : ctx.font;
  const x = opts.x ?? M;
  const lines = wrap(value, font, size, opts.width ?? A4.w - M - x);
  for (const line of lines) {
    ensure(ctx, size + 4);
    ctx.page.drawText(line, { x, y: ctx.y - size, size, font, color: opts.color ?? INK });
    ctx.y -= size + (opts.gap ?? 4);
  }
}

function heading(ctx: Ctx, value: string): void {
  ensure(ctx, 40);
  ctx.y -= 14;
  ctx.page.drawText(pdfSafe(value.toUpperCase()), { x: M, y: ctx.y - 11, size: 11, font: ctx.bold, color: ACCENT });
  ctx.y -= 17;
  ctx.page.drawLine({ start: { x: M, y: ctx.y }, end: { x: A4.w - M, y: ctx.y }, thickness: 0.7, color: LINE });
  ctx.y -= 8;
}

/** Grade de números (rótulo pequeno em cima, valor em destaque). */
function stats(ctx: Ctx, items: Array<{ label: string; value: string }>, cols = 3): void {
  const colW = (A4.w - 2 * M) / cols;
  for (let i = 0; i < items.length; i += cols) {
    ensure(ctx, 38);
    items.slice(i, i + cols).forEach((it, j) => {
      const x = M + j * colW;
      ctx.page.drawText(pdfSafe(it.label), { x, y: ctx.y - 9, size: 8.5, font: ctx.font, color: MUTED });
      ctx.page.drawText(pdfSafe(it.value), { x, y: ctx.y - 25, size: 14, font: ctx.bold, color: INK });
    });
    ctx.y -= 38;
  }
}

/** Gráfico de barras simples, com os valores escritos (o PDF não depende de cores para ser lido). */
function bars(ctx: Ctx, data: Array<{ label: string; value: number | null }>, opts: { max: number; unit: string; band?: { from: number; to: number } }): void {
  const height = 110;
  ensure(ctx, height + 30);
  const top = ctx.y - 6;
  const bottom = top - height;
  const width = A4.w - 2 * M;
  const slot = width / Math.max(1, data.length);
  const scale = (v: number) => (Math.min(v, opts.max) / opts.max) * height;
  if (opts.band) {
    ctx.page.drawRectangle({ x: M, y: bottom + scale(opts.band.from), width, height: scale(opts.band.to) - scale(opts.band.from), color: SOFT });
  }
  ctx.page.drawLine({ start: { x: M, y: bottom }, end: { x: M + width, y: bottom }, thickness: 0.7, color: LINE });
  data.forEach((d, i) => {
    const cx = M + i * slot + slot / 2;
    const bw = Math.min(28, slot * 0.55);
    if (d.value !== null && d.value > 0) {
      const h = scale(d.value);
      ctx.page.drawRectangle({ x: cx - bw / 2, y: bottom, width: bw, height: h, color: ACCENT });
      const label = `${d.value.toLocaleString("pt-BR")}${opts.unit}`;
      ctx.page.drawText(pdfSafe(label), { x: cx - ctx.font.widthOfTextAtSize(pdfSafe(label), 8) / 2, y: bottom + h + 3, size: 8, font: ctx.font, color: INK });
    } else {
      ctx.page.drawText("-", { x: cx - 2, y: bottom + 3, size: 8, font: ctx.font, color: MUTED });
    }
    const l = pdfSafe(d.label);
    ctx.page.drawText(l, { x: cx - ctx.font.widthOfTextAtSize(l, 8) / 2, y: bottom - 12, size: 8, font: ctx.font, color: MUTED });
  });
  ctx.y = bottom - 22;
}

function table(ctx: Ctx, header: string[], rows: string[][], widths: number[]): void {
  const total = A4.w - 2 * M;
  const xs = widths.reduce<number[]>((acc, w, i) => [...acc, i === 0 ? M : acc[i - 1]! + widths[i - 1]! * total], []);
  const row = (cells: string[], bold: boolean) => {
    ensure(ctx, 18);
    cells.forEach((c, i) => {
      const font = bold ? ctx.bold : ctx.font;
      let value = pdfSafe(c);
      const max = widths[i]! * total - 6;
      while (value.length > 1 && font.widthOfTextAtSize(value, 9) > max) value = `${value.slice(0, -2)}…`;
      ctx.page.drawText(value, { x: xs[i]!, y: ctx.y - 10, size: 9, font, color: bold ? MUTED : INK });
    });
    ctx.y -= 15;
    ctx.page.drawLine({ start: { x: M, y: ctx.y + 2 }, end: { x: A4.w - M, y: ctx.y + 2 }, thickness: 0.4, color: LINE });
  };
  row(header, true);
  for (const r of rows) row(r, false);
  ctx.y -= 4;
}

const delta = (cur: number | null, prev: number | null, unit = ""): string => {
  if (cur === null || prev === null) return "";
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return " (igual)";
  return ` (${d > 0 ? "+" : ""}${d.toLocaleString("pt-BR")}${unit})`;
};

export async function renderReportPdf(report: PeriodReport, person: { firstName: string; hydrationGoalMl: number; sleep: { min: number; max: number } }, generatedAt: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const title = report.period.kind === "mes" ? "Relatório mensal" : "Relatório semanal";
  doc.setTitle(`PROJECT 2027 · ${title} · ${report.period.label}`);
  doc.setAuthor("PROJECT 2027");
  doc.setCreator("PROJECT 2027");
  doc.setProducer("PROJECT 2027");
  doc.setLanguage("pt-BR");
  const ctx: Ctx = { doc, page: doc.addPage([A4.w, A4.h]), y: A4.h - M, font: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), pages: [] };
  ctx.pages.push(ctx.page);
  const { current: c, previous: p, period } = report;

  // Cabeçalho.
  ctx.page.drawRectangle({ x: 0, y: A4.h - 92, width: A4.w, height: 92, color: rgb(0.02, 0.02, 0.03) });
  ctx.page.drawText("PROJECT 2027", { x: M, y: A4.h - 40, size: 12, font: ctx.bold, color: rgb(0.25, 0.88, 0.82) });
  ctx.page.drawText(pdfSafe(`${title} · ${period.label}`), { x: M, y: A4.h - 64, size: 18, font: ctx.bold, color: rgb(1, 1, 1) });
  ctx.page.drawText(pdfSafe(`${person.firstName} · ${period.complete ? "período completo" : `em andamento (${period.elapsedDays} de ${period.totalDays} dias)`} · gerado em ${generatedAt}`), {
    x: M,
    y: A4.h - 82,
    size: 9,
    font: ctx.font,
    color: rgb(0.75, 0.78, 0.8),
  });
  ctx.y = A4.h - 110;

  heading(ctx, "Destaques");
  const highlights = reportHighlights(c, person.hydrationGoalMl, person.sleep);
  if (highlights.length === 0) text(ctx, "Sem registros neste período. Registre treinos, sono, água e check-ins para o relatório ganhar vida.", { color: MUTED });
  for (const h of highlights) text(ctx, `• ${h.text}`, { gap: 5 });

  heading(ctx, "Treino");
  const weeks = Math.max(1, period.elapsedDays / 7);
  stats(ctx, [
    { label: "Treinos concluídos", value: `${c.sessionsDone}${c.sessionsPlanned ? ` de ${c.sessionsPlanned}` : ""}${delta(c.sessionsDone, p.sessionsDone)}` },
    { label: "Frequência semanal", value: `${(Math.round((c.sessionsDone / weeks) * 10) / 10).toLocaleString("pt-BR")} por semana` },
    { label: "Séries concluídas", value: `${c.setsDone}${delta(c.setsDone, p.setsDone)}` },
    { label: "Volume", value: `${c.volumeKg.toLocaleString("pt-BR")} kg` },
    { label: "Tempo de treino", value: c.trainingMinutes ? formatDuration(c.trainingMinutes) : "-" },
    { label: "Esforço médio", value: c.avgEffort !== null ? `${c.avgEffort.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/10` : "-" },
  ]);
  if (period.kind === "mes" && report.weekly.length > 0) {
    ensure(ctx, 165); // título e gráfico sempre na mesma página
    text(ctx, "Treinos por semana", { size: 9, bold: true, color: MUTED });
    bars(ctx, report.weekly.map((w) => ({ label: formatDateShort(w.weekStart), value: w.sessions })), { max: Math.max(4, ...report.weekly.map((w) => w.sessions)), unit: "" });
  }

  heading(ctx, "Evolução dos exercícios");
  if (report.exercises.length === 0) text(ctx, "Nenhuma série com carga registrada neste período.", { color: MUTED });
  else
    table(
      ctx,
      ["Exercício", "Séries", "Maior carga", "Força estimada", "Período anterior"],
      report.exercises.map((e) => [e.name, String(e.sets), e.bestLoad !== null ? formatKg(e.bestLoad) : "-", e.bestE1rm !== null ? formatKg(e.bestE1rm) : "-", e.prevBestLoad !== null ? formatKg(e.prevBestLoad) : "-"]),
      [0.4, 0.1, 0.16, 0.17, 0.17],
    );

  heading(ctx, "Conquistas do período");
  stats(ctx, [
    { label: "Dias ativos", value: `${report.activeDays} de ${period.elapsedDays}${delta(report.activeDays, report.prevActiveDays)}` },
    { label: "Recordes pessoais", value: String(report.records.length) },
    { label: "Convites validados", value: String(report.invitesValidated) },
  ]);
  for (const r of report.records.slice(0, 12)) {
    const value = r.kind === "carga" ? formatKg(r.value) : r.kind === "tempo" ? `${r.value} s` : `${r.value} repetições`;
    text(ctx, `• ${formatDateShort(r.date)}: ${r.name}: ${value} (antes ${r.kind === "carga" ? formatKg(r.previous) : r.previous})`, { size: 9.5 });
  }

  heading(ctx, "Recuperação e hábitos");
  stats(ctx, [
    { label: "Sono médio", value: c.sleepAvgMin !== null ? formatDuration(c.sleepAvgMin) : "-" },
    { label: `Noites na faixa (${person.sleep.min}-${person.sleep.max} h)`, value: `${c.nightsInRange} de ${c.nightsLogged}` },
    { label: "Prontidão média", value: c.readinessAvg !== null ? `${Math.round(c.readinessAvg)}/100` : "-" },
    { label: "Água por dia (média)", value: c.hydrationAvgMl !== null ? `${(c.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L` : "-" },
    { label: "Dias na meta de água", value: `${c.hydrationDaysOnGoal} de ${c.hydrationDaysLogged}` },
    { label: "Hábitos cumpridos", value: c.habitsTarget > 0 ? `${Math.round((c.habitsDone / c.habitsTarget) * 100)}%` : "-" },
    { label: "Tarefas concluídas", value: String(c.tasksCompleted) },
    { label: "Dias de descanso", value: String(c.restDays) },
    { label: "Mobilidade", value: `${c.mobilityMinutes} min` },
  ]);
  if (period.kind === "semana" && report.sleepByDay.some((d) => d.hours !== null)) {
    ensure(ctx, 165);
    text(ctx, "Horas de sono por noite (faixa recomendada em destaque)", { size: 9, bold: true, color: MUTED });
    bars(ctx, report.sleepByDay.map((d) => ({ label: weekdayShort(weekdayOf(d.date)), value: d.hours })), { max: 12, unit: " h", band: { from: person.sleep.min, to: person.sleep.max } });
  }

  heading(ctx, "Sugestões");
  for (const s of report.suggestions) text(ctx, `• ${s.text}`, { gap: 5 });

  // Rodapé em todas as páginas.
  ctx.pages.forEach((pg, i) => {
    const note = pdfSafe(`Feito só com o que você registrou no PROJECT 2027. Não é um documento médico.   Página ${i + 1} de ${ctx.pages.length}`);
    pg.drawText(note, { x: M, y: 26, size: 8, font: ctx.font, color: MUTED });
  });
  return doc.save();
}
