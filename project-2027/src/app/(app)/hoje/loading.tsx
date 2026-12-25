import { SkeletonCard, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <div className="flex items-center gap-3">
        <div className="skeleton size-14 shrink-0 rounded-full" />
        <div className="flex-1">
          <div className="skeleton h-6 w-44" />
          <div className="skeleton mt-2 h-3.5 w-36" />
        </div>
      </div>
      <div className="skeleton mt-3 h-4 w-48" />
      <div className="mt-3 h-[68px] rounded-card border border-gold-line bg-gold-soft" />
      <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
            {[0, 1].map((i) => (
              <div key={i} className="flex flex-col items-center rounded-card border border-line bg-surface p-4">
                <div className="skeleton h-4 w-20 self-start" />
                <div className="skeleton mt-4 size-[104px] rounded-full" />
                <div className="skeleton mt-9 h-11 w-full rounded-2xl" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[76px] rounded-2xl" />
            ))}
          </div>
          <div className="skeleton h-5 w-52" />
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex gap-2">
                <div className="skeleton mt-4 h-4 w-11 shrink-0" />
                <div className="skeleton h-14 flex-1 rounded-2xl" />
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
