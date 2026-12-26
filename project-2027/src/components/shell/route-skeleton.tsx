"use client";

import { usePathname } from "next/navigation";
import type { ComponentType, ReactNode } from "react";
import { HomeTitle } from "@/app/(app)/hoje/_components/home-title";
import { TreinoNav } from "@/app/(app)/treino/_components/treino-nav";
import { SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeletons";
import { cn } from "@/lib/cn";
import { foodDiarySubtitle, hasFixedTop, isSection, SectionTop, sleepSubtitle, type SectionPath, type TopPath } from "./section-top";

const times = (count: number) => Array.from({ length: count }, (_, i) => i);
const box = "rounded-card border border-card-line bg-surface p-4";

/** A tela Hoje, com as mesmas medidas (hoje/_cards/header.tsx e hoje/page.tsx): nada muda de lugar quando ela chega. */
function HomeSkeleton() {
  return (
    <>
      <div className="-mt-[calc(23*var(--u))] grid grid-cols-[minmax(0,1fr)_auto] lg:mt-0 lg:min-h-[108px] lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:items-end lg:[--u:0.52px]">
        <div className="u-mr-2 col-span-2 flex justify-self-end lg:order-2 lg:col-span-1 lg:mb-3 lg:mr-5">
          <div className="u-h-53 u-w-278 u-rounded-12 border border-accent-line bg-accent-soft" />
        </div>
        <div className="u-mt-18 u-pl-7 min-w-0 lg:order-1 lg:mt-0 lg:self-center">
          <div className="flex u-h-72 items-center">
            <div className="skeleton u-h-60 u-w-520" />
          </div>
          <div className="skeleton u-mt-10 u-h-40 u-w-330" />
        </div>
        <div className="u-size-105 u-mt-15 u-mr-6 u-ml-20 rounded-full border-1 border-leaf bg-tile-green lg:order-3 lg:m-0" />
      </div>
      <div className="u-mt-47 grid grid-cols-1 gap-x-8 lg:mt-9 lg:grid-cols-12 lg:items-start">
        <div className="lg:col-span-7">
          <HomeTitle className="u-mb-31">Monitoramento diário</HomeTitle>
          <div className="u-gap-27 grid grid-cols-2">
            {["bg-tile-water", "bg-tile-green"].map((tone, i) => (
              <div key={tone} className={cn("u-h-312 u-rounded-22 border bg-surface", i === 0 ? "border-card-line" : "border-leaf-line")}>
                <div className="u-pl-26 u-pt-33 flex">
                  <div className={cn("u-size-114 u-rounded-20", tone)} />
                  <div className="u-ml-22 u-pt-8">
                    <div className="skeleton u-h-40 u-w-150" />
                    <div className="skeleton u-mt-18 u-h-28 u-w-210" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <HomeTitle className="u-mt-34 u-mb-36">Minha rotina</HomeTitle>
          <div className="u-gap-21 flex flex-col">
            {["u-h-373", "u-h-93", "u-h-93", "u-h-93"].map((height, i) => (
              <div key={i} className={cn(height, "u-rounded-20 u-pl-24 u-pt-13 border border-card-line bg-surface")}>
                <div className="u-w-88 u-h-68 u-rounded-13 bg-tile" />
              </div>
            ))}
          </div>
        </div>
        {/* No celular, as ações rápidas ficam mais abaixo, fora da primeira vista. */}
        <div className="hidden lg:col-span-5 lg:block">
          <HomeTitle className="u-mb-36">Ações rápidas</HomeTitle>
          <div className="u-gap-21 grid grid-cols-3">
            {times(6).map((i) => (
              <div key={i} className="u-rounded-20 flex min-h-[84px] justify-center border border-line bg-surface py-2.5">
                <div className="u-w-90 u-h-70 u-rounded-13 bg-tile" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/** Linhas de uma lista: o quadrado do ícone, o nome e uma linha de apoio. */
function Rows({ count, className = "py-3" }: { count: number; className?: string }) {
  return times(count).map((i) => (
    <div key={i} className={cn("flex items-center gap-3", className)}>
      <div className="skeleton size-10 shrink-0 rounded-xl" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-4 w-2/3" />
        <div className="skeleton h-3 w-1/3" />
      </div>
    </div>
  ));
}

function TrainingSkeleton() {
  return (
    <>
      <div className={cn(box, "mb-4")}>
        <div className="skeleton mb-3 h-6 w-28" />
        <div className="grid grid-cols-7 gap-1.5">
          {times(7).map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-line bg-surface-2/50" />
          ))}
        </div>
        <div className="skeleton mt-4 h-3 w-full max-w-md" />
        <div className="skeleton mt-2 h-3 w-1/2 sm:hidden" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className={box}>
          <div className="skeleton h-6 w-40" />
          <div className="skeleton mb-4 mt-2 h-4 w-24" />
          <Rows count={4} />
        </div>
        <SkeletonCard />
      </div>
    </>
  );
}

function NutritionSkeleton() {
  return (
    <>
      <div className="mb-4 flex items-center gap-2 max-[374px]:-mx-2 max-[374px]:gap-0.5">
        <span className="size-9" />
        <div className="grid flex-1 grid-cols-7 gap-1.5 max-[374px]:gap-1">
          {times(7).map((i) => (
            <div key={i} className="h-[67px] rounded-xl border border-line bg-surface" />
          ))}
        </div>
        <span className="size-9" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={cn(box, "lg:col-span-7 xl:col-span-8")}>
          <div className="skeleton h-5 w-56" />
          <div className="skeleton mt-2 h-3 w-44" />
          <div className="mb-4 mt-3 flex gap-2">
            <div className="skeleton h-9 w-28 rounded-xl" />
            <div className="skeleton h-9 w-22 rounded-xl" />
          </div>
          <div className="space-y-2">
            {times(5).map((i) => (
              <div key={i} className="rounded-2xl border border-line bg-surface-2/50 p-3.5 sm:p-4">
                <div className="flex h-9 items-center gap-3">
                  <div className="skeleton h-5 w-12" />
                  <div className="skeleton h-4 w-32" />
                </div>
                <div className="skeleton mt-3 h-4 w-1/2" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-4 lg:col-span-5 xl:col-span-4">
          <SkeletonCard lines={2} />
          <SkeletonCard />
        </div>
      </div>
    </>
  );
}

function AgendaSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className={box}>
        <div className="mb-4 flex h-9 items-center">
          <div className="skeleton h-6 w-44" />
        </div>
        <div className="skeleton mb-3 h-4 w-full" />
        <div className="grid grid-cols-7 gap-1">
          {times(42).map((i) => (
            <div key={i} className="flex aspect-square justify-center pt-1.5 sm:pt-2">
              <div className="skeleton size-5 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="mt-5 space-y-2 border-t border-line pt-4">
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-1/3" />
        </div>
      </div>
      <SkeletonCard lines={5} />
    </div>
  );
}

function ProgressSkeleton() {
  return (
    <>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {["h-[181px]", "h-[160px]", "h-[148px]"].map((height) => (
          <div key={height} className={cn(box, height, "md:h-[202px]")}>
            <div className="skeleton h-5 w-28" />
            <div className="skeleton mt-3 h-9 w-24" />
            <div className="skeleton mt-3 h-4 w-3/4" />
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {times(2).map((i) => (
          <div key={i} className={box}>
            <div className="skeleton h-6 w-44" />
            <div className="skeleton mt-4 h-61 w-full rounded-2xl" />
          </div>
        ))}
      </div>
    </>
  );
}

function RecoverySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className={cn(box, "lg:col-span-7")}>
        <div className="flex items-center gap-3">
          <div className="skeleton size-11 rounded-xl" />
          <div className="skeleton h-6 w-40" />
        </div>
        <div className="mt-4 flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="size-32 rounded-full border-[10px] border-surface-3" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
          </div>
        </div>
        <div className="mt-5 space-y-3 border-t border-line pt-4">
          {times(6).map((i) => (
            <div key={i} className="skeleton h-3 w-full" />
          ))}
        </div>
        <div className="skeleton mt-6 h-3 w-full" />
        <div className="skeleton mt-2 h-3 w-2/3" />
      </div>
      <SkeletonCard className="lg:col-span-5" />
    </div>
  );
}

/** Conversa (assistente/page.tsx): o convite para perguntar em cima e a caixa de mensagem onde ela fica de verdade. */
function AssistantSkeleton() {
  return (
    <div className="max-lg:-mb-16 max-lg:flex max-lg:min-h-[calc(100dvh-148*var(--u)-var(--nav-h)-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-lg:flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-8">
      <div className="min-w-0 max-lg:flex max-lg:flex-1 max-lg:flex-col">
        <div className="mb-2 flex h-9 items-center lg:hidden">
          <div className="skeleton h-5 w-24" />
        </div>
        <div className="flex flex-1 flex-col lg:min-h-[calc(100dvh-140px)]">
          <div className="mx-auto w-full max-w-2xl flex-1 pt-6 lg:pt-14">
            <div className="skeleton h-6.5 w-28" />
            <div className="mt-5 space-y-2">
              <div className="skeleton h-[35px] w-52 sm:h-12 sm:w-72" />
              <div className="skeleton h-[35px] w-60 sm:h-12 sm:w-80" />
            </div>
            <div className="mt-5 max-w-lg space-y-2">
              {["w-full", "w-full", "w-full", "w-3/4 sm:hidden"].map((width, i) => (
                <div key={i} className={cn("skeleton h-4", width)} />
              ))}
            </div>
            <div className="mt-9 grid gap-2.5 sm:grid-cols-2">
              {times(8).map((i) => (
                <div key={i} className={cn("h-[70px] rounded-2xl border border-line bg-surface", i > 3 && "max-lg:hidden")} />
              ))}
            </div>
          </div>
          <div className="sticky bottom-[calc(var(--nav-h)+env(safe-area-inset-bottom))] -mx-(--page-x) mt-2 bg-[linear-gradient(to_top,var(--color-bg)_72%,transparent)] px-(--page-x) pb-3 pt-7 sm:-mx-6 sm:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-6">
            <div className="mx-auto w-full max-w-2xl">
              <div className="h-[58px] rounded-2xl border border-line-strong bg-surface" />
              <div className="mx-auto mt-2 h-10 sm:h-5" />
            </div>
          </div>
        </div>
      </div>
      <div className="hidden space-y-4 pt-16 lg:block">
        <div className="skeleton h-5 w-24" />
        <div className="h-11 rounded-xl border border-accent-line bg-accent-soft" />
        {times(5).map((i) => (
          <div key={i} className="skeleton h-4 w-3/4" />
        ))}
      </div>
    </div>
  );
}

function ListSkeleton({ first = "h-12" }: { first?: string }) {
  return (
    <div className="space-y-5">
      <div className={cn("rounded-card border border-card-line bg-surface", first)} />
      <div className={cn(box, "py-1")}>
        <Rows count={6} />
      </div>
      <SkeletonCard />
    </div>
  );
}

/** O corpo das telas de dentro. */
function AnySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className={box}>
        <div className="skeleton mb-2 h-6 w-44" />
        <Rows count={4} />
      </div>
      <SkeletonCard lines={4} />
      <SkeletonCard />
    </div>
  );
}

/** A parte de baixo de cada tela principal, com a largura da tela de verdade. */
const BODIES: Record<SectionPath, { Body: ComponentType; frame?: string }> = {
  "/treino": { Body: TrainingSkeleton },
  "/nutricao": { Body: NutritionSkeleton },
  "/agenda": { Body: AgendaSkeleton },
  "/evolucao": { Body: ProgressSkeleton },
  "/recuperacao": { Body: RecoverySkeleton },
  "/notificacoes": { Body: ListSkeleton, frame: "mx-auto max-w-2xl" },
  "/convites": { Body: ListSkeleton, frame: "mx-auto max-w-3xl" },
  "/ajuda": { Body: ListSkeleton, frame: "mx-auto max-w-3xl" },
  "/ajustes": { Body: () => <ListSkeleton first="h-17" />, frame: "max-w-3xl" },
};

/** Largura das telas de dentro que não ocupam a página inteira. */
const INNER_FRAMES: Partial<Record<TopPath, string>> = {
  "/nutricao/compras": "mx-auto max-w-3xl",
  "/treino/importar": "mx-auto max-w-3xl",
  "/ajuda/contato": "mx-auto max-w-2xl",
  "/ajuda/solicitacoes": "mx-auto max-w-2xl",
  "/ajustes/lembretes": "mx-auto max-w-2xl",
};

const Late = ({ className }: { className: string }) => <span className={cn("skeleton inline-block h-4 max-w-full align-middle", className)} />;

/** O texto da tela, com o pedaço que depende da pessoa ainda por chegar. */
function partial(text: (piece: string) => string, className: string) {
  const [before, after] = text("|").split("|");
  return (
    <>
      {before}
      <Late className={className} />
      {after}
    </>
  );
}

/** O que o alto da tela tem e depende dos dados, com o tamanho dos botões: o lugar fica marcado até chegar. */
const LATE: Partial<Record<TopPath, { subtitle?: ReactNode; actions?: string[] }>> = {
  "/notificacoes": { subtitle: <Late className="w-72" /> },
  "/convites": { subtitle: <Late className="w-72" /> },
  "/agenda": { actions: ["h-11 w-25"] },
  "/agenda/tarefas": { subtitle: <Late className="w-24" />, actions: ["h-11 w-25"] },
  "/evolucao/conquistas": { actions: ["h-9 w-36"] },
  "/evolucao/metas": { actions: ["h-11 w-25"] },
  "/evolucao/recordes": { actions: ["h-11 w-25"] },
  "/nutricao/diario": { subtitle: partial(foodDiarySubtitle, "w-44") },
  "/nutricao/receitas": { actions: ["h-11 w-25"] },
  "/recuperacao/sono": { subtitle: partial(sleepSubtitle, "w-10"), actions: ["h-11 w-33"] },
  "/treino/exercicios": { actions: ["h-11 w-25"] },
  "/treino/fichas": { actions: ["h-11 w-34", "h-11 w-25"] },
  "/ajuda/solicitacoes": { actions: ["h-9 w-21"] },
};

/** Telas de um item (receita, artigo, rotina guiada): começam com "‹ Voltar", e o título é o do item. */
export function itemFrame(path: string): string | null {
  if (/^\/(ajuda|recuperacao\/mobilidade)\/.|\/cozinhar$/.test(path)) return "mx-auto max-w-2xl";
  return /^\/nutricao\/receitas\/./.test(path) ? "mx-auto max-w-3xl" : null;
}

/** A estrutura de uma tela do app, para mostrar na hora enquanto os dados não chegam. Sem `path`, a da tela atual. */
export function RouteSkeleton({ path }: { path?: string }) {
  const pathname = usePathname();
  const target = path ?? pathname;
  const section = `/${target.split("/")[1]}`;
  if (section === "/hoje" || section === "/assistente") {
    const Body = section === "/hoje" ? HomeSkeleton : AssistantSkeleton;
    return (
      <SkeletonPage>
        <Body />
      </SkeletonPage>
    );
  }
  if (hasFixedTop(target)) {
    const { Body, frame } = isSection(target) ? BODIES[target] : { Body: AnySkeleton, frame: INNER_FRAMES[target] };
    const late = LATE[target];
    return (
      <div className={frame}>
        <SectionTop path={target} subtitle={late?.subtitle} actions={late?.actions?.map((size) => <span key={size} className={cn("skeleton", size)} />)} />
        <SkeletonPage>
          <Body />
        </SkeletonPage>
      </div>
    );
  }
  const frame = itemFrame(target);
  return (
    <div className={frame ?? undefined}>
      {frame && (
        <div className="mb-2 flex h-11 items-center">
          <div className="skeleton h-4 w-24" />
        </div>
      )}
      <SkeletonHeader />
      {target.startsWith("/treino/fichas/") && <TreinoNav />}
      <SkeletonPage>
        <AnySkeleton />
      </SkeletonPage>
    </div>
  );
}
