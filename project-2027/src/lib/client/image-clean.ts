/**
 * Prepara a foto ou digitalização de uma ficha para o reconhecimento de texto, no próprio aparelho:
 * endireita, iguala a luz, desvira o texto claro sobre fundo escuro e apaga as linhas da tabela (o
 * leitor confunde a grade com letras). Só contas sobre os pixels em cinza, sem depender do navegador.
 */
export type Gray = { data: Uint8Array; width: number; height: number };

/** Altura da página, para as medidas proporcionais às letras. Uma captura comprida conta como várias páginas. */
const pageSize = ({ width, height }: { width: number; height: number }) => Math.min(Math.max(width, height), 1.45 * Math.min(width, height));

/** Soma acumulada, para a média de qualquer retângulo em quatro contas. */
function integral({ data, width, height }: Gray): Float64Array {
  const sum = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += data[y * width + x]!;
      sum[(y + 1) * (width + 1) + x + 1] = sum[y * (width + 1) + x + 1]! + row;
    }
  }
  return sum;
}

/** Fundo da página em volta de cada ponto: a média da vizinhança. */
function background(image: Gray, radius: number): Uint8Array {
  const { width, height } = image;
  const sum = integral(image);
  const out = new Uint8Array(width * height);
  const w = width + 1;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      out[y * width + x] = (sum[y1 * w + x1]! - sum[y0 * w + x1]! - sum[y1 * w + x0]! + sum[y0 * w + x0]!) / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** Reduz a imagem por um número inteiro, com a média de cada bloco. */
function shrink({ data, width, height }: Gray, by: number): Gray {
  if (by <= 1) return { data, width, height };
  const w = Math.floor(width / by);
  const h = Math.floor(height / by);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let total = 0;
      for (let j = 0; j < by; j++) for (let i = 0; i < by; i++) total += data[(y * by + j) * width + x * by + i]!;
      out[y * w + x] = total / (by * by);
    }
  }
  return { data: out, width: w, height: h };
}

/** Reduz a imagem para a fração `to` do tamanho (de 0 a 1), com a média do que cada ponto novo cobre. */
export function reduced({ data, width, height }: Gray, to: number): Gray {
  const w = Math.max(1, Math.round(width * to));
  const h = Math.max(1, Math.round(height * to));
  const out = new Uint8Array(w * h);
  const row = new Float32Array(width);
  /** Quanto do ponto `i` fica entre `from` e `until`. */
  const covered = (i: number, from: number, until: number) => Math.min(until, i + 1) - Math.max(from, i);
  for (let y = 0; y < h; y++) {
    const top = (y * height) / h;
    const bottom = ((y + 1) * height) / h;
    row.fill(0);
    for (let j = Math.floor(top); j < Math.min(height, Math.ceil(bottom)); j++) {
      const weight = covered(j, top, bottom);
      for (let x = 0; x < width; x++) row[x] = row[x]! + data[j * width + x]! * weight;
    }
    for (let x = 0; x < w; x++) {
      const left = (x * width) / w;
      const right = ((x + 1) * width) / w;
      let total = 0;
      for (let i = Math.floor(left); i < Math.min(width, Math.ceil(right)); i++) total += row[i]! * covered(i, left, right);
      out[y * w + x] = total / ((bottom - top) * (right - left));
    }
  }
  return { data: out, width: w, height: h };
}

const MAX_SKEW = 6;

/** Inclinação das linhas de texto, em graus (positivo: desce para a direita). */
export function skewOf(image: Gray): number {
  const small = shrink(image, Math.max(1, Math.round(pageSize(image) / 900)));
  const { data, width, height } = small;
  const mean = background(small, Math.max(4, Math.round(width / 40)));
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (Math.abs(data[i]! - mean[i]!) > 12 + 0.12 * mean[i]!) {
        xs.push(x);
        ys.push(y);
      }
    }
  }
  if (xs.length < 200) return 0;
  // No ângulo certo, as linhas de texto e os vãos entre elas ficam mais marcados.
  const contrast = (degrees: number) => {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const rows = new Int32Array(height + 2 * Math.ceil(width * 0.12) + 2);
    const offset = Math.ceil(width * 0.12);
    for (let i = 0; i < xs.length; i++) rows[Math.round(ys[i]! - xs[i]! * slope) + offset]!++;
    let total = 0;
    for (let i = 1; i < rows.length; i++) total += (rows[i]! - rows[i - 1]!) ** 2;
    return total;
  };
  let best = { degrees: 0, value: contrast(0) };
  for (const step of [1, 0.25, 0.05]) {
    const around = best.degrees;
    const reach = step === 1 ? MAX_SKEW : step === 0.25 ? 1 : 0.25;
    for (let d = around - reach; d <= around + reach + 1e-9; d += step) {
      const value = contrast(d);
      if (value > best.value * 1.001) best = { degrees: d, value };
    }
  }
  return best.degrees;
}

