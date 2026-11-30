/** Serializable hierarchy options passed from the Team page to its client forms. */
export interface RoleOption { key: string; label: string; level: number }
export interface ManagerOption { id: number; name: string; roleLabel: string; level: number }

/** People a member at `level` may report to (anyone strictly higher), excluding `exclude`. */
export const managersFor = (managers: ManagerOption[], level: number, exclude: number[] = []) =>
  managers.filter((m) => m.level > level && !exclude.includes(m.id));
