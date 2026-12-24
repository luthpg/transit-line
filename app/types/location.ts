import { z } from 'zod';

export interface Station {
  name: string;
  walkMinutes: number;
}

export const SearchRouteParameterSchema = z.object({
  from: z.string(),
  to: z.string(),
  date: z.string(),
  via: z.array(z.string()).max(3),
});

export declare type SearchRouteParameter = z.infer<
  typeof SearchRouteParameterSchema
>;

export const PlatformDataSchema = z.object({
  index: z.number(),
  onLine: z.string().nullable(),
  offLine: z.string().nullable(),
  lineName: z.string(),
});

export type PlatformData = z.infer<typeof PlatformDataSchema>;

export const SectionDataSchema = z.object({
  index: z.number(),
  station: z.string(),
  offTimeOfChange: z.string(),
  onTimeOnChange: z.string(),
});

export type SectionData = z.infer<typeof SectionDataSchema>;

export const SearchTransitRoutesResultSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  via: z.array(z.string()),
  departureTime: z.string(),
  arrivalTime: z.string(),
  duration: z.string(),
  transferCount: z.number(),
  totalPrice: z.number(),
  hasDelay: z.boolean().optional(),
  searchUrl: z.string(),
  platformData: z.array(PlatformDataSchema),
  sectionData: z.array(SectionDataSchema),
});

export type SearchTransitRoutesResult = z.infer<
  typeof SearchTransitRoutesResultSchema
>;
