import type { PluginClientContext } from "@getpaseo/plugin/client";
import { Notepad } from "./client/notepad";

export default function contribute(client: PluginClientContext) {
  const removePanel = client.addWorkspacePanel({
    id: "notepad",
    title: "Notepad",
    icon: "NotebookPen",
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

  return () => {
    removeCommand();
    removePanel();
  };
}
