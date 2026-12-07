import type { StudioProjectData, StudioProjectSummary } from "../types/voice";

const PROJECTS_KEY = "bismoytori_projects_v1";
const ACTIVE_PROJECT_KEY = "bismoytori_active_project_id_v1";

function safeReadAll(): StudioProjectData[] {
  try {
    const raw = window.localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is StudioProjectData =>
        Boolean(p && typeof p === "object" && typeof p.id === "string" && typeof p.name === "string")
    );
  } catch {
    return [];
  }
}

function safeWriteAll(projects: StudioProjectData[]): void {
  try {
    // Keep up to 24 projects to stay comfortably within localStorage quota
    const trimmed = projects
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 24);
    window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function listProjects(): StudioProjectSummary[] {
  return safeReadAll()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((p) => {
      const trimmed = typeof p.script === "string" ? p.script.trim() : "";
      const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
      return {
        id: p.id,
        name: p.name,
        updatedAt: p.updatedAt,
        wordCount,
        characterCount: Array.isArray(p.characters) ? p.characters.length : 0,
      };
    });
}

export function loadProject(id: string): StudioProjectData | null {
  const all = safeReadAll();
  return all.find((p) => p.id === id) ?? null;
}

export function saveProject(project: StudioProjectData): StudioProjectData {
  const all = safeReadAll();
  const next: StudioProjectData = {
    ...project,
    updatedAt: Date.now(),
  };
  const idx = all.findIndex((p) => p.id === project.id);
  if (idx >= 0) {
    all[idx] = next;
  } else {
    all.unshift(next);
  }
  safeWriteAll(all);
  setActiveProjectId(next.id);
  return next;
}

export function renameProject(id: string, newName: string): StudioProjectData | null {
  const clean = newName.trim();
  if (!clean) return null;
  const all = safeReadAll();
  const target = all.find((p) => p.id === id);
  if (!target) return null;
  target.name = clean;
  target.updatedAt = Date.now();
  safeWriteAll(all);
  return target;
}

export function deleteProject(id: string): void {
  const all = safeReadAll().filter((p) => p.id !== id);
  safeWriteAll(all);
  if (getActiveProjectId() === id) {
    setActiveProjectId(all[0]?.id ?? null);
  }
}

export function getActiveProjectId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setActiveProjectId(id: string | null): void {
  try {
    if (!id) {
      window.localStorage.removeItem(ACTIVE_PROJECT_KEY);
    } else {
      window.localStorage.setItem(ACTIVE_PROJECT_KEY, id);
    }
  } catch {
    // Ignore storage errors
  }
}
