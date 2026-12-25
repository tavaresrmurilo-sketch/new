import { SkeletonCard, SkeletonHeader, SkeletonPage } from "@/components/ui/skeletons";

export default function Loading() {
  return (
    <SkeletonPage>
      <SkeletonHeader withNav />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-24 rounded-card" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-card border border-card-line bg-surface p-4">
          <div className="skeleton mb-4 h-5 w-40" />
          <div className="skeleton h-48 w-full rounded-2xl" />
        </div>
        <SkeletonCard lines={4} />
      </div>
    </SkeletonPage>
  );
}
