import { getPaseoClient, useHosts } from "@getpaseo/plugin/client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { hostsSettled, newestNote, projectNoteKey, syncTargets, writeSummary, type ProjectNote } from "../shared/project-notes";

type Target = ReturnType<typeof syncTargets>[number];
export type SaveResult = { synced: string[]; skipped: string[]; ownRejected: boolean };

async function listAll(serverId: string) {
  const workspaces = getPaseoClient(serverId).workspaces;
  const entries = [];
  let cursor: string | undefined;
  do {
    const page = await workspaces.list({ page: { limit: 200, cursor } });
    entries.push(...page.entries.map((workspace) => ({ hostId: serverId, workspace })));
    cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor ?? undefined : undefined;
  } while (cursor);
  return entries;
}

export function useProjectNote(remoteKey: string, ownHostId: string) {
  const hosts = useHosts();
  const online = useMemo(() => hosts.filter((host) => host.status === "online"), [hosts]);
  const onlineIds = online.map((host) => host.serverId).join("\n");
  const [targets, setTargets] = useState<Target[]>([]);
  const [listedHosts, setListedHosts] = useState<string[]>([]);
  const [answeredHosts, setAnsweredHosts] = useState<string[]>([]);
  // Phones keep unused hosts idle, so they can't block a first save for long.
  const [graceOver, setGraceOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setGraceOver(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const run = ++generation.current;
    const ids = onlineIds ? onlineIds.split("\n") : [];
    const results = await Promise.allSettled(ids.map(listAll));
    if (run !== generation.current) return;
    const listed = ids.filter((_, index) => results[index].status === "fulfilled");
    const entries = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
    setTargets(syncTargets(entries, remoteKey));
    setListedHosts(listed);
    setAnsweredHosts(ids);
  }, [onlineIds, remoteKey]);

  useEffect(() => {
    void refresh();
    const ids = onlineIds ? onlineIds.split("\n") : [];
    const cleanups = ids.map((serverId) => {
      const workspaces = getPaseoClient(serverId).workspaces;
      // A list subscription keeps the host pushing workspace updates (including metadata edits).
      const subscription = workspaces.list({ subscribe: {} }).then((result) => result.subscription, () => null);
      // Apply matching upserts in place; re-listing on every status change would flood the hosts.
      const stop = workspaces.subscribe((update) => {
        if (update.kind !== "upsert") return;
        const [match] = syncTargets([{ hostId: serverId, workspace: update.workspace }], remoteKey);
        // A workspace whose remote changed to another repo drops out of the write list.
        setTargets((current) => {
          const rest = current.filter((t) => t.hostId !== serverId || t.workspaceId !== update.workspace.id);
          return match ? [...rest, match] : rest.length === current.length ? current : rest;
        });
      });
      return () => {
        stop();
        void subscription.then((owned) => owned?.release());
      };
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [onlineIds, refresh, remoteKey]);

  const labels = useMemo(() => new Map(hosts.map((host) => [host.serverId, host.label])), [hosts]);

  // shortcut: no cross-host atomic write; later updatedAt wins — upgrade if users report lost edits
  const save = useCallback(async (note: ProjectNote): Promise<SaveResult> => {
    const writes = await Promise.allSettled(targets.map((target) =>
      getPaseoClient(target.hostId).workspaces.ref(target.workspaceId).setMetadata({ [projectNoteKey]: note })));
    const fulfilled = writes.map((write) => write.status === "fulfilled");
    const { synced, failed, ownRejected } = writeSummary(targets, fulfilled, ownHostId);
    // Show our own write now rather than waiting for the host's update to echo back.
    const written = new Set(targets.filter((_, index) => fulfilled[index]));
    setTargets((current) => current.map((target) => (written.has(target) ? { ...target, note } : target)));
    const label = (id: string) => labels.get(id) ?? id;
    const offline = hosts.filter((host) => host.status !== "online").map((host) => host.serverId);
    const skipped = [...new Set([...failed, ...offline])].filter((id) => !synced.includes(id));
    return { synced: synced.map(label), skipped: skipped.map(label), ownRejected };
  }, [hosts, labels, ownHostId, targets]);

  const note = newestNote(targets.map((target) => target.note));
  const upToDate = [...new Set(targets
    .filter((target) => note && newestNote([target.note])?.updatedAt === note.updatedAt)
    .map((target) => labels.get(target.hostId) ?? target.hostId))];

  return {
    ready: listedHosts.includes(ownHostId),
    settled: hostsSettled(hosts, answeredHosts, graceOver),
    note,
    upToDate,
    save,
    refresh,
  };
}
