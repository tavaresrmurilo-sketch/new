import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { getTableColumns, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { PROTECTED_COLUMNS } from "@/lib/data-crypto";
import * as schema from "@/lib/db/schema";

const SRC = path.resolve(import.meta.dirname, "../../src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}
const sources = files(SRC).map((file) => ({ file: path.relative(SRC, file), text: readFileSync(file, "utf8") }));

/** Colunas protegidas como aparecem no código: "journalEntries.content". */
const properties = Object.entries(schema).flatMap(([variable, table]) => {
  if (!is(table, PgTable)) return [];
  const { name } = getTableConfig(table);
  return Object.entries(getTableColumns(table))
    .filter(([, column]) => PROTECTED_COLUMNS.some((c) => c.table === name && c.column === column.name))
    .map(([property]) => ({ variable, property }));
});

describe("uso das colunas protegidas", () => {
  it("cada declaração usa o nome real da tabela e da coluna", () => {
    // Um nome trocado mudaria a chave derivada e a conversão procuraria a coluna errada.
    expect(properties).toHaveLength(PROTECTED_COLUMNS.length);
    expect(new Set(PROTECTED_COLUMNS.map((c) => `${c.table}.${c.column}`)).size).toBe(PROTECTED_COLUMNS.length);
  });

  it("cobre diário, conversas, saúde e suporte com chave por pessoa", () => {
    const byOwner = PROTECTED_COLUMNS.filter((c) => c.byOwner).map((c) => `${c.table}.${c.column}`);
    expect(byOwner.sort()).toEqual(
      [
        "ai_conversations.title",
        "ai_memories.content",
        "ai_messages.actions",
        "ai_messages.content",
        "ai_pending_actions.payload",
        "ai_pending_actions.result",
        "ai_pending_actions.summary",
        "journal_entries.content",
        "journal_entries.tags",
        "journal_entries.title",
        "profiles.body_sealed",
        "profiles.limitations",
        "rest_days.notes",
        "sleep_logs.details_sealed",
        "sleep_logs.notes",
        "support_messages.body",
        "support_tickets.subject",
        "wellness_checkins.answers_sealed",
        "wellness_checkins.notes",
        "wellness_checkins.pain_notes",
      ].sort(),
    );
  });

  it("nenhuma consulta compara, ordena ou agrupa por texto cifrado", () => {
    const names = properties.map((p) => `${p.variable}\\.${p.property}`).join("|");
    const operators = "eq|ne|like|ilike|notLike|notIlike|inArray|notInArray|gt|gte|lt|lte|between|asc|desc|min|max|countDistinct|groupBy|orderBy|arrayContains|arrayOverlaps";
    const compare = new RegExp(`\\b(?:${operators})\\(\\s*(?:\\w+\\.)?(?:${names})\\b`);
    const raw = new RegExp(`\\$\\{(?:\\w+\\.)?(?:${names})\\}`);
    const problems = sources.flatMap(({ file, text }) =>
      text.split("\n").flatMap((line, i) => {
        if (compare.test(line)) return [`${file}:${i + 1} ${line.trim()}`];
        // Único uso em SQL: "a avaliação tem comentário?" (vazio nunca é cifrado).
        if (raw.test(line) && !line.includes("coalesce(${appRatings.comment}, '') <> ''")) return [`${file}:${i + 1} ${line.trim()}`];
        return [];
      }),
    );
    expect(problems).toEqual([]);
    // O próprio teste precisa reconhecer um uso errado.
    expect(compare.test('.where(eq(habits.name, "Beber água"))')).toBe(true);
    expect(compare.test(".orderBy(asc(t.tasks.title))")).toBe(true);
    expect(raw.test("sql`lower(${events.title})`")).toBe(true);
  });

  it("números de saúde só passam por lib/health-numbers", () => {
    // Com a criptografia ativa as colunas comuns ficam vazias: ler direto mostraria zeros.
    const direct = /\} = (?:sleepLogs|wellnessCheckins)\b|\b(?:sleepLogs\.(?:bedtime|wakeTime|durationMin|quality)|wellnessCheckins\.(?:energy|soreness|mood|stress|pain)|profile\??\.(?:weightKg|heightCm|body)|(?:bedtime|wake_time|duration_min|soreness|weight_kg|height_cm|details_sealed|answers_sealed|body_sealed)\b.*\bfrom\b)/;
    const problems = sources
      .filter(({ file }) => !["lib/db/schema.ts", "lib/health-numbers.ts"].includes(file))
      .flatMap(({ file, text }) => text.split("\n").flatMap((line, i) => (direct.test(line) ? [`${file}:${i + 1} ${line.trim()}`] : [])));
    expect(problems).toEqual([]);
    expect(direct.test("gte(sleepLogs.durationMin, 60)")).toBe(true);
    expect(direct.test("const { date, bedtime } = sleepLogs;")).toBe(true);
    // Quem lê as linhas dessas tabelas (inteiras ou só as colunas do módulo) abre com as funções dele.
    const readers = sources.filter(({ text }) => /\.select\((?:SLEEP_COLUMNS|CHECKIN_COLUMNS)?\)\s*\.from\((?:t\.)?(?:sleepLogs|wellnessCheckins)\)/.test(text));
    expect(readers.map((r) => r.file).sort()).toEqual(["app/api/export/route.ts", "lib/data/recovery.ts"]);
    for (const { file, text } of readers) expect(text, file).toMatch(/import \{[^}]*openCheckin[^}]*openSleep[^}]*\} from "@\/lib\/health-numbers"/);
  });

  it("nada disso entra no navegador", () => {
    const client = sources.filter(({ text }) => /^["']use client["']/.test(text.trimStart()));
    expect(client.length).toBeGreaterThan(20);
    expect(client.filter(({ text }) => /from "@\/lib\/data-crypto/.test(text) || /import (?!type)[^;]*from "@\/lib\/db/.test(text)).map((c) => c.file)).toEqual([]);
  });
});
