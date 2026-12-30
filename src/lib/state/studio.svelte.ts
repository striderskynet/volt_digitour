import { tick } from 'svelte';
import type {
  Board,
  CatalogItem,
  CatalogPort,
  DialogName,
  DialogState,
  DiagramNode,
  Edge,
  Language,
  NodeProps,
  Point,
  Project,
  ProjectSummary,
  TemplateId,
  Toast,
  ToastType,
  Tool,
  ViewMode,
  Viewport,
  WireKind,
  Zone
} from '../types';
import { BUILTIN_BY_ID, CATEGORY_BY_ID, CUSTOM_CATEGORY, ICONS } from '../data';
import { getLanguage, setLanguage as applyLanguage, t } from '../i18n.svelte';
import { track } from '../analytics';
import { asString, clamp, clone, uid } from '../utils';
import { allDefinitions, catalogName, definitionOf } from '../domain/catalog';
import {
  DEVICE_KEYS,
  DIFFERENTIAL_TYPES,
  LABEL_ICONS,
  MAX_PANEL_ICONS,
  PANEL_LABEL_MODES,
  normalizeDeviceProps,
  normalizePanelLabelProps,
  quantityOf,
  validateQuantity,
  deviceFace,
  differentialType
} from '../domain/devices';
import { diagramBounds, edgeGeometry, nodeSize, portsOf, resolveWireKind, suggestedWireKind } from '../domain/geometry';
import { isWireKind, wireKindLabel } from '../domain/kinds';
import { moveSelectedNodes, selectedRoutes } from '../domain/movement';
import {
  NETWORK_KEYS,
  countLabel,
  defaultPortCount,
  effectivePorts,
  supportsPortCount,
  validateNetworkField,
  validateNetworkLink,
  validatePortCount,
  normalizeNetworkProps
} from '../domain/network';
import { blankNodeProps, halfModule, makeNode } from '../domain/nodes';
import {
  MAIN_BOARD_ID,
  MAX_BOARDS,
  emptyProject,
  makeTemplate
} from '../domain/templates';
import { MAX_COORD, MAX_TRACKS, addDetour, normalizeRouting } from '../domain/routing';
import { normalizeNodePorts } from '../domain/ports';
import {
  allBoards as boardsOf,
  alignedZone,
  boardById,
  boardMount,
  canMount,
  firstMount,
  gridPoint,
  mountedBoardId,
  newZone,
  nodeBoard,
  panelBounds,
  panelDropTarget,
  panelLayout,
  snapValue
} from '../domain/panels';
import { validateProject } from '../domain/validate';
import { buildBomCsv, buildNetworkCsv } from '../domain/bom';
import {
  downloadBlob,
  downloadProjectJson,
  exportHtmlReport,
  exportPng,
  exportSvg,
  fileStem
} from '../export';
import {
  getLatestProject,
  listProjectSummaries,
  loadProjectData,
  removeProject,
  saveProject as saveProjectRecord
} from './projects';

export type WireChoice = 'auto' | WireKind;
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export interface UiState {
  mode: ViewMode;
  tool: Tool;
  selection: string[];
  edgeId: string | null;
  zoneId: string | null;
  pending: { node: string; port: string } | null;
  wireChoice: WireChoice;
  category: string;
  search: string;
  bomTab: 'material' | 'network';
  bomSearch: string;
  activeBoardId: string;
  view: Viewport;
  views: Partial<Record<'schematic' | 'panel', Viewport>>;
  libraryOpen: boolean;
  inspectorOpen: boolean;
  mobileLibraryOpen: boolean;
  mobileInspectorOpen: boolean;
  interacting: boolean;
}

const PREFS_KEY = 'volt-studio.preferences.v2';
const LEGACY_PROJECT_KEY = 'volt-studio.project.v1';
const FALLBACK_PROJECT_KEY = 'volt-studio.project.fallback.v2';
const MAX_HISTORY = 80;
const ALLOWED_PROP_KEYS = new Set([
  'rating', 'poles', 'voltage', 'power', 'capacity', 'location', 'notes', 'curve', 'sensitivity', 'circuit',
  'reference', 'manufacturer', 'price', 'text', 'panelLabel', 'usageIcon', 'differentialType'
]);

let project = $state<Project>(emptyProject());
let ui = $state<UiState>({
  mode: 'schematic',
  tool: 'select',
  selection: [],
  edgeId: null,
  zoneId: null,
  pending: null,
  wireChoice: 'auto',
  category: 'all',
  search: '',
  bomTab: 'material',
  bomSearch: '',
  activeBoardId: MAIN_BOARD_ID,
  view: { x: 60, y: 70, k: 1 },
  views: {},
  libraryOpen: true,
  inspectorOpen: true,
  mobileLibraryOpen: false,
  mobileInspectorOpen: false,
  interacting: false
});
let history = $state<string[]>([]);
let future = $state<string[]>([]);
let toasts = $state<Toast[]>([]);
let dialog = $state<DialogState | null>(null);
let projects = $state<ProjectSummary[]>([]);
let favorites = $state<string[]>([]);
let saveState = $state<SaveState>('idle');
let ready = $state(false);

let initialized = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saveSeq = 0;
let saveChain: Promise<void> = Promise.resolve();
let persistenceWarned = false;
let toastSeq = 0;
let clipboard: { nodes: DiagramNode[]; edges: Edge[] } | null = null;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '');
}

function plainProject(source: Project = project): Project {
  return JSON.parse(JSON.stringify(source)) as Project;
}

function projectStats(source: Project = project) {
  return {
    node_count: source.nodes.filter(node => node.type !== '__note').length,
    edge_count: source.edges.length,
    custom_components: source.custom.length,
    boards: boardsOf(source).length
  };
}

function trackComponentAdded(type: string, method: 'click' | 'drag', viewMode: ViewMode, mounted: boolean): void {
  const definition = findDefinition(type);
  track('volt_component_added', {
    component_type: type,
    component_category: definition?.category ?? 'custom',
    modules: definition?.modules ?? 0,
    method,
    view_mode: viewMode,
    mounted: mounted ? 'yes' : 'no'
  });
}

function nowIso(): string {
  return new Date().toISOString();
}

function notify(message: string, type: ToastType = 'info'): void {
  const id = ++toastSeq;
  toasts = [...toasts.slice(-3), { id, message, type }];
  setTimeout(() => dismissToast(id), type === 'error' ? 6500 : 4200);
}

function dismissToast(id: number): void {
  toasts = toasts.filter(item => item.id !== id);
}

function fail(error: unknown): void {
  notify(errorText(error) || t('This action could not be completed.'), 'error');
}

function readPrefs(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
  } catch {
    return {};
  }
}

function savePrefs(): void {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({
        favorites,
        libraryOpen: ui.libraryOpen,
        inspectorOpen: ui.inspectorOpen,
        language: getLanguage()
      })
    );
  } catch {
    // Preferences are optional; project data lives in IndexedDB.
  }
}

function pushHistory(before: string): void {
  history.push(before);
  if (history.length > MAX_HISTORY) history.shift();
  future = [];
}

function clearTransientSelection(): void {
  ui.selection = [];
  ui.edgeId = null;
  ui.zoneId = null;
  ui.pending = null;
}

function applyProject(next: Project, mode?: ViewMode): void {
  project = next;
  applyLanguage(next.settings.language);
  ui.activeBoardId = next.board.id;
  clearTransientSelection();
  ui.views = {};
  history = [];
  future = [];
  if (mode) {
    ui.mode = mode;
    if (mode === 'panel' && !['select', 'pan'].includes(ui.tool)) ui.tool = 'select';
    if (mode === 'panel') ui.category = 'din';
    else if (mode === 'schematic' && ui.category === 'din') ui.category = 'all';
  }
  ui.tool = ui.tool === 'wire' || ui.tool === 'zone' || ui.tool === 'note' ? 'select' : ui.tool;
}

function activeBoard(): Board {
  return boardById(project, ui.activeBoardId) ?? project.board;
}

function selectionSet(): Set<string> {
  return new Set(ui.selection);
}

function scheduleSave(delay = 450): void {
  saveState = 'saving';
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = undefined;
    void persistNow();
  }, delay);
}

function persistNow(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  const seq = ++saveSeq;
  const data = plainProject();
  saveState = 'saving';
  saveChain = saveChain.then(async () => {
    try {
      await saveProjectRecord(data);
      if (seq === saveSeq) saveState = 'saved';
    } catch (error) {
      try {
        localStorage.setItem(FALLBACK_PROJECT_KEY, JSON.stringify(data));
      } catch {
        // Nothing else can be persisted in this browser.
      }
      if (seq === saveSeq) saveState = 'error';
      if (!persistenceWarned) {
        persistenceWarned = true;
        notify(t('Local storage is not available. You can use JSON project files.'), 'error');
      }
      console.error('Volt Studio persistence error', error);
    }
  });
  return saveChain;
}

