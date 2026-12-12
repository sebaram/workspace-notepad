import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Notepad } from "./client/notepad";
import { NotepadSettings } from "./client/settings";

export default function contribute(client: PluginClientContext) {
  const removePanel = client.addWorkspacePanel({
    id: "notepad",
    title: "Notepad",
    icon: "NotebookPen",
    // explorer: the only tab launcher phones offer is the Explorer's "+" menu.
    locations: ["workspace", "explorer"],
    Component: Notepad,
  });

  const removeCommand = client.addCommandCenterItem({
    id: "open-notepad",
    title: "Open Workspace Notepad",
    icon: "NotebookPen",
    keywords: ["notes", "scratchpad"],
    context: "workspace",
    onSelect({ openPanel }) {
      openPanel("notepad");
    },
  });

  const removeSettings = client.addSettingsScreen({
    id: "settings",
    title: "Notepad",
    icon: "NotebookPen",
    Component: NotepadSettings,
  });

  return () => {
    removeSettings();
    removeCommand();
    removePanel();
  };
}
