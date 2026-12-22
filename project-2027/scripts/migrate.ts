/**
 * Aplica as migrations do banco e atualiza o conteúdo embutido (biblioteca de exercícios e
 * receitas). Idempotente: pode rodar a cada deploy (é chamado pelo "vercel-build").
 *
 *   DATABASE_URL=... npm run db:migrate
 *
 * Usa DATABASE_URL_UNPOOLED (conexão direta) quando existir; senão, DATABASE_URL.
 */
import path from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { currentKeyId, dataKeyProblem, encryptionMode } from "../src/lib/data-crypto";
import { poolOptions } from "../src/lib/db/pool";
import * as schema from "../src/lib/db/schema";
import { computeRecipeTags, recipeTraits } from "../src/lib/nutrition/engine";
import { RECIPE_LIBRARY } from "../src/lib/nutrition/recipe-library";
import { EXERCISE_LIBRARY } from "../src/lib/training/exercise-library";

async function main() {
  // Migrations pela conexão direta (sem o PgBouncer da Neon), quando disponível.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.log("[migrate] DATABASE_URL não definida — pulando migrations (configure-a na Vercel).");
    return;
  }
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  const pool = new Pool(poolOptions(url, { serverless: false }));
  const db = drizzle({ client: pool, schema });
  const close = () => pool.end();
  await migrate(db, { migrationsFolder });
  console.log("[migrate] migrations aplicadas");

  // Uma versão sem a chave dos dados deixaria conteúdo ilegível no ar: melhor não publicar.
  if (process.env.VERCEL_ENV === "production") {
    const problem = dataKeyProblem(await db.select().from(schema.dataKeys));
    if (problem) throw new Error(problem);
  }
  // A partir desta versão a chave atual abre dados novos: fica registrada como em uso.
  const kid = encryptionMode() === "ativa" ? currentKeyId() : null;
  if (kid) await db.insert(schema.dataKeys).values({ kid }).onConflictDoUpdate({ target: schema.dataKeys.kid, set: { retiredAt: null } });

  // Biblioteca de exercícios (user_id = null).
  for (const ex of EXERCISE_LIBRARY) {
    await db
      .insert(schema.exercises)
      .values({
        userId: null,
        slug: ex.slug,
        name: ex.name,
        muscleGroup: ex.muscleGroup,
        category: ex.category,
        equipment: ex.equipment,
        instructions: ex.instructions,
        safetyTips: ex.safetyTips,
        benefit: ex.benefit,
        measure: ex.measure,
      })
      .onConflictDoUpdate({
        target: schema.exercises.slug,
        set: {
          name: sql`excluded.name`,
          muscleGroup: sql`excluded.muscle_group`,
          category: sql`excluded.category`,
          equipment: sql`excluded.equipment`,
          instructions: sql`excluded.instructions`,
          safetyTips: sql`excluded.safety_tips`,
          benefit: sql`excluded.diving_benefit`,
          measure: sql`excluded.measure`,
        },
      });
  }
  console.log(`[migrate] ${EXERCISE_LIBRARY.length} exercícios da biblioteca atualizados`);

  // Biblioteca de receitas (user_id = null).
  for (const r of RECIPE_LIBRARY) {
    await db
      .insert(schema.recipes)
      .values({
        userId: null,
        slug: r.slug,
        title: r.title,
        description: r.description,
        slots: r.slots,
        prepMinutes: r.prepMinutes,
        difficulty: r.difficulty,
        servings: r.servings,
        ingredients: r.ingredients,
        steps: r.steps,
        substitutions: r.substitutions,
        tags: computeRecipeTags(r, r.tags),
        allergens: recipeTraits(r).allergens,
        tips: r.tips,
        source: "app",
      })
      .onConflictDoUpdate({
        target: schema.recipes.slug,
        set: {
          title: sql`excluded.title`,
          description: sql`excluded.description`,
          slots: sql`excluded.slots`,
          prepMinutes: sql`excluded.prep_minutes`,
          difficulty: sql`excluded.difficulty`,
          servings: sql`excluded.servings`,
          ingredients: sql`excluded.ingredients`,
          steps: sql`excluded.steps`,
          substitutions: sql`excluded.substitutions`,
          tags: sql`excluded.tags`,
          allergens: sql`excluded.allergens`,
          tips: sql`excluded.tips`,
        },
      });
  }
  console.log(`[migrate] ${RECIPE_LIBRARY.length} receitas da biblioteca atualizadas`);

  // Controle de versões: o build da Vercel registra o commit publicado (uma vez por commit).
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  if (sha) {
    try {
      const title = (process.env.VERCEL_GIT_COMMIT_MESSAGE ?? "").split("\n")[0]!.trim().slice(0, 200) || "Sem descrição";
      await db
        .insert(schema.appReleases)
        .values({ commitSha: sha, version: sha.slice(0, 7), title, environment: process.env.VERCEL_ENV ?? "production", branch: process.env.VERCEL_GIT_COMMIT_REF ?? null })
        .onConflictDoNothing({ target: schema.appReleases.commitSha });
      console.log(`[migrate] versão ${sha.slice(0, 7)} registrada`);
    } catch (error) {
      // O registro da versão nunca impede o deploy.
      console.warn("[migrate] não foi possível registrar a versão:", error instanceof Error ? error.message : error);
    }
  }
  await close();
}

main().catch((error) => {
  console.error("[migrate] falhou:", error);
  process.exit(1);
});