async function flushSave(): Promise<void> {
  await persistNow();
}

async function refreshProjects(): Promise<void> {
  try {
    projects = await listProjectSummaries();
  } catch (error) {
    console.error('Volt Studio project list error', error);
  }
}

function readLegacyProject(): Project | null {
  try {
    const raw = localStorage.getItem(LEGACY_PROJECT_KEY);
    if (!raw) return null;
    return validateProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

function readFallbackProject(): Project | null {
  try {
    const raw = localStorage.getItem(FALLBACK_PROJECT_KEY);
    if (!raw) return null;
    return validateProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

async function init(): Promise<void> {
  if (initialized) return;
  initialized = true;
  const prefs = readPrefs();
  favorites = Array.isArray(prefs.favorites) ? prefs.favorites.filter((id): id is string => typeof id === 'string') : [];
  ui.libraryOpen = prefs.libraryOpen !== false;
  ui.inspectorOpen = prefs.inspectorOpen !== false;
  const browserLanguage: Language = typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  const preferredLanguage: Language = prefs.language === 'es' || prefs.language === 'en' ? prefs.language : browserLanguage;
  applyLanguage(preferredLanguage);

  let loaded: Project | null = null;
  let created = false;
  try {
    const latest = await getLatestProject();
    if (latest) loaded = validateProject(latest);
    else {
      const legacy = readLegacyProject();
      if (legacy) {
        loaded = legacy;
        await saveProjectRecord(legacy);
      }
    }
    await refreshProjects();
  } catch (error) {
    console.error('Volt Studio database unavailable', error);
    loaded = readFallbackProject();
  }
  if (!loaded) {
    loaded = makeTemplate('solar');
    created = true;
  }
  applyProject(loaded);
  ready = true;
  await tick();
  fitActiveView();
  saveState = 'saved';
  if (created) void persistNow();
  track('volt_app_ready', { language: getLanguage(), fresh_project: created ? 'yes' : 'no', ...projectStats() });
}

function commit(mutator: (draft: Project) => void): boolean {
  const before = JSON.stringify(project);
  try {
    mutator(project);
  } catch (error) {
    project = JSON.parse(before) as Project;
    throw error;
  }
  const after = JSON.stringify(project);
  if (after === before) return false;
  pushHistory(before);
  project.modifiedAt = nowIso();
  scheduleSave();
  return true;
}

function beginInteraction(): string {
  ui.interacting = true;
  return JSON.stringify(project);
}

function finishInteraction(before: string): boolean {
  ui.interacting = false;
  const after = JSON.stringify(project);
  if (after === before) return false;
  pushHistory(before);
  project.modifiedAt = nowIso();
  scheduleSave();
  return true;
}

function cancelInteraction(before: string): void {
  ui.interacting = false;
  project = JSON.parse(before) as Project;
}

function undo(): void {
  if (ui.interacting || !history.length) return;
  future.push(JSON.stringify(project));
  const previous = history.pop()!;
  const restored = JSON.parse(previous) as Project;
  restored.settings.language = getLanguage();
  project = restored;
  clearTransientSelection();
  if (!boardById(project, ui.activeBoardId)) ui.activeBoardId = project.board.id;
  project.modifiedAt = nowIso();
  scheduleSave();
  track('volt_history_action', { action: 'undo', undo_depth: history.length, redo_depth: future.length });
}

function redo(): void {
  if (ui.interacting || !future.length) return;
  history.push(JSON.stringify(project));
  const next = future.pop()!;
  const restored = JSON.parse(next) as Project;
  restored.settings.language = getLanguage();
  project = restored;
  clearTransientSelection();
  if (!boardById(project, ui.activeBoardId)) ui.activeBoardId = project.board.id;
  project.modifiedAt = nowIso();
  scheduleSave();
  track('volt_history_action', { action: 'redo', undo_depth: history.length, redo_depth: future.length });
}

function stageElement(mode: ViewMode = ui.mode): HTMLElement | null {
  if (typeof document === 'undefined' || mode === 'bom') return null;
  return document.getElementById(mode === 'schematic' ? 'schematic-stage' : 'panel-stage');
}

function svgElement(mode: 'schematic' | 'panel' = ui.mode === 'panel' ? 'panel' : 'schematic'): SVGSVGElement | null {
  if (typeof document === 'undefined') return null;
  return document.getElementById(`${mode}-svg`) as SVGSVGElement | null;
}

function clientToWorld(clientX: number, clientY: number): Point {
  const element = stageElement();
  if (!element) return { x: 0, y: 0 };
  const rect = element.getBoundingClientRect();
  return { x: (clientX - rect.left - ui.view.x) / ui.view.k, y: (clientY - rect.top - ui.view.y) / ui.view.k };
}

function worldCenter(): Point {
  const element = stageElement();
  if (!element) return { x: 450, y: 300 };
  const rect = element.getBoundingClientRect();
  return clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

function fitActiveView(): void {
  if (ui.mode === 'bom') return;
  const element = stageElement();
  if (!element) return;
  const rect = element.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return;
  const bounds = ui.mode === 'panel' ? panelBounds(project) : diagramBounds(project);
  const margin = 42;
  const k = clamp(
    Math.min((rect.width - margin * 2) / Math.max(1, bounds.w), (rect.height - margin * 2) / Math.max(1, bounds.h)),
    0.04,
    1.25
  );
  ui.view = {
    k,
    x: (rect.width - bounds.w * k) / 2 - bounds.x * k,
    y: (rect.height - bounds.h * k) / 2 - bounds.y * k
  };
}

function zoomAt(factor: number, clientX?: number, clientY?: number): void {
  const element = stageElement();
  if (!element) return;
  const rect = element.getBoundingClientRect();
  const x = clientX ?? rect.left + rect.width / 2;
  const y = clientY ?? rect.top + rect.height / 2;
  const world = clientToWorld(x, y);
  const k = clamp(ui.view.k * factor, 0.04, 3);
  ui.view = { k, x: x - rect.left - world.x * k, y: y - rect.top - world.y * k };
}

function resetZoom(): void {
  zoomAt(1 / ui.view.k);
}

function setMode(mode: ViewMode): void {
  if (mode === ui.mode) return;
  const previousMode = ui.mode;
  if (ui.mode !== 'bom') ui.views[ui.mode] = { ...ui.view };
  ui.mode = mode;
  ui.pending = null;
  ui.edgeId = null;
  ui.zoneId = null;
  ui.mobileLibraryOpen = false;
  ui.mobileInspectorOpen = false;
  if (mode === 'panel' && !['select', 'pan'].includes(ui.tool)) ui.tool = 'select';
  if (mode === 'panel' && ui.category === 'all') ui.category = 'din';
  else if (mode === 'schematic' && ui.category === 'din') ui.category = 'all';
  track('volt_view_changed', { view_mode: mode, previous_view: previousMode });
  if (mode === 'bom') return;
  const saved = ui.views[mode];
  if (saved) ui.view = { ...saved };
  else {
    ui.view = { x: 60, y: 70, k: 1 };
    void tick().then(() => {
      if (ui.mode === mode) fitActiveView();
    });
  }
}

function setTool(tool: Tool): void {
  if (!['select', 'pan', 'wire', 'zone', 'note'].includes(tool)) return;
  if (ui.mode === 'panel' && !['select', 'pan'].includes(tool)) {
    notify(t('This tool is available in Diagram view.'));
    return;
  }
  const previousTool = ui.tool;
  ui.tool = tool;
  if (tool !== 'wire') ui.pending = null;
  if (tool === 'wire') {
    ui.selection = [];
    ui.edgeId = null;
    ui.zoneId = null;
  }
  if (previousTool !== tool) track('volt_tool_changed', { tool });
}

function toggleLibrary(): void {
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    ui.mobileLibraryOpen = !ui.mobileLibraryOpen;
    ui.mobileInspectorOpen = false;
  } else {
    ui.libraryOpen = !ui.libraryOpen;
    savePrefs();
  }
}

function toggleInspector(): void {
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    ui.mobileInspectorOpen = !ui.mobileInspectorOpen;
    ui.mobileLibraryOpen = false;
  } else {
    ui.inspectorOpen = !ui.inspectorOpen;
    savePrefs();
  }
}

function closeMobilePanels(): void {
  ui.mobileLibraryOpen = false;
  ui.mobileInspectorOpen = false;
}

function setLanguage(language: Language): void {
  const next: Language = language === 'es' ? 'es' : 'en';
  const previous = getLanguage();
  applyLanguage(next);
  if (project.settings.language !== next) {
    project.settings.language = next;
    project.modifiedAt = nowIso();
    scheduleSave();
  }
  savePrefs();
  if (typeof document !== 'undefined') document.title = t('Volt Studio - Electrical diagrams');
  if (previous !== next) track('volt_language_changed', { language: next, previous_language: previous });
}

function toggleFavorite(id: string): void {
  const active = !favorites.includes(id);
  favorites = active ? [...favorites, id] : favorites.filter(item => item !== id);
  savePrefs();
  track('volt_favorite_toggled', { catalog_id: id, active: active ? 'yes' : 'no' });
}

function selectNode(id: string, additive = false): void {
  const node = project.nodes.find(item => item.id === id);
  if (!node) return;
  if (additive) {
    ui.selection = ui.selection.includes(id) ? ui.selection.filter(item => item !== id) : [...ui.selection, id];
  } else {
    ui.selection = [id];
  }
  if (node.mount) ui.activeBoardId = mountedBoardId(project, node) ?? ui.activeBoardId;
  ui.edgeId = null;
  ui.zoneId = null;
  ui.pending = null;
}

function selectEdge(id: string): void {
  if (!project.edges.some(edge => edge.id === id)) return;
  ui.selection = [];
  ui.edgeId = id;
  ui.zoneId = null;
  ui.pending = null;
}

function selectZone(id: string): void {
  if (!project.zones.some(zone => zone.id === id)) return;
  ui.selection = [];
  ui.edgeId = null;
  ui.zoneId = id;
  ui.pending = null;
}

function clearSelection(): void {
  clearTransientSelection();
}

function selectAll(): void {
  ui.selection = project.nodes.map(node => node.id);
  ui.edgeId = null;
  ui.zoneId = null;
  ui.pending = null;
}

function revealNode(id: string): void {
  const node = project.nodes.find(item => item.id === id);
  if (!node) return;
  selectNode(id);
  if (ui.mode === 'schematic') {
    const element = stageElement();
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const size = nodeSize(node, project);
    ui.view = {
      ...ui.view,
      x: rect.width / 2 - (node.x + size.w / 2) * ui.view.k,
      y: rect.height / 2 - (node.y + size.h / 2) * ui.view.k
    };
  }
}

function setCategory(category: string): void {
  const changed = ui.category !== category;
  ui.category = category;
  if (changed) track('volt_catalog_filtered', { category, view_mode: ui.mode });
}

function setSearch(search: string): void {
  ui.search = search;
}

function setBomTab(tab: 'material' | 'network'): void {
  ui.bomTab = tab;
}

function setBomSearch(search: string): void {
  ui.bomSearch = search;
}

function openDialog(name: DialogName, payload: { type?: string; fromNodeId?: string; fromPortId?: string } = {}): void {
  ui.mobileLibraryOpen = false;
  ui.mobileInspectorOpen = false;
  if (name === 'projects') void refreshProjects();
  if (name === 'templates') dialog = { name };
  else if (name === 'projects') dialog = { name };
  else if (name === 'custom') dialog = { name, type: payload.type };
  else if (name === 'connect') dialog = { name, fromNodeId: payload.fromNodeId, fromPortId: payload.fromPortId };
  else if (name === 'help') dialog = { name };
  else if (name === 'print') dialog = { name };
}

function closeDialog(): void {
  dialog = null;
}

function nextAvailableTag(node: DiagramNode): string {
  const used = new Set(project.nodes.map(item => item.tag));
  const base = (node.tag || 'U').replace(/\d+$/, '') || 'U';
  let index = 1;
  while (used.has(base + String(index).padStart(2, '0'))) index++;
  return base + String(index).padStart(2, '0');
}

function findDefinition(type: string): CatalogItem | null {
  return BUILTIN_BY_ID[type] ?? project.custom.find(item => item.id === type) ?? null;
}

function createNodeCommit(mutator: (draft: Project) => DiagramNode): DiagramNode | null {
  let createdId = '';
  try {
    const changed = commit(draft => {
      const created = mutator(draft);
      createdId = created.id;
      draft.nodes.push(created);
    });
    return changed ? (project.nodes.find(node => node.id === createdId) ?? null) : null;
  } catch (error) {
    fail(error);
    return null;
  }
}

function createNodeAtWorld(type: string, worldX: number, worldY: number, mount: DiagramNode['mount'] = null): DiagramNode | null {
  return createNodeCommit(draft => {
    const node = makeNode(draft, type, 0, 0, { mount });
    const size = nodeSize(node, draft);
    node.x = clamp(snapValue(worldX - size.w / 2, draft.settings.snap), -100000, 100000);
    node.y = clamp(snapValue(worldY - size.h / 2, draft.settings.snap), -100000, 100000);
    return node;
  });
}

function afterNodeCreated(node: DiagramNode | null): void {
  if (!node) return;
  ui.selection = [node.id];
  ui.edgeId = null;
  ui.zoneId = null;
  ui.pending = null;
}

function addNodeFromLibrary(type: string): void {
  const definition = findDefinition(type);
  if (!definition) {
    notify(t('Unknown component.'), 'error');
    return;
  }
  const originMode = ui.mode;
  const center = worldCenter();
  if (ui.mode === 'panel') {
    const modules = definition.modules ?? 0;
    if (!modules) {
      const saved = ui.views.schematic;
      const node = createNodeAtWorld(type, 450, 320, null);
      if (node) {
        ui.category = 'all';
        setMode('schematic');
        if (saved) ui.view = { ...saved };
        afterNodeCreated(node);
        trackComponentAdded(type, 'click', originMode, false);
        if (!saved) void tick().then(fitActiveView);
      }
      notify(t('Component added to the diagram. This item cannot be mounted on a DIN rail.'));
      return;
    }
    let node: DiagramNode | null = null;
    try {
      commit(draft => {
        const created = makeNode(draft, type, 0, 0);
        created.x = clamp(snapValue(center.x - 90, draft.settings.snap), -100000, 100000);
        created.y = clamp(snapValue(center.y - 50, draft.settings.snap), -100000, 100000);
        draft.nodes.push(created);
        created.mount = firstMount(draft, created, ui.activeBoardId) ?? null;
        node = created;
      });
    } catch (error) {
      fail(error);
    }
    afterNodeCreated(node);
    if (node) {
      trackComponentAdded(type, 'click', originMode, !!(node as DiagramNode).mount);
      if ((node as DiagramNode).mount) notify(`${t('Device placed on row ')}${(node as DiagramNode).mount!.row + 1}.`);
      else notify(t('The board is full: the device has been added to the unplaced items.'));
    }
    return;
  }
  const node = createNodeAtWorld(type, center.x, center.y);
  afterNodeCreated(node);
  if (node) trackComponentAdded(type, 'click', originMode, false);
}

function addPanelNodeAtPoint(type: string, point: Point): boolean {
  const definition = findDefinition(type);
  if (!definition) {
    notify(t('Unknown component.'), 'error');
    return false;
  }
  const modules = definition.modules ?? 0;
  if (!modules) {
    const node = createNodeAtWorld(type, point.x, point.y);
    afterNodeCreated(node);
    if (node) trackComponentAdded(type, 'drag', 'panel', false);
    notify(t('Component added to the diagram. This item cannot be mounted on a DIN rail.'));
    return !!node;
  }
  const target = panelDropTarget(project, point, { modules });
  if (!target || (target.area === 'board' && !target.valid)) {
    notify(t('The slot is occupied or outside the rail. The device keeps its position.'), 'error');
    return false;
  }
  let created: DiagramNode | null = null;
  try {
    commit(draft => {
      const node = makeNode(draft, type, 0, 0);
      node.x = clamp(snapValue(point.x - nodeSize(node, draft).w / 2, draft.settings.snap), -100000, 100000);
      node.y = clamp(snapValue(point.y - nodeSize(node, draft).h / 2, draft.settings.snap), -100000, 100000);
      if (target.area === 'board') {
        const board = boardById(draft, target.boardId)!;
        node.mount = boardMount(board, draft.board.id, target.row, target.col);
        ui.activeBoardId = board.id;
      }
      draft.nodes.push(node);
      created = node;
    });
  } catch (error) {
    fail(error);
    return false;
  }
  afterNodeCreated(created);
  if (created) trackComponentAdded(type, 'drag', 'panel', !!(created as DiagramNode).mount);
  if (target.area === 'board') notify(`${t('Device placed on row ')}${target.row + 1}.`);
  else notify(t('Device added to the unplaced items.'));
  return !!created;
}

/** Drop a library card at viewport coordinates. Returns true when it was consumed. */
function dropCatalog(type: string, clientX: number, clientY: number): boolean {
  if (ui.mode === 'bom') return false;
  const target = svgElement(ui.mode === 'panel' ? 'panel' : 'schematic');
  if (!target) return false;
  const rect = target.getBoundingClientRect();
  if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
  const point = clientToWorld(clientX, clientY);
  if (ui.mode === 'schematic') {
    const node = createNodeAtWorld(type, point.x, point.y);
    afterNodeCreated(node);
    if (node) trackComponentAdded(type, 'drag', 'schematic', false);
    return !!node;
  }
  return addPanelNodeAtPoint(type, point);
}

function addNoteAt(worldX: number, worldY: number): string | null {
  const created = createNodeCommit(draft => {
    const node = makeNode(draft, '__note', 0, 0, { label: t('New note'), props: { text: t('Your note…') } });
    node.x = clamp(snapValue(worldX, draft.settings.snap), -100000, 100000);
    node.y = clamp(snapValue(worldY, draft.settings.snap), -100000, 100000);
    return node;
  });
  afterNodeCreated(created);
  if (created) track('volt_note_added', { view_mode: 'schematic' });
  return created?.id ?? null;
}

function drawZone(a: Point, b: Point): string | null {
  const x = clamp(snapValue(Math.min(a.x, b.x), project.settings.snap), -100000, 100000);
  const y = clamp(snapValue(Math.min(a.y, b.y), project.settings.snap), -100000, 100000);
  const width = clamp(snapValue(Math.max(a.x, b.x), project.settings.snap) - x, 0, 20000);
  const height = clamp(snapValue(Math.max(a.y, b.y), project.settings.snap) - y, 0, 20000);
  if (width < 60 || height < 60) return null;
  let zoneId = '';
  try {
    commit(draft => {
      const zone = newZone(x, y, width, height);
      draft.zones.push(zone);
      zoneId = zone.id;
    });
  } catch (error) {
    fail(error);
    return null;
  }
  selectZone(zoneId);
  track('volt_zone_added', { width, height });
  return zoneId;
}

function addBoard(): void {
  if (boardsOf(project).length >= MAX_BOARDS) {
    notify(t('A project can contain up to 24 panels.'), 'error');
    return;
  }
  const previous = activeBoard();
  let id = '';
  try {
    commit(draft => {
      const board: Board = {
        id: uid('board'),
        name: t('Panel {number}', { number: boardsOf(draft).length + 1 }),
        rows: previous.rows,
        columns: previous.columns,
        labelHeightMm: previous.labelHeightMm ?? 20,
        rowLabels: Array.from({ length: previous.rows }, (_, index) => `${t('Row ')}${index + 1}`)
      };
      draft.additionalBoards.push(board);
      id = board.id;
    });
  } catch (error) {
    fail(error);
    return;
  }
  ui.activeBoardId = id;
  clearTransientSelection();
  if (ui.mode !== 'panel') setMode('panel');
  else void tick().then(fitActiveView);
  ui.mobileInspectorOpen = false;
  notify(t('Board added.'));
  track('volt_board_added', { board_count: boardsOf(project).length });
}

function removeBoard(id: string = ui.activeBoardId): boolean {
  const board = boardById(project, id);
  if (!board) {
    notify(t('Unknown panel.'), 'error');
    return false;
  }
  if (boardsOf(project).length === 1) {
    notify(t('Keep at least one panel in the project.'), 'error');
    return false;
  }
  try {
    commit(draft => {
      const removed = boardsOf(draft).filter(item => item.id !== id);
      for (const node of draft.nodes) {
        if (mountedBoardId(draft, node) === id) node.mount = null;
      }
      draft.board = removed[0];
      draft.additionalBoards = removed.slice(1);
      for (const node of draft.nodes) if (node.mount?.boardId === draft.board.id) delete node.mount.boardId;
    });
  } catch (error) {
    fail(error);
    return false;
  }
  ui.activeBoardId = project.board.id;
  clearTransientSelection();
  void tick().then(fitActiveView);
  notify(t('Panel removed. Its devices are kept in the reserve and diagram.'));
  track('volt_board_removed', { board_count: boardsOf(project).length });
  return true;
}

function setActiveBoard(id: string, keepSelection = false): void {
  if (!boardById(project, id)) return;
  if (id === ui.activeBoardId && keepSelection) return;
  ui.activeBoardId = id;
  if (!keepSelection) clearTransientSelection();
}

function moveNodeToBoard(nodeId: string, boardId: string): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node || !node.modules) {
    notify(t('Invalid panel or modular device.'), 'error');
    return false;
  }
  const mount = node.mount && canMount(project, node, node.mount.row, node.mount.col, node.id, boardId) ? boardMount(boardById(project, boardId)!, project.board.id, node.mount.row, node.mount.col) : firstMount(project, node, boardId);
  if (!mount) {
    notify(t('No free space in this panel.'), 'error');
    return false;
  }
  try {
    commit(draft => {
      const target = draft.nodes.find(item => item.id === nodeId)!;
      target.mount = mount;
    });
  } catch (error) {
    fail(error);
    return false;
  }
  ui.activeBoardId = boardId;
  track('volt_device_moved_board', { method: 'inspector' });
  return true;
}

function mountNode(nodeId: string, row?: number, col?: number, boardId?: string): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node || !node.modules) {
    notify(t('Invalid panel or modular device.'), 'error');
    return false;
  }
  const targetBoard = boardId ?? ui.activeBoardId;
  const target = boardById(project, targetBoard);
  if (!target) return false;
  let mount: DiagramNode['mount'] = null;
  if (row !== undefined && col !== undefined) {
    if (!canMount(project, node, row, col, node.id, target.id)) {
      notify(t('The slot is occupied or outside the rail. The device keeps its position.'), 'error');
      return false;
    }
    mount = boardMount(target, project.board.id, row, col);
  } else {
    mount = firstMount(project, node, target.id);
    if (!mount) {
      notify(t('No free slot: add a row to the board.'), 'error');
      return false;
    }
  }
  try {
    commit(draft => {
      draft.nodes.find(item => item.id === nodeId)!.mount = mount;
    });
  } catch (error) {
    fail(error);
    return false;
  }
  ui.activeBoardId = target.id;
  if (row === undefined) notify(`${t('Device placed on row ')}${mount.row + 1}.`);
  track('volt_device_mounted', { method: row === undefined ? 'auto_slot' : 'explicit', view_mode: ui.mode });
  return true;
}

