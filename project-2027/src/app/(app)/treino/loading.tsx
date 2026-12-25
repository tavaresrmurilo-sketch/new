import { SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader withNav />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-card border border-card-line bg-surface p-4 lg:col-span-2">
          <div className="skeleton mb-2 h-3 w-24" />
          <div className="skeleton mb-5 h-7 w-52" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="mb-3 flex items-center gap-3">
              <div className="skeleton size-10 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-2/3" />
                <div className="skeleton h-3 w-1/3" />
              </div>
            </div>
          ))}
          <div className="skeleton mt-4 h-12 w-full rounded-2xl" />
        </div>
        <SkeletonCard />
        <SkeletonCard lines={2} />
      </div>
    </SkeletonPage>
  );
}