/** Gira a imagem no próprio centro, completando com a cor da borda. */
export function rotate(image: Gray, degrees: number): Gray {
  const { data, width, height } = image;
  if (Math.abs(degrees) < 0.05) return image;
  const cos = Math.cos((degrees * Math.PI) / 180);
  const sin = Math.sin((degrees * Math.PI) / 180);
  const cx = width / 2;
  const cy = height / 2;
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(width - 1.001, Math.max(0, cx + (x - cx) * cos - (y - cy) * sin));
      const sy = Math.min(height - 1.001, Math.max(0, cy + (x - cx) * sin + (y - cy) * cos));
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i = y0 * width + x0;
      out[y * width + x] = (data[i]! * (1 - fx) + data[i + 1]! * fx) * (1 - fy) + (data[i + width]! * (1 - fx) + data[i + width + 1]! * fx) * fy;
    }
  }
  return { data: out, width, height };
}

/** Gira a imagem em quartos de volta, no sentido do relógio. */
export function quarterTurn({ data, width, height }: Gray, turns: 1 | 2 | 3): Gray {
  const side = turns !== 2;
  const w = side ? height : width;
  const h = side ? width : height;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [nx, ny] = turns === 1 ? [height - 1 - y, x] : turns === 2 ? [width - 1 - x, height - 1 - y] : [y, width - 1 - x];
      out[ny * w + nx] = data[y * width + x]!;
    }
  }
  return { data: out, width: w, height: h };
}

/**
 * A ficha foi fotografada de lado? Numa linha de texto, os vãos entre as letras são curtos e os vãos
 * entre uma linha e outra são maiores: fechando só os curtos, sobram poucos trechos no sentido da
 * escrita e muitos no outro. Devolve a razão entre os dois (acima de 1, o texto está de lado).
 */
export function sidewaysness(image: Gray): number {
  const small = shrink(image, Math.max(1, Math.round(pageSize(image) / 1200)));
  const { data, width, height } = small;
  const mean = background(small, Math.max(4, Math.round(width / 60)));
  const ink = (i: number) => data[i]! < mean[i]! - 14 - 0.1 * mean[i]!;
  const close = Math.max(4, Math.round(pageSize(small) / 170));
  /** Trechos de tinta que sobram depois de fechar os vãos curtos, em relação aos que havia. */
  const kept = (lines: number, length: number, at: (line: number, i: number) => number) => {
    let before = 0;
    let after = 0;
    for (let l = Math.round(lines * 0.05); l < lines * 0.95; l++) {
      let last = -1;
      for (let i = Math.round(length * 0.05); i < length * 0.95; i++) {
        if (!ink(at(l, i))) continue;
        if (last < 0 || i - last > 1) before++;
        if (last < 0 || i - last > close) after++;
        last = i;
      }
    }
    return before < 50 ? 1 : after / before;
  };
  return kept(height, width, (y, x) => y * width + x) / kept(width, height, (x, y) => y * width + x);
}

/** Trecho da página, em pontos da imagem. */
export type Box = { x0: number; y0: number; x1: number; y1: number };

/**
 * A célula inteira em volta de um trecho dela: para os lados, até um vão em branco de `gap` pontos; para
 * cima e para baixo, as linhas de texto que passam por ele, sem cortar nenhuma ao meio.
 */
