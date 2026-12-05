/** Key of a day's route: territory id, then the sub-territory ids sorted ascending, e.g. '12|31,35,40' ('12|' = territory only). */
export function routeKey(territoryId: number, subIds: number[]): string {
  return `${territoryId}|${[...new Set(subIds)].sort((a, b) => a - b).join(',')}`;
}

export type KmStatus = 'AUTO' | 'PENDING' | 'APPROVED';
