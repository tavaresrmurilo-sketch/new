import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanShowcase } from "@/app/(app)/ajustes/_components/plan-showcase";
import { PRICING } from "@/app/(site)/_components/landing-content";
import { ENTITLEMENT_LABEL, ENTITLEMENT_TEXT, hasFeature, PLANS, PREMIUM_ENFORCED, PREMIUM_PRICE_LABEL, showcaseBenefits, type Entitlement } from "@/lib/plans";

const ALL = Object.keys(ENTITLEMENT_LABEL) as Entitlement[];
const defaults = { free: new Set(PLANS.free.entitlements), premium: new Set(PLANS.premium.entitlements) };
const extras = PLANS.premium.entitlements.filter((e) => !PLANS.free.entitlements.includes(e));

const render = (benefits = showcaseBenefits(defaults), minor = false) => renderToStaticMarkup(createElement(PlanShowcase, { benefits, minor }));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replaceAll(" /mês", "/mês");
/** Os dois cartões, na ordem em que aparecem. */
const cards = (html: string) => (html.match(/<article.*?<\/article>/gs) ?? []).map(text);

describe("vitrine dos planos", () => {
  it("dois cartões: Free disponível e Premium em breve, com o preço previsto", () => {
    const [free, premium, ...others] = cards(render());
    expect(others).toEqual([]);
    expect(free).toMatch(/Free .*Disponível .*Grátis/);
    expect(free).not.toMatch(/R\$|Em breve/);
    expect(premium).toMatch(/Premium .*Em breve/);
    expect(PREMIUM_PRICE_LABEL).toBe("R$ 19,90/mês");
    expect(premium).toContain("R$ 19,90/mês");
    expect(premium).toContain("Preço previsto");
  });

  it("mostra todos os benefícios planejados do Premium e tudo o que é gratuito", () => {
    const [free, premium] = cards(render()) as [string, string];
    expect(extras.map((e) => ENTITLEMENT_LABEL[e])).toEqual(["Personalização avançada", "IA avançada", "Relatórios completos", "Automações inteligentes", "Integrações avançadas"]);
    for (const e of extras) {
      expect(premium).toContain(`${ENTITLEMENT_LABEL[e]} ${ENTITLEMENT_TEXT[e]}`);
      expect(free).not.toContain(ENTITLEMENT_LABEL[e]);
    }
    for (const e of PLANS.free.entitlements) expect(free).toContain(`${ENTITLEMENT_LABEL[e]} ${ENTITLEMENT_TEXT[e]}`);
    expect(premium).toContain("Tudo do Free");
  });

  it("só apresenta: nenhum botão, link, campo ou formulário", () => {
    for (const minor of [false, true]) expect(render(undefined, minor)).not.toMatch(/<(?:a|button|form|input|select|textarea|dialog)\b|href=|action=|onclick/i);
  });

  it("para menores de idade, lembra que a contratação depende do responsável", () => {
    const note = "Para menores de 18 anos, contratar o Premium vai depender da autorização do responsável.";
    expect(text(render(undefined, true))).toContain(note);
    expect(text(render())).not.toContain(note);
    // A IA externa continua só para adultos, e a vitrine diz isso a todos.
    expect(ENTITLEMENT_TEXT.ia_avancada).toMatch(/só para maiores de 18 anos/);
  });

  it("acompanha a matriz do painel, sem repetir no Premium o que já é do Free", () => {
    const benefits = showcaseBenefits({ free: new Set([...defaults.free, "relatorios_completos"] as Entitlement[]), premium: defaults.premium });
    expect(benefits.free).toContain("relatorios_completos");
    expect(benefits.premium).not.toContain("relatorios_completos");
    const [free, premium] = cards(render(benefits)) as [string, string];
    expect(free).toContain("Relatórios completos");
    expect(premium).not.toContain("Relatórios completos");
    // Recurso desconhecido no banco (de outra versão) não vira uma linha em branco.
    expect(showcaseBenefits({ free: new Set(["antigo" as Entitlement]), premium: new Set() })).toEqual({ free: [], premium: [] });
  });

  it("todo recurso tem nome e explicação, e a vitrine não promete número, prazo nem uso ilimitado", () => {
    for (const e of ALL) {
      expect(ENTITLEMENT_LABEL[e]).toBeTruthy();
      expect(ENTITLEMENT_TEXT[e]).toMatch(/[^.]$/);
    }
    for (const e of extras) expect(ENTITLEMENT_TEXT[e].replace("18 anos", "")).not.toMatch(/\d|ilimitad|sem limite|garant/i);
  });

  it("a página inicial apresenta os mesmos benefícios e o mesmo preço", () => {
    const points = PRICING.premium.points.join("\n");
    for (const e of extras) expect(points).toContain(ENTITLEMENT_LABEL[e]);
    expect(`${PRICING.premium.price}/mês`).toBe(PREMIUM_PRICE_LABEL);
    expect(PRICING.premium.status).toMatch(/^Em breve/);
  });

  it("nada do que existe hoje é restringido por plano", () => {
    expect(PREMIUM_ENFORCED).toBe(false);
    for (const e of ALL) for (const plan of ["free", "premium", "outro"]) expect(hasFeature(plan, e)).toBe(true);
  });
});