export function wholeCell({ data, width, height }: Gray, box: Box, gap: number): Box {
  let { x0, x1, y0, y1 } = box;
  for (let again = 0; again < 2; again++) {
    const lines: Array<{ y0: number; y1: number }> = [];
    for (let y = Math.max(0, Math.round(box.y0 - 1.5 * gap)); y < Math.min(height, box.y1 + 1.5 * gap); y++) {
      let ink = 0;
      for (let x = x0; x < x1 && ink < 2; x++) if (data[y * width + x]! < 120) ink++;
      const last = lines.at(-1);
      // Um respingo de um ponto entre duas linhas não as emenda; o vão entre o acento e a letra não as separa.
      if (ink >= 2 && last && (y === last.y1 || (last.y1 - last.y0 < 0.35 * gap && y - last.y1 < 0.25 * gap))) last.y1 = y + 1;
      else if (ink >= 2) lines.push({ y0: y, y1: y + 1 });
    }
    const own = lines.filter((l) => (l.y0 + l.y1) / 2 >= box.y0 && (l.y0 + l.y1) / 2 <= box.y1);
    if (own.length > 0) [y0, y1] = [own[0]!.y0, own.at(-1)!.y1];
    const inked = (x: number) => {
      for (let y = y0; y < y1; y++) if (data[y * width + x]! < 120) return true;
      return false;
    };
    const reach = (from: number, step: 1 | -1) => {
      let edge = from;
      for (let x = from + step; x >= 0 && x < width && Math.abs(x - edge) <= gap; x += step) if (inked(x)) edge = x;
      return edge;
    };
    [x0, x1] = [reach(x0, -1), reach(x1 - 1, 1) + 1];
  }
  return { x0, x1, y0, y1 };
}

/** Onde cada trecho ficou na imagem ampliada: a altura dele nela (`y0` a `y1`), o aumento e o canto de onde veio. */
export type CloseUp = { y0: number; y1: number; scale: number; left: number; from: { x: number; y: number } };

/**
 * Trechos da página ampliados, um embaixo do outro, numa imagem só: serve para o leitor olhar de novo,
 * de perto, o que não leu bem. Sem `letters`, cada trecho é um número ou uma palavra; com ele (a altura
 * comum das letras), pode ter várias linhas de texto.
 */
export function enlarged(image: Gray, boxes: Box[], letters?: number): { image: Gray; rows: CloseUp[] } {
  const gap = 36;
  const crops = boxes.map((b) => {
    const tall = b.y1 - b.y0;
    const pad = letters ? Math.round(0.2 * letters) : Math.round(0.35 * tall) + 3;
    const x0 = Math.max(0, b.x0 - pad);
    const y0 = Math.max(0, b.y0 - pad);
    const scale = letters ? Math.min(3, Math.max(1, 40 / letters)) : Math.min(4, Math.max(1.5, 56 / Math.max(1, tall)));
    return { x0, y0, scale, w: Math.round((Math.min(image.width, b.x1 + pad) - x0) * scale), h: Math.round((Math.min(image.height, b.y1 + pad) - y0) * scale) };
  });
  const width = Math.max(200, ...crops.map((c) => c.w)) + 2 * gap;
  const height = crops.reduce((t, c) => t + c.h + gap, gap);
  const out = new Uint8Array(width * height).fill(255);
  const rows: CloseUp[] = [];
  let top = gap;
  for (const c of crops) {
    for (let y = 0; y < c.h; y++) {
      const sy = Math.min(image.height - 1.001, c.y0 + y / c.scale);
      const iy = sy | 0;
      const fy = sy - iy;
      for (let x = 0; x < c.w; x++) {
        const sx = Math.min(image.width - 1.001, c.x0 + x / c.scale);
        const ix = sx | 0;
        const fx = sx - ix;
        const i = iy * image.width + ix;
        out[(top + y) * width + gap + x] = (image.data[i]! * (1 - fx) + image.data[i + 1]! * fx) * (1 - fy) + (image.data[i + image.width]! * (1 - fx) + image.data[i + image.width + 1]! * fx) * fy;
      }
    }
    rows.push({ y0: top, y1: top + c.h, scale: c.scale, left: gap, from: { x: c.x0, y: c.y0 } });
    top += c.h + gap;
  }
  return { image: { data: out, width, height }, rows };
}

/**
 * Trechos curtos com tinta que ficaram fora de todas as palavras lidas: o leitor às vezes pula um número
 * sozinho numa célula. Recebe a página já limpa; `letters` é a altura comum das letras.
 */
