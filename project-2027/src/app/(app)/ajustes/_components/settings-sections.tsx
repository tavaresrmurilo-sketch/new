"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { BACK_LINK } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";

/**
 * Ajustes no celular: um índice e uma seção por vez, como nos ajustes do próprio aparelho. Em telas
 * largas, tudo continua numa página só, com os atalhos no topo.
 *
 * Quem manda é o endereço (/ajustes#seguranca): links de outras telas, avisos e o botão voltar
 * levam à seção certa. Todas as seções ficam montadas; nada do que foi digitado se perde ao trocar.
 */

/** null = o app ainda não acordou: até lá o próprio CSS (:target) já mostra a seção do endereço. */
const OpenSection = createContext<string | null>(null);

function subscribe(onChange: () => void) {
  // Links do app trocam o endereço sem "hashchange"; onde existe, a Navigation API avisa.
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  navigation?.addEventListener("currententrychange", onChange);
  // iPhones sem a Navigation API: confere o endereço logo depois de cada toque.
  const recheck = () => [0, 150, 600].forEach((ms) => window.setTimeout(onChange, ms));
  if (!navigation) window.addEventListener("click", recheck);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
    navigation?.removeEventListener("currententrychange", onChange);
    window.removeEventListener("click", recheck);
  };
}

const targetId = () => {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return "";
  }
};

/** A seção do endereço, ou a que contém o item do endereço (#memoria fica dentro de #assistente). */
const currentSection = () => {
  const id = targetId();
  return id ? (document.getElementById(id)?.closest<HTMLElement>("[data-secao]")?.id ?? "") : "";
};

const onPhone = () => window.matchMedia("(width < 64rem)").matches;

export type SettingsGroup = { label: string; items: Array<{ id: string; label: string; text: string; icon: ReactNode }> };

export function SettingsSections({ groups, intro, children }: { groups: SettingsGroup[]; intro: ReactNode; children: ReactNode }) {
  const open = useSyncExternalStore(subscribe, currentSection, () => null);
  const indexScroll = useRef(0);
  const cameFromIndex = useRef(false);
  const before = useRef<string | null>(null);

  useEffect(() => {
    const previous = before.current;
    before.current = open;
    if (open === null || open === previous) return;
    if (previous === null) {
      // O app acabou de acordar. O navegador já levou a tela até a seção, e a pessoa pode ter começado a rolar:
      // não mexe. Só falta ir quando a seção chegou depois da carga, porque aí o navegador já desistiu dela.
      if (open && window.scrollY === 0) document.getElementById(targetId())?.scrollIntoView({ block: "start", behavior: "instant" });
      return;
    }
    if (!onPhone()) return;
    if (open === "") {
      if (previous) window.scrollTo({ top: indexScroll.current, behavior: "instant" });
      return;
    }
    if (previous) cameFromIndex.current = false; // de uma seção direto para outra
    const id = targetId();
    if (id === open) window.scrollTo({ top: 0, behavior: "instant" });
    else document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
    // Quem usa leitor de tela ou teclado segue para o título da seção que abriu.
    // No quadro seguinte: ao seguir um link #seção, o navegador ainda devolve o foco para a página.
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>(`#${CSS.escape(open)} h2`)?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Um toque num link "#seção" troca o endereço sem o Next saber. Sem este aviso, ao salvar qualquer
  // coisa ele devolveria o endereço anterior e a tela pularia para outra seção.
  useEffect(() => {
    const tellRouter = () => window.history.replaceState(window.history.state, "", window.location.href);
    // Toque dado antes de a tela acordar: o aviso daquele momento já passou (o endereço novo ainda não tem os dados do Next).
    if (window.history.state === null) tellRouter();
    window.addEventListener("hashchange", tellRouter);
    return () => window.removeEventListener("hashchange", tellRouter);
  }, []);

  const items = groups.flatMap((g) => g.items);
  return (
    <OpenSection.Provider value={open}>
      <div className="group/ajustes">
        <div className={cn(open === null ? "max-lg:group-has-[:target]/ajustes:hidden" : open !== "" && "max-lg:hidden")}>
          {intro}
          <nav aria-label="Seções dos ajustes">
            <div className="mb-5 hidden flex-wrap gap-2 lg:flex">
              {items.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="shrink-0 rounded-xl border border-line bg-surface px-3.5 py-1.5 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:text-fg"
                >
                  {item.label}
                </a>
              ))}
            </div>
            <div className="space-y-6 lg:hidden">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="group-title mb-2 px-1">{group.label}</p>
                  <ul className="divide-y divide-line overflow-hidden rounded-card border border-card-line bg-surface">
                    {group.items.map((item) => (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          onClick={() => {
                            indexScroll.current = window.scrollY;
                            cameFromIndex.current = true;
                          }}
                          className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors active:bg-surface-2"
                        >
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-tile text-accent [&_svg]:size-[18px]">{item.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-fg">{item.label}</span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-muted">{item.text}</span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-dim" aria-hidden />
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
        </div>

        <div className={cn("lg:hidden", open === null ? "hidden max-lg:group-has-[:target]/ajustes:block" : open === "" && "hidden")}>
          <h1 className="sr-only">Ajustes</h1>
          <a
            href="#indice"
            onClick={(event) => {
              // Veio do índice: volta de verdade, sem empilhar telas no botão voltar do aparelho.
              if (!cameFromIndex.current) return;
              event.preventDefault();
              cameFromIndex.current = false;
              window.history.back();
            }}
            className={cn(BACK_LINK, "mb-3")}
          >
            <ChevronLeft className="size-5" aria-hidden /> Ajustes
          </a>
        </div>

        <div className="lg:space-y-4">{children}</div>
      </div>
    </OpenSection.Provider>
  );
}

export function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  const open = useContext(OpenSection);
  return (
    <section id={id} data-secao className={cn("scroll-mt-[100vh] lg:scroll-mt-24", open === null ? "max-lg:hidden max-lg:target:block max-lg:has-[:target]:block" : open !== id && "max-lg:hidden")}>
      <Card className="p-4 sm:p-6">
        <h2 tabIndex={-1} className="text-lg font-semibold text-fg outline-none">
          {title}
        </h2>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
        <div className="mt-5">{children}</div>
      </Card>
    </section>
  );
}
