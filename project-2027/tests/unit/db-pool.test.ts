import { describe, expect, it } from "vitest";
import { hasConnectionPooler, normalizeConnectionString, poolOptions } from "@/lib/db/pool";

describe("pool do banco", () => {
  it("sslmode=require vira verify-full (mesmo comportamento do pg, sem aviso)", () => {
    expect(normalizeConnectionString("postgresql://u:p@ep-x-pooler.sa-east-1.aws.neon.tech/db?sslmode=require&channel_binding=require")).toBe(
      "postgresql://u:p@ep-x-pooler.sa-east-1.aws.neon.tech/db?sslmode=verify-full&channel_binding=require",
    );
    expect(normalizeConnectionString("postgresql://u:p@h/db?channel_binding=require&sslmode=require")).toBe(
      "postgresql://u:p@h/db?channel_binding=require&sslmode=verify-full",
    );
  });

  it("não altera URLs locais nem outros modos", () => {
    expect(normalizeConnectionString("postgresql://p27:p27@localhost:5432/project2027")).toBe("postgresql://p27:p27@localhost:5432/project2027");
    expect(normalizeConnectionString("postgresql://u@h/db?sslmode=disable")).toBe("postgresql://u@h/db?sslmode=disable");
    expect(normalizeConnectionString("postgresql://u@h/db?sslmode=requirex")).toBe("postgresql://u@h/db?sslmode=requirex");
  });

  it("na hospedagem: poucas conexões, abertas com o intermediário da Neon e fechadas em 1 s sem ele", () => {
    const o = poolOptions("postgresql://u@h/db", { serverless: true });
    expect(o.max).toBe(5);
    expect(o.idleTimeoutMillis).toBe(1_000);
    expect(o.connectionTimeoutMillis).toBeGreaterThanOrEqual(10_000);
    expect(poolOptions("postgresql://u@h/db", { serverless: true, keepOpen: true })).toMatchObject({ max: 5, idleTimeoutMillis: 0 });
    expect(poolOptions("postgresql://u@h/db", { serverless: false })).toMatchObject({ max: 10, idleTimeoutMillis: 10_000 });
  });

  it("reconhece o intermediário só no nome do servidor", () => {
    expect(hasConnectionPooler("postgresql://u:p@ep-x-pooler.c-2.sa-east-1.aws.neon.tech/db?sslmode=require")).toBe(true);
    for (const url of ["postgresql://u:p@ep-x.c-2.sa-east-1.aws.neon.tech/x-pooler.db", "postgresql://u:a-pooler.b@localhost/db", "postgresql://u@h/db?host=x-pooler.y", "x-pooler.y", ""]) {
      expect(hasConnectionPooler(url), url).toBe(false);
    }
  });
});
