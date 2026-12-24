import { useEffect, useState } from 'hono/jsx';
import { Button } from '@/islands/button';
import { initLiff, type LiffContextType } from '@/islands/liff';
import { acceptInvite, getInviteInfo } from '@/lib/api';
import {
  buildAddFriendUrl,
  type DestinationType,
  type InviteInfoResponse,
} from '@/lib/invite';
import { sleep } from '@/lib/utils';

interface Props {
  liffId: string;
  token: string;
  mock?: boolean;
  onExitInvite?: () => void;
}

type FriendshipState = 'checking' | 'friend' | 'not_friend' | 'unknown';

export default function InviteAccept({
  liffId,
  token,
  mock = false,
  onExitInvite,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingFriend, setCheckingFriend] = useState(false);
  const [userId, setUserId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [contextType, setContextType] = useState<LiffContextType>('utou');
  const [isInClient, setIsInClient] = useState(false);
  const [inviteInfo, setInviteInfo] = useState<InviteInfoResponse | null>(null);
  const [friendship, setFriendship] = useState<FriendshipState>('checking');
  const [completedDestination, setCompletedDestination] = useState<{
    name: string;
    type: DestinationType;
  } | null>(null);
  const [error, setError] = useState('');

  const isGroupContext = contextType === 'group' || contextType === 'room';

  const checkFriendship = async () => {
    setCheckingFriend(true);
    try {
      const { liff } = await initLiff(liffId, mock);
      const result = await liff.getFriendship();
      setFriendship(result.friendFlag ? 'friend' : 'not_friend');
    } catch (e) {
      console.warn('Failed to check friendship:', e);
      setFriendship('unknown');
    } finally {
      setCheckingFriend(false);
    }
  };

  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const { liff, userId, displayName, contextType } = await initLiff(
          liffId,
          mock,
        );
        if (!active) return;

        setUserId(userId);
        setDisplayName(displayName);
        setContextType(contextType);
        setIsInClient(liff.isInClient());

        const { status, data } = await getInviteInfo(token, userId);
        if (!active) return;

        if (status === 404 || !data) {
          setError(
            '招待リンクが見つからないか、有効期限（24時間）が切れています。送信者に新しい招待リンクを作成してもらってください。',
          );
          return;
        }

        setInviteInfo(data);

        if (data.status === 'completed') {
          setCompletedDestination({
            name: data.destinationName || '設定済みの通知先',
            type: data.destinationType || 'user',
          });
          return;
        }

        if (contextType !== 'group' && contextType !== 'room') {
          try {
            const friendRes = await liff.getFriendship();
            if (!active) return;
            setFriendship(friendRes.friendFlag ? 'friend' : 'not_friend');
          } catch (e) {
            console.warn('Failed to get friendship status:', e);
            if (!active) return;
            setFriendship('unknown');
          }
        }
      } catch (e) {
        console.error(e);
        if (active) {
          setError('招待情報の読み込みに失敗しました。');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    init();

    return () => {
      active = false;
    };
  }, [token]);

  const handleOpenAddFriend = async () => {
    if (!inviteInfo?.botBasicId) return;
    const url = buildAddFriendUrl(inviteInfo.botBasicId);
    try {
      const { liff } = await initLiff(liffId, mock);
      if (liff.isInClient()) {
        liff.openWindow({ url, external: true });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleAcceptIndividual = async () => {
    if (!inviteInfo || !userId || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await acceptInvite(token, userId, displayName || 'ユーザー');
      if (res.ok && res.data) {
        setCompletedDestination({
          name: res.data.destinationName,
          type: 'user',
        });
        return;
      }
      if (res.status === 409) {
        setError('この招待リンクはすでに使用済みです。');
      } else if (res.status === 404) {
        setError('招待リンクの有効期限が切れています。');
      } else {
        setError('通知先の設定に失敗しました。もう一度お試しください。');
      }
    } catch (e) {
      console.error(e);
      setError('通知先の設定に失敗しました。もう一度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptGroup = async () => {
    if (!inviteInfo || submitting) return;
    setSubmitting(true);
    setError('');

    try {
      const { liff } = await initLiff(liffId, mock);
      await liff.sendMessages([
        {
          type: 'text',
          text: `${inviteInfo.inviterName}さんの帰宅通知先にこのグループを設定します\n[invite:${token}]`,
        },
      ]);

      for (let i = 0; i < 6; i++) {
        await sleep(700);
        const { data } = await getInviteInfo(token, userId);
        if (data?.status === 'completed') {
          setCompletedDestination({
            name: data.destinationName || 'LINEグループ',
            type: data.destinationType || 'group',
          });
          return;
        }
      }

      setError(
        `設定の反映を確認できませんでした。このグループに公式アカウント${
          inviteInfo.botDisplayName ? `「${inviteInfo.botDisplayName}」` : ''
        }が参加しているか確認し、未参加の場合はグループへ招待してからもう一度お試しください。`,
      );
    } catch (e) {
      console.error(e);
      setError(
        'グループへのメッセージ送信に失敗しました。LINEアプリ内のグループトークから招待リンクを開いてお試しください。',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseOrReturn = async () => {
    try {
      const { liff } = await initLiff(liffId, mock);
      if (liff.isInClient()) {
        liff.closeWindow();
        return;
      }
    } catch {
      // fall through
    }
    if (onExitInvite) {
      onExitInvite();
    } else {
      window.location.href = '/app';
    }
  };

  const botLabel = inviteInfo?.botDisplayName || '公式アカウント';

  return (
    <div className="rounded-lg p-5 bg-gray-50">
      <h2 className="text-lg font-bold mb-4">📩 通知先設定の招待</h2>

      {loading && <p className="text-sm text-gray-600">招待情報を確認中...</p>}

      {!loading && completedDestination && inviteInfo && (
        <div className="space-y-4">
          <div className="p-4 bg-green-50 border border-green-300 rounded-lg">
            <p className="font-bold text-green-800 mb-1">
              ✅ 通知先の設定が完了しました！
            </p>
            <p className="text-sm text-green-900">
              <strong>{inviteInfo.inviterName}</strong> さんの帰宅通知が{' '}
              <strong>
                {completedDestination.type === 'user' ? '👤' : '👥'}{' '}
                {completedDestination.name}
              </strong>{' '}
              に届くようになりました。
            </p>
          </div>
          <Button onClick={handleCloseOrReturn} className="mb-0">
            {isInClient ? '画面を閉じる' : 'アプリに戻る'}
          </Button>
        </div>
      )}

      {!loading && !completedDestination && !inviteInfo && error && (
        <div className="space-y-4">
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            {error}
          </p>
          <Button onClick={handleCloseOrReturn} className="mb-0">
            {isInClient ? '画面を閉じる' : 'アプリに戻る'}
          </Button>
        </div>
      )}

      {!loading && !completedDestination && inviteInfo && isGroupContext && (
        <div className="space-y-4">
          <div className="p-4 bg-white border rounded-lg space-y-2">
            <p className="text-base font-bold text-gray-900">
              👥 このグループを通知先に設定しますか？
            </p>
            <p className="text-sm text-gray-700">
              <strong>{inviteInfo.inviterName}</strong>{' '}
              さんの帰宅通知をこのグループに送信するように設定します。
            </p>
            <p className="text-xs text-gray-500">
              ※あらかじめ <strong>{botLabel}</strong>{' '}
              をこのグループに招待した状態でボタンを押してください。
            </p>
          </div>

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
              {error}
            </p>
          )}

          <Button
            onClick={handleAcceptGroup}
            disabled={submitting}
            className="bg-green-600 hover:bg-green-700 text-white border-green-600 mb-2 disabled:opacity-50"
          >
            {submitting
              ? 'グループを登録中...'
              : '✅ このグループを通知先に設定する'}
          </Button>

          <Button
            onClick={handleCloseOrReturn}
            disabled={submitting}
            className="mb-0"
          >
            キャンセル
          </Button>
        </div>
      )}

      {!loading && !completedDestination && inviteInfo && !isGroupContext && (
        <div className="space-y-4">
          <div className="p-4 bg-white border rounded-lg space-y-2">
            <p className="text-base font-bold text-gray-900">
              👤 帰宅通知を受け取りますか？
            </p>
            <p className="text-sm text-gray-700">
              <strong>{inviteInfo.inviterName}</strong> さんから、あなた（
              <strong>{displayName || 'あなた'}</strong>
              ）を帰宅通知先に設定する招待が届いています。
            </p>
          </div>

          {inviteInfo.isSelf && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg text-xs text-amber-900">
              ※あなた自身が作成した招待リンクです。他の人やグループに通知したい場合は、このリンクを相手またはグループへ共有して開いてください。
            </div>
          )}

          {friendship === 'not_friend' && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg space-y-3">
              <p className="text-sm font-bold text-amber-900">
                ⚠️ 先に「{botLabel}」を友だち追加してください
              </p>
              <p className="text-xs text-amber-800">
                LINEの仕様上、帰宅通知を受け取るには公式アカウントとの友だち追加（またはブロック解除）が必要です。
              </p>
              {inviteInfo.botBasicId && (
                <Button
                  onClick={handleOpenAddFriend}
                  className="bg-green-600 hover:bg-green-700 text-white border-green-600 mb-2 py-3"
                >
                  ➕ {botLabel}を友だち追加
                </Button>
              )}
              <Button
                onClick={checkFriendship}
                disabled={checkingFriend}
                className="mb-0 py-3 disabled:opacity-50"
              >
                {checkingFriend
                  ? '確認中...'
                  : '🔄 友だち追加しました（再確認）'}
              </Button>
            </div>
          )}

          {friendship === 'unknown' && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 space-y-2">
              <p>
                友だち状態を自動確認できませんでした。通知を受け取るには「
                {botLabel}」を友だち追加しておいてください。
              </p>
              {inviteInfo.botBasicId && (
                <button
                  type="button"
                  onClick={handleOpenAddFriend}
                  className="underline font-bold cursor-pointer"
                >
                  {botLabel}を友だち追加する
                </button>
              )}
            </div>
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
              {error}
            </p>
          )}

          <Button
            onClick={handleAcceptIndividual}
            disabled={submitting || friendship === 'not_friend'}
            className="bg-green-600 hover:bg-green-700 text-white border-green-600 mb-2 disabled:opacity-50"
          >
            {submitting
              ? '設定中...'
              : inviteInfo.isSelf
                ? '✅ 自分を通知先に設定する'
                : '✅ 通知を受け取る（承認する）'}
          </Button>

          <Button
            onClick={handleCloseOrReturn}
            disabled={submitting}
            className="mb-0"
          >
            キャンセル
          </Button>
        </div>
      )}
    </div>
  );
}
