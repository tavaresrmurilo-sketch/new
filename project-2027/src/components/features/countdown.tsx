"use client";

import { useEffect, useState } from "react";

function parts(ms: number) {
  const clamped = Math.max(0, ms);
  const days = Math.floor(clamped / 86_400_000);
  const hours = Math.floor((clamped % 86_400_000) / 3_600_000);
  const minutes = Math.floor((clamped % 3_600_000) / 60_000);
  return { days, hours, minutes };
}

/** Contagem regressiva ao vivo até o retorno (o instante vem do servidor, no fuso do atleta). */
export function Countdown({ targetIso, initialNowIso }: { targetIso: string; initialNowIso: string }) {
  const target = new Date(targetIso).getTime();
  const [now, setNow] = useState(() => new Date(initialNowIso).getTime());
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const { days, hours, minutes } = parts(target - now);
  const reached = target - now <= 0;
  if (reached) {
    return <p className="num text-[64px] font-extrabold uppercase leading-none text-accent">Chegou o dia</p>;
  }
  return (
    <div className="flex items-end gap-5">
      <div>
        <span className="num block text-[88px] font-extrabold leading-[0.8] tracking-tight text-fg sm:text-[104px]">{days}</span>
        <span className="label-caps mt-2 block">{days === 1 ? "dia" : "dias"}</span>
      </div>
      <div className="mb-1 flex gap-4 pb-6">
        <div>
          <span className="num block text-3xl font-bold leading-none text-muted">{String(hours).padStart(2, "0")}</span>
          <span className="label-caps mt-1 block text-[10px]">h</span>
        </div>
        <div>
          <span className="num block text-3xl font-bold leading-none text-muted">{String(minutes).padStart(2, "0")}</span>
          <span className="label-caps mt-1 block text-[10px]">min</span>
        </div>
      </div>
    </div>
  );
}
