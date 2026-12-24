"use client";

import { useEffect, useRef } from "react";
import type { Doubt, Strip } from "@/lib/training/sheet-review";

/** Foto de uma página lida: fica só na memória, enquanto a pessoa confere. */
export type Picture = { url: string; width: number; height: number };

/** Altura da letra na tela, em pontos: legível sem precisar ampliar. */
const LETTER = 16;

/**
 * Trecho da foto de onde o exercício saiu, com um contorno no que o leitor teve dúvida. Rola para o lado
 * quando a linha da ficha é mais larga que a tela, e já abre na dúvida.
 */
export function PhotoStrip({ picture, strip, doubts, name }: { picture: Picture; strip: Strip; doubts: Doubt[]; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const scale = LETTER / strip.size;
  const spots = doubts.flatMap((d) => (d.spot ? [d.spot] : []));
  const center = spots[0] ? ((spots[0].x0 + spots[0].x1) / 2 - strip.x0) * scale : 0;
  useEffect(() => {
    if (box.current && center > 0) box.current.scrollLeft = center - box.current.clientWidth / 2;
  }, [center]);
  return (
    <div ref={box} className="overflow-x-auto rounded-xl border border-line bg-white" tabIndex={0} role="img" aria-label={`Trecho da ficha original: ${name}`}>
      <div
        className="relative"
        style={{
          width: (strip.x1 - strip.x0) * scale,
          height: (strip.y1 - strip.y0) * scale,
          backgroundImage: `url(${picture.url})`,
          backgroundSize: `${picture.width * scale}px ${picture.height * scale}px`,
          backgroundPosition: `${-strip.x0 * scale}px ${-strip.y0 * scale}px`,
          backgroundRepeat: "no-repeat",
        }}
      >
        {spots.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-md border-2 border-[#d97706] bg-[#f59e0b]/15"
            style={{ left: (s.x0 - strip.x0) * scale - 4, top: (s.y0 - strip.y0) * scale - 3, width: (s.x1 - s.x0) * scale + 8, height: (s.y1 - s.y0) * scale + 6 }}
          />
        ))}
      </div>
    </div>
  );
}
