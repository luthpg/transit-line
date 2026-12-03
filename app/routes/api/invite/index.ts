import type { KVNamespace } from '@cloudflare/workers-types';
import { env } from 'hono/adapter';
import { createRoute } from 'honox/factory';
import { z } from 'zod';
import type { InviteInfoResponse, InviteRecord } from '@/lib/invite';

const CreateInviteSchema = z.object({
  inviterUserId: z.string().min(1),
  inviterName: z.string().min(1),
});

const INVITE_TTL_SECONDS = 60 * 60 * 24;
const BOT_INFO_CACHE_KEY = 'bot:info';
const BOT_INFO_TTL_SECONDS = 60 * 60;

interface CachedBotInfo {
  basicId: string | null;
  displayName: string | null;
}

const getBotInfo = async (
  kv: KVNamespace,
  channelAccessToken?: string,
): Promise<CachedBotInfo> => {
  const cached = await kv.get<string>(BOT_INFO_CACHE_KEY);
  if (cached) {
    try {
      return JSON.parse(cached) as CachedBotInfo;
    } catch {
      // ignore corrupted cache
    }
  }

  if (!channelAccessToken) {
    return { basicId: null, displayName: null };
  }

  try {
    const { messagingApi } = await import('@line/bot-sdk');
    const client = new messagingApi.MessagingApiClient({ channelAccessToken });
    const botInfo = await client.getBotInfo();
    const result: CachedBotInfo = {
      basicId: botInfo.basicId ?? null,
      displayName: botInfo.displayName ?? null,
    };
    await kv.put(BOT_INFO_CACHE_KEY, JSON.stringify(result), {
      expirationTtl: BOT_INFO_TTL_SECONDS,
    });
    return result;
  } catch (e) {
    console.warn('Failed to fetch LINE bot info:', e);
    return { basicId: null, displayName: null };
  }
};

export const POST = createRoute(async (c) => {
  try {
    const body = await c.req.json();
    const parsed = CreateInviteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid invite payload', details: parsed.error.issues },
        400,
      );
    }

    const token = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const record: InviteRecord = {
      inviterUserId: parsed.data.inviterUserId,
      inviterName: parsed.data.inviterName,
      status: 'pending',
      createdAt: Date.now(),
    };

    await c.env.TRAIN_LINE.put(`invite:${token}`, JSON.stringify(record), {
      expirationTtl: INVITE_TTL_SECONDS,
    });

    return c.json({ token }, 201);
  } catch (e) {
    console.error('Failed to create invite:', e);
    return c.json({ error: 'Failed to create invite' }, 500);
  }
});

export const GET = createRoute(async (c) => {
  const token = c.req.query('token');
  const viewerUserId = c.req.query('viewerUserId');

  if (!token) {
    return c.json({ error: 'Invite token is required' }, 400);
  }

  const raw = await c.env.TRAIN_LINE.get<string>(`invite:${token}`);
  if (!raw) {
    return c.json({ error: 'Invite not found or expired' }, 404);
  }

  let record: InviteRecord;
  try {
    record = JSON.parse(raw) as InviteRecord;
  } catch {
    return c.json({ error: 'Invalid invite data' }, 500);
  }

  const { LINE_CHANNEL_ACCESS_TOKEN } = env<{
    LINE_CHANNEL_ACCESS_TOKEN?: string;
  }>(c);
  const botInfo = await getBotInfo(c.env.TRAIN_LINE, LINE_CHANNEL_ACCESS_TOKEN);

  return c.json<InviteInfoResponse>({
    inviterName: record.inviterName,
    status: record.status,
    destinationName: record.destinationName,
    destinationType: record.destinationType,
    isSelf: Boolean(viewerUserId && viewerUserId === record.inviterUserId),
    botBasicId: botInfo.basicId,
    botDisplayName: botInfo.displayName,
  });
});
