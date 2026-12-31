import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { APP_NAME, BRAND, ECG_BLUE, ECG_BOX, ECG_GREEN, ECG_STROKE, FORMER_NAME, MARK_HEART, MARK_PULSE, MARK_STROKE, pulseStroke, SHOW_FORMER_NAME, WORDMARK } from "@/lib/brand";
import type { PeriodReport } from "@/lib/data/reports";
import { formatDateShort, formatDuration, weekdayOf, weekdayShort } from "@/lib/dates";
import { PERIOD, pdfSafe, reportHighlights } from "@/lib/reports";
import { changeDetail, EACH, favoriteDays } from "@/lib/training/evolution";
import { formatKg } from "@/lib/training/progress";
import { formatRecord } from "@/lib/training/records";

/**
 * Relatório em PDF (A4), feito no servidor só com texto, números e gráficos simples desenhados
 * (sem imagens externas), com a marca e a Times New Roman do app: ela é uma das fontes padrão do PDF e
 * cobre o português (acentos e cedilha).
 */

const A4 = { w: 595.28, h: 841.89 };
const M = 48;
const hex = (value: string) => {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const ACCENT = hex("#0260fd");
const GREEN = hex(BRAND.green);
const INK = hex(BRAND.navy);
const MUTED = hex("#353c78");
const LINE = hex("#c2defd");
const SOFT = hex("#e6f3fe");

/** Alto da primeira página: o coração, a divisória, o nome e o eletrocardiograma duplo, como nas telas. */
function letterhead(page: PDFPage, font: PDFFont, bold: PDFFont): void {
  const top = A4.h - 32;
  const mark = { x: M - 2, y: top, scale: 34 / 64 } as const;
  page.drawSvgPath(MARK_PULSE, { ...mark, borderColor: hex(BRAND.pulse), borderWidth: pulseStroke(MARK_STROKE) });
  page.drawSvgPath(MARK_HEART, { ...mark, borderColor: hex(BRAND.blue), borderWidth: MARK_STROKE });
  page.drawLine({ start: { x: M + 41, y: top - 5 }, end: { x: M + 41, y: top - 26 }, thickness: 0.7, color: LINE });
  const [size, x, y] = [16.5, M + 51, SHOW_FORMER_NAME ? top - 16.5 : top - 20.5];
  page.drawText(WORDMARK[0], { x, y, size, font: bold, color: INK });
  page.drawText(WORDMARK[1], { x: x + bold.widthOfTextAtSize(WORDMARK[0], size), y, size, font: bold, color: GREEN });
  if (SHOW_FORMER_NAME) page.drawText(`anteriormente ${FORMER_NAME}`, { x: x + 0.5, y: top - 26, size: 7, font, color: MUTED });
  const ecg = { x: A4.w - M - ECG_BOX.width * 0.4, y: top - 4, scale: 0.4, borderWidth: ECG_STROKE } as const;
  page.drawSvgPath(ECG_BLUE, { ...ecg, borderColor: hex(BRAND.blue) });
  page.drawSvgPath(ECG_GREEN, { ...ecg, borderColor: hex(BRAND.green) });
}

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
  const size = opts.size ?? 11.5;
  const font = opts.bold ? ctx.bold : ctx.font;
  const x = opts.x ?? M;
  const lines = wrap(value, font, size, opts.width ?? A4.w - M - x);
  for (const line of lines) {
    ensure(ctx, size + 4);
    ctx.page.drawText(line, { x, y: ctx.y - size, size, font, color: opts.color ?? INK });
    ctx.y -= size + (opts.gap ?? 4);
  }
}

/** Título de seção; `keep`: altura do que vem logo abaixo e deve ficar na mesma página. */
function heading(ctx: Ctx, value: string, keep = 40): void {
  ensure(ctx, 32 + keep);
  ctx.y -= 14;
  ctx.page.drawText(pdfSafe(value), { x: M, y: ctx.y - 12, size: 14, font: ctx.bold, color: INK });
  ctx.y -= 19;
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
      ctx.page.drawText(pdfSafe(it.label), { x, y: ctx.y - 9, size: 9.5, font: ctx.font, color: MUTED });
      ctx.page.drawText(pdfSafe(it.value), { x, y: ctx.y - 26, size: 15.5, font: ctx.bold, color: INK });
    });
    ctx.y -= 38;
  }
}