export function unreadInk(page: Gray, read: Box[], letters: number): Box[] {
  const { width, height } = page;
  const w = width >> 1;
  const h = height >> 1;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = Math.min(page.data[2 * y * width + 2 * x]!, page.data[(2 * y + 1) * width + 2 * x + 1]!) < 120 ? 1 : 0;
  const pad = Math.round(0.12 * letters);
  for (const b of read) {
    for (let y = Math.max(0, (b.y0 - pad) >> 1); y <= Math.min(h - 1, (b.y1 + pad) >> 1); y++) mask.fill(0, y * w + Math.max(0, (b.x0 - pad) >> 1), y * w + Math.min(w - 1, (b.x1 + pad) >> 1) + 1);
  }
  const found: Box[] = [];
  for (const piece of pieces(mask, w)) {
    const box = { x0: width, x1: 0, y0: height, y1: 0 };
    for (const i of piece) {
      const x = 2 * (i % w);
      const y = 2 * Math.floor(i / w);
      Object.assign(box, { x0: Math.min(box.x0, x), x1: Math.max(box.x1, x + 2), y0: Math.min(box.y0, y), y1: Math.max(box.y1, y + 2) });
    }
    const tall = box.y1 - box.y0;
    if (tall > 0.55 * letters && tall < 1.9 * letters && box.x1 - box.x0 < 3 * letters && piece.length * 4 > 0.12 * tall * (box.x1 - box.x0)) found.push(box);
  }
  // Os algarismos vizinhos formam um número só.
  const joined: Box[] = [];
  for (const box of found.sort((a, b) => a.x0 - b.x0)) {
    const near = joined.find((o) => box.x0 - o.x1 < 0.7 * letters && Math.min(o.y1, box.y1) - Math.max(o.y0, box.y0) > 0.5 * Math.min(o.y1 - o.y0, box.y1 - box.y0));
    if (near) Object.assign(near, { x1: Math.max(near.x1, box.x1), y0: Math.min(near.y0, box.y0), y1: Math.max(near.y1, box.y1) });
    else joined.push({ ...box });
  }
  // Encostado numa palavra, é a sobra dela (o leitor marcou a palavra menor do que ela é), não um número pulado.
  const beside = (b: Box) => read.some((r) => b.x0 - r.x1 < 0.6 * letters && r.x0 - b.x1 < 0.6 * letters && Math.min(b.y1, r.y1) - Math.max(b.y0, r.y0) > 0.3 * (b.y1 - b.y0));
  return joined.filter((b) => b.x1 - b.x0 < 7 * letters && b.x0 > 0.01 * width && b.x1 < 0.99 * width && !beside(b));
}

/** Branco do papel em volta de cada ponto: o mais claro da vizinhança, em blocos (a luz da foto varia devagar). */
function paperLevel({ data, width, height }: Gray): (x: number, y: number) => number {
  const B = 16;
  const w = Math.ceil(width / B);
  const h = Math.ceil(height / B);
  const blocks = new Float32Array(w * h);
  for (let by = 0; by < h; by++) {
    for (let bx = 0; bx < w; bx++) {
      let total = 0;
      let n = 0;
      for (let y = by * B; y < Math.min(height, (by + 1) * B); y += 2) for (let x = bx * B; x < Math.min(width, (bx + 1) * B); x += 2, n++) total += data[y * width + x]!;
      blocks[by * w + bx] = total / Math.max(1, n);
    }
  }
  const reach = Math.max(2, Math.round(pageSize({ width, height }) / 800));
  const widest = (from: Float32Array, step: number, count: number, lines: number, stride: number) => {
    const out = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < count; i++) {
        let top = 0;
        for (let k = Math.max(0, i - reach); k <= Math.min(count - 1, i + reach); k++) top = Math.max(top, from[l * stride + k * step]!);
        out[l * stride + i * step] = top;
      }
    }
    return out;
  };
  const level = widest(widest(blocks, 1, w, h, w), w, h, w, 1);
  return (x, y) => {
    const fx = Math.min(w - 1, Math.max(0, x / B - 0.5));
    const fy = Math.min(h - 1, Math.max(0, y / B - 0.5));
    const x0 = fx | 0;
    const y0 = fy | 0;
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const a = level[y0 * w + x0]! * (1 - (fx - x0)) + level[y0 * w + x1]! * (fx - x0);
    const b = level[y1 * w + x0]! * (1 - (fx - x0)) + level[y1 * w + x1]! * (fx - x0);
    return a * (1 - (fy - y0)) + b * (fy - y0);
  };
}

