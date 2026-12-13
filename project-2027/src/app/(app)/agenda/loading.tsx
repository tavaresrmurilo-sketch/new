import { SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader withNav />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-card border border-line bg-surface p-5 lg:col-span-5">
          <div className="skeleton mb-4 h-5 w-36" />
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 35 }, (_, i) => (
              <div key={i} className="skeleton aspect-square rounded-2xl" />
            ))}
          </div>
        </div>
        <SkeletonCard className="lg:col-span-7" lines={5} />
      </div>
    </SkeletonPage>
  );
}