/** Gráfico de barras simples, com os valores escritos (o PDF não depende de cores para ser lido). `ahead`: dias que ainda não chegaram. */
function bars(ctx: Ctx, data: Array<{ label: string; value: number | null; ahead?: boolean }>, opts: { max: number; unit: string; band?: { from: number; to: number } }): void {
  const height = 106;
  ensure(ctx, height + 38);
  const top = ctx.y - 14;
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
      ctx.page.drawText(pdfSafe(label), { x: cx - ctx.font.widthOfTextAtSize(pdfSafe(label), 9) / 2, y: bottom + h + 3, size: 9, font: ctx.font, color: INK });
    } else if (!d.ahead) {
      ctx.page.drawText("-", { x: cx - 2, y: bottom + 3, size: 9, font: ctx.font, color: MUTED });
    }
    const l = pdfSafe(d.label);
    ctx.page.drawText(l, { x: cx - ctx.font.widthOfTextAtSize(l, 9) / 2, y: bottom - 12, size: 9, font: ctx.font, color: MUTED });
  });
  ctx.y = bottom - 22;
}

/** Linha da evolução em relação a uma base (tracejada), com o primeiro, o último e o maior valor escritos. */
function trend(ctx: Ctx, data: Array<{ label: string; value: number | null }>, base: number): void {
  const height = 96;
  ensure(ctx, height + 40);
  const top = ctx.y - 14;
  const bottom = top - height;
  const width = A4.w - 2 * M;
  const slot = width / Math.max(1, data.length);
  const values = data.flatMap((d) => d.value ?? []);
  const [lo, hi] = [Math.min(base, ...values), Math.max(base, ...values)];
  const room = Math.max(2, (hi - lo) * 0.12);
  const yOf = (v: number) => bottom + ((v - lo + room) / (hi - lo + 2 * room)) * height;
  const write = (value: string, x: number, y: number, color = INK) => ctx.page.drawText(pdfSafe(value), { x: x - ctx.font.widthOfTextAtSize(pdfSafe(value), 9) / 2, y, size: 9, font: ctx.font, color });
  ctx.page.drawLine({ start: { x: M, y: bottom }, end: { x: M + width, y: bottom }, thickness: 0.7, color: LINE });
  ctx.page.drawLine({ start: { x: M, y: yOf(base) }, end: { x: M + width, y: yOf(base) }, thickness: 0.8, color: MUTED, dashArray: [3, 3] });
  const points = data.flatMap((d, i) => (d.value === null ? [] : [{ x: M + i * slot + slot / 2, y: yOf(d.value), value: d.value }]));
  points.slice(1).forEach((p, i) => ctx.page.drawLine({ start: points[i]!, end: p, thickness: 1.6, color: ACCENT }));
  const written = new Set([0, points.length - 1, points.findIndex((p) => p.value === hi)]);
  points.forEach((p, i) => {
    ctx.page.drawCircle({ x: p.x, y: p.y, size: 2.2, color: ACCENT });
    if (written.has(i)) write(p.value.toLocaleString("pt-BR"), p.x, p.y + 5);
  });
  data.forEach((d, i) => write(d.label, M + i * slot + slot / 2, bottom - 12, MUTED));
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
      while (value.length > 1 && font.widthOfTextAtSize(value, 10) > max) value = `${value.slice(0, -2)}…`;
      ctx.page.drawText(value, { x: xs[i]!, y: ctx.y - 10, size: 10, font, color: bold ? MUTED : INK });
    });
    ctx.y -= 15;
    ctx.page.drawLine({ start: { x: M, y: ctx.y + 2 }, end: { x: A4.w - M, y: ctx.y + 2 }, thickness: 0.4, color: LINE });
  };
  row(header, true);
  for (const r of rows) row(r, false);
  ctx.y -= 4;
}

const caption = (ctx: Ctx, value: string) => {
  ensure(ctx, 165); // título e gráfico sempre na mesma página
  text(ctx, value, { size: 10, bold: true, color: MUTED });
};

const difference = (cur: number | null, prev: number | null, unit = ""): string => {
  if (cur === null || prev === null) return "";
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return " (igual)";
  return ` (${d > 0 ? "+" : ""}${d.toLocaleString("pt-BR")}${unit})`;
};