function unmountNode(nodeId: string): void {
  if (!project.nodes.some(node => node.id === nodeId)) return;
  try {
    commit(draft => {
      draft.nodes.find(node => node.id === nodeId)!.mount = null;
    });
    track('volt_device_unmounted', { view_mode: ui.mode });
  } catch (error) {
    fail(error);
  }
}

function autoMount(): void {
  let placed = 0;
  try {
    commit(draft => {
      for (const node of draft.nodes.filter(item => item.modules && !item.mount)) {
        const mount = firstMount(draft, node, ui.activeBoardId);
        if (mount) {
          node.mount = mount;
          placed++;
        }
      }
    });
  } catch (error) {
    fail(error);
    return;
  }
  notify(placed ? `${placed}${t(' device(s) placed on the rails.')}` : t('No device to place, or the board is full.'));
  track('volt_devices_auto_placed', { placed_count: placed, unplaced_count: project.nodes.filter(node => node.modules > 0 && !node.mount).length });
  if (ui.mode === 'panel') void tick().then(fitActiveView);
}

function deleteSelection(): void {
  if (!ui.selection.length && !ui.edgeId && !ui.zoneId) return;
  const selected = new Set(ui.selection);
  try {
    commit(draft => {
      if (selected.size) {
        draft.nodes = draft.nodes.filter(node => !selected.has(node.id));
        draft.edges = draft.edges.filter(edge => !selected.has(edge.from.node) && !selected.has(edge.to.node));
      }
      if (ui.edgeId) draft.edges = draft.edges.filter(edge => edge.id !== ui.edgeId);
      if (ui.zoneId) draft.zones = draft.zones.filter(zone => zone.id !== ui.zoneId);
    });
  } catch (error) {
    fail(error);
    return;
  }
  clearTransientSelection();
}

