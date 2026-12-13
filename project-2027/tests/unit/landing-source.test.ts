import { describe, expect, it } from "vitest";
import { FAQ, structuredData, TOUR } from "@/app/(site)/_components/landing-content";
import { detectSource, normalizeSource, sourceFromReferrer, sourceLabel } from "@/lib/landing/source";

const page = (query = "") => new URL(`https://project-2027-app.vercel.app/${query}`);

describe("origem de quem chega à página inicial", () => {
  it("campanhas (?utm_source) viram categorias conhecidas ou nomes curtos seguros", () => {
    expect(normalizeSource("Instagram")).toBe("instagram");
    expect(normalizeSource("IG")).toBe("instagram");
    expect(normalizeSource("zap")).toBe("whatsapp");
    expect(normalizeSource("twitter")).toBe("x");
    expect(normalizeSource("Panfleto Academia")).toBe("panfleto-academia");
    expect(normalizeSource("Promoção")).toBe("promocao");
    // Nada que pareça endereço, script ou texto longo.
    expect(normalizeSource("https://evil.example/x")).toBeNull();
    expect(normalizeSource("<script>")).toBeNull();
    expect(normalizeSource("a".repeat(40))).toBeNull();
    expect(normalizeSource("")).toBeNull();
    expect(normalizeSource(42)).toBeNull();
  });

  it("referrer: buscadores, redes sociais e apps viram categorias; o próprio app não muda a origem", () => {
    const own = "project-2027-app.vercel.app";
    expect(sourceFromReferrer("", own)).toBe("direto");
    expect(sourceFromReferrer("https://www.google.com.br/", own)).toBe("google");
    expect(sourceFromReferrer("https://mail.google.com/mail/u/0/", own)).toBe("email");
    expect(sourceFromReferrer("https://l.instagram.com/?u=abc", own)).toBe("instagram");
    expect(sourceFromReferrer("https://lm.facebook.com/l.php?u=abc", own)).toBe("facebook");
    expect(sourceFromReferrer("https://t.co/abc", own)).toBe("x");
    expect(sourceFromReferrer("https://www.youtube.com/watch?v=1", own)).toBe("youtube");
    expect(sourceFromReferrer("android-app://com.google.android.gm/", own)).toBe("email");
    expect(sourceFromReferrer("android-app://com.whatsapp/", own)).toBe("whatsapp");
    expect(sourceFromReferrer("https://um-blog.com.br/post", own)).toBe("outro-site");
    expect(sourceFromReferrer("https://project-2027-app.vercel.app/termos", own)).toBeNull();
  });

  it("convite (?ref=) vale mais que campanha, que vale mais que o referrer", () => {
    expect(detectSource(page("?ref=ABC123&utm_source=instagram"), "https://www.google.com/")).toBe("indicacao");
    expect(detectSource(page("?utm_source=whatsapp"), "https://www.google.com/")).toBe("whatsapp");
    expect(detectSource(page(), "https://www.google.com/")).toBe("google");
    expect(detectSource(page(), "")).toBe("direto");
    expect(detectSource(page("?utm_source=%3Cx%3E"), "https://www.bing.com/")).toBe("bing");
  });

  it("rótulos para o painel", () => {
    expect(sourceLabel("whatsapp")).toBe("WhatsApp");
    expect(sourceLabel("panfleto")).toBe("Campanha: panfleto");
    expect(sourceLabel(null)).toBe("Sem origem registrada");
  });
});

describe("conteúdo da página inicial", () => {
  it("sem depoimentos, avaliações ou números inventados nos dados estruturados", () => {
    const json = JSON.stringify(structuredData("https://exemplo.test"));
    expect(json).not.toMatch(/aggregateRating|ratingValue|review/i);
    const [app, faq] = structuredData("https://exemplo.test") as unknown as [Record<string, unknown>, { mainEntity: unknown[] }];
    expect(app.offers).toMatchObject({ price: "0", priceCurrency: "BRL" });
    expect(faq.mainEntity).toHaveLength(FAQ.length);
  });

  it("cada aba tem texto, pontos e uma tela real com descrição", () => {
    expect(TOUR.length).toBeGreaterThanOrEqual(5);
    for (const item of TOUR) {
      expect(item.points.length).toBeGreaterThanOrEqual(3);
      expect(item.image.src).toMatch(/^\/landing\/tela-[a-z]+\.webp$/);
      expect(item.image.alt).toMatch(/dados de exemplo/);
    }
  });
});
