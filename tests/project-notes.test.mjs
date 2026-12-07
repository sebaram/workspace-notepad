import assert from "node:assert/strict";
import test from "node:test";
import { newestNote, normalizeRemote, projectNoteWrite, syncTargets } from "../shared/project-notes.ts";

test("ssh, https, user@ and .git forms of one repo share a key", () => {
  for (const url of [
    "git@github.com:Sebaram/workspace-notepad.git",
    "https://github.com/Sebaram/workspace-notepad",
    "https://me@GitHub.com/Sebaram/workspace-notepad.git/",
    "ssh://git@github.com/Sebaram/workspace-notepad.git",
  ]) {
    assert.equal(normalizeRemote(url), "github.com/Sebaram/workspace-notepad");
  }
  assert.equal(normalizeRemote(null), null);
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
