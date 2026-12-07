# Cross-host project notes — design

## Intent
One note per project that follows the repo from host to host. Open repo X on PC-A's host or PC-B's
host and see the same note.

## Goals / non-goals
- Goal: workspaces that share a git remote share one note, on every host the Paseo app is connected to.
- Goal: workspaces without a git remote keep today's per-workspace host note, unchanged.
- Non-goal: syncing hosts that are never online in the same app at the same time.
- Non-goal: external services, shared folders, accounts, secrets.
- Anti-goal: silently losing an edit. Concurrent edits must still surface "Keep my edit / Use host note".

## Approaches (user picked 1)
1. **Client copies the note onto workspace metadata on every connected host.** No new infra; only
   syncs hosts online in the same app. ← picked
2. Each host's plugin server mirrors notes into a user-synced folder (OneDrive/Syncthing). Works offline
   between PCs, but needs per-PC path config and suffers sync-tool conflict copies.
3. Small sync server / private gist. Most live, but infra + auth + secret; overkill for a notepad.

## Design
- **Project key**: `gitRuntime.remoteUrl` from the workspace descriptor, normalized
  (`git@github.com:a/b.git`, `https://user@github.com/a/b` → `github.com/a/b`; lowercase host,
  drop scheme/user/`.git`/trailing slash). No remote → old per-workspace path.
- **Storage**: workspace metadata key `paseo-notepad.note` = `{ text, updatedAt }` (ISO time from the
  saving client). Every workspace with the same key, on every online host, carries a copy (worktrees
  included, so worktrees of one repo share the note).
- **Read**: list workspaces on each online host (`useHosts()` + `getPaseoClient(id).workspaces.list()`),
  keep those matching the key, take the copy with the newest `updatedAt`.
- **Write** (same 250 ms debounce and draft/base model as today): re-read the newest copy; if its text
  ≠ the draft's base → existing conflict UI; else write `{ text, updatedAt: now }` to every matching
  workspace on every online host. Copies that are already newer are left alone.
- **Live updates**: refresh copies on the host's workspace update stream so another PC's edit appears.
- **Migration**: first open of a repo workspace with no metadata copy anywhere seeds from that
  workspace's existing host-settings note (same one-time rule as the old device-note import).
- **Status line**: "Synced to N hosts"; list hosts that are offline or lack metadata support
  (`setMetadata` needs host `entityMetadata`) as "not synced: <host>".
- Pure logic (URL normalization, newest-copy pick, write decision) goes in `shared/` with tests in
  `tests/`, like `noteWrite` today.

## Known limits (accepted)
- Read-then-write across hosts has no atomic revision check; two PCs saving within the same moment can
  race, and the later `updatedAt` wins. Mark with a `shortcut:` comment.
- `updatedAt` uses each client's clock; large clock skew can pick the wrong "newest" copy.
- An offline host keeps a stale copy until a client that sees both hosts opens the note.

## Left to the builder
- Confirm workspace metadata changes arrive on the update stream; if not, poll on panel focus.
- Check for a metadata size limit and show the existing "too large" style warning if hit.
- Update OVERVIEW.md storage/privacy text (notes now also live in workspace metadata on each host).
