/** Shared preview state for dragging a library card over the canvas or DIN rail. */
export const dragState = $state({
  active: false,
  catalogId: '',
  name: '',
  icon: 'box',
  color: '#2563eb',
  x: 0,
  y: 0,
  pointerType: 'mouse'
});

export function startCatalogDrag(info: { catalogId: string; name: string; icon: string; color: string }, x: number, y: number, pointerType = 'mouse'): void {
  Object.assign(dragState, { active: true, ...info, x, y, pointerType });
}

export function moveCatalogDrag(x: number, y: number): void {
  if (!dragState.active) return;
  dragState.x = x;
  dragState.y = y;
}

export function endCatalogDrag(): void {
  dragState.active = false;
  dragState.catalogId = '';
}
