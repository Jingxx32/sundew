export function PraiseCard({ praise }: { praise: string[] }) {
  return (
    <section className="space-y-3 rounded-2xl border border-success/20 bg-success-soft p-6">
      <h2 className="text-sm font-semibold text-success">Well done</h2>
      <ul className="space-y-2">
        {praise.map((sentence, i) => (
          <li key={i} className="text-sm leading-relaxed text-foreground">
            {sentence}
          </li>
        ))}
      </ul>
    </section>
  );
}
