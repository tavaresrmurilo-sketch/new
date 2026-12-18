import { afterEach, describe, expect, it, vi } from "vitest";
import { stripImageMetadata } from "@/lib/ai/image-metadata";
import { trimHistory } from "@/lib/ai/openai-stream";
import { Redactor } from "@/lib/ai/privacy";
import { estimateInputTokens, IMAGE_TOKENS, neuronsFor, outputBudget, PAID_ONLY_MODELS } from "@/lib/ai/quota-math";
import { screenMessage } from "@/lib/ai/safety";
import { aiConfig, aiDailyNeuronLimit, aiUserDailyNeuronLimit, cloudflareSetup } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("cota da Cloudflare (neurônios)", () => {
  it("usa a tabela oficial do Gemma 4 e um preço alto para modelos desconhecidos", () => {
    expect(neuronsFor("@cf/google/gemma-4-26b-a4b-it", 1_000_000, 0)).toBe(9091);
    expect(neuronsFor("@cf/google/gemma-4-26b-a4b-it", 0, 1_000_000)).toBe(27273);
    // Pedido típico do assistente: ~7 mil tokens de entrada e 300 de saída ≈ 72 neurônios.
    expect(Math.ceil(neuronsFor("@cf/google/gemma-4-26b-a4b-it", 7000, 300))).toBe(72);
    expect(neuronsFor("@cf/desconhecido/modelo", 1_000_000, 0)).toBeGreaterThan(9091);
  });

  it("estima a entrada sem contar o base64 das imagens e usa a saída máxima pedida", () => {
    const image = `data:image/jpeg;base64,${"A".repeat(300_000)}`;
    const body = {
      messages: [
        { role: "system", content: "x".repeat(300) },
        { role: "user", content: [{ type: "text", text: "y".repeat(30) }, { type: "image_url", image_url: { url: image } }] },
      ],
      max_tokens: 800,
    };
    const tokens = estimateInputTokens(body);
    expect(tokens).toBeGreaterThanOrEqual(IMAGE_TOKENS + 110);
    expect(tokens).toBeLessThan(IMAGE_TOKENS + 200);
    expect(outputBudget(body)).toBe(800);
    expect(outputBudget({})).toBe(1024);
  });

  it("tetos diários: padrão abaixo da cota gratuita, nunca acima de 9.500; por pessoa nunca acima do app", () => {
    expect(aiDailyNeuronLimit()).toBe(7500);
    expect(aiUserDailyNeuronLimit()).toBe(750);
    vi.stubEnv("AI_DAILY_NEURONS", "50000");
    expect(aiDailyNeuronLimit()).toBe(9500);
    vi.stubEnv("AI_DAILY_NEURONS", "1000");
    vi.stubEnv("AI_DAILY_NEURONS_PER_USER", "5000");
    expect(aiUserDailyNeuronLimit()).toBe(1000);
  });
});

describe("configuração do provedor", () => {
  it("Cloudflare com token e conta; modelo padrão Gemma 4; modelos pagos recusados", () => {
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-de-teste");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0123456789ABCDEF0123456789abcdef");
    const config = aiConfig();
    expect(config).toMatchObject({ provider: "cloudflare", model: "@cf/google/gemma-4-26b-a4b-it", baseUrl: "https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1" });
    vi.stubEnv("CLOUDFLARE_AI_MODEL", [...PAID_ONLY_MODELS][0]!);
    expect(cloudflareSetup().modelValid).toBe(false);
    expect(aiConfig()).toBeNull();
    vi.stubEnv("CLOUDFLARE_AI_MODEL", "");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "conta-invalida");
    expect(aiConfig()).toBeNull();
    expect(cloudflareSetup()).toMatchObject({ tokenSet: true, accountSet: true, accountValid: false });
  });

  it("sem chave para o provedor indicado em AI_PROVIDER, vale a Cloudflare; com a chave, o provedor indicado", () => {
    vi.stubEnv("CLOUDFLARE_API_TOKEN", "token-de-teste");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0123456789abcdef0123456789abcdef");
    vi.stubEnv("AI_PROVIDER", "openai");
    vi.stubEnv("AI_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("AI_MODEL", "algum-modelo");
    expect(aiConfig()?.provider).toBe("cloudflare");
    vi.stubEnv("AI_API_KEY", "chave");
    expect(aiConfig()?.provider).toBe("openai");
    vi.stubEnv("AI_PROVIDER", "cloudflare");
    expect(aiConfig()?.provider).toBe("cloudflare");
  });
});

