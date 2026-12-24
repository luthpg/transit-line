import { createRoute } from 'honox/factory';
import { SearchTransitRoutesResultSchema } from '@/types/location';

export const POST = createRoute(async (c) => {
  try {
    const body = await c.req.json();
    const result = SearchTransitRoutesResultSchema.safeParse(body);
    if (!result.success) {
      return c.json(
        { error: 'Invalid route data', details: result.error.issues },
        400,
      );
    }

    const ticketId = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
    const cacheKey = `route_ticket:${ticketId}`;

    await c.env.TRAIN_LINE.put(cacheKey, JSON.stringify(result.data), {
      expirationTtl: 300,
    });

    return c.json({ ticketId }, 201);
  } catch (e) {
    console.error('Failed to cache route data:', e);
    return c.json({ error: 'Failed to cache route data' }, 500);
  }
});
