export function validSteps(saved: number[], total: number) {
  return [...new Set(saved.filter((i) => Number.isInteger(i) && i >= 0 && i < total))];
}

export function advance(
  saved: number[],
  current: number,
  total?: number,
  completedAt?: string
) {
  const done = validSteps([...saved, current], total ?? Infinity);
  return {
    done,
    next: total === undefined ? current : Math.min(current + 1, total - 1),
    completedAt: total === undefined ? completedAt :
      done.length === total ? completedAt ?? new Date().toISOString() : undefined,
  };
}

export interface ProgressCatalog {
  modules: Record<string, string[]>;
  workflows: Record<string, number>;
  scenarios: Record<string, number>;
}
