import type { KVNamespace } from '@cloudflare/workers-types';
import type {
  ClientConfig,
  messagingApi,
  WebhookEvent,
  WebhookRequestBody,
} from '@line/bot-sdk';
import { env } from 'hono/adapter';
import { createRoute } from 'honox/factory';
import type { DestinationType, InviteRecord } from '@/lib/invite';
import { getDeltaOfTime } from '@/lib/utils';
import type { SearchTransitRoutesResult } from '@/types/location';

const COMPLETED_INVITE_TTL_SECONDS = 60;

const handleGroupInvite = async (
  token: string,
  replyToken: string,
  targetId: string,
  destinationType: Extract<DestinationType, 'group' | 'room'>,
  client: messagingApi.MessagingApiClient,
  kv: KVNamespace,
) => {
  const inviteKey = `invite:${token}`;
  const raw = await kv.get<string>(inviteKey);
  if (!raw) {
    return client.replyMessage({
      replyToken,
      messages: [
        {
          type: 'text',
          text: '招待リンクの有効期限が切れているか、無効です。もう一度アプリから招待リンクを作成してください。',
        },
      ],
    });
  }

  let record: InviteRecord;
  try {
    record = JSON.parse(raw) as InviteRecord;
  } catch {
    return client.replyMessage({
      replyToken,
      messages: [
        {
          type: 'text',
          text: '招待情報の読み込みに失敗しました。もう一度招待リンクを作成してください。',
        },
      ],
    });
  }

  if (record.status === 'completed') {
    return client.replyMessage({
      replyToken,
      messages: [
        {
          type: 'text',
          text: 'この招待リンクはすでに使用済みです。通知先を変更する場合は新しく招待リンクを作成してください。',
        },
      ],
    });
  }

  let destinationName =
    destinationType === 'group' ? 'LINEグループ' : '複数人トーク';
  if (destinationType === 'group') {
    try {
      const summary = await client.getGroupSummary(targetId);
      if (summary.groupName) {
        destinationName = summary.groupName;
      }
    } catch (e) {
      console.warn('Failed to fetch group summary:', e);
    }
  }

  const completedRecord: InviteRecord = {
    ...record,
    status: 'completed',
    destinationName,
    destinationType,
  };

  await Promise.all([
    kv.put(`user:${record.inviterUserId}:destination`, targetId),
    kv.put(`user:${record.inviterUserId}:destinationName`, destinationName),
    kv.put(`user:${record.inviterUserId}:destinationType`, destinationType),
    kv.put(inviteKey, JSON.stringify(completedRecord), {
      expirationTtl: COMPLETED_INVITE_TTL_SECONDS,
    }),
  ]);

  return client.replyMessage({
    replyToken,
    messages: [
      {
        type: 'text',
        text: `✅ ${record.inviterName}さんの帰宅通知先を「${destinationName}」に設定しました！`,
      },
    ],
  });
};

