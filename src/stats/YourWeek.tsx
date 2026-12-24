import { StatTile } from '../design/StatTile';
import { plural } from '../import/ImportScreen';
import { keyDate } from '../progress/history';
import { percentRight, type WeekRecap } from './stats';

/** One week's row: words newly learnt, accuracy and the busiest day ("Today" when it's today). */
function Week({ title, week, todayKey }: { title: string; week: WeekRecap; todayKey: string }) {
  const { best } = week;
  const bestName =
    best && (best.day === todayKey ? 'Today' : keyDate(best.day, { weekday: 'short' }));
  return (
    <>
      <h4 class="your-week__title">{title}</h4>
      <ul class="stat-tiles">
        <StatTile label="Words learnt" value={String(week.learnt)} />
        <StatTile
          label="Accuracy"
          value={week.answered === 0 ? '—' : `${percentRight(week.answered, week.right)}%`}
        />
        <StatTile
          label="Best day"
          value={bestName ?? '—'}
          note={best && plural(best.answers, 'answer')}
        />
      </ul>
    </>
  );
}

/**
 * Stats' Your week, first on the screen: this week so far and last week, over every deck (the
 * Deck picker narrows only the word counts and charts below).
 */
export function YourWeek(props: { thisWeek: WeekRecap; lastWeek: WeekRecap; todayKey: string }) {
  return (
    <section class="card stats-card">
      <h3>Your week</h3>
      <Week title="This week" week={props.thisWeek} todayKey={props.todayKey} />
      <Week title="Last week" week={props.lastWeek} todayKey={props.todayKey} />
      <p class="muted">
        Words learnt: words with a 21-day gap by the week&rsquo;s end that hadn&rsquo;t one when it
        began. Weeks run Monday to Sunday.
      </p>
    </section>
  );
}
