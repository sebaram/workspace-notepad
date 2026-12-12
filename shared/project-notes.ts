import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import type { NoteDraft } from "./workspace-notes";

export const projectNoteKey = "paseo-notepad.note";
export const projectNoteSchema = z.object({ text: z.string(), updatedAt: z.iso.datetime() });
export type ProjectNote = z.output<typeof projectNoteSchema>;

// Maps ssh/https/user@/.git spellings of one repo to `host/owner/repo`.
export function normalizeRemote(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  // Local paths name different repos on different PCs, so they get no shared key.
  if (!trimmed || /^(?:file:|[./\\]|[a-z]:[\\/])/i.test(trimmed)) return null;
  const match = /^(?:([a-z+]+):\/\/)?(?:[^@/]+@)?([^/:]+)(?::(\d+))?[:/](.+?)(?:\.git)?\/*$/i.exec(trimmed);
  if (!match) return null;
  const [, scheme, host, port, path] = match;
  // scp-style `host:123/repo` has no port; the digits are the first path segment.
  if (!scheme && port) return `${host.toLowerCase()}/${port}/${path}`;
  // A non-default port can serve a different repo at the same host/path, so it stays in the key.
  const keepPort = port && port !== defaultPorts[scheme.toLowerCase()];
  return `${host.toLowerCase()}${keepPort ? `:${port}` : ""}/${path}`;
}

const defaultPorts: Record<string, string> = { ssh: "22", "git+ssh": "22", "ssh+git": "22", https: "443", http: "80", git: "9418" };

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

// Stamped at the epoch so any real shared copy, even on a host not yet listed, outranks it.
export const migrationStamp = "1970-01-01T00:00:00.000Z";

export function migrationWrite(newest: ProjectNote | null, oldNote: string) {
  if (newest || oldNote === "") return { status: "unchanged" } as const;
  return { status: "write", note: { text: oldNote, updatedAt: migrationStamp } } as const;
}

// Off: this device shows and saves each workspace's own host note, as before cross-host sharing.
export const syncPreference = defineSettings({
  id: "sync",
  scope: "device",
  version: 1,
  schema: z.object({ shareAcrossHosts: z.boolean().default(true) }),
});

// Splits per-target write outcomes into host lists; ownRejected means this host can't store shared notes.
export function writeSummary(targets: { hostId: string }[], fulfilled: boolean[], ownHostId: string) {
  const ok = new Set<string>();
  const bad = new Set<string>();
  targets.forEach((target, index) => (fulfilled[index] ? ok : bad).add(target.hostId));
  const failed = [...bad].filter((id) => !ok.has(id));
  return { synced: [...ok], failed, ownRejected: failed.includes(ownHostId) };
}

// A tab draft saved by the per-workspace release is based on the old host note, not on a shared note.
export function isLegacyDraft(draft: NoteDraft | null, sharedText: string | null, oldNote: string) {
  return draft !== null && sharedText === null && oldNote !== "" && draft.base === oldNote;
}

type HostState = { serverId: string; status: string };

// Every online host has answered (listed or failed), and hosts still idle/connecting stop blocking after the grace period.
export function hostsSettled(hosts: readonly HostState[], answered: readonly string[], graceOver: boolean) {
  const pending = hosts.some((host) => host.status === "idle" || host.status === "connecting");
  return (graceOver || !pending) &&
    hosts.filter((host) => host.status === "online").every((host) => answered.includes(host.serverId));
}
