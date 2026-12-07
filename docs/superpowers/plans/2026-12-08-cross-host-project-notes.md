# Cross-host Project Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Workspaces that share a git remote share one note across every host connected to the Paseo app.

**Architecture:** Pure logic (remote normalization, newest-copy pick, write decision) in `shared/project-notes.ts`, unit-tested with `node --test`. A client hook `client/use-project-note.ts` reads/writes copies in workspace metadata on every online host via `useHosts()` + `getPaseoClient()`. `client/notepad.tsx` picks the project path when the workspace has a remote, else the existing host-settings path, unchanged.

**Tech Stack:** TypeScript, React Native (Paseo plugin client), zod, `@getpaseo/plugin` 0.18, Node 26 `node --test` (strips TS types natively, as the existing tests do).

**Spec:** `docs/superpowers/specs/2026-12-07-cross-host-project-notes-design.md`

## Global Constraints

- Metadata key: `paseo-notepad.note`; value `{ text: string, updatedAt: string /* ISO */ }`.
- Normalized key form: `host/owner/repo`, lowercase host, no scheme, no user, no `.git`, no trailing slash.
- Workspaces with no remote: behavior byte-for-byte unchanged (existing tests keep passing).
- Debounce stays 250 ms; draft/base conflict model and "Keep my edit / Use host note" UI reused.
- No new dependencies. Requires Paseo >= 0.18.0 (unchanged).
- Race between hosts is accepted; mark it in code with `// shortcut: no cross-host atomic write; later updatedAt wins — upgrade if users report lost edits`.

## Review Focus

- Same repo cloned by SSH on one PC and HTTPS on the other → must map to the same key (Task 1 test).
- A host offline or without `entityMetadata` (setMetadata rejects) → save still succeeds on the others, status names the skipped host (Task 2 test on `syncTargets` + Task 3 status).
- A metadata value that is malformed (another plugin version, hand-edited) → ignored, not crash (Task 1 test).
- Workspace listing is paginated → copies on page 2+ must not be missed (Task 2: loop `pageInfo` until done).
- Panel opened while hosts are still connecting → no seeding/overwrite until at least the panel's own host has been listed (Task 3: `ready` gate).

---

### Task 1: Pure project-note logic

**Files:**
- Create: `shared/project-notes.ts`
- Test: `tests/project-notes.test.mjs`
- Modify: `package.json` (`"test": "node --test tests/"`)

**Interfaces:**
- Produces:
  - `export const projectNoteKey = "paseo-notepad.note"`
  - `export const projectNoteSchema = z.object({ text: z.string(), updatedAt: z.string() })`; `export type ProjectNote = z.output<typeof projectNoteSchema>`
  - `export function normalizeRemote(url: string | null | undefined): string | null`
  - `export function newestNote(values: unknown[]): ProjectNote | null` — parses each with `projectNoteSchema.safeParse`, drops invalid, returns max by `updatedAt` (ISO string compare).
  - `export function projectNoteWrite(newest: ProjectNote | null, draft: NoteDraft, now: string): { status: "unchanged" } | { status: "conflict" } | { status: "write", note: ProjectNote }` — same rules as `noteWrite`: `newest?.text === draft.text` → unchanged; `(newest?.text ?? null) !== draft.base` → conflict; else write `{ text: draft.text, updatedAt: now }`.

- [ ] **Step 1: Write failing tests** in `tests/project-notes.test.mjs`:

```js
test("ssh, https, user@ and .git forms of one repo share a key", () => {
  for (const url of ["git@github.com:Sebaram/workspace-notepad.git",
    "https://github.com/Sebaram/workspace-notepad", "https://me@GitHub.com/Sebaram/workspace-notepad.git/",
    "ssh://git@github.com/Sebaram/workspace-notepad.git"])
    assert.equal(normalizeRemote(url), "github.com/Sebaram/workspace-notepad");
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
  assert.deepEqual(projectNoteWrite(n, { text: "mine", base: "host" }, "t1"), { status: "write", note: { text: "mine", updatedAt: "t1" } });
  assert.deepEqual(projectNoteWrite(null, { text: "first", base: null }, "t1"), { status: "write", note: { text: "first", updatedAt: "t1" } });
});
```
(Path case is kept; only the host is lowercased.)