export async function renderReportPdf(report: PeriodReport, person: { firstName: string; hydrationGoalMl: number; sleep: { min: number; max: number }; minor: boolean }, generatedAt: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const { title } = PERIOD[report.period.kind];
  doc.setTitle(`${APP_NAME} · ${title} · ${report.period.label}`);
  doc.setAuthor(APP_NAME);
  doc.setCreator(APP_NAME);
  doc.setProducer(APP_NAME);
  doc.setLanguage("pt-BR");
  const ctx: Ctx = { doc, page: doc.addPage([A4.w, A4.h]), y: A4.h - M, font: await doc.embedFont(StandardFonts.TimesRoman), bold: await doc.embedFont(StandardFonts.TimesRomanBold), pages: [] };
  ctx.pages.push(ctx.page);
  const { current: c, previous: p, period } = report;
  // Conta nova: sem o período anterior no app, não há com o que comparar.
  const delta: typeof difference = (...args) => (report.comparable ? difference(...args) : "");
  const count = (v: number) => v.toLocaleString("pt-BR");

  letterhead(ctx.page, ctx.font, ctx.bold);
  ctx.page.drawText(pdfSafe(`${title} · ${period.label}`), { x: M, y: A4.h - 92, size: 21, font: ctx.bold, color: INK });
  ctx.page.drawText(pdfSafe(`${person.firstName} · ${period.complete ? "período completo" : `em andamento (${period.elapsedDays} de ${period.totalDays} dias)`} · gerado em ${generatedAt}`), {
    x: M,
    y: A4.h - 108,
    size: 10,
    font: ctx.font,
    color: MUTED,
  });
  ctx.y = A4.h - 116;

  heading(ctx, "Destaques");
  const highlights = reportHighlights(c, person.hydrationGoalMl, person.sleep);
  if (highlights.length === 0) text(ctx, "Sem registros neste período. Registre treinos, sono, água e check-ins para o relatório ganhar vida.", { color: MUTED });
  for (const h of highlights) text(ctx, `• ${h.text}`, { gap: 5 });

  heading(ctx, "Treino");
  const weeks = Math.max(1, report.daysUsed / 7);
  stats(ctx, [
    { label: "Treinos concluídos", value: `${c.sessionsDone}${c.sessionsPlanned ? ` de ${c.sessionsPlanned}` : ""}${delta(c.sessionsDone, p.sessionsDone)}` },
    { label: "Frequência semanal", value: `${(Math.round((c.sessionsDone / weeks) * 10) / 10).toLocaleString("pt-BR")} por semana` },
    { label: "Séries concluídas", value: `${count(c.setsDone)}${delta(c.setsDone, p.setsDone)}` },
    { label: "Repetições", value: `${count(report.repsDone)}${delta(report.repsDone, report.prevRepsDone)}` },
    { label: "Volume", value: `${count(c.volumeKg)} kg` },
    { label: "Séries cumpridas nos treinos", value: report.completion !== null ? `${report.completion}%` : "-" },
    { label: "Tempo de treino", value: c.trainingMinutes ? formatDuration(c.trainingMinutes) : "-" },
    { label: "Esforço médio", value: c.avgEffort !== null ? `${c.avgEffort.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/10` : "-" },
  ]);
  const each = EACH[period.bucket];
  const buckets = report.training.map((b) => ({ ...b, ahead: b.sessions === null }));
  if (period.kind === "semana") {
    const done = report.days.filter((d) => d.done).map((d) => `${weekdayShort(weekdayOf(d.date))} (${formatDateShort(d.date)})`);
    if (done.length > 0) text(ctx, `Dias de treino: ${done.join(", ")}.`, { size: 10.5, color: MUTED });
  } else {
    caption(ctx, `Treinos ${each}`);
    bars(ctx, buckets.map((b) => ({ label: b.label, value: b.sessions, ahead: b.ahead })), { max: Math.max(4, ...buckets.map((b) => b.sessions ?? 0)), unit: "" });
    const favorite = favoriteDays(report.weekdays);
    if (favorite) text(ctx, `Dias em que você mais treina: ${favorite}.`, { size: 10.5, color: MUTED });
  }
  if (report.repsDone > 0) {
    caption(ctx, `Repetições ${each}`);
    bars(ctx, buckets.map((b) => ({ label: b.label, value: b.ahead ? null : b.reps, ahead: b.ahead })), { max: Math.max(...buckets.map((b) => b.reps)), unit: "" });
  }

  heading(ctx, "Desempenho", 170);
  const known = report.performance.filter((v) => v !== null).length;
  if (report.changes.length === 0) {
    text(ctx, period.kind === "semana" ? "Ainda não há exercícios em comum com a semana anterior para comparar." : "Nenhum exercício repetido em dois treinos neste período.", { color: MUTED });
  } else {
    if (report.changesFrom === "comeco-do-periodo" && known >= 3) {
      caption(ctx, "Desempenho médio dos exercícios (100 = começo do período)");
      trend(ctx, report.training.map((b, i) => ({ label: b.label, value: report.performance[i] ?? null })), 100);
    }
    text(ctx, report.changesFrom === "periodo-anterior" ? `Melhor marca de cada exercício, em relação à ${PERIOD[period.kind].before}` : "Melhor marca de cada exercício, do primeiro ao último treino do período", { size: 10, bold: true, color: MUTED });
    table(
      ctx,
      ["Exercício", "Medida", "Mudança"],
      report.changes.slice(0, 10).map((ch) => [ch.name, changeDetail(ch), `${ch.percent > 0 ? "+" : ""}${ch.percent.toLocaleString("pt-BR")}%`]),
      [0.4, 0.46, 0.14],
    );
    text(ctx, "Cada exercício é comparado só com ele mesmo. Força estimada: cálculo aproximado a partir da carga e das repetições. Não faça testes de carga máxima sem a supervisão de um profissional.", { size: 9.5, color: MUTED });
  }

  heading(ctx, "Cargas e repetições por exercício");
  if (report.exercises.length === 0) text(ctx, "Nenhuma série registrada neste período.", { color: MUTED });
  else
    table(
      ctx,
      ["Exercício", "Séries", "Repetições", "Maior carga", "Força estimada", "Antes"],
      report.exercises.map((e) => [
        e.name,
        String(e.sets),
        e.reps > 0 ? count(e.reps) : "-",
        e.bestLoad !== null ? formatKg(e.bestLoad) : "-",
        e.bestE1rm !== null ? formatKg(e.bestE1rm) : "-",
        e.prevBestLoad !== null ? formatKg(e.prevBestLoad) : "-",
      ]),
      [0.36, 0.09, 0.13, 0.14, 0.16, 0.12],
    );

  heading(ctx, "Conquistas do período", 60);
  stats(ctx, [
    { label: "Dias ativos", value: `${report.activeDays} de ${report.daysUsed}${delta(report.activeDays, report.prevActiveDays)}` },
    { label: "Recordes pessoais", value: String(report.records.length) },
    // O programa de convites é só para adultos.
    ...(person.minor ? [] : [{ label: "Convites validados", value: String(report.invitesValidated) }]),
  ]);
  if (report.records.length > 12) text(ctx, `Os 12 recordes mais recentes, de ${count(report.records.length)} no período:`, { size: 10.5, color: MUTED });
  for (const r of report.records.slice(-12).reverse()) {
    text(ctx, `• ${formatDateShort(r.date)}: ${r.name}: ${formatRecord(r)}`, { size: 10.5 });
  }

  heading(ctx, "Recuperação e hábitos", 114);
  stats(ctx, [
    { label: "Sono médio", value: c.sleepAvgMin !== null ? formatDuration(c.sleepAvgMin) : "-" },
    { label: `Noites na faixa (${person.sleep.min}-${person.sleep.max} h)`, value: `${c.nightsInRange} de ${c.nightsLogged}` },
    { label: "Prontidão média", value: c.readinessAvg !== null ? `${Math.round(c.readinessAvg)}/100` : "-" },
    { label: "Água por dia (média)", value: c.hydrationAvgMl !== null ? `${(c.hydrationAvgMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L` : "-" },
    { label: "Dias na meta de água", value: `${c.hydrationDaysOnGoal} de ${c.hydrationDaysLogged}` },
    { label: "Hábitos cumpridos", value: c.habitsTarget > 0 ? `${Math.round((c.habitsDone / c.habitsTarget) * 100)}%` : "-" },
    { label: "Tarefas concluídas", value: String(c.tasksCompleted) },
    { label: "Dias de descanso", value: String(c.restDays) },
    { label: "Mobilidade", value: `${c.mobilityMinutes.toLocaleString("pt-BR")} min` },
  ]);
  if (period.kind === "semana" && report.sleepByDay.some((d) => d.hours !== null)) {
    caption(ctx, "Horas de sono por noite (faixa recomendada em destaque)");
    bars(ctx, report.sleepByDay.map((d) => ({ label: weekdayShort(weekdayOf(d.date)), value: d.hours })), { max: 12, unit: " h", band: { from: person.sleep.min, to: person.sleep.max } });
  }

  heading(ctx, "Sugestões");
  for (const s of report.suggestions) text(ctx, `• ${s.text}`, { gap: 5 });

  // Rodapé em todas as páginas.
  ctx.pages.forEach((pg, i) => {
    const note = pdfSafe(`Feito só com o que você registrou no ${APP_NAME}. Não é um documento médico.   Página ${i + 1} de ${ctx.pages.length}`);
    pg.drawText(note, { x: M, y: 26, size: 9, font: ctx.font, color: MUTED });
  });
  return doc.save();
}
