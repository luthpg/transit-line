import type { Liff } from '@line/liff';
import { type PropsWithChildren, useEffect } from 'hono/jsx';

export type LiffContextType =
  | 'utou'
  | 'room'
  | 'group'
  | 'none'
  | 'square_chat'
  | 'external';

export interface InitLiffResult {
  liff: Liff;
  userId: string;
  displayName: string;
  contextType: LiffContextType;
}

let initLiffPromise: Promise<InitLiffResult> | null = null;

export const initLiff = (liffId: string, mock = false) => {
  if (initLiffPromise) {
    return initLiffPromise;
  }

  initLiffPromise = (async () => {
    const liff = (await import('@line/liff')).default;
    if (mock) {
      const { LiffMockPlugin } = await import('@line/liff-mock');
      liff.use(new LiffMockPlugin());
      const params = new URLSearchParams(window.location.search);
      const mockContextParam = params.get('mockContext');
      const mockFriendParam = params.get('mockFriend');
      liff.$mock.set((prev) => {
        const baseContext = prev.getContext;
        const nextContext = baseContext
          ? mockContextParam === 'group'
            ? { ...baseContext, type: 'group' as const, groupId: 'mock_group' }
            : mockContextParam === 'room'
              ? { ...baseContext, type: 'room' as const, roomId: 'mock_room' }
              : mockContextParam === 'external'
                ? { ...baseContext, type: 'external' as const }
                : { ...baseContext, type: 'utou' as const, utouId: 'mock_utou' }
          : undefined;
        return {
          ...prev,
          ...(nextContext ? { getContext: nextContext } : {}),
          getFriendship: {
            friendFlag: mockFriendParam !== 'false',
          },
        };
      });
    }
    await liff.init({ liffId, mock });
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: window.location.href });
      if (!mock) {
        return new Promise<InitLiffResult>(() => {});
      }
    }
    const profile = await liff.getProfile();
    const context = liff.getContext();
    const contextType: LiffContextType = context?.type ?? 'external';
    return {
      liff,
      userId: profile.userId,
      displayName: profile.displayName,
      contextType,
    };
  })().catch((e) => {
    initLiffPromise = null;
    throw e;
  });

  return initLiffPromise;
};

export interface Props {
  liffId: string;
  mock?: boolean;
  setMessage?: (message: string) => void;
  setError?: (error: string) => void;
}

export default function LiffProvider({
  children,
  liffId,
  mock = false,
  setMessage,
  setError,
}: PropsWithChildren<Props>) {
  useEffect(() => {
    initLiff(liffId, mock)
      .then(() => {
        setMessage?.('LIFF init succeeded.');
      })
      .catch((e: Error) => {
        console.error('LIFF init failed.');
        setMessage?.('LIFF init failed.');
        setError?.(`${e}`);
      });
  }, []);

  return <>{children}</>;
}
