import { SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader withNav />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-2 rounded-card border border-card-line bg-surface p-4 lg:col-span-8">
          <div className="skeleton mb-4 h-5 w-48" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-2xl border border-line p-3.5">
              <div className="skeleton h-6 w-12" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-32" />
                <div className="skeleton h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-4 lg:col-span-4">
          <SkeletonCard lines={2} />
          <SkeletonCard />
        </div>
      </div>
    </SkeletonPage>
  );
}