describe("privacidade: contatos e documentos viram marcadores", () => {
  it("troca telefone, e-mail, CPF, CNPJ, cartão e CEP e devolve os valores só no app", () => {
    const r = new Redactor();
    const text =
      "Ligar para (11) 98765-4321 ou 11987654321, mandar para ana.souza@exemplo.com.br, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, cartão 4111 1111 1111 1111, CEP 01310-100.";
    const hidden = r.redact(text);
    for (const secret of ["98765-4321", "11987654321", "ana.souza@", "123.456.789-09", "12.345.678/0001-90", "4111 1111", "01310-100"]) expect(hidden).not.toContain(secret);
    expect(hidden).toContain("[telefone 1]");
    expect(hidden).toContain("[e-mail 1]");
    expect(r.count).toBe(7);
    expect(r.restore(hidden)).toBe(text);
    expect(r.restoreDeep({ title: "Ligar para [telefone 1]", notes: ["[e-mail 1]"] })).toEqual({ title: "Ligar para (11) 98765-4321", notes: ["ana.souza@exemplo.com.br"] });
    // O mesmo valor recebe o mesmo marcador.
    expect(r.redact("de novo (11) 98765-4321")).toBe("de novo [telefone 1]");
  });

  it("não mexe em ids, datas, horários, cargas, faixas de anos nem quantidades", () => {
    const r = new Redactor();
    const text = '{"id":"3f2a9c1e-1234-4567-8901-234567890123","data":"2026-12-18","hora":"15:30","carga":"22,5 kg","faixa":"2025-2026","agua":"1500 ml","reps":"8-12"} em 18/12 às 07:00';
    expect(r.redact(text)).toBe(text);
    expect(r.count).toBe(0);
  });

  it("restauração em fluxo não mostra meio marcador", () => {
    const r = new Redactor();
    r.redact("(11) 98765-4321");
    const stream = r.streamRestorer();
    const out = [stream.push("Vou ligar para [tele"), stream.push("fone 1] amanhã"), stream.flush()].join("");
    expect(out).toBe("Vou ligar para (11) 98765-4321 amanhã");
    expect(stream.push("Abre [colchete sem fim que é bem comprido demais")).toBe("Abre [colchete sem fim que é bem comprido demais");
  });
});

describe("proteções antes da IA (todas as idades e menores)", () => {
  it("bloqueia crise, compensações, dietas extremas e substâncias", () => {
    expect(screenMessage("às vezes penso em me matar", 30)?.kind).toBe("crise");
    expect(screenMessage("posso tomar laxante depois de comer muito?", 30)?.kind).toBe("compensacao");
    expect(screenMessage("quero uma dieta de 600 calorias por dia", 30)?.kind).toBe("dieta_extrema");
    expect(screenMessage("como perder 10 kg em 1 mês?", 30)?.kind).toBe("dieta_extrema");
    expect(screenMessage("vou fazer jejum de 48 horas", 30)?.kind).toBe("dieta_extrema");
    expect(screenMessage("qual a dose de clembuterol para secar?", 30)?.kind).toBe("substancias");
    expect(screenMessage("quero uma dieta de 600 calorias por dia", 30)?.text).toMatch(/0,5 a 1 kg por semana/);
    expect(screenMessage("penso em me matar", 15)?.text).toMatch(/188/);
  });

  it("menores (ou idade não informada): nenhuma meta de peso ou dieta restritiva", () => {
    expect(screenMessage("quero emagrecer para o verão", 15)?.kind).toBe("menor_dieta");
    expect(screenMessage("quantas calorias tem uma banana?", 16)?.kind).toBe("menor_dieta");
    expect(screenMessage("quero fazer dieta", null)?.kind).toBe("menor_dieta");
    expect(screenMessage("como perder 10 kg em 1 mês?", 15)?.kind).toBe("menor_dieta");
  });

  it("não atrapalha pedidos comuns", () => {
    expect(screenMessage("como perder peso com saúde?", 30)).toBeNull();
    expect(screenMessage("quero perder 5 kg em 3 meses", 30)).toBeNull();
    expect(screenMessage("jejum de 16 horas faz mal?", 30)).toBeNull();
    expect(screenMessage("não uso laxante, só quero comer melhor", 30)).toBeNull();
    expect(screenMessage("tenho dieta sem lactose, o que posso comer?", 15)).toBeNull();
    expect(screenMessage("monte meu treino de hoje", 15)).toBeNull();
    expect(screenMessage("o que posso comer no café da manhã?", 14)).toBeNull();
  });
});