/** Captura de tela em modo escuro: as letras são claras. Vira a imagem inteira. */
function upright(image: Gray): Gray {
  const small = shrink(image, Math.max(1, Math.round(pageSize(image) / 900)));
  const mean = background(small, Math.max(4, Math.round(small.width / 40)));
  let lighter = 0;
  let darker = 0;
  for (let i = 0; i < mean.length; i++) {
    if (small.data[i]! > mean[i]! + 60) lighter++;
    else if (small.data[i]! < mean[i]! - 60) darker++;
  }
  return lighter > 1.5 * darker ? { ...image, data: image.data.map((v) => 255 - v) } : image;
}

const LIGHT_TEXT = 1;
const SHADOW = 2;

/** Trechos ligados (de cima, de baixo e dos lados) de uma máscara. */
function* pieces(mask: Uint8Array, width: number): Generator<number[]> {
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const piece = [start];
    seen[start] = 1;
    for (let n = 0; n < piece.length; n++) {
      const i = piece[n]!;
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : i, x < width - 1 ? i + 1 : i, i - width, i + width]) {
        if (j >= 0 && j < mask.length && mask[j] && !seen[j]) {
          seen[j] = 1;
          piece.push(j);
        }
      }
    }
    yield piece;
  }
}

/**
 * Altura mais comum das letras da página, em pontos (entre a de um "a" e a de um "B"), ou 0 se quase não
 * houver letras. Numa captura de tela com letra grande, elas têm o dobro ou o triplo do tamanho de uma folha.
 */
