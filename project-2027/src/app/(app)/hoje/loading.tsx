import { SkeletonCard, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <div className="mb-6">
        <div className="skeleton mb-3 h-3 w-32" />
        <div className="skeleton h-10 w-60" />
      </div>
      <div className="mb-4 grid grid-cols-7 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="skeleton h-16 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-card border border-line bg-surface p-5 lg:col-span-2">
          <div className="flex items-center gap-5">
            <div className="skeleton size-24 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2.5">
              <div className="skeleton h-5 w-40" />
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-4 w-3/4" />
            </div>
          </div>
        </div>
        <SkeletonCard lines={2} />
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard lines={2} />
      </div>
    </SkeletonPage>
  );
}
