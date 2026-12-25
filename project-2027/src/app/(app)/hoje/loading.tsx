import { SkeletonCard, SkeletonPage } from "@/components/ui/skeletons";
import { HomeTitle } from "./_components/home-title";

/** O esqueleto da tela Hoje, com as mesmas medidas: nada muda de lugar quando o conteúdo chega. */
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="-mt-[calc(23*var(--u))] lg:mt-0">
        <div className="u-h-53 u-w-278 u-rounded-12 u-mr-2 ml-auto border border-accent-line bg-accent-soft" />
        <div className="u-mt-15 u-pl-7 u-pr-6 flex items-start justify-between">
          <div className="u-pt-8">
            <div className="skeleton u-h-60 u-w-520" />
            <div className="skeleton u-mt-16 u-h-40 u-w-330" />
          </div>
          <div className="u-size-105 rounded-full border-1 border-leaf bg-tile-green" />
        </div>
      </div>
      <div className="u-mt-47 grid grid-cols-1 gap-x-8 lg:mt-9 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <HomeTitle className="u-mb-31">Monitoramento diário</HomeTitle>
          <div className="u-gap-27 grid grid-cols-2">
            {["bg-tile-water", "bg-tile-green"].map((tone, i) => (
              <div key={tone} className={`u-h-312 u-rounded-22 border bg-surface ${i === 0 ? "border-card-line" : "border-leaf-line"}`}>
                <div className="u-pl-26 u-pt-33 flex">
                  <div className={`u-size-114 u-rounded-20 ${tone}`} />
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
              <div key={i} className={`${height} u-rounded-20 u-pl-24 u-pt-13 border border-card-line bg-surface`}>
                <div className="u-w-88 u-h-68 u-rounded-13 bg-tile" />
              </div>
            ))}
          </div>
        </div>
        <div className="hidden space-y-4 lg:col-span-5 lg:block">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </div>
    </SkeletonPage>
  );
}
