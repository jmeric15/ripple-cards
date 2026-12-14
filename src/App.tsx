import { TopBar } from './design/TopBar';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { TodayScreen } from './today/TodayScreen';

export function App() {
  return (
    <>
      <main>
        <TopBar />
        <TodayScreen />
      </main>
      <UpdatePrompt />
    </>
  );
}
