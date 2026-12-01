export default function GlobalLoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse py-2" aria-busy="true" aria-label="جاري التحميل">
      <div className="h-9 w-52 rounded-xl bg-zinc-200 dark:bg-zinc-800/80" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-24 rounded-2xl bg-zinc-200/80 dark:bg-zinc-800/60"
          />
        ))}
      </div>
      <div className="h-56 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800/50" />
    </div>
  );
}
