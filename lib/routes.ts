const sortedIds = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b).join(',');

/**
 * Key of a day's route: territory ids sorted, then the sub-territory ids sorted, e.g. '12|31,35,40'
 * ('12|' = territory only; '12,14|31' = two territories plus a sub-territory).
 */
export function routeKey(territoryIds: number | number[], subIds: number[]): string {
  return `${sortedIds([territoryIds].flat())}|${sortedIds(subIds)}`;
}

/** Territory ids of a route key. */
export const territoryIdsOf = (key: string) => key.split('|')[0].split(',').filter(Boolean).map(Number);
/** Sub-territory ids of a route key. */
export const subIdsOf = (key: string) => (key.split('|')[1] ?? '').split(',').filter(Boolean).map(Number);

export type KmStatus = 'AUTO' | 'PENDING' | 'APPROVED';
