import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { profiles, shareLinks, users } from "@/lib/db/schema";
import { zonedNow } from "@/lib/dates";
import { ageOn, isMinorOrUnknown } from "@/lib/profile-options";

/**
 * Links de acesso do profissional (personal, professor) às fichas de treino. O token
 * (32 bytes aleatórios) aparece uma única vez para a pessoa; no banco fica só o hash SHA-256.
 * O link expõe apenas o nome, o nível, o local de treino, as fichas e o histórico de treinos (com as
 * observações escritas ao concluir o treino, menos as de adolescentes).
 */

export const MAX_ACTIVE_LINKS = 5;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function newShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type ResolvedShareLink = {
  id: string;
  userId: string;
  label: string;
  expiresAt: Date;
  athleteName: string;
  experienceLevel: string;
  trainingPlace: string;
  /** Equipamentos informados pela pessoa (para o profissional ver o que dá para fazer). */
  equipment: string[];
  timezone: string;
  /** Observações pessoais do histórico: não aparecem para o profissional quando a conta é de menor de idade. */
  showNotes: boolean;
};

/** Confere o token (formato, hash, validade e revogação) e registra o último acesso. */
export async function resolveShareLink(token: string): Promise<ResolvedShareLink | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const now = new Date();
  const [row] = await db
    .select({
      id: shareLinks.id,
      userId: shareLinks.userId,
      label: shareLinks.label,
      expiresAt: shareLinks.expiresAt,
      lastUsedAt: shareLinks.lastUsedAt,
      athleteName: users.name,
      experienceLevel: profiles.experienceLevel,
      trainingPlace: profiles.trainingPlace,
      equipment: profiles.equipment,
      timezone: profiles.timezone,
      birthDate: users.birthDate,
    })
    .from(shareLinks)
    .innerJoin(users, eq(users.id, shareLinks.userId))
    .innerJoin(profiles, eq(profiles.userId, shareLinks.userId))
    .where(and(eq(shareLinks.tokenHash, hashShareToken(token)), isNull(shareLinks.revokedAt), gt(shareLinks.expiresAt, now), isNull(users.suspendedAt)))
    .limit(1);
  if (!row) return null;
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > 5 * 60_000) {
    await db.update(shareLinks).set({ lastUsedAt: now }).where(eq(shareLinks.id, row.id));
  }
  const { lastUsedAt: _lastUsedAt, birthDate, ...link } = row;
  return { ...link, showNotes: !isMinorOrUnknown(ageOn(birthDate, zonedNow(link.timezone, now).date)) };
}

export async function listActiveShareLinks(userId: string) {
  return db
    .select({ id: shareLinks.id, label: shareLinks.label, expiresAt: shareLinks.expiresAt, lastUsedAt: shareLinks.lastUsedAt, createdAt: shareLinks.createdAt })
    .from(shareLinks)
    .where(and(eq(shareLinks.userId, userId), isNull(shareLinks.revokedAt), gt(shareLinks.expiresAt, new Date())))
    .orderBy(desc(shareLinks.createdAt));
}
