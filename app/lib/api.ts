import type { InviteInfoResponse, UserSettingsResponse } from '@/lib/invite';

export const getUserSettings = async (
  userId: string,
): Promise<UserSettingsResponse> => {
  if (!userId) {
    return {
      homeStation: '',
      hasDestination: false,
      destinationName: '',
      destinationType: '',
    };
  }
  const res = await fetch(`/api/user?userId=${encodeURIComponent(userId)}`);
  if (!res.ok) {
    throw new Error('ユーザー設定の取得に失敗しました');
  }
  return await res.json<UserSettingsResponse>();
};

export const getUserHomeStation = async (userId: string): Promise<string> => {
  if (!userId) return '';
  const { homeStation } = await getUserSettings(userId);
  return homeStation;
};

export const saveUserHomeStation = async (
  userId: string,
  homeStation: string,
): Promise<void> => {
  await fetch('/api/user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, homeStation }),
  });
};

export const clearUserDestination = async (userId: string): Promise<void> => {
  const res = await fetch('/api/user', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId, clearDestination: true }),
  });
  if (!res.ok) {
    throw new Error('通知先の解除に失敗しました');
  }
};

export const createInvite = async (
  inviterUserId: string,
  inviterName: string,
): Promise<{ token: string }> => {
  const res = await fetch('/api/invite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviterUserId, inviterName }),
  });
  if (!res.ok) {
    throw new Error('招待リンクの作成に失敗しました');
  }
  return await res.json<{ token: string }>();
};

export const getInviteInfo = async (
  token: string,
  viewerUserId?: string,
): Promise<{ status: number; data: InviteInfoResponse | null }> => {
  const params = new URLSearchParams({ token });
  if (viewerUserId) {
    params.set('viewerUserId', viewerUserId);
  }
  const res = await fetch(`/api/invite?${params.toString()}`);
  if (!res.ok) {
    return { status: res.status, data: null };
  }
  const data = await res.json<InviteInfoResponse>();
  return { status: res.status, data };
};

export const acceptInvite = async (
  token: string,
  recipientUserId: string,
  recipientName: string,
): Promise<{
  ok: boolean;
  status: number;
  data?: {
    success: boolean;
    inviterName: string;
    destinationName: string;
    destinationType: 'user';
  };
}> => {
  const res = await fetch('/api/invite/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, recipientUserId, recipientName }),
  });
  if (!res.ok) {
    return { ok: false, status: res.status };
  }
  const data = await res.json<{
    success: boolean;
    inviterName: string;
    destinationName: string;
    destinationType: 'user';
  }>();
  return { ok: true, status: res.status, data };
};
