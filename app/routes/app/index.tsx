import { env } from 'hono/adapter';
import { createRoute } from 'honox/factory';
import AppShell from '@/islands/appShell';
import { getInviteTokenFromUrl } from '@/lib/invite';

export default createRoute(async (c) => {
  const { VITE_LIFF_ID, VITE_ENV } = env<{
    VITE_LIFF_ID: string;
    VITE_ENV: string;
  }>(c);
  const mock = VITE_ENV !== 'production';
  const requestUrl = new URL(c.req.url);
  const initialInviteToken = getInviteTokenFromUrl(requestUrl.search);

  return c.render(
    <main className="App max-w-md mx-auto p-6">
      <h1 className="text-2xl font-bold mb-4">💬 帰宅通知アプリ</h1>
      <AppShell
        liffId={VITE_LIFF_ID ?? ''}
        mock={mock}
        initialInviteToken={initialInviteToken}
      />
    </main>,
  );
});
