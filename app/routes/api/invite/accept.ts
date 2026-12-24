import { createRoute } from 'honox/factory';
import { z } from 'zod';
import type { InviteRecord } from '@/lib/invite';

const AcceptInviteSchema = z.object({
  token: z.string().min(1),
  recipientUserId: z.string().min(1),
  recipientName: z.string().min(1),
});

const COMPLETED_INVITE_TTL_SECONDS = 60;

export const POST = createRoute(async (c) => {
  try {
    const body = await c.req.json();
    const parsed = AcceptInviteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: 'Invalid accept payload', details: parsed.error.issues },
        400,
      );
    }

    const { token, recipientUserId, recipientName } = parsed.data;
    const inviteKey = `invite:${token}`;
    const raw = await c.env.TRAIN_LINE.get<string>(inviteKey);
    if (!raw) {
      return c.json({ error: 'Invite not found or expired' }, 404);
    }

    const record = JSON.parse(raw) as InviteRecord;
    if (record.status === 'completed') {
      return c.json({ error: 'Invite already used' }, 409);
    }

    const completedRecord: InviteRecord = {
      ...record,
      status: 'completed',
      destinationName: recipientName,
      destinationType: 'user',
    };

    await Promise.all([
      c.env.TRAIN_LINE.put(
        `user:${record.inviterUserId}:destination`,
        recipientUserId,
      ),
      c.env.TRAIN_LINE.put(
        `user:${record.inviterUserId}:destinationName`,
        recipientName,
      ),
      c.env.TRAIN_LINE.put(
        `user:${record.inviterUserId}:destinationType`,
        'user',
      ),
      c.env.TRAIN_LINE.put(inviteKey, JSON.stringify(completedRecord), {
        expirationTtl: COMPLETED_INVITE_TTL_SECONDS,
      }),
    ]);

    return c.json({
      success: true,
      inviterName: record.inviterName,
      destinationName: recipientName,
      destinationType: 'user' as const,
    });
  } catch (e) {
    console.error('Failed to accept invite:', e);
    return c.json({ error: 'Failed to accept invite' }, 500);
  }
});
