/** One figure in a `ul.stat-tiles` row: the value above its label, and an optional note. */
export function StatTile({
  value,
  label,
  note,
}: {
  value: string;
  label: string;
  note?: string;
}) {
  return (
    <li class="stat-tile">
      <span class="stat-tile__value">{value}</span>
      <span class="stat-tile__label">{label}</span>
      {note && <span class="muted">{note}</span>}
    </li>
  );
}
