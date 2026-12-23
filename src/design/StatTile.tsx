/** One figure in a `ul.stat-tiles` row: the value above its label, and an optional note; `tone`
 * colours the value by its role (a run is coral). */
export function StatTile({
  value,
  label,
  note,
  tone,
}: {
  value: string;
  label: string;
  note?: string;
  tone?: 'run';
}) {
  return (
    <li class={tone ? `stat-tile stat-tile--${tone}` : 'stat-tile'}>
      <span class="stat-tile__value">{value}</span>
      <span class="stat-tile__label">{label}</span>
      {note && <span class="muted">{note}</span>}
    </li>
  );
}
