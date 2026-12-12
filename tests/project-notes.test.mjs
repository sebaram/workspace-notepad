import assert from "node:assert/strict";
import test from "node:test";
import { hostsSettled, isLegacyDraft, migrationWrite, newestNote, normalizeRemote, projectNoteWrite, syncTargets, writeSummary } from "../shared/project-notes.ts";

test("ssh, https, user@ and .git forms of one repo share a key", () => {
  for (const url of [
    "git@github.com:Sebaram/workspace-notepad.git",
    "https://github.com/Sebaram/workspace-notepad",
    "https://me@GitHub.com/Sebaram/workspace-notepad.git/",
    "ssh://git@github.com/Sebaram/workspace-notepad.git",
  ]) {
    assert.equal(normalizeRemote(url), "github.com/Sebaram/workspace-notepad");
  }
  assert.equal(normalizeRemote("ssh://git@github.com:22/Sebaram/workspace-notepad"), "github.com/Sebaram/workspace-notepad");
  assert.equal(normalizeRemote("https://github.com:443/Sebaram/workspace-notepad"), "github.com/Sebaram/workspace-notepad");
  assert.equal(normalizeRemote(null), null);
});

test("non-default ports stay in the key", () => {
  assert.equal(normalizeRemote("ssh://git@git.example.com:2222/team/app.git"), "git.example.com:2222/team/app");
  assert.equal(normalizeRemote("https://git.example.com:8443/team/app"), "git.example.com:8443/team/app");
  assert.notEqual(normalizeRemote("https://git.example.com:8443/team/app"), normalizeRemote("https://git.example.com/team/app"));
  assert.equal(normalizeRemote("git@git.example.com:2222/app.git"), "git.example.com/2222/app");
  assert.equal(normalizeRemote(""), null);
});

test("newest valid copy wins and malformed copies are ignored", () => {
  const a = { text: "old", updatedAt: "2026-12-01T00:00:00.000Z" };
  const b = { text: "new", updatedAt: "2026-12-02T00:00:00.000Z" };
  assert.deepEqual(newestNote([a, { text: 5 }, undefined, b]), b);
  assert.equal(newestNote([]), null);
});

test("project write: unchanged, conflict, write", () => {
  const n = { text: "host", updatedAt: "t0" };
  assert.deepEqual(projectNoteWrite(n, { text: "host", base: "x" }, "t1"), { status: "unchanged" });
  assert.deepEqual(projectNoteWrite(n, { text: "mine", base: "other" }, "t1"), { status: "conflict" });
  assert.deepEqual(projectNoteWrite(n, { text: "mine", base: "host" }, "t1"), {
    status: "write",
    note: { text: "mine", updatedAt: "t1" },
  });
  assert.deepEqual(projectNoteWrite(null, { text: "first", base: null }, "t1"), {
    status: "write",
    note: { text: "first", updatedAt: "t1" },
  });
});

test("syncTargets keeps only the matching repo across hosts", () => {
  const note = { text: "shared", updatedAt: "t0" };
  const entries = [
    { hostId: "pc-a", workspace: { id: "w1", gitRuntime: { remoteUrl: "git@github.com:a/b.git" }, metadata: { "paseo-notepad.note": note } } },
    { hostId: "pc-b", workspace: { id: "w2", gitRuntime: { remoteUrl: "https://github.com/a/b" } } },
    { hostId: "pc-b", workspace: { id: "w3", gitRuntime: { remoteUrl: "https://github.com/a/other" } } },
    { hostId: "pc-b", workspace: { id: "w4", gitRuntime: null } },
  ];
  assert.deepEqual(syncTargets(entries, "github.com/a/b"), [
    { hostId: "pc-a", workspaceId: "w1", note },
    { hostId: "pc-b", workspaceId: "w2", note: undefined },
  ]);
});

test("local and relative remotes get no shared key, so unrelated repos never share a note", () => {
  for (const url of ["../shared", "C:/repos/x", "C:\\repos\\x", "file:///srv/x.git", "/srv/x.git", "./x"]) {
    assert.equal(normalizeRemote(url), null, url);
  }
});

test("a copy with a bogus updatedAt cannot win forever", () => {
  const real = { text: "real", updatedAt: "2026-12-02T00:00:00.000Z" };
  assert.deepEqual(newestNote([real, { text: "bogus", updatedAt: "zzz" }]), real);
});

test("migrating an old note never outranks a real shared copy that shows up later", () => {
  const change = migrationWrite(null, "old workspace note");
  assert.equal(change.status, "write");
  const real = { text: "B-notes", updatedAt: "2026-12-01T00:00:00.000Z" };
  assert.deepEqual(newestNote([change.note, real]), real);
  assert.deepEqual(migrationWrite(real, "old workspace note"), { status: "unchanged" });
  assert.deepEqual(migrationWrite(null, ""), { status: "unchanged" });
});

test("sharing across hosts is on by default and stored per device", async () => {
  const { syncPreference } = await import("../shared/project-notes.ts");
  assert.equal(syncPreference.scope, "device");
  assert.deepEqual(syncPreference.schema.parse({}), { shareAcrossHosts: true });
});

test("a host that rejects the metadata write is reported so the editor can fall back to its own note", () => {
  const targets = [{ hostId: "own" }, { hostId: "own" }, { hostId: "other" }];
  assert.deepEqual(writeSummary(targets, [false, false, true], "own"), {
    synced: ["other"], failed: ["own"], ownRejected: true,
  });
  assert.deepEqual(writeSummary(targets, [true, false, true], "own"), {
    synced: ["own", "other"], failed: [], ownRejected: false,
  });
  assert.equal(writeSummary([{ hostId: "other" }], [false], "own").ownRejected, false);
});

test("a draft restored from before the upgrade is not mistaken for a conflict", () => {
  const legacy = { text: "old + edit", base: "old" };
  assert.equal(isLegacyDraft(legacy, null, "old"), true);
  assert.equal(isLegacyDraft(legacy, "shared", "old"), false);
  assert.equal(isLegacyDraft({ text: "x", base: null }, null, "old"), false);
  assert.equal(isLegacyDraft(legacy, null, ""), false);
  assert.equal(isLegacyDraft(null, null, "old"), false);
});

test("hosts settle without waiting forever on idle hosts or failed lists", () => {
  const hosts = [{ serverId: "a", status: "online" }, { serverId: "b", status: "idle" }];
  assert.equal(hostsSettled(hosts, ["a"], false), false);
  assert.equal(hostsSettled(hosts, ["a"], true), true);
  assert.equal(hostsSettled(hosts, [], true), false);
  assert.equal(hostsSettled([{ serverId: "a", status: "online" }, { serverId: "c", status: "offline" }], ["a"], false), true);
});
