import { UpdatePrompt } from './pwa/UpdatePrompt';
import { TodayScreen } from './today/TodayScreen';

export function App() {
  return (
    <>
      <main>
        <TodayScreen />
      </main>
      <UpdatePrompt />
    </>
  );
}