function copySelection(silent = false): void {
  const selected = selectionSet();
  const nodes = project.nodes.filter(node => selected.has(node.id));
  if (!nodes.length) return;
  clipboard = {
    nodes: clone(nodes),
    edges: clone(project.edges.filter(edge => selected.has(edge.from.node) && selected.has(edge.to.node)))
  };
  if (!silent) notify(`${nodes.length}${t(' item(s) copied.')}`);
}

function pasteSelection(): void {
  if (!clipboard) return;
  const added: string[] = [];
  try {
    commit(draft => {
      const idMap = new Map<string, string>();
      for (const source of clipboard!.nodes) {
        const copy = clone(source);
        copy.id = uid('n');
        copy.x = clamp(copy.x + 40, -100000, 100000);
        copy.y = clamp(copy.y + 40, -100000, 100000);
        copy.mount = null;
        copy.tag = '';
        copy.tag = nextAvailableTag(copy);
        idMap.set(source.id, copy.id);
        draft.nodes.push(copy);
        added.push(copy.id);
        if (ui.mode === 'panel' && copy.modules) {
          copy.mount = firstMount(draft, copy, ui.activeBoardId);
        }
      }
      for (const source of clipboard!.edges) {
        const edge = clone(source);
        edge.id = uid('e');
        edge.from.node = idMap.get(source.from.node)!;
        edge.to.node = idMap.get(source.to.node)!;
        if (edge.routing) {
          edge.routing = normalizeRouting({
            tracks: edge.routing.tracks.map(track => ({
              axis: track.axis,
              value: clamp(track.value + (track.axis === 'x' ? 40 : 40), -MAX_COORD, MAX_COORD)
            }))
          }) ?? undefined;
        }
        draft.edges.push(edge);
      }
    });
  } catch (error) {
    fail(error);
    return;
  }
  ui.selection = added;
  ui.edgeId = null;
  ui.zoneId = null;
  ui.pending = null;
}

