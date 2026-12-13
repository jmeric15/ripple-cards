import { UpdatePrompt } from './pwa/UpdatePrompt';
import { TodayScreen } from './today/TodayScreen';

export function App() {
  return (
    <>
      <main>
        <h1>Ripple</h1>
        <TodayScreen />
      </main>
      <UpdatePrompt />
    </>
  );
}