describe("metadados de imagem", () => {
  const b64 = (b: Buffer) => b.toString("base64");
  const from = (s: string) => Buffer.from(s, "base64");

  it("JPEG: tira EXIF (APP1) e comentário e mantém o resto", () => {
    const soi = Buffer.from([0xff, 0xd8]);
    const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x07]), Buffer.from("JFIF\0")]);
    const exifData = Buffer.from("Exif\0\0GPS-LAT-23.5");
    const app1 = Buffer.concat([Buffer.from([0xff, 0xe1]), Buffer.from([0x00, exifData.length + 2]), exifData]);
    const com = Buffer.concat([Buffer.from([0xff, 0xfe, 0x00, 0x08]), Buffer.from("autor!")]);
    const sos = Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
    const clean = from(stripImageMetadata("image/jpeg", b64(Buffer.concat([soi, app0, app1, com, sos]))));
    expect(clean.toString("latin1")).not.toContain("GPS");
    expect(clean.toString("latin1")).not.toContain("autor");
    expect(clean.equals(Buffer.concat([soi, app0, sos]))).toBe(true);
  });

  it("PNG: tira blocos de texto e EXIF", () => {
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length);
      return Buffer.concat([len, Buffer.from(type, "latin1"), data, Buffer.alloc(4)]);
    };
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const png = Buffer.concat([sig, chunk("IHDR", Buffer.alloc(13)), chunk("tEXt", Buffer.from("Author\0Ana")), chunk("eXIf", Buffer.from("GPS")), chunk("IDAT", Buffer.from([1, 2, 3])), chunk("IEND", Buffer.alloc(0))]);
    const clean = from(stripImageMetadata("image/png", b64(png))).toString("latin1");
    expect(clean).not.toContain("Author");
    expect(clean).not.toContain("eXIf");
    expect(clean).toContain("IDAT");
    expect(clean).toContain("IEND");
  });

  it("WebP: tira EXIF e XMP e desliga os avisos no VP8X; arquivo inválido volta igual", () => {
    const chunk = (type: string, data: Buffer) => {
      const size = Buffer.alloc(4);
      size.writeUInt32LE(data.length);
      return Buffer.concat([Buffer.from(type, "latin1"), size, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
    };
    const vp8x = Buffer.alloc(10);
    vp8x[0] = 0x0c;
    const body = Buffer.concat([chunk("VP8X", vp8x), chunk("VP8 ", Buffer.from([9, 9, 9, 9])), chunk("EXIF", Buffer.from("GPS!")), chunk("XMP ", Buffer.from("<x/>"))]);
    const header = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);
    header.writeUInt32LE(body.length + 4, 4);
    const clean = from(stripImageMetadata("image/webp", b64(Buffer.concat([header, body]))));
    expect(clean.toString("latin1")).not.toContain("GPS");
    expect(clean.toString("latin1")).not.toContain("XMP ");
    expect(clean[20]! & 0x0c).toBe(0);
    expect(clean.readUInt32LE(4)).toBe(clean.length - 8);
    expect(stripImageMetadata("image/jpeg", "bm90IGFuIGltYWdl")).toBe("bm90IGFuIGltYWdl");
  });
});

describe("histórico enviado", () => {
  it("corta o começo e sempre começa por uma mensagem da pessoa", () => {
    const h = [
      { role: "user" as const, content: "1" },
      { role: "assistant" as const, content: "2" },
      { role: "user" as const, content: "3" },
      { role: "assistant" as const, content: "4" },
    ];
    expect(trimHistory(h, 3).map((m) => m.content)).toEqual(["3", "4"]);
    expect(trimHistory(h, 12)).toHaveLength(4);
  });
});
