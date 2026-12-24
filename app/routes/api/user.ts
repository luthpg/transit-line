import { createRoute } from 'honox/factory';
import {
  type DestinationType,
  getFallbackDestinationName,
  inferDestinationTypeFromId,
  type UserSettingsResponse,
} from '@/lib/invite';

export const GET = createRoute(async (c) => {
  const userId = c.req.query('userId');
  if (!userId) {
    return c.json({ error: 'User ID is required' }, 400);
  }
  const [homeStation, destination, destinationName, destinationType] =
    await Promise.all([
      c.env.TRAIN_LINE.get<string>(`user:${userId}:homeStation`),
      c.env.TRAIN_LINE.get<string>(`user:${userId}:destination`),
      c.env.TRAIN_LINE.get<string>(`user:${userId}:destinationName`),
      c.env.TRAIN_LINE.get<DestinationType>(`user:${userId}:destinationType`),
    ]);

  const hasDestination = Boolean(destination);
  const resolvedType: DestinationType | '' = hasDestination
    ? destinationType || inferDestinationTypeFromId(destination as string)
    : '';
  const resolvedName = hasDestination
    ? destinationName ||
      getFallbackDestinationName(resolvedType as DestinationType)
    : '';

  return c.json<UserSettingsResponse>({
    homeStation: homeStation || '',
    hasDestination,
    destinationName: resolvedName,
    destinationType: resolvedType,
  });
});

export const POST = createRoute(async (c) => {
  const { userId, homeStation, clearDestination } = await c.req.json<{
    userId: string;
    homeStation?: string;
    clearDestination?: boolean;
  }>();
  if (!userId) {
    return c.json({ error: 'User ID is required' }, 400);
  }
  if (homeStation) {
    await c.env.TRAIN_LINE.put(`user:${userId}:homeStation`, homeStation);
  }
  if (clearDestination) {
    await Promise.all([
      c.env.TRAIN_LINE.delete(`user:${userId}:destination`),
      c.env.TRAIN_LINE.delete(`user:${userId}:destinationName`),
      c.env.TRAIN_LINE.delete(`user:${userId}:destinationType`),
    ]);
  }
  return c.json({ success: true });
});
