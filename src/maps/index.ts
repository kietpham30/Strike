import type { MapDef } from './types';
import { industrial } from './industrial';
import { desert } from './desert';

export const MAPS: Record<string, MapDef> = {
  industrial,
  desert,
};

export const MAP_LIST = Object.values(MAPS);

export function getMap(id: string): MapDef {
  return MAPS[id] ?? industrial;
}

export type { MapDef, MapBox, NavNode } from './types';
