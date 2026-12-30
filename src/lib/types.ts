export type Language = 'en' | 'es';
export type ViewMode = 'schematic' | 'panel' | 'bom';
export type Tool = 'select' | 'pan' | 'wire' | 'zone' | 'note';
export type BoardListMode = 1 | 2 | 3;
export type PortSide = 'top' | 'bottom' | 'left' | 'right';
export type PortKind = 'ac' | 'dc' | 'signal' | 'audio' | 'earth' | 'any' | 'ethernet' | 'wifi' | 'fiber';
export type WireKind =
  | 'ac'
  | 'phase'
  | 'neutral'
  | 'earth'
  | 'dcplus'
  | 'dcminus'
  | 'signal'
  | 'audio'
  | 'ethernet'
  | 'wifi'
  | 'fiber';
export type WireRoute = 'auto' | 'vertical' | 'horizontal';
export type PanelLabelMode = 'auto' | 'custom' | 'none';
export type ToastType = 'success' | 'error' | 'info';
export type DialogName = 'templates' | 'projects' | 'custom' | 'connect' | 'help' | 'print';

export interface Category {
  id: string;
  name: string;
  nameEs: string;
  icon: string;
  color: string;
}

export interface CatalogPort {
  id: string;
  label: string;
  labelEs: string;
  side: PortSide;
  kind: PortKind;
}

/** Editable fields stored on a placed component. Indexed for extensibility. */
export interface NodeProps {
  rating?: string;
  poles?: string;
  voltage?: string;
  power?: string;
  capacity?: string;
  location?: string;
  notes?: string;
  curve?: string;
  sensitivity?: string;
  differentialType?: string;
  panelLabel?: string;
  usageIcon?: string;
  text?: string;
  circuit?: string;
  reference?: string;
  manufacturer?: string;
  price?: string;
  panelHeading?: string;
  panelIcons?: string[];
  panelLabelMode?: PanelLabelMode;
  panelLabels?: unknown;
  quantity?: number;
  deviceFace?: string;
  selectorPosition?: string;
  meterValue?: string;
  meterUnit?: string;
  selectivity?: string;
  ratingRange?: string;
  portCount?: number;
  hostname?: string;
  ip?: string;
  mac?: string;
  subnet?: string;
  gateway?: string;
  dns?: string;
  vlan?: string;
  ssid?: string;
  linkSpeed?: string;
  networkMode?: string;
  networkNotes?: string;
  /** Per-device terminal override. Undefined uses the catalog terminals. */
  ports?: CatalogPort[];
  [key: string]: any;
}

export interface CatalogItem {
  id: string;
  name: string;
  nameEs?: string;
  category: string;
  icon: string;
  description: string;
  descriptionEs?: string;
  modules: number;
  defaults: NodeProps;
  defaultsEs?: NodeProps;
  ports?: CatalogPort[];
  network?: boolean;
  photoPreset?: boolean;
  width?: number;
  [key: string]: any;
}

export interface Mount {
  boardId?: string;
  row: number;
  col: number;
}

export interface DiagramNode {
  id: string;
  type: string;
  x: number;
  y: number;
  label: string;
  tag: string;
  props: NodeProps;
  modules: number;
  mount: Mount | null;
  width?: number;
  height?: number;
}

export interface RoutingTrack {
  axis: 'x' | 'y';
  value: number;
}

export interface Routing {
  tracks: RoutingTrack[];
}

export interface EdgeEnd {
  node: string;
  port: string;
}

export interface Edge {
  id: string;
  from: EdgeEnd;
  to: EdgeEnd;
  kind: WireKind;
  label: string;
  section: string;
  cable: string;
  speed: string;
  route: WireRoute;
  offset: number;
  routing?: Routing;
}

export interface Zone {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface Board {
  id: string;
  name: string;
  rows: number;
  columns: number;
  labelHeightMm: number;
  rowLabels: string[];
}

export interface ProjectSettings {
  grid: boolean;
  snap: boolean;
  wireLabels: boolean;
  language: Language;
  panelColumns: number;
}

export interface Project {
  format: 'volt-studio';
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  modifiedAt: string;
  board: Board;
  additionalBoards: Board[];
  nodes: DiagramNode[];
  edges: Edge[];
  zones: Zone[];
  custom: CatalogItem[];
  settings: ProjectSettings;
}

export interface Viewport {
  x: number;
  y: number;
  k: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Toast {
  id: number;
  message: string;
  type: ToastType;
}

export type DialogState =
  | { name: 'templates' }
  | { name: 'projects' }
  | { name: 'custom'; type?: string }
  | { name: 'connect'; fromNodeId?: string; fromPortId?: string }
  | { name: 'help' }
  | { name: 'print' };

export interface ProjectSummary {
  id: string;
  name: string;
  createdAt: string;
  modifiedAt: string;
  nodeCount: number;
  edgeCount: number;
  boards: number;
}

export type TemplateId = 'blank' | 'solar' | 'home' | 'panel' | 'network';