function duplicateSelection(): void {
  copySelection(true);
  pasteSelection();
}

function alignSelection(kind: 'left' | 'top' | 'x' | 'y'): void {
  const selected = selectionSet();
  const nodes = project.nodes.filter(node => selected.has(node.id));
  if (nodes.length < 2) return;
  try {
    commit(draft => {
      const targets = draft.nodes.filter(node => selected.has(node.id));
      if (kind === 'left') {
        const x = Math.min(...targets.map(node => node.x));
        targets.forEach(node => (node.x = x));
      } else if (kind === 'top') {
        const y = Math.min(...targets.map(node => node.y));
        targets.forEach(node => (node.y = y));
      } else {
        const axis = kind === 'x' ? 'x' : 'y';
        targets.sort((a, b) => a[axis] - b[axis]);
        const min = targets[0][axis];
        const max = targets[targets.length - 1][axis];
        targets.forEach((node, index) => (node[axis] = Math.round(min + ((max - min) * index) / (targets.length - 1))));
      }
    });
  } catch (error) {
    fail(error);
  }
}

function alignZones(only = false): void {
  const zones = only ? project.zones.filter(zone => zone.id === ui.zoneId) : project.zones;
  if (!zones.length) return;
  const ids = new Set(zones.map(zone => zone.id));
  try {
    commit(draft => {
      draft.zones.forEach(zone => {
        if (ids.has(zone.id)) Object.assign(zone, alignedZone(zone));
      });
    });
  } catch (error) {
    fail(error);
    return;
  }
  notify(t(only ? 'Zone aligned to the grid.' : 'Zones aligned to the grid.'));
}

function updateNodeField(nodeId: string, field: 'label' | 'tag' | 'modules' | 'width' | 'height', value: unknown): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node) return false;
  try {
    if (field === 'label') {
      const label = asString(value, 150).trim() || catalogName(definitionOf(project, node)) || t('Untitled');
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.label = label;
      });
      return true;
    }
    if (field === 'tag') {
      const tag = asString(value, 50).trim();
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.tag = tag;
      });
      return true;
    }
    if (field === 'modules') {
      const modules = halfModule(Number(value), 0, 72, t('DIN width'));
      const def = definitionOf(project, node);
      if (modules && quantityOf(node) > 1) throw new Error(t('Set the quantity back to 1 before placing this item on a DIN rail.'));
      if (deviceFace(node, def) === 'service_breaker' && modules) throw new Error(t('The service breaker enclosure is placed off the DIN rail (width 0).'));
      commit(draft => {
        const target = draft.nodes.find(item => item.id === nodeId)!;
        target.modules = modules;
        if (target.mount) {
          const boardId = mountedBoardId(draft, target);
          if (!boardId || !canMount(draft, target, target.mount.row, target.mount.col, target.id, boardId)) target.mount = null;
        }
      });
      return true;
    }
    const limits: Record<'width' | 'height', [number, number]> = { width: [100, 2000], height: [60, 2000] };
    const [min, max] = limits[field];
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) throw new Error(`${field} ${t('is invalid.')}`);
    commit(draft => {
      const target = draft.nodes.find(item => item.id === nodeId)!;
      target[field] = number;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function setPanelLabelMode(nodeId: string, mode: string): boolean {
  if (!PANEL_LABEL_MODES.includes(mode as (typeof PANEL_LABEL_MODES)[number])) {
    fail(t('Invalid label display mode.'));
    return false;
  }
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node) return false;
  try {
    commit(draft => {
      const target = draft.nodes.find(item => item.id === nodeId)!;
      if (mode === 'custom' && (target.props.panelLabelMode ?? 'auto') === 'auto' && !target.props.panelHeading && !(target.props.panelIcons ?? []).some(Boolean)) {
        const def = definitionOf(draft, target);
        target.props.panelHeading = target.props.panelLabel || target.label;
        const icon = LABEL_ICONS.some(([id]) => id === def?.icon) ? def!.icon : 'home';
        target.props.panelIcons = [icon];
      }
      target.props.panelLabelMode = mode as NodeProps['panelLabelMode'];
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updatePanelIcon(nodeId: string, index: number, icon: string): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node || (node.props.panelLabelMode ?? 'auto') !== 'custom' || !Number.isInteger(index) || index < 0 || index >= MAX_PANEL_ICONS) return false;
  if (icon !== 'auto' && icon !== '' && !LABEL_ICONS.some(([id]) => id === icon)) {
    fail(t('Invalid icon selection.'));
    return false;
  }
  try {
    commit(draft => {
      const target = draft.nodes.find(item => item.id === nodeId)!;
      const icons = Array.from({ length: Math.max(index + 1, target.props.panelIcons?.length ?? 0) }, (_, i) => target.props.panelIcons?.[i] ?? '');
      icons[index] = icon;
      target.props.panelIcons = icons;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateNodeProp(nodeId: string, key: string, value: unknown): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node) return false;
  const def = definitionOf(project, node);
  try {
    if (key === 'quantity') {
      if (!def) return false;
      const count = validateQuantity(Number(value), node, def);
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props.quantity = count;
      });
      return true;
    }
    if (key === 'portCount') {
      if (!def || !supportsPortCount(def)) return false;
      const count = validatePortCount(Number(value), def);
      const previous = validatePortCount(node.props.portCount ?? defaultPortCount(def), def);
      const available = new Set(effectivePorts(def, { ...node.props, portCount: count }).map(port => port.id));
      if (project.edges.some(edge => [edge.from, edge.to].some(end => end.node === node.id && !available.has(end.port)))) {
        throw new Error(t('A connected port cannot be removed. Delete or move its connection first.'));
      }
      const labels = [def.name, def.nameEs, countLabel(def, previous, 'en'), countLabel(def, previous, 'es')].filter(Boolean);
      const nextLabel = countLabel(def, count, getLanguage());
      commit(draft => {
        const target = draft.nodes.find(item => item.id === nodeId)!;
        target.props.portCount = count;
        if (nextLabel && labels.includes(target.label)) target.label = nextLabel;
      });
      return true;
    }
    if (key === 'panelLabelMode') return setPanelLabelMode(nodeId, String(value));
    if (key === 'panelHeading') {
      const heading = asString(value, 4096);
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props.panelHeading = heading;
      });
      return true;
    }
    if (DEVICE_KEYS.includes(key)) {
      const props = normalizeDeviceProps({ ...node.props, [key]: asString(value, 253) }, def?.defaults ?? {});
      if ((props.deviceFace || def?.defaults?.deviceFace) === 'service_breaker' && node.modules) throw new Error(t('The service breaker enclosure is placed off the DIN rail (width 0).'));
      if (def) validateQuantity(quantityOf(node), { ...node, props: { ...node.props, ...props } }, def);
      commit(draft => {
        Object.assign(draft.nodes.find(item => item.id === nodeId)!.props, props);
      });
      return true;
    }
    if (key === 'differentialType') {
      const type = asString(value, 8);
      if (!(DIFFERENTIAL_TYPES as readonly string[]).includes(type)) throw new Error(t('Invalid RCD type.'));
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props.differentialType = type;
      });
      return true;
    }
    if (key === 'usageIcon') {
      const icon = asString(value, 50);
      if (!LABEL_ICONS.some(([id]) => id === icon)) throw new Error(t('Invalid circuit icon.'));
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props.usageIcon = icon;
      });
      return true;
    }
    if ((NETWORK_KEYS as readonly string[]).includes(key)) {
      const clean = validateNetworkField(key, value);
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props[key] = clean;
      });
      return true;
    }
    if (key === 'price') {
      const clean = asString(value, 50).trim();
      if (clean !== '' && (!Number.isFinite(Number(clean)) || Number(clean) < 0 || Number(clean) > 10_000_000)) throw new Error(`${t('Price')} ${t('is invalid.')}`);
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props.price = clean;
      });
      return true;
    }
    if (ALLOWED_PROP_KEYS.has(key)) {
      const limit = ['text', 'notes'].includes(key) ? 6000 : 253;
      const clean = asString(value, limit);
      commit(draft => {
        draft.nodes.find(item => item.id === nodeId)!.props[key] = clean;
      });
      return true;
    }
    return false;
  } catch (error) {
    fail(error);
    return false;
  }
}

