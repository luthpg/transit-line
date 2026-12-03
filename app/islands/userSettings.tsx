import { useEffect, useState } from 'hono/jsx';
import { Button } from '@/islands/button';
import { initLiff } from '@/islands/liff';
import { clearUserDestination, createInvite, getUserSettings } from '@/lib/api';
import { buildInviteUrl, type DestinationType } from '@/lib/invite';

interface Props {
  liffId: string;
  mock?: boolean;
}

const getDestinationBadge = (type: DestinationType | '') => {
  if (type === 'group') return { icon: '👥', label: 'LINEグループ' };
  if (type === 'room') return { icon: '👥', label: '複数人トーク' };
  return { icon: '👤', label: '個人' };
};

export default function UserSettings({ liffId, mock = false }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [userId, setUserId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [hasDestination, setHasDestination] = useState(false);
  const [destinationName, setDestinationName] = useState('');
  const [destinationType, setDestinationType] = useState<DestinationType | ''>(
    '',
  );
  const [fallbackInviteUrl, setFallbackInviteUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    initLiff(liffId, mock)
      .then(async ({ userId, displayName }) => {
        if (!active) return;
        setUserId(userId);
        setDisplayName(displayName);
        const settings = await getUserSettings(userId);
        if (!active) return;
        setHasDestination(settings.hasDestination);
        setDestinationName(settings.destinationName);
        setDestinationType(settings.destinationType);
        if (!settings.hasDestination) {
          setIsOpen(true);
        }
      })
      .catch((e) => {
        console.error(e);
        if (active) {
          setError('設定の読み込みに失敗しました');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const showNotice = (text: string) => {
    setError('');
    setMessage(text);
  };

  const issueInviteUrl = async () => {
    const { token } = await createInvite(userId, displayName || 'ユーザー');
    return buildInviteUrl(liffId, token, window.location.origin, mock);
  };

  const handleShareInvite = async () => {
    if (!userId || submitting) return;
    setSubmitting(true);
    setError('');
    setMessage('');
    setFallbackInviteUrl('');

    try {
      const { liff } = await initLiff(liffId, mock);
      const inviteUrl = await issueInviteUrl();

      if (!liff.isApiAvailable('shareTargetPicker')) {
        setFallbackInviteUrl(inviteUrl);
        setError(
          'この環境ではLINEの送信先選択を利用できません。下のリンクをコピーして共有してください。',
        );
        return;
      }

      const senderLabel = displayName || 'ユーザー';
      const result = await liff.shareTargetPicker(
        [
          {
            type: 'flex',
            altText: `${senderLabel}さんから帰宅通知の招待が届いています`,
            contents: {
              type: 'bubble',
              body: {
                type: 'box',
                layout: 'vertical',
                spacing: 'md',
                contents: [
                  {
                    type: 'text',
                    text: '🚃 帰宅通知の招待',
                    weight: 'bold',
                    size: 'lg',
                  },
                  {
                    type: 'text',
                    text: `${senderLabel}さんの帰宅通知を受け取るには、下のボタンから設定を完了してください（個人・グループ対応）。`,
                    wrap: true,
                    size: 'sm',
                    color: '#555555',
                  },
                ],
              },
              footer: {
                type: 'box',
                layout: 'vertical',
                contents: [
                  {
                    type: 'button',
                    style: 'primary',
                    color: '#06C755',
                    action: {
                      type: 'uri',
                      label: '通知先として設定する',
                      uri: inviteUrl,
                    },
                  },
                ],
              },
            },
          },
        ],
        { isMultiple: false },
      );

      if (result?.status === 'success') {
        showNotice(
          '招待を送信しました！相手（またはグループ）でリンクを開いて設定を完了してください。',
        );
      }
    } catch (e) {
      console.error(e);
      setError(
        'LINEでの招待送信に失敗しました。「招待リンクをコピー」をお試しください。',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!userId || submitting) return;
    setSubmitting(true);
    setError('');
    setMessage('');
    setFallbackInviteUrl('');

    try {
      const inviteUrl = await issueInviteUrl();
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
        showNotice(
          '招待リンクをコピーしました！通知先にしたい相手やグループに貼り付けて共有してください。',
        );
      } else {
        setFallbackInviteUrl(inviteUrl);
        showNotice(
          '招待リンクを作成しました。下のリンクをコピーして共有してください。',
        );
      }
    } catch (e) {
      console.error(e);
      setError('招待リンクの作成・コピーに失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClearDestination = async () => {
    if (!userId || submitting) return;
    setSubmitting(true);
    setError('');
    setMessage('');

    try {
      await clearUserDestination(userId);
      setHasDestination(false);
      setDestinationName('');
      setDestinationType('');
      showNotice('通知先の設定を解除しました。');
    } catch (e) {
      console.error(e);
      setError('通知先の解除に失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  const badge = getDestinationBadge(destinationType);

  return (
    <div className="rounded-lg p-4 bg-gray-50">
      <button
        type="button"
        className="flex w-full justify-between items-center cursor-pointer"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <h2 className="text-lg font-bold">📣 通知先設定</h2>
        <span
          className={`transform transition-transform duration-300 ${
            isOpen ? 'rotate-180' : ''
          }`}
        >
          ▼
        </span>
      </button>

      {!isOpen && !loading && (
        <p className="mt-2 p-2 text-gray-800 rounded-lg">
          {hasDestination ? (
            <>
              <span>{badge.icon} </span>
              <strong className="text-base">{destinationName}</strong>
              <span className="ml-2 text-xs text-gray-500">
                ({badge.label})
              </span>
            </>
          ) : (
            <span className="text-sm text-amber-700">
              未設定（タップして招待リンクを作成）
            </span>
          )}
        </p>
      )}

      {isOpen && (
        <div className="mt-4">
          {loading ? (
            <p className="text-sm text-gray-600">読み込み中...</p>
          ) : (
            <>
              <div className="mb-4 p-3 bg-white border rounded-lg">
                <p className="text-xs text-gray-500 mb-1">現在の通知先</p>
                {hasDestination ? (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-gray-900">
                        {badge.icon} {destinationName}
                      </p>
                      <p className="text-xs text-gray-500">{badge.label}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearDestination}
                      disabled={submitting}
                      className="text-xs px-3 py-1.5 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    >
                      解除
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-amber-700 font-medium">
                    通知先が設定されていません
                  </p>
                )}
              </div>

              <Button
                onClick={handleShareInvite}
                disabled={!userId || submitting}
                className="bg-green-600 hover:bg-green-700 text-white border-green-600 mb-3 disabled:opacity-50"
              >
                {submitting
                  ? '準備中...'
                  : hasDestination
                    ? '📩 LINEで招待を送って通知先を変更'
                    : '📩 LINEで招待を送る（個人・グループ）'}
              </Button>

              <Button
                onClick={handleCopyInviteLink}
                disabled={!userId || submitting}
                className="mb-3 disabled:opacity-50"
              >
                🔗 招待リンクをコピー
              </Button>

              {fallbackInviteUrl && (
                <div className="mb-3">
                  <input
                    type="text"
                    readOnly
                    value={fallbackInviteUrl}
                    onClick={(e) => {
                      if (e.currentTarget instanceof HTMLInputElement) {
                        e.currentTarget.select();
                      }
                    }}
                    className="p-2 text-xs border rounded-lg w-full bg-white"
                  />
                </div>
              )}

              <div className="text-xs text-gray-600 space-y-1 mt-2">
                <p>
                  ・<strong>個人へ通知:</strong>{' '}
                  招待を相手に送り、相手がリンクを開いて承認すると完了します。
                </p>
                <p>
                  ・<strong>グループへ通知:</strong>{' '}
                  先にこの公式アカウントをグループへ追加した上で、グループに招待を送ってリンクを開きます。
                </p>
              </div>

              {message && (
                <p className="text-sm text-green-600 mt-3 text-center">
                  {message}
                </p>
              )}
              {error && (
                <p className="text-sm text-red-500 mt-3 text-center">{error}</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
