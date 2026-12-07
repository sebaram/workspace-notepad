import { z } from "zod";
import type { NoteDraft } from "./workspace-notes";

export const projectNoteKey = "paseo-notepad.note";
export const projectNoteSchema = z.object({ text: z.string(), updatedAt: z.string() });
export type ProjectNote = z.output<typeof projectNoteSchema>;

// Maps ssh/https/user@/.git spellings of one repo to `host/owner/repo`.
export function normalizeRemote(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  const match = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)(?::\d+)?[:/](.+?)(?:\.git)?\/*$/i.exec(trimmed);
  return match ? `${match[1].toLowerCase()}/${match[2]}` : null;
}

export function newestNote(values: unknown[]): ProjectNote | null {
  let newest: ProjectNote | null = null;
  for (const value of values) {
    const parsed = projectNoteSchema.safeParse(value);
    if (parsed.success && (!newest || parsed.data.updatedAt > newest.updatedAt)) newest = parsed.data;
  }
  return newest;
}

export function projectNoteWrite(newest: ProjectNote | null, draft: NoteDraft, now: string) {
  if (newest?.text === draft.text) return { status: "unchanged" } as const;
  if ((newest?.text ?? null) !== draft.base) return { status: "conflict" } as const;
  return { status: "write", note: { text: draft.text, updatedAt: now } } as const;
}

type WorkspaceEntry = {
  hostId: string;
  workspace: { id: string; gitRuntime?: { remoteUrl?: string | null } | null; metadata?: Record<string, unknown> };
};

export function syncTargets(entries: WorkspaceEntry[], key: string) {
  return entries
    .filter(({ workspace }) => normalizeRemote(workspace.gitRuntime?.remoteUrl) === key)
    .map(({ hostId, workspace }) => ({ hostId, workspaceId: workspace.id, note: workspace.metadata?.[projectNoteKey] }));
}
