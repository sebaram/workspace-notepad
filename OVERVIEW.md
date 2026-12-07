# Workspace Notepad

Open a Paseo workspace, press **Ctrl+K** (**⌘K** on macOS), and select **Open Workspace Notepad**. The editor opens in a tab beside your agents and terminals.

Workspaces of the same git repository share one plain-text note across every host connected to your Paseo app, so the same repo on another PC shows the same note. The repository is matched by its git remote URL, so SSH and HTTPS clones match, and all worktrees of a repo share the note. Repos whose remote is a local path, and workspaces without a git remote, keep a separate note per workspace. To stop sharing on this device, turn off **Share notes across hosts** under **Settings → Plugins → Notepad**; each workspace then uses its own host note, as before. A host whose Paseo version can't store workspace metadata also keeps its own per-workspace notes: the notepad switches to them on the first save, carrying over the text you typed.

A shared note is stored as unencrypted text in the workspace metadata of each matching workspace, on each host. Any client or plugin that can list workspaces on that host can read it, and it stays there after the plugin is removed. A save reaches the hosts that are online at that moment. A host that was offline keeps its older copy until the next save from an app connected to it; the newest copy is always shown. If two hosts save at the same moment, the later save wins.

Per-workspace notes autosave as unencrypted text on the Paseo host and sync between connected clients that open the same workspace. Clients with daemon plugin-management access can read them. Removing the plugin installation deletes these host-saved notes.

The app keeps small unsaved drafts unencrypted on the current device for recovery. Keep the tab open while a larger draft saves, or copy it before leaving. Keep credentials out of the notepad.

The first time you open a repo workspace, its existing per-workspace note becomes the shared note if no host has one yet. If a shared note already exists, use **Copy previous workspace note** to recover the older text. For per-workspace notes, a note from the original device-only release is saved to the host the same way, and **Copy previous device note** recovers it if a different host note exists.

Use **Copy all** or select a passage and copy it, then paste it into an agent's composer.

Requires Paseo 0.18.0 or later.
