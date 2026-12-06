import type { DrillBlueprint } from './chat';

export interface SavedDrill {
  id: string;
  blueprint: DrillBlueprint;
  savedAt: number;
}

const KEY = 'tekkersup.customDrills';

function announce(): void {
  window.dispatchEvent(new Event('tekkersup:drills'));
}

export function loadCustomDrills(): SavedDrill[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SavedDrill[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveCustomDrill(blueprint: DrillBlueprint): SavedDrill {
  const drill: SavedDrill = { id: crypto.randomUUID(), blueprint, savedAt: Date.now() };
  localStorage.setItem(KEY, JSON.stringify([drill, ...loadCustomDrills()]));
  announce();
  return drill;
}

export function deleteCustomDrill(id: string): void {
  localStorage.setItem(KEY, JSON.stringify(loadCustomDrills().filter((d) => d.id !== id)));
  announce();
}

export function isSaved(blueprint: DrillBlueprint): boolean {
  return loadCustomDrills().some(
    (d) => d.blueprint.name === blueprint.name && d.blueprint.objective === blueprint.objective,
  );
}
