import { RESOURCES, type Resource, type Resources } from '../rules';

export const ICON: Record<Resource, string> = {
  food: '🌾',
  wood: '🪵',
  ore: '🪨',
  science: '🔬',
};

export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Compact inline list like "🪵4 🪨2". */
export const ResourceList = ({ value, sign = false, className = '' }: { value: Resources; sign?: boolean; className?: string }) => {
  const entries = RESOURCES.filter((r) => (value[r] ?? 0) !== 0);
  if (!entries.length) return <span className={className}>—</span>;
  return (
    <span className={`inline-flex flex-wrap gap-x-2 ${className}`}>
      {entries.map((r) => (
        <span key={r} className="whitespace-nowrap">
          {ICON[r]}
          {sign && (value[r] ?? 0) > 0 ? '+' : ''}
          {fmt(value[r] ?? 0)}
        </span>
      ))}
    </span>
  );
};
