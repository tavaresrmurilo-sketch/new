import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cn } from "@/lib/cn";

describe("classes na unidade da tela", () => {
  it("a última medida ganha, seja da tela ou do Tailwind", () => {
    expect(cn("num text-[18px] font-bold", "u-text-43")).toBe("num font-bold u-text-43");
    expect(cn("u-text-43", "text-lg")).toBe("text-lg");
    // O tamanho da letra na unidade da tela não mexe na altura da linha.
    expect(cn("text-[18px] leading-none", "u-text-43")).toBe("leading-none u-text-43");
    expect(cn("size-9 shrink-0", "u-size-90")).toBe("shrink-0 u-size-90");
    expect(cn("u-w-90 u-h-70", "size-10")).toBe("size-10");
    expect(cn("u-px-30", "px-2")).toBe("px-2");
    expect(cn("u-pb-4", "u-px-30")).toBe("u-pb-4 u-px-30");
  });

  it("medidas de telas diferentes e cores não se misturam", () => {
    expect(cn("u-mt-18", "lg:mt-0")).toBe("u-mt-18 lg:mt-0");
    expect(cn("u-text-43", "text-fg", "text-go")).toBe("u-text-43 text-go");
  });

  it("toda medida criada em globals.css é conhecida aqui", () => {
    const names = [...readFileSync("src/app/globals.css", "utf8").matchAll(/^@utility (u-[a-z-]+)-\*/gm)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThan(15);
    for (const name of names) expect(cn(`${name}-10`, `${name}-20`), name).toBe(`${name}-20`);
  });
});