- [ ] **Step 2:** Run `npm test` — Expected: new tests FAIL (module not found), old tests pass.
- [ ] **Step 3:** Implement `shared/project-notes.ts`; import `NoteDraft` type from `./workspace-notes`. Update `package.json` test script.
- [ ] **Step 4:** Run `npm test` and `npm run typecheck` — Expected: all PASS, no type errors.
- [ ] **Step 5:** Commit `feat: project note key and merge logic`.

### Task 2: Cross-host read/write hook

**Files:**
- Create: `client/use-project-note.ts`
- Modify: `shared/project-notes.ts` (add `syncTargets`), `tests/project-notes.test.mjs`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `export function syncTargets(entries: { hostId: string; workspace: { id: string; gitRuntime?: { remoteUrl?: string | null } | null; metadata?: Record<string, unknown> } }[], key: string): { hostId: string; workspaceId: string; note: unknown }[]` (in `shared/`) — keeps entries whose normalized remote equals `key`.
  - `export function useProjectNote(remoteKey: string, ownHostId: string): { ready: boolean; note: ProjectNote | null; save(note: ProjectNote): Promise<{ synced: string[]; skipped: string[] }>; refresh(): Promise<void> }` (in `client/`; `synced`/`skipped` are host labels).

- [ ] **Step 1:** Add failing test `syncTargets keeps only the matching repo across hosts` (two hosts, one matching SSH + one matching HTTPS + one other repo + one no-remote → 2 targets with the right hostId/workspaceId/note).
- [ ] **Step 2:** `npm test` → FAIL; implement `syncTargets`; `npm test` → PASS.
- [ ] **Step 3: Implement `useProjectNote`.** For each `useHosts()` entry with `status === "online"`: `getPaseoClient(serverId).workspaces.list()`, following `pageInfo` until no next page; collect via `syncTargets`. `note = newestNote(targets.map(t => t.note))`. `ready` = own host listed at least once. Re-list on `workspaces.subscribe(...)` updates from each online host (unsubscribe on cleanup) and when the online host set changes. `save` calls `workspaces.ref(id).setMetadata({ [projectNoteKey]: note })` for every target in parallel with `Promise.allSettled`; rejected or offline hosts go in `skipped`. Put the `shortcut:` comment from Global Constraints on `save`.
- [ ] **Step 4:** `npm run typecheck` → no errors.
- [ ] **Step 5:** Commit `feat: read and write project notes on every online host`.

### Task 3: Wire into the editor, migrate, status, docs

**Files:**
- Modify: `client/notepad.tsx`, `OVERVIEW.md`, `README.md` (one line)

**Interfaces:**
- Consumes: `useProjectNote`, `projectNoteWrite`, `normalizeRemote`. Own workspace remote: `getPaseoClient(host.id).workspaces.ref(workspaceId).current()?.gitRuntime?.remoteUrl` (refresh once if `current()` is null).

- [ ] **Step 1:** In `Notepad`, resolve `remoteKey`. Null → render existing `Editor` unchanged. Non-null → `ProjectEditor`.
- [ ] **Step 2:** `ProjectEditor` reuses the draft/tab-state/debounce/conflict/copy UI of `Editor` (extract the shared JSX into a `NoteView` component in the same file rather than duplicating it). Saved text = `note?.text ?? null`; write decision = `projectNoteWrite(note, draft, new Date().toISOString())`. Do nothing until `ready`.
- [ ] **Step 3: Migration.** When `ready && note === null && !draft` and the host-settings note for this workspace (`hostNotes` values at `workspaceNotes(workspaceId).id`) is non-empty, save it once as the project note.
- [ ] **Step 4: Status.** After save: `Synced to N hosts`; if `skipped.length`, append `· not synced: <labels>` in `statusWarning`. Keep existing load/conflict/failure strings. If every target rejects (e.g. a host metadata size limit), show the existing "Couldn't save note to host" + Retry, keeping the draft.
- [ ] **Step 5:** Update `OVERVIEW.md`: repo workspaces share one note across connected hosts; stored unencrypted in workspace metadata on each host; offline hosts catch up when opened from an app that sees both.
- [ ] **Step 6:** `npm test && npm run typecheck` → PASS. Manual check (needs two hosts in one Paseo app): edit on host A, see it on host B's workspace of the same repo; take host B offline, edit, bring back, open → newest shown; edit both within the same 250 ms with a stale base → conflict UI appears.
- [ ] **Step 7:** Commit `feat: share notes across hosts by git remote`.
