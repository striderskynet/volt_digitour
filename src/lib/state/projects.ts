import Dexie, { type Table } from 'dexie';
import type { Project, ProjectSummary } from '../types';

export interface ProjectRecord {
  id: string;
  name: string;
  createdAt: string;
  modifiedAt: string;
  nodeCount: number;
  edgeCount: number;
  boards: number;
  data: Project;
}

class VoltDatabase extends Dexie {
  projects!: Table<ProjectRecord, string>;

  constructor() {
    super('volt-studio');
    this.version(1).stores({
      projects: 'id, modifiedAt, createdAt'
    });
  }
}

export const db = new VoltDatabase();

function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function toRecord(project: Project): ProjectRecord {
  const data = plain(project);
  return {
    id: data.id,
    name: data.name,
    createdAt: data.createdAt,
    modifiedAt: data.modifiedAt,
    nodeCount: data.nodes.filter(n => n.type !== '__note').length,
    edgeCount: data.edges.length,
    boards: 1 + (data.additionalBoards?.length ?? 0),
    data
  };
}

export function toSummary(record: ProjectRecord): ProjectSummary {
  return {
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    modifiedAt: record.modifiedAt,
    nodeCount: record.nodeCount,
    edgeCount: record.edgeCount,
    boards: record.boards
  };
}

export async function listProjectSummaries(): Promise<ProjectSummary[]> {
  const records = await db.projects.orderBy('modifiedAt').reverse().toArray();
  return records.map(toSummary);
}

/** Autosave is frequent; only metadata columns are rewritten through this small projection. */
export async function saveProject(project: Project): Promise<void> {
  await db.projects.put(toRecord(project));
}

export async function loadProjectData(id: string): Promise<Project | null> {
  const record = await db.projects.get(id);
  return record ? plain(record.data) : null;
}

export async function removeProject(id: string): Promise<void> {
  await db.projects.delete(id);
}

export async function getLatestProject(): Promise<Project | null> {
  const record = await db.projects.orderBy('modifiedAt').reverse().first();
  return record ? plain(record.data) : null;
}
