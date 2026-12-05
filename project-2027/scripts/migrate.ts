/**
 * Aplica as migrations do banco e atualiza o conteúdo embutido (biblioteca de exercícios e
 * receitas). Idempotente: pode rodar a cada deploy (é chamado pelo "vercel-build").
 *
 *   DATABASE_URL=... npm run db:migrate
 */
import path from "node:path";
import { neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { Pool as PgPool } from "pg";
import ws from "ws";
import * as schema from "../src/lib/db/schema";
import { allergensOfKeys } from "../src/lib/nutrition/ingredients";
import { computeRecipeTags } from "../src/lib/nutrition/engine";
import { RECIPE_LIBRARY } from "../src/lib/nutrition/recipe-library";
import { EXERCISE_LIBRARY } from "../src/lib/training/exercise-library";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.log("[migrate] DATABASE_URL não definida — pulando migrations (configure-a na Vercel).");
    return;
  }
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  const isNeon = /\.neon\.tech|neon\.build/i.test(url);

  let close: () => Promise<void>;
  let db: ReturnType<typeof drizzlePg<typeof schema>>;
  if (isNeon) {
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString: url });
    const neonDb = drizzleNeon({ client: pool, schema });
    await migrateNeon(neonDb, { migrationsFolder });
    db = neonDb as unknown as typeof db;
    close = () => pool.end();
  } else {
    const pool = new PgPool({ connectionString: url });
    db = drizzlePg({ client: pool, schema });
    await migratePg(db, { migrationsFolder });
    close = () => pool.end();
  }
  console.log("[migrate] migrations aplicadas");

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
        divingBenefit: ex.divingBenefit,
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
          divingBenefit: sql`excluded.diving_benefit`,
          measure: sql`excluded.measure`,
        },
      });
  }
  console.log(`[migrate] ${EXERCISE_LIBRARY.length} exercícios da biblioteca atualizados`);

  // Biblioteca de receitas (user_id = null).
  for (const r of RECIPE_LIBRARY) {
    const requiredKeys = r.ingredients.filter((i) => !i.optional).map((i) => i.key);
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
        allergens: allergensOfKeys(requiredKeys),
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
  await close();
}

main().catch((error) => {
  console.error("[migrate] falhou:", error);
  process.exit(1);
});