export function letterSize(image: Gray): number {
  const by = Math.max(1, Math.floor(pageSize(image) / 1000));
  const small = shrink(image, by);
  const mean = background(small, Math.max(8, Math.round(pageSize(small) / 40)));
  const mask = new Uint8Array(small.data.length);
  for (let i = 0; i < mask.length; i++) mask[i] = Math.abs(small.data[i]! - mean[i]!) > 45 ? 1 : 0;
  const heights: number[] = [];
  for (const piece of pieces(mask, small.width)) {
    let [x0, x1, y0, y1] = [small.width, 0, small.height, 0];
    for (const i of piece) {
      const x = i % small.width;
      const y = (i - x) / small.width;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    if (h >= 5 && w >= 2 && w <= 6 * h && h <= 6 * w && h <= pageSize(small) / 6) heights.push(h);
  }
  return heights.length < 20 ? 0 : heights.sort((a, b) => a - b)[Math.floor(heights.length * 0.6)]! * by;
}

/**
 * Regiões escuras, pela metade da resolução: onde a maior parte da vizinhança é escura, mais o que é
 * escuro e está grudado nela. Cada uma é uma faixa colorida com letra clara (o cabeçalho da tabela) ou
 * uma sombra sobre o papel, com letra escura. `level` é a cor do fundo da região ali.
 */
function darkRegions(half: Gray, paper: Uint8Array): { band: Uint8Array; level: Uint8Array } {
  const { data, width, height } = half;
  const dark = new Uint8Array(width * height);
  for (let i = 0; i < dark.length; i++) dark[i] = data[i]! < 0.58 * paper[i]! ? 1 : 0;
  // O contorno borrado das letras claras também é escuro, mas não é a cor do fundo: fica fora da média.
  const core = new Uint8Array(width * height);
  const shade = new Uint8Array(width * height);
  for (let i = width + 1; i < dark.length - width - 1; i++) {
    core[i] = dark[i]! & dark[i - 1]! & dark[i + 1]! & dark[i - width]! & dark[i + width]!;
    shade[i] = core[i] ? data[i]! : 0;
  }
  const w = width + 1;
  const count = integral({ data: dark, width, height });
  const cores = integral({ data: core, width, height });
  const shades = integral({ data: shade, width, height });
  const size = pageSize(half);
  const rx = Math.max(10, Math.round(size / 70));
  const ry = Math.max(5, Math.round(size / 190));
  const band = new Uint8Array(width * height);
  const level = new Uint8Array(width * height);
  // Área cheia, mais larga que o traço de qualquer letra: sem uma, a região é só um título em negrito.
  const solid = new Uint8Array(width * height);
  const rs = Math.max(4, Math.round(size / 220));
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - ry);
    const y1 = Math.min(height, y + ry + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - rx);
      const x1 = Math.min(width, x + rx + 1);
      const sum = (table: Float64Array, from: number, to: number) => table[to * w + x1]! - table[from * w + x1]! - table[to * w + x0]! + table[from * w + x0]!;
      const n = sum(cores, y0, y1);
      if (n > 0) level[y * width + x] = sum(shades, y0, y1) / n;
      // A própria linha também precisa ser escura: o vão entre a faixa e o título logo acima dela não é faixa.
      band[y * width + x] = sum(count, y0, y1) > 0.5 * (y1 - y0) * (x1 - x0) && sum(count, y, y + 1) > 0.3 * (x1 - x0) ? 1 : 0;
      if (dark[y * width + x] && y >= rs && y < height - rs && x >= rs && x < width - rs) {
        const full = count[(y + rs + 1) * w + x + rs + 1]! - count[(y - rs) * w + x + rs + 1]! - count[(y + rs + 1) * w + x - rs]! + count[(y - rs) * w + x - rs]!;
        solid[y * width + x] = full >= 0.97 * (2 * rs + 1) ** 2 ? 1 : 0;
      }
    }
  }
  // Perto da borda e em volta das letras a conta falha por alguns pontos: cresce sobre o que é escuro e está grudado...
  let edge: number[] = [];
  for (let i = 0; i < band.length; i++) if (band[i]) edge.push(i);
  for (let pass = 0; pass < rx + 4 && edge.length > 0; pass++) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : i, x < width - 1 ? i + 1 : i, i - width, i + width]) {
        if (j >= 0 && j < band.length && dark[j] && !band[j]) {
          band[j] = 1;
          next.push(j);
        }
      }
    }
    edge = next;
  }
  // Sem nenhuma área cheia é só um título em negrito, mesmo logo acima de uma faixa.
  for (const piece of pieces(band, width)) if (!piece.some((i) => solid[i])) for (const i of piece) band[i] = 0;
  // ...e fecha os vãos estreitos, que são as letras claras.
  const hole = Math.max(8, Math.round(size / 80));
  const fill = (count: number, length: number, at: (line: number, i: number) => number) => {
    for (let l = 0; l < count; l++) {
      let last = -1;
      for (let i = 0; i < length; i++) {
        if (!band[at(l, i)]) continue;
        if (last >= 0 && i - last > 1 && i - last <= hole) for (let k = last + 1; k < i; k++) band[at(l, k)] = 1;
        last = i;
      }
    }
  };
  fill(height, width, (y, x) => y * width + x);
  fill(width, height, (x, y) => y * width + x);
  // Letra clara ou escura? Conta, em cada região, o que se destaca do fundo dela para cada lado.
  for (const region of pieces(band.slice(), width)) {
    let light = 0;
    let deep = 0;
    for (const i of region) {
      if (data[i]! > level[i]! + 0.45 * (paper[i]! - level[i]!)) light++;
      else if (data[i]! < 0.6 * level[i]! && level[i]! - data[i]! > 0.12 * paper[i]!) deep++;
    }
    const kind = deep > light ? SHADOW : LIGHT_TEXT;
    for (const i of region) band[i] = kind;
  }
  return { band, level };
}

/**
 * Apaga as linhas da grade e as bordas do papel de uma direção: traços longos, finos e isolados (um
 * título em negrito também tem trechos compridos, mas com as hastes das letras em cima ou embaixo).
 */