/** Replace this device's terminals, or reset to the catalog definition with null. */
function setNodePorts(nodeId: string, ports: CatalogPort[] | null): boolean {
  const node = project.nodes.find(item => item.id === nodeId);
  if (!node || node.type === '__note') return false;
  try {
    const def = definitionOf(project, node);
    const next = ports === null ? null : normalizeNodePorts(ports);
    const nextIds = new Set((next ?? (def ? effectivePorts(def, node.props) : [])).map(port => port.id));
    if (project.edges.some(edge => [edge.from, edge.to].some(end => end.node === nodeId && !nextIds.has(end.port)))) {
      throw new Error(t('A connected port cannot be removed. Delete or move its connection first.'));
    }
    commit(draft => {
      const target = draft.nodes.find(item => item.id === nodeId)!;
      if (next === null) delete target.props.ports;
      else target.props.ports = next;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateEdgeField(edgeId: string, key: 'label' | 'kind' | 'section' | 'cable' | 'speed' | 'route' | 'offset', value: unknown): boolean {
  const edge = project.edges.find(item => item.id === edgeId);
  if (!edge) return false;
  try {
    if (key === 'kind') {
      const kind = String(value);
      if (!isWireKind(kind)) throw new Error(t('Unknown connection type.'));
      const fromNode = project.nodes.find(node => node.id === edge.from.node);
      const toNode = project.nodes.find(node => node.id === edge.to.node);
      if (!fromNode || !toNode) throw new Error(t('Component not found.'));
      const fromPort = portsOf(project, fromNode).find(port => port.id === edge.from.port);
      const toPort = portsOf(project, toNode).find(port => port.id === edge.to.port);
      if (!fromPort || !toPort) throw new Error(t('Unknown terminal.'));
      validateNetworkLink(fromPort, toPort, kind);
      commit(draft => {
        draft.edges.find(item => item.id === edgeId)!.kind = kind;
      });
      return true;
    }
    if (key === 'route') {
      const route = String(value);
      if (!['auto', 'vertical', 'horizontal'].includes(route)) throw new Error(t('Routing orientation') + ' ' + t('is invalid.'));
      commit(draft => {
        const target = draft.edges.find(item => item.id === edgeId)!;
        target.route = route as Edge['route'];
        delete target.routing;
      });
      return true;
    }
    if (key === 'offset') {
      const offset = Number(value);
      if (!Number.isFinite(offset) || Math.abs(offset) > MAX_COORD) throw new Error(t('Offset') + ' ' + t('is invalid.'));
      commit(draft => {
        const target = draft.edges.find(item => item.id === edgeId)!;
        target.offset = offset;
        delete target.routing;
      });
      return true;
    }
    const clean = asString(value, key === 'label' ? 150 : key === 'section' ? 50 : 100);
    commit(draft => {
      draft.edges.find(item => item.id === edgeId)![key] = clean;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateZoneField(zoneId: string, key: 'label' | 'color' | 'width' | 'height', value: unknown): boolean {
  const zone = project.zones.find(item => item.id === zoneId);
  if (!zone) return false;
  try {
    if (key === 'label') {
      const clean = asString(value, 150);
      commit(draft => {
        draft.zones.find(item => item.id === zoneId)!.label = clean;
      });
      return true;
    }
    if (key === 'color') {
      if (!/^#[0-9a-fA-F]{6}$/.test(String(value))) throw new Error(t('Colour') + ' ' + t('is invalid.'));
      commit(draft => {
        draft.zones.find(item => item.id === zoneId)!.color = String(value);
      });
      return true;
    }
    const number = Number(value);
    if (!Number.isFinite(number) || number < 60 || number > 20000) throw new Error(`${key === 'width' ? t('Width') : t('Height')} ${t('is invalid.')}`);
    const dimension = gridPoint(number);
    commit(draft => {
      const target = draft.zones.find(item => item.id === zoneId)!;
      target[key] = clamp(dimension, 60, 20000);
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateBoardField(boardId: string, field: 'name' | 'rows' | 'columns' | 'labelHeightMm', value: unknown): boolean {
  const board = boardById(project, boardId);
  if (!board) return false;
  try {
    if (field === 'name') {
      const clean = asString(value, 100).trim() || board.name;
      commit(draft => {
        boardById(draft, boardId)!.name = clean;
      });
      return true;
    }
    if (field === 'labelHeightMm') {
      const height = Number(value);
      if (!Number.isFinite(height) || height < 12 || height > 40 || !Number.isInteger(height * 2)) throw new Error(t('Label strip height') + ' ' + t('is invalid.'));
      commit(draft => {
        boardById(draft, boardId)!.labelHeightMm = height;
      });
      void tick().then(fitActiveView);
      return true;
    }
    const number = Number(value);
    const max = field === 'rows' ? 12 : 72;
    if (!Number.isInteger(number) || number < 1 || number > max) throw new Error(`${t(field === 'rows' ? 'Number of rows' : 'Modules per row')} ${t('is invalid.')}`);
    let lost = 0;
    commit(draft => {
      const target = boardById(draft, boardId)!;
      if (field === 'rows') {
        lost = draft.nodes.filter(node => mountedBoardId(draft, node) === boardId && (node.mount?.row ?? 0) >= number).length;
        for (const node of draft.nodes) {
          if (mountedBoardId(draft, node) === boardId && (node.mount?.row ?? 0) >= number) node.mount = null;
        }
        target.rows = number;
        target.rowLabels = Array.from({ length: number }, (_, index) => target.rowLabels[index] || `${t('Row ')}${index + 1}`);
      } else {
        lost = draft.nodes.filter(node => mountedBoardId(draft, node) === boardId && (node.mount?.col ?? 0) + node.modules > number).length;
        for (const node of draft.nodes) {
          if (mountedBoardId(draft, node) === boardId && (node.mount?.col ?? 0) + node.modules > number) node.mount = null;
        }
        target.columns = number;
      }
    });
    if (lost) notify(`${lost}${t(' device(s) moved to the unplaced list.')}`);
    void tick().then(fitActiveView);
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateBoardRowLabel(boardId: string, index: number, value: unknown): boolean {
  if (!boardById(project, boardId)) return false;
  try {
    commit(draft => {
      const target = boardById(draft, boardId)!;
      if (index >= 0 && index < target.rows) target.rowLabels[index] = asString(value, 100);
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function updateSettingsField(key: 'grid' | 'snap' | 'wireLabels' | 'panelColumns', value: unknown): boolean {
  try {
    if (key === 'panelColumns') {
      const columns = Number(value);
      if (!Number.isInteger(columns) || columns < 1 || columns > 3) throw new Error(t('Panel arrangement') + ' ' + t('is invalid.'));
      commit(draft => {
        draft.settings.panelColumns = columns;
      });
      void tick().then(fitActiveView);
      return true;
    }
    commit(draft => {
      draft.settings[key] = !!value;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function setWireChoice(value: string): void {
  if (value !== 'auto' && !isWireKind(value)) {
    notify(t('Unknown connection type.'), 'error');
    return;
  }
  ui.wireChoice = value === 'auto' ? 'auto' : (value as WireKind);
}

function connectNodes(fromNodeId: string, fromPortId: string, toNodeId: string, toPortId: string, kind: WireKind, method: 'port' | 'dialog' = 'port'): string {
  const fromNode = project.nodes.find(node => node.id === fromNodeId);
  const toNode = project.nodes.find(node => node.id === toNodeId);
  if (!fromNode || !toNode) throw new Error(t('Component not found.'));
  if (fromNodeId === toNodeId) throw new Error(t('Choose two different components.'));
  const fromPort = portsOf(project, fromNode).find(port => port.id === fromPortId);
  const toPort = portsOf(project, toNode).find(port => port.id === toPortId);
  if (!fromPort || !toPort) throw new Error(t('Unknown terminal.'));
  if (!isWireKind(kind)) throw new Error(t('Unknown connection type.'));
  validateNetworkLink(fromPort, toPort, kind);
  if (
    project.edges.some(
      edge =>
        edge.kind === kind &&
        ((edge.from.node === fromNodeId && edge.from.port === fromPortId && edge.to.node === toNodeId && edge.to.port === toPortId) ||
          (edge.from.node === toNodeId && edge.from.port === toPortId && edge.to.node === fromNodeId && edge.to.port === fromPortId))
    )
  ) {
    throw new Error(t('This connection already exists.'));
  }
  let edgeId = '';
  commit(draft => {
    const edge: Edge = {
      id: uid('e'),
      from: { node: fromNodeId, port: fromPortId },
      to: { node: toNodeId, port: toPortId },
      kind,
      label: '',
      section: '',
      cable: '',
      speed: '',
      route: 'auto',
      offset: 0
    };
    draft.edges.push(edge);
    edgeId = edge.id;
  });
  ui.pending = null;
  ui.selection = [];
  ui.zoneId = null;
  ui.edgeId = edgeId;
  track('volt_connection_created', { wire_kind: kind, method, total_connections: project.edges.length });
  return edgeId;
}

function handlePort(nodeId: string, portId: string): void {
  const target = project.nodes.find(node => node.id === nodeId);
  const targetPort = target ? portsOf(project, target).find(port => port.id === portId) : null;
  if (!target || !targetPort) {
    notify(t('Unknown terminal.'), 'error');
    return;
  }
  if (ui.pending) {
    if (ui.pending.node === nodeId && ui.pending.port === portId) {
      ui.pending = null;
      return;
    }
    try {
      const source = project.nodes.find(node => node.id === ui.pending!.node);
      const sourcePort = source ? portsOf(project, source).find(port => port.id === ui.pending!.port) : null;
      const kind = resolveWireKind(sourcePort, targetPort, ui.wireChoice);
      connectNodes(ui.pending.node, ui.pending.port, nodeId, portId, kind);
      notify(t('Connection created. Click another starting port.'));
    } catch (error) {
      fail(error);
    }
    return;
  }
  try {
    resolveWireKind(targetPort, null, ui.wireChoice);
  } catch (error) {
    fail(error);
    return;
  }
  ui.tool = 'wire';
  ui.pending = { node: nodeId, port: portId };
  ui.selection = [];
  ui.edgeId = null;
  ui.zoneId = null;
}

function cancelWire(exit = false): void {
  ui.pending = null;
  if (exit) ui.tool = 'select';
}

function resetRoute(edgeId: string): void {
  try {
    const changed = commit(draft => {
      const edge = draft.edges.find(item => item.id === edgeId);
      if (edge) {
        delete edge.routing;
        edge.route = 'auto';
        edge.offset = 0;
      }
    });
    if (changed) track('volt_route_edited', { edit_type: 'reset' });
  } catch (error) {
    fail(error);
  }
}

function setRouteTrack(edgeId: string, index: number, value: unknown): boolean {
  const edge = project.edges.find(item => item.id === edgeId);
  if (!edge) return false;
  try {
    const geometry = edgeGeometry(project, edge);
    if (!Number.isInteger(index) || index < 0 || index >= geometry.tracks.length) throw new Error(t('Move segment') + ' ' + t('is invalid.'));
    const number = Number(value);
    if (!Number.isFinite(number) || Math.abs(number) > MAX_COORD) throw new Error(t('Move segment') + ' ' + t('is invalid.'));
    const tracks = geometry.tracks.map(track => ({ ...track }));
    tracks[index].value = number;
    const routing = normalizeRouting({ tracks })!;
    commit(draft => {
      draft.edges.find(item => item.id === edgeId)!.routing = routing;
    });
    track('volt_route_edited', { edit_type: 'add_detour' });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function addRouteDetour(edgeId: string, index?: number): boolean {
  const edge = project.edges.find(item => item.id === edgeId);
  if (!edge) return false;
  try {
    const geometry = edgeGeometry(project, edge);
    if (geometry.tracks.length + 4 > MAX_TRACKS) throw new Error(t('This connection already contains too many segments.'));
    let targetIndex = index;
    if (targetIndex === undefined) {
      let best: (typeof geometry.segments)[number] | null = null;
      for (const segment of geometry.segments) if (!best || segment.length > best.length) best = segment;
      targetIndex = best?.index;
    }
    if (targetIndex === undefined) throw new Error(t('Choose a visible section of the connection.'));
    const routing = addDetour(geometry, targetIndex, 40);
    commit(draft => {
      draft.edges.find(item => item.id === edgeId)!.routing = routing;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function setRouteTracks(edgeId: string, tracks: { axis: 'x' | 'y'; value: number }[]): boolean {
  try {
    const routing = normalizeRouting({ tracks });
    if (!routing) return false;
    commit(draft => {
      draft.edges.find(item => item.id === edgeId)!.routing = routing;
    });
    return true;
  } catch (error) {
    fail(error);
    return false;
  }
}

function addCustomComponent(input: {
  name: string;
  category: string;
  icon: string;
  modules: number;
  description: string;
  rating?: string;
  voltage?: string;
  portTop?: string;
  portBottom?: string;
  portLeft?: string;
  portRight?: string;
}): string | null {
  try {
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error(t('Enter the component name.'));
    const style = input.category === 'custom' || CATEGORY_BY_ID[input.category] ? input.category : 'custom';
    const baseId = uid('custom').replaceAll('-', '_');
    const portTop = String(input.portTop ?? '').trim();
    const portBottom = String(input.portBottom ?? '').trim();
    const ports: CatalogPort[] = [
      { id: 'in', label: portTop || 'Input', labelEs: portTop || 'Entrada', side: 'top' as const, kind: 'any' as const },
      { id: 'out', label: portBottom || 'Output', labelEs: portBottom || 'Salida', side: 'bottom' as const, kind: 'any' as const }
    ];
    const portLeft = String(input.portLeft ?? '').trim();
    const portRight = String(input.portRight ?? '').trim();
    if (portLeft) ports.push({ id: 'left', label: portLeft, labelEs: portLeft, side: 'left', kind: 'any' });
    if (portRight) ports.push({ id: 'right', label: portRight, labelEs: portRight, side: 'right', kind: 'any' });
    const rawDefinition = {
      id: baseId,
      name,
      nameEs: name,
      category: style,
      icon: ICONS[input.icon] ? input.icon : 'box',
      description: String(input.description ?? '').trim(),
      descriptionEs: String(input.description ?? '').trim(),
      modules: Number(input.modules) || 0,
      ports,
      defaults: {
        rating: String(input.rating ?? '').trim(),
        voltage: String(input.voltage ?? '').trim(),
        quantity: 1
      }
    };
    const draftProject = { ...plainProject(), custom: [...plainProject().custom, rawDefinition] };
    const sanitized = validateProject(draftProject).custom.at(-1)!;
    let created: DiagramNode | null = null;
    commit(draft => {
      draft.custom.push(sanitized);
      const node = makeNode(draft, sanitized.id, 0, 0);
      const size = nodeSize(node, draft);
      const center = worldCenter();
      node.x = clamp(snapValue(center.x - size.w / 2, draft.settings.snap), -100000, 100000);
      node.y = clamp(snapValue(center.y - size.h / 2, draft.settings.snap), -100000, 100000);
      draft.nodes.push(node);
      created = node;
    });
    afterNodeCreated(created);
    track('volt_custom_component_created', { component_category: sanitized.category, modules: sanitized.modules, custom_components: project.custom.length });
    notify(t('Custom component added.'), 'success');
    return created ? (created as DiagramNode).id : null;
  } catch (error) {
    fail(error);
    return null;
  }
}

async function newProject(template: TemplateId, name?: string): Promise<void> {
  try {
    await persistNow();
  } catch {
    // Continue: the new project can still be created in memory.
  }
  const next = makeTemplate(template);
  if (name?.trim()) next.name = name.trim().slice(0, 120);
  applyProject(next, template === 'panel' ? 'panel' : 'schematic');
  ui.tool = 'select';
  if (template === 'network') ui.category = 'network';
  else if (template === 'panel') ui.category = 'din';
  else ui.category = 'all';
  closeDialog();
  await tick();
  fitActiveView();
  saveState = 'saved';
  void persistNow();
  void refreshProjects();
  track('volt_project_created', { template, custom_name: name?.trim() ? 'yes' : 'no', language: getLanguage(), ...projectStats() });
  notify(t('New project created.'), 'success');
}

function renameProject(name: unknown): void {
  const clean = asString(name, 120).trim();
  if (!clean || clean === project.name) return;
  try {
    commit(draft => {
      draft.name = clean;
    });
    track('volt_project_renamed');
  } catch (error) {
    fail(error);
  }
}

async function openProject(id: string): Promise<boolean> {
  if (id === project.id) {
    closeDialog();
    return true;
  }
  try {
    await persistNow();
    const data = await loadProjectData(id);
    if (!data) throw new Error(t('Project not found.'));
    applyProject(validateProject(data));
    closeDialog();
    await tick();
    fitActiveView();
    saveState = 'saved';
    await refreshProjects();
    track('volt_project_opened', { source: 'library', ...projectStats() });
    notify(`${t('Project “')}${project.name}${t('” loaded.')}`, 'success');
    return true;
  } catch (error) {
    notify(`${t('Unable to open the project: ')}${errorText(error)}`, 'error');
    return false;
  }
}

async function duplicateProject(id: string): Promise<void> {
  try {
    const source = await loadProjectData(id);
    if (!source) throw new Error(t('Project not found.'));
    const copy = validateProject(source);
    copy.id = uid('project');
    copy.name = `${source.name} (${t('copy')})`.slice(0, 120);
    const stamp = nowIso();
    copy.createdAt = stamp;
    copy.modifiedAt = stamp;
    await saveProjectRecord(copy);
    await refreshProjects();
    track('volt_project_duplicated', projectStats(copy));
    notify(t('Project duplicated.'), 'success');
  } catch (error) {
    fail(error);
  }
}

async function deleteProject(id: string): Promise<void> {
  const wasCurrent = id === project.id;
  try {
    await removeProject(id);
    if (id === project.id) {
      const next = makeTemplate('blank');
      applyProject(next);
      ui.mode = 'schematic';
      ui.category = 'all';
      await tick();
      fitActiveView();
      saveState = 'saved';
      void persistNow();
    }
    await refreshProjects();
    track('volt_project_deleted', { was_current: wasCurrent ? 'yes' : 'no', remaining_projects: projects.length });
    notify(t('Project deleted.'), 'success');
  } catch (error) {
    fail(error);
  }
}

async function openProjectFile(file: File): Promise<boolean> {
  if (file.size > 16 * 1024 * 1024) {
    notify(t('File too large (maximum 16 MB).'), 'error');
    return false;
  }
  try {
    const raw = JSON.parse(await file.text());
    const next = validateProject(raw);
    await persistNow();
    applyProject(next);
    closeDialog();
    await tick();
    fitActiveView();
    saveState = 'saved';
    void persistNow();
    void refreshProjects();
    track('volt_project_opened', { source: 'file', ...projectStats() });
    notify(`${t('Project “')}${project.name}${t('” loaded.')}`, 'success');
    return true;
  } catch (error) {
    notify(`${t('Import failed: ')}${errorText(error)}`, 'error');
    return false;
  }
}

async function saveProjectFile(): Promise<void> {
  try {
    await persistNow();
    downloadProjectJson(plainProject());
    track('volt_project_saved', { export_type: 'json', ...projectStats() });
    notify(t('Project JSON download started.'), 'success');
  } catch (error) {
    fail(error);
  }
}

function downloadSvgFile(): void {
  const kind = ui.mode === 'panel' ? 'panel' : 'schematic';
  try {
    exportSvg(plainProject(), kind);
    track('volt_exported', { export_type: 'svg', view_mode: kind, ...projectStats() });
    notify(t('SVG export started.'), 'success');
  } catch (error) {
    fail(error);
  }
}

async function downloadPngFile(): Promise<void> {
  const kind = ui.mode === 'panel' ? 'panel' : 'schematic';
  try {
    await exportPng(plainProject(), kind);
    track('volt_exported', { export_type: 'png', view_mode: kind, ...projectStats() });
    notify(t('PNG export started.'), 'success');
  } catch (error) {
    fail(error);
  }
}

function downloadBomCsvFile(): void {
  try {
    const data = plainProject();
    downloadBlob(buildBomCsv(data), `${fileStem(data)}${getLanguage() === 'es' ? '-lista-de-materiales.csv' : '-bill-of-materials.csv'}`, 'text/csv;charset=utf-8');
    track('volt_exported', { export_type: 'bom_csv', view_mode: 'bom', ...projectStats(data) });
    notify(t('Bill of materials CSV exported.'), 'success');
  } catch (error) {
    fail(error);
  }
}

function downloadNetworkCsvFile(): void {
  try {
    const data = plainProject();
    downloadBlob(buildNetworkCsv(data), `${fileStem(data)}${getLanguage() === 'es' ? '-red.csv' : '-network.csv'}`, 'text/csv;charset=utf-8');
    track('volt_exported', { export_type: 'network_csv', view_mode: 'bom', ...projectStats(data) });
    notify(t('Network inventory exported.'), 'success');
  } catch (error) {
    fail(error);
  }
}

function downloadHtmlReportFile(): void {
  try {
    const data = plainProject();
    exportHtmlReport(data);
    track('volt_exported', { export_type: 'html_report', view_mode: ui.mode, ...projectStats(data) });
    notify(t('HTML report exported.'), 'success');
  } catch (error) {
    fail(error);
  }
}

export const studio = {
  // Reactive state
  get project() {
    return project;
  },
  get ui() {
    return ui;
  },
  get history() {
    return history;
  },
  get future() {
    return future;
  },
  get canUndo() {
    return history.length > 0;
  },
  get canRedo() {
    return future.length > 0;
  },
  get toasts() {
    return toasts;
  },
  get dialog() {
    return dialog;
  },
  get projects() {
    return projects;
  },
  get favorites() {
    return favorites;
  },
  get saveState() {
    return saveState;
  },
  get ready() {
    return ready;
  },
  get selectedNodes() {
    const selected = selectionSet();
    return project.nodes.filter(node => selected.has(node.id));
  },
  get selectedNode() {
    return project.nodes.find(node => ui.selection.includes(node.id)) ?? null;
  },
  get selectedEdge() {
    return project.edges.find(edge => edge.id === ui.edgeId) ?? null;
  },
  get selectedZone() {
    return project.zones.find(zone => zone.id === ui.zoneId) ?? null;
  },
  get activeBoard() {
    return activeBoard();
  },
  get allBoards() {
    return boardsOf(project);
  },
  get catalog() {
    return allDefinitions(project);
  },
  get favoriteIds() {
    return favorites;
  },

  // Lifecycle and persistence
  init,
  flushSave,
  persistNow,
  refreshProjects,

  // History and low-level interactions
  commit,
  beginInteraction,
  finishInteraction,
  cancelInteraction,
  undo,
  redo,

  // Navigation and viewport
  setMode,
  setTool,
  fitActiveView,
  zoomAt,
  resetZoom,
  clientToWorld,
  worldCenter,
  toggleLibrary,
  toggleInspector,
  closeMobilePanels,
  setLanguage,
  toggleFavorite,
  setCategory,
  setSearch,
  setBomTab,
  setBomSearch,

  // Dialogs and notifications
  openDialog,
  closeDialog,
  toast: notify,
  dismissToast,
  fail,

  // Selection
  selectNode,
  selectEdge,
  selectZone,
  clearSelection,
  selectAll,
  revealNode,
  deleteSelection,
  copySelection,
  pasteSelection,
  duplicateSelection,
  alignSelection,
  alignZones,

  // Adding and editing content
  addNodeFromLibrary,
  dropCatalog,
  addNoteAt,
  drawZone,
  addCustomComponent,
  updateNodeField,
  updateNodeProp,
  setNodePorts,
  setPanelLabelMode,
  updatePanelIcon,
  updateEdgeField,
  updateZoneField,
  updateBoardField,
  updateBoardRowLabel,
  updateSettingsField,
  setWireChoice,
  connectNodes,
  handlePort,
  cancelWire,
  resetRoute,
  setRouteTrack,
  setRouteTracks,
  addRouteDetour,

  // Boards and mounting
  addBoard,
  removeBoard,
  setActiveBoard,
  moveNodeToBoard,
  mountNode,
  unmountNode,
  autoMount,

  // Project library and files
  renameProject,
  newProject,
  openProject,
  duplicateProject,
  deleteProject,
  openProjectFile,
  saveProjectFile,
  downloadSvgFile,
  downloadPngFile,
  downloadBomCsvFile,
  downloadNetworkCsvFile,
  downloadHtmlReportFile
};
