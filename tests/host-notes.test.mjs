import assert from "node:assert/strict";
import test from "node:test";
import { hostNotes, noteDraftSchema, noteWrite, recoverableDraft, workspaceNotes } from "../shared/workspace-notes.ts";

const workspace = workspaceNotes("workspace-a").id;
const otherWorkspace = workspaceNotes("workspace-b").id;

test("uploads a device note into an empty workspace and preserves other workspaces", () => {
  assert.equal(hostNotes.scope, "host");
  assert.equal(workspaceNotes("workspace-a").scope, "device");
  const values = hostNotes.schema.parse({ notes: { [otherWorkspace]: "Other note" } });
  assert.deepEqual(noteWrite(values, workspace, null, "  Legacy\n다음 줄\n"), {
    status: "write",
    values: { notes: { [otherWorkspace]: "Other note", [workspace]: "  Legacy\n다음 줄\n" } },
  });
});

test("a device note never overwrites an existing host note, even an intentionally blank one", () => {
  for (const existing of ["Newer host note", ""]) {
    const values = { notes: { [workspace]: existing } };
    assert.deepEqual(noteWrite(values, workspace, null, "Legacy"), { status: "unchanged" });
  }
});

test("a concurrent edit to the same workspace is detected before a write", () => {
  const values = { notes: { [workspace]: "Their edit" } };
  assert.deepEqual(noteWrite(values, workspace, { text: "My edit", base: "Original" }, ""), {
    status: "conflict",
  });
});

test("an edit is applied to the latest document if its own workspace is unchanged", () => {
  const values = { notes: { [workspace]: "Original", [otherWorkspace]: "Their edit" } };
  assert.deepEqual(noteWrite(values, workspace, { text: "", base: "Original" }, "Legacy"), {
    status: "write",
    values: { notes: { [workspace]: "", [otherWorkspace]: "Their edit" } },
  });
});

test("an edit already present on the host needs no write", () => {
  const values = { notes: { [workspace]: "Same edit" } };
  assert.deepEqual(noteWrite(values, workspace, { text: "Same edit", base: "Original" }, ""), {
    status: "unchanged",
  });
});

test("a restored draft with no original host note protects a newer host note", () => {
  const draft = noteDraftSchema.parse(JSON.parse(JSON.stringify({ text: "My draft", base: null })));
  const values = { notes: { [workspace]: "Saved on another device" } };
  assert.deepEqual(noteWrite(values, workspace, draft, ""), { status: "conflict" });
});

test("large or heavily escaped drafts stay out of the shared device layout record", () => {
  const small = { text: "Unsent draft", base: "Saved version" };
  assert.equal(recoverableDraft(small), small);
  assert.equal(recoverableDraft({ text: "x".repeat(8_192), base: "Saved version" }), null);
  assert.equal(recoverableDraft({ text: "\u0000".repeat(2_000), base: null }), null);
  assert.equal(recoverableDraft(null), null);
});
