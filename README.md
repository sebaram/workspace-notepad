# Workspace Notepad

A plain-text notepad tab for Paseo workspaces that autosaves and syncs one note per git repository across connected hosts and worktrees. Workspaces without a remote (or with local-path remotes) keep their own per-workspace host note, and cross-host sharing can be turned off per device in **Settings → Plugins → Notepad**.

Requires Paseo 0.18.0 or later. Install **Workspace Notepad** from **Settings → Plugins**, or run:

```sh
paseo plugin add sebaram/workspace-notepad
```

To install directly from Git instead of the pinned registry release, use `paseo plugin add git:sebaram/workspace-notepad`.

In any workspace, open the Command Center (**Ctrl+K** / **⌘K**) and select **Open Workspace Notepad**. See the [plugin overview](OVERVIEW.md) for storage, sync behavior, migration, and privacy details.

![Workspace Notepad showing a sample release checklist, Copy all, and the host save status](assets/screenshot.png)
