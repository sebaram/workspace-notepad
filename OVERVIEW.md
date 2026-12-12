# Workspace Notepad

A plain-text notepad tab beside your agents and terminals in any Paseo workspace. Notes autosave and sync across connected devices, and workspaces of the same git repository share one note across every host connected to your Paseo app.

Open a workspace, press **Ctrl+K** (**⌘K** on macOS), and select **Open Workspace Notepad**. Use **Copy all** or copy a selected passage to paste text into an agent's composer.

## How note sharing works

Workspaces of the same git repository share one plain-text note across every online host connected to your Paseo app, so opening the same repository on another machine shows the same note.

Repositories are matched by their normalized git remote URL, so SSH and HTTPS clones match, non-default ports stay distinct, and all worktrees of a repository share the note. Repositories whose remote is a local path, and workspaces without a git remote, keep a separate per-workspace note on their host.

A host whose Paseo version cannot store workspace metadata falls back to per-workspace notes on the first save, carrying over the text you typed.

## Setup and settings

Requires Paseo 0.18.0 or later. Works on desktop, web, iOS, and Android, with no accounts, tokens, or external tools required.

Cross-host sharing is enabled by default. To keep a separate host note per workspace on the current device, turn off **Share notes across hosts** under **Settings → Plugins → Notepad**.

## Storage, privacy, and limits

**Shared repository notes** are stored as unencrypted text in the workspace metadata (`paseo-notepad.note`) of each matching workspace on each online host. Any client or plugin that can list workspaces on that host can read them, and they remain in workspace metadata after the plugin is removed. A save reaches hosts that are online at that moment. A host that was offline keeps its older copy until the next save from an app connected to it, and the newest timestamp is always shown. If two hosts save at the same moment, the later save wins.

**Per-workspace notes** autosave as unencrypted text in host-scoped plugin settings on the Paseo host and sync between connected clients that open the same workspace. Clients with daemon plugin-management access can read them. Removing the plugin installation deletes these host-saved notes.

**Draft recovery and sensitive data:** The app keeps small unsaved drafts unencrypted on the current device for recovery. Keep the tab open while a larger draft saves, or copy it before leaving. Keep API keys, passwords, and private keys out of the notepad.

**Upgrading from earlier releases:** The first time you open a repository workspace, its existing per-workspace note becomes the shared note if no host has one yet. If a shared note already exists, use **Copy previous workspace note** to recover the older text. For per-workspace notes, a note from the original device-only release is saved to the host the same way, and **Copy previous device note** recovers it if a different host note already exists.