function eraseRules(ink: Uint8Array, out: Uint8Array, lines: number, length: number, at: (line: number, i: number) => number, min: number, thickest: number, nearby: number): void {
  const sums = new Int32Array((lines + 0) * (length + 1));
  for (let l = 0; l < lines; l++) for (let i = 0; i < length; i++) sums[l * (length + 1) + i + 1] = sums[l * (length + 1) + i]! + ink[at(l, i)]!;
  const share = (l: number, from: number, to: number) => (l < 0 || l >= lines ? 0 : (sums[l * (length + 1) + to + 1]! - sums[l * (length + 1) + from]!) / (to - from + 1));
  const erase = (l: number, from: number, to: number) => {
    let up = l;
    let down = l;
    while (up > 0 && l - up <= thickest && share(up - 1, from, to) > 0.5) up--;
    while (down < lines - 1 && down - l <= thickest && share(down + 1, from, to) > 0.5) down++;
    if (down - up + 1 > thickest || share(up - 4, from, to) > nearby || share(down + 4, from, to) > nearby) return;
    for (let k = Math.max(0, up - 2); k <= Math.min(lines - 1, down + 2); k++) for (let i = Math.max(0, from - 2); i <= Math.min(length - 1, to + 2); i++) out[at(k, i)] = 255;
  };
  for (let l = 0; l < lines; l++) {
    let start = -1;
    let last = -1;
    let filled = 0;
    for (let i = 0; i <= length; i++) {
      // Um traço levemente inclinado passa de uma linha para a outra.
      const on = i < length && (ink[at(l, i)] || (l > 0 && ink[at(l - 1, i)]) || (l < lines - 1 && ink[at(l + 1, i)]));
      if (on) {
        if (start < 0) {
          start = i;
          filled = 0;
        }
        last = i;
        filled++;
      } else if (start >= 0 && (i === length || i - last > 2)) {
        // Uma palavra em letra miúda também é um trecho comprido e baixo, mas cheio de vãos.
        if (last - start + 1 >= min && filled >= 0.93 * (last - start + 1)) erase(l, start, last);
        start = -1;
      }
    }
  }
}

/** Imagem limpa: fundo branco, texto escuro e sem a grade da tabela. `letters` é a altura comum das letras. */
export function cleanPage(original: Gray, letters = 0): Gray {
  const image = upright(original);
  const { data, width, height } = image;
  const paperAt = paperLevel(image);
  const half = shrink(image, 2);
  const halfPaper = new Uint8Array(half.width * half.height);
  for (let y = 0; y < half.height; y++) for (let x = 0; x < half.width; x++) halfPaper[y * half.width + x] = paperAt(x * 2, y * 2);
  const { band, level } = darkRegions(half, halfPaper);
  const out = new Uint8Array(width * height);
  const ink = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const hy = Math.min(half.height - 1, y >> 1);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const h = hy * half.width + Math.min(half.width - 1, x >> 1);
      const paper = Math.max(1, halfPaper[h]!);
      // De 0 (tinta) a 1 (papel); na faixa colorida, a letra é que é clara.
      const tone = band[h] === LIGHT_TEXT ? 1 - (data[i]! - level[h]!) / Math.max(20, paper - level[h]!) : data[i]! / (band[h] === SHADOW ? Math.max(1, level[h]!) : paper);
      const value = (tone * 255 - 45) * (255 / 165);
      out[i] = value < 0 ? 0 : value > 255 ? 255 : value;
    }
  }
  // Borda da faixa: um contorno que não é letra.
  for (let y = 1; y < half.height - 1; y++) {
    for (let x = 1; x < half.width - 1; x++) {
      const h = y * half.width + x;
      const inside = band[h] === LIGHT_TEXT;
      if (inside === (band[h + 1] === LIGHT_TEXT) && inside === (band[h + half.width] === LIGHT_TEXT)) continue;
      for (let j = 2 * y - 1; j <= 2 * y + 4 && j < height; j++) for (let i = 2 * x - 1; i <= 2 * x + 4 && i < width; i++) if (j >= 0 && i >= 0) out[j * width + i] = 255;
    }
  }
  for (let i = 0; i < out.length; i++) ink[i] = out[i]! < 230 ? 1 : 0;
  const longest = pageSize(image);
  const thickest = Math.max(5, Math.round(longest / 260));
  eraseRules(ink, out, height, width, (y, x) => y * width + x, Math.max(48, Math.round(longest / 40)), thickest, 0.22);
  // De pé, nenhuma letra chega a este tamanho (nem as de um título): o texto encostado na borda da tabela não impede de apagá-la.
  eraseRules(ink, out, width, height, (x, y) => y * width + x, Math.max(44, Math.round(longest / 52), Math.round(2.4 * letters)), thickest, 0.6);
  return { data: out, width, height };
}
