import { RESOURCES, TIME, type Resource, type Resources } from '../rules';

export const ICON: Record<Resource, string> = {
  food: '🌾',
  wood: '🪵',
  ore: '🪨',
};

/** Rates in the rules are per beat; the UI shows them per minute. */
export const PER_MINUTE = 60 / TIME.beat;
export const perMinute = (r: Resources): Resources =>
  Object.fromEntries(RESOURCES.map((k) => [k, (r[k] ?? 0) * PER_MINUTE])) as Resources;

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