// Event handler function
const handleEvent = async (
  event: WebhookEvent,
  client: messagingApi.MessagingApiClient,
  fallbackRecipientId: string,
  webUiUrl: string,
  kv: KVNamespace,
) => {
  if (event.type === 'join') {
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: 'ご招待ありがとうございます！\nこのグループを帰宅通知先に設定する場合は、アプリで作成した招待リンクをこのグループに共有して開いてください。',
        },
      ],
    });
  }

  if (event.type !== 'message' || event.message.type !== 'text') {
    return Promise.resolve(null);
  }

  const text = event.message.text.trim();
  const isGroupOrRoom =
    event.source.type === 'group' || event.source.type === 'room';

  const inviteMatch = text.match(/\[invite:([a-zA-Z0-9_-]+)\]/);
  if (inviteMatch) {
    const token = inviteMatch[1];
    if (event.source.type === 'group') {
      return handleGroupInvite(
        token,
        event.replyToken,
        event.source.groupId,
        'group',
        client,
        kv,
      );
    }
    if (event.source.type === 'room') {
      return handleGroupInvite(
        token,
        event.replyToken,
        event.source.roomId,
        'room',
        client,
        kv,
      );
    }
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: '通知先の設定は、招待メッセージ内のリンクをタップして進めてください。',
        },
      ],
    });
  }

  let route: SearchTransitRoutesResult | null = null;
  const quickReplyObject: messagingApi.QuickReply = {
    items: [
      {
        type: 'action',
        action: {
          type: 'uri',
          uri: webUiUrl,
          label: '検索画面を開く',
        },
      },
    ],
  };

  const match = text.match(/\[ref:([a-zA-Z0-9_-]+)\]/);
  if (match) {
    const ticketId = match[1];
    const cacheKey = `route_ticket:${ticketId}`;
    const cachedData = await kv.get<string>(cacheKey);
    if (cachedData) {
      try {
        route = JSON.parse(cachedData);
        await kv.delete(cacheKey);
      } catch (e) {
        console.error('Failed to parse cached route data', e);
      }
    }
  }

  // フォールバック（生JSON形式のサポート）
  if (!route) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && 'from' in parsed) {
        route = parsed as SearchTransitRoutesResult;
      }
    } catch (e) {
      console.log('Not a route data JSON, treating as normal text.');
      console.warn(e);
    }
  }

  if (!route) {
    if (isGroupOrRoom && !match) {
      return Promise.resolve(null);
    }
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: match
            ? '経路情報の有効期限が切れているか、見つかりませんでした。再度検索画面から送信してください。'
            : '経路情報を送信してください。',
          quickReply: quickReplyObject,
        },
      ],
    });
  }

  const senderUserId = event.source.userId;
  const destination = senderUserId
    ? await kv.get<string>(`user:${senderUserId}:destination`)
    : null;
  const recipientId = destination || fallbackRecipientId;

  if (!recipientId) {
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: '通知先が設定されていません。検索画面の「通知先設定」から招待リンクを送って設定してください。',
          quickReply: quickReplyObject,
        },
      ],
    });
  }

  try {
    // 1. Format and send the push message
    let pushMessageText = `りか様

以下、りゅーと様からご伝言です

${route.to + route.arrivalTime}見込み

* ${route.from + route.departureTime}発
  乗換${route.transferCount}回${route.platformData.length ? `\n  ${route.platformData[0].lineName}` : ''}`;
    if (route.hasDelay) {
      pushMessageText += '\n▲▽遅延情報あり▽▲';
    }
    const pushMessage = {
      type: 'text' as const,
      text: pushMessageText,
    };
    await client.pushMessage({ to: recipientId, messages: [pushMessage] });
  } catch (e) {
    console.warn('pushing error');
    console.error(e);
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: '送信に失敗しました。',
          quickReply: quickReplyObject,
        },
      ],
    });
  }

  try {
    // 2. Format and send the reply message to the sender
    let replyMessageText = `以下の内容で送信しました。
-----
${route.from + route.departureTime}発${route.platformData.length ? ` (${route.platformData[0].lineName})` : ''}
${route.to + route.arrivalTime}着 見込み`;
    if (route.hasDelay) {
      replyMessageText += '\n▲▽遅延情報あり▽▲';
    }
    replyMessageText += '\n*********';
    if (route.transferCount > 0) {
      route.platformData.forEach(({ lineName }, i) => {
        if (i === route.platformData.length - 1) {
          // 最終駅
          return;
        }
        const sectionValue = route.sectionData[i];
        const changeTime = getDeltaOfTime(
          sectionValue?.onTimeOnChange,
          sectionValue?.offTimeOfChange,
        ) as number;
        replyMessageText += `
 -${sectionValue?.station}(${lineName})
  ${sectionValue?.onTimeOnChange}発(${route.platformData[i + 1].onLine ?? '-'}番線 ${changeTime}分乗換)`;
      });
    }
    const replyMessage: messagingApi.Message = {
      type: 'text' as const,
      text: replyMessageText,
      quickReply: quickReplyObject,
    };
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [replyMessage],
    });
  } catch (e) {
    console.warn('replying error');
    console.error(e);
    return client.replyMessage({
      replyToken: event.replyToken,
      messages: [
        {
          type: 'text',
          text: '送信に失敗しました。',
          quickReply: quickReplyObject,
        },
      ],
    });
  }
};

export const POST = createRoute(async (c) => {
  const {
    LINE_CHANNEL_ACCESS_TOKEN,
    LINE_CHANNEL_SECRET,
    RECIPIENT_USER_ID,
    WEB_UI_URL,
  } = env<{
    LINE_CHANNEL_ACCESS_TOKEN: string;
    LINE_CHANNEL_SECRET: string;
    RECIPIENT_USER_ID: string;
    WEB_UI_URL: string;
  }>(c);
  const { messagingApi, LINE_SIGNATURE_HTTP_HEADER_NAME, validateSignature } =
    await import('@line/bot-sdk');

  const clientConfig: ClientConfig = {
    channelAccessToken: LINE_CHANNEL_ACCESS_TOKEN || '',
  };

  const client = new messagingApi.MessagingApiClient(clientConfig);

  const body = await c.req.text();
  const signature = c.req.header(LINE_SIGNATURE_HTTP_HEADER_NAME);

  if (!signature) {
    if (body === '{}') {
      return c.json({ status: 'success' });
    }
    return c.json({ error: 'No signature header' }, 400);
  }

  if (!validateSignature(body, LINE_CHANNEL_SECRET, signature)) {
    return c.json({ error: 'Invalid signature' }, 401);
  }

  const webhookBody: WebhookRequestBody = JSON.parse(body);

  try {
    await Promise.all(
      webhookBody.events.map(async (event) => {
        await handleEvent(
          event,
          client,
          RECIPIENT_USER_ID || '',
          WEB_UI_URL || '',
          c.env.TRAIN_LINE,
        );
      }),
    );
  } catch (err) {
    console.error(err);
    return c.json({ error: 'Internal Server Error' }, 500);
  }

  return c.json({ status: 'success' });
});
