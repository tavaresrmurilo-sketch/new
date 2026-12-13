"use client";

import { Check } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { PhoneScreen } from "./phone-screen";

export type TourItem = {
  id: string;
  tab: string;
  title: string;
  text: string;
  points: string[];
  image: { src: string; alt: string };
};

/**
 * Apresentação interativa das funções: abas acessíveis (setas, Home e End) com a tela real do
 * app ao lado. Todos os painéis ficam no HTML (bom para leitores de tela e buscadores); só o
 * ativo aparece, e as imagens dos outros carregam quando a aba é aberta.
 */
export function FeatureTour({ items }: { items: TourItem[] }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = items.length - 1;
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
      <div className="min-w-0">
        <div role="tablist" aria-label="Funções do app" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {items.map((item, i) => (
            <button
              key={item.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tour-tab-${item.id}`}
              aria-selected={i === active}
              aria-controls={`tour-panel-${item.id}`}
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={cn(
                "h-11 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors",
                i === active ? "border-accent-line bg-accent-soft text-accent-bright" : "border-line bg-surface text-muted hover:border-line-strong hover:text-fg",
              )}
            >
              {item.tab}
            </button>
          ))}
        </div>
        {items.map((item, i) => (
          <div key={item.id} role="tabpanel" id={`tour-panel-${item.id}`} aria-labelledby={`tour-tab-${item.id}`} hidden={i !== active} className="fade-swap mt-7">
            <h3 className="num text-3xl font-bold uppercase leading-none tracking-tight text-fg sm:text-4xl">{item.title}</h3>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">{item.text}</p>
            <ul className="mt-5 space-y-2.5">
              {item.points.map((point) => (
                <li key={point} className="flex items-start gap-3 text-[15px] text-fg">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-bright">
                    <Check className="size-3.5" aria-hidden />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
            {/* No celular, a tela aparece logo abaixo do texto da aba. */}
            <div className="mt-8 flex justify-center lg:hidden">
              <PhoneScreen src={item.image.src} alt={item.image.alt} className="w-[min(78vw,290px)]" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        {items.map((item, i) => (
          <div key={item.id} hidden={i !== active} className="fade-swap">
            <PhoneScreen src={item.image.src} alt={item.image.alt} className="w-[300px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
