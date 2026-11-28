import type { PluginServerContext } from "@getpaseo/plugin/server";
import { hostNotes } from "./shared/workspace-notes";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(hostNotes);
  return () => {};
}
