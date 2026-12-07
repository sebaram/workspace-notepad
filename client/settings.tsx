import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import { SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { syncPreference } from "../shared/project-notes";

export function NotepadSettings(_props: PluginSurfaceProps) {
  const settings = useSettings(syncPreference);
  const ready = settings.status === "ready";
  return (
    <SettingsSection title="Notepad">
      <SettingsSwitch
        label="Share notes across hosts"
        hint="On: workspaces of the same git repo share one note on every connected host. Off: each workspace keeps its own note on its host, separate from the shared note. Applies to this device."
        value={ready ? settings.values.shareAcrossHosts : true}
        disabled={!ready || settings.saving}
        error={settings.saveError ?? (settings.status === "error" ? settings.error : null)}
        onValueChange={(shareAcrossHosts) => {
          if (ready) void settings.save({ shareAcrossHosts }, settings.revision);
        }}
      />
    </SettingsSection>
  );
}
