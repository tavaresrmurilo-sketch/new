/**
 * Números de saúde: peso, altura, sono e respostas do check-in.
 *
 * Com a criptografia ativa, ficam juntos num campo lacrado por pessoa e as colunas comuns ficam
 * vazias; desligada, ficam nas colunas comuns. Estas funções são o único caminho para gravar e ler
 * esses campos (tests/unit/data-crypto-uso.test.ts confere) e a conversão do que já existe está em
 * data-crypto-job.ts.
 *
 * Coluna comum preenchida é sempre a gravação mais recente: quem lacra esvazia as colunas, então ela
 * só aparece junto de um lacre se uma versão anterior do app gravou depois. Por isso ela vence.
 */
import { encryptionMode, openRow, sealFor, type Opened, type Sealed } from "./data-crypto";
import { sleepLogs, wellnessCheckins, type BodyNumbers, type CheckinNumbers, type Profile, type SleepNumbers } from "./db/schema";

type Field = { column: string; property: string; type: "real" | "smallint" | "integer" | "text" | "boolean"; empty: null | 0 | "" | false };
export type HealthGroup = { table: string; column: string; property: string; fields: readonly Field[] };

const BODY: HealthGroup = {
  table: "profiles",
  column: "body_sealed",
  property: "body",
  fields: [
    { column: "weight_kg", property: "weightKg", type: "real", empty: null },
    { column: "height_cm", property: "heightCm", type: "smallint", empty: null },
  ],
};
const SLEEP: HealthGroup = {
  table: "sleep_logs",
  column: "details_sealed",
  property: "details",
  fields: [
    { column: "bedtime", property: "bedtime", type: "text", empty: "" },
    { column: "wake_time", property: "wakeTime", type: "text", empty: "" },
    { column: "duration_min", property: "durationMin", type: "integer", empty: 0 },
    { column: "quality", property: "quality", type: "smallint", empty: 0 },
  ],
};
const CHECKIN: HealthGroup = {
  table: "wellness_checkins",
  column: "answers_sealed",
  property: "answers",
  fields: [
    { column: "energy", property: "energy", type: "smallint", empty: 0 },
    { column: "soreness", property: "soreness", type: "smallint", empty: 0 },
    { column: "mood", property: "mood", type: "smallint", empty: 0 },
    { column: "stress", property: "stress", type: "smallint", empty: 0 },
    { column: "pain", property: "pain", type: "boolean", empty: false },
  ],
};
export const HEALTH_GROUPS: readonly HealthGroup[] = [BODY, SLEEP, CHECKIN];

type Values = Record<string, unknown>;

/** Alguma coluna comum do grupo está preenchida? `name` diz se a linha usa nomes do banco ou do código. */
export function hasPlainNumbers(group: HealthGroup, row: Values, name: "column" | "property"): boolean {
  return group.fields.some((f) => row[f[name]] !== f.empty);
}

function columns<T extends object>(group: HealthGroup, owner: string, values: T) {
  const plain = Object.fromEntries(group.fields.map((f) => [f.property, (values as Values)[f.property]]));
  if (encryptionMode() !== "ativa" || !hasPlainNumbers(group, plain, "property")) return { ...plain, [group.property]: null };
  return { ...Object.fromEntries(group.fields.map((f) => [f.property, f.empty])), [group.property]: sealFor(owner)(plain) };
}

function open<R extends object>(group: HealthGroup, owner: string, row: R) {
  const { [group.property]: sealed, ...rest } = openRow(owner, row) as Values;
  return sealed && !hasPlainNumbers(group, rest, "property") ? { ...rest, ...(sealed as Values) } : rest;
}

/* Para gravar: as colunas do grupo no formato do modo atual (a outra forma fica sempre vazia). */
export const bodyColumns = (owner: string, values: BodyNumbers) => columns(BODY, owner, values) as BodyNumbers & { body: Sealed<BodyNumbers> | null };
export const sleepColumns = (owner: string, values: SleepNumbers) => columns(SLEEP, owner, values) as SleepNumbers & { details: Sealed<SleepNumbers> | null };
export const checkinColumns = (owner: string, values: CheckinNumbers) => columns(CHECKIN, owner, values) as CheckinNumbers & { answers: Sealed<CheckinNumbers> | null };

type SleepRow = typeof sleepLogs.$inferSelect;
type CheckinRow = typeof wellnessCheckins.$inferSelect;

/** O que as telas usam de cada noite e de cada check-in, para não trazer a linha inteira. As colunas do grupo e o lacre vêm sempre juntos. */
export const SLEEP_COLUMNS = {
  id: sleepLogs.id,
  date: sleepLogs.date,
  bedtime: sleepLogs.bedtime,
  wakeTime: sleepLogs.wakeTime,
  durationMin: sleepLogs.durationMin,
  quality: sleepLogs.quality,
  details: sleepLogs.details,
  notes: sleepLogs.notes,
};
export const CHECKIN_COLUMNS = {
  date: wellnessCheckins.date,
  energy: wellnessCheckins.energy,
  soreness: wellnessCheckins.soreness,
  mood: wellnessCheckins.mood,
  stress: wellnessCheckins.stress,
  pain: wellnessCheckins.pain,
  answers: wellnessCheckins.answers,
  painNotes: wellnessCheckins.painNotes,
  notes: wellnessCheckins.notes,
};

/* Para ler: a linha aberta, com os números no lugar de sempre e sem o campo lacrado. */
export const openProfile = (owner: string, row: Profile) => open(BODY, owner, row) as Omit<Opened<Profile>, "body">;
export const openSleep = <R extends Pick<SleepRow, keyof SleepNumbers | "details">>(owner: string, row: R) => open(SLEEP, owner, row) as Omit<Opened<R>, "details">;
export const openCheckin = <R extends Pick<CheckinRow, keyof CheckinNumbers | "answers">>(owner: string, row: R) => open(CHECKIN, owner, row) as Omit<Opened<R>, "answers">;

/** Só peso e altura do perfil. */
export function bodyOf(owner: string, row: Pick<Profile, "weightKg" | "heightCm" | "body">): BodyNumbers {
  const { weightKg, heightCm } = open(BODY, owner, { weightKg: row.weightKg, heightCm: row.heightCm, body: row.body }) as BodyNumbers;
  return { weightKg, heightCm };
}
