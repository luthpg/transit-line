export type DestinationType = 'user' | 'group' | 'room';

export interface InviteRecord {
  inviterUserId: string;
  inviterName: string;
  status: 'pending' | 'completed';
  destinationName?: string;
  destinationType?: DestinationType;
  createdAt: number;
}

export interface InviteInfoResponse {
  inviterName: string;
  status: 'pending' | 'completed';
  destinationName?: string;
  destinationType?: DestinationType;
  isSelf: boolean;
  botBasicId: string | null;
  botDisplayName: string | null;
}

export interface UserSettingsResponse {
  homeStation: string;
  hasDestination: boolean;
  destinationName: string;
  destinationType: DestinationType | '';
}

export const getInviteTokenFromUrl = (search: string): string | null => {
  const params = new URLSearchParams(search);
  const direct = params.get('invite');
  if (direct) return direct;

  const liffState = params.get('liff.state');
  if (liffState) {
    const queryIndex = liffState.indexOf('?');
    if (queryIndex !== -1) {
      const stateParams = new URLSearchParams(liffState.slice(queryIndex));
      return stateParams.get('invite');
    }
    const stateParams = new URLSearchParams(liffState);
    const fromState = stateParams.get('invite');
    if (fromState) return fromState;
  }

  return null;
};

export const buildInviteUrl = (
  liffId: string,
  token: string,
  origin: string,
  mock = false,
): string => {
  const encodedToken = encodeURIComponent(token);
  if (!mock && liffId) {
    return `https://liff.line.me/${liffId}?invite=${encodedToken}`;
  }
  return `${origin}/app?invite=${encodedToken}`;
};

export const buildAddFriendUrl = (botBasicId: string): string => {
  const normalizedId = botBasicId.startsWith('@')
    ? botBasicId
    : `@${botBasicId}`;
  return `https://line.me/R/ti/p/${normalizedId}`;
};

export const inferDestinationTypeFromId = (id: string): DestinationType => {
  if (id.startsWith('C')) return 'group';
  if (id.startsWith('R')) return 'room';
  return 'user';
};

export const getFallbackDestinationName = (type: DestinationType): string => {
  switch (type) {
    case 'group':
      return '設定済みのグループ';
    case 'room':
      return '設定済みのトークルーム';
    default:
      return '設定済みのユーザー';
  }
};
