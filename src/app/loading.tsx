export default function GlobalLoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse py-2" aria-busy="true" aria-label="جاري التحميل">
      <div className="h-9 w-52 rounded-xl bg-[#E2E8F0] dark:bg-[#1E293B]" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-[#E2E8F0]/80 dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]"
          />
        ))}
      </div>
      <div className="h-56 rounded-2xl bg-[#E2E8F0]/70 dark:bg-[#131C31] border border-[#E2E8F0] dark:border-[#1E293B]" />
    </div>
  );
}
