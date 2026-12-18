/**
 * Remove metadados de imagens antes de enviá-las à IA externa: EXIF (com a localização do GPS,
 * o modelo do aparelho e a data), XMP, IPTC, comentários e textos embutidos. A imagem em si não
 * muda. JPEG, PNG e WebP; se o arquivo não puder ser lido, volta como veio (o provedor recusa
 * o que não for imagem).
 */

type MediaType = "image/jpeg" | "image/png" | "image/webp";

/** JPEG: tira APP1 (EXIF/XMP), APP12, APP13 (IPTC) e COM; mantém JFIF, perfil de cor e Adobe. */
function stripJpeg(buf: Buffer): Buffer {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const parts: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return buf;
    let m = i + 1;
    while (m < buf.length && buf[m] === 0xff) m++;
    if (m >= buf.length) return buf;
    const marker = buf[m]!;
    // Início dos dados da imagem: o resto vai como está.
    if (marker === 0xda || marker === 0xd9) {
      parts.push(buf.subarray(m - 1));
      return Buffer.concat(parts);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(buf.subarray(m - 1, m + 1));
      i = m + 1;
      continue;
    }
    if (m + 2 >= buf.length) return buf;
    const length = buf.readUInt16BE(m + 1);
    const end = m + 1 + length;
    if (length < 2 || end > buf.length) return buf;
    const drop = marker === 0xe1 || marker === 0xec || marker === 0xed || marker === 0xfe;
    if (!drop) parts.push(buf.subarray(m - 1, end));
    i = end;
  }
  return Buffer.concat(parts);
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

/** PNG: tira os blocos de texto, EXIF e data; os demais (imagem, cor, transparência) ficam. */
function stripPng(buf: Buffer): Buffer {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) return buf;
  const parts: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const length = buf.readUInt32BE(i);
    const type = buf.toString("latin1", i + 4, i + 8);
    const end = i + 12 + length;
    if (end > buf.length) return buf;
    if (!PNG_DROP.has(type)) parts.push(buf.subarray(i, end));
    i = end;
    if (type === "IEND") break;
  }
  return Buffer.concat(parts);
}

/** WebP: tira os blocos EXIF e XMP e desliga os avisos deles no cabeçalho VP8X. */
function stripWebp(buf: Buffer): Buffer {
  if (buf.length < 12 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WEBP") return buf;
  const parts: Buffer[] = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const type = buf.toString("latin1", i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > buf.length) return buf;
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = Buffer.from(buf.subarray(i, Math.min(end, buf.length)));
      if (type === "VP8X" && chunk.length > 8) chunk[8] = chunk[8]! & ~0x0c;
      parts.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(parts);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "latin1");
  header.writeUInt32LE(body.length + 4, 4);
  header.write("WEBP", 8, "latin1");
  return Buffer.concat([header, body]);
}

/** Recebe e devolve o conteúdo em base64. */
export function stripImageMetadata(mediaType: MediaType, base64: string): string {
  try {
    const buf = Buffer.from(base64, "base64");
    const clean = mediaType === "image/jpeg" ? stripJpeg(buf) : mediaType === "image/png" ? stripPng(buf) : stripWebp(buf);
    return clean.toString("base64");
  } catch {
    return base64;
  }
}

export function imageDataUrl(mediaType: MediaType, base64: string): string {
  return `data:${mediaType};base64,${base64}`;
}
