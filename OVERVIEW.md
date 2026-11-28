# Workspace Notepad

Open a Paseo workspace, press **Ctrl+K** (**⌘K** on macOS), and select **Open Workspace Notepad**. The editor opens in a tab beside your agents and terminals.

Each workspace has a separate plain-text note. Notes autosave as unencrypted text on the Paseo host and sync between connected clients that open the same workspace. Clients with daemon plugin-management access can read the stored notes. The app keeps small unsaved drafts unencrypted on the current device for recovery. Keep the tab open while a larger draft saves, or copy it before leaving. Keep credentials out of the notepad. Removing the plugin installation deletes its host-saved notes.

The first time you open a workspace on a device with a previous note, the plugin saves that note to the host if the workspace has no saved host note. If a different note already exists on the host, use **Copy previous device note** to recover text from the older copy.

Use **Copy all** or select a passage and copy it, then paste it into an agent's composer.

Requires Paseo 0.18.0 or later.
