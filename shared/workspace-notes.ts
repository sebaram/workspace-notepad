import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

const deviceNoteSchema = z.object({ text: z.string().default("") });

export const hostNotes = defineSettings({
  id: "workspace-notes",
  scope: "host",
  version: 1,
  schema: z.object({ notes: z.record(z.string(), z.string()).default({}) }),
});

export function workspaceNotes(workspaceId: string) {
  // Keep the settings ID used by the original device-only release.
  const key = Array.from(workspaceId, (character) =>
    character.codePointAt(0)!.toString(16),
  ).join("-");
  return defineSettings({ id: `notes-${key}`, scope: "device", version: 1, schema: deviceNoteSchema });
}

type HostNotes = z.output<typeof hostNotes.schema>;

export const noteDraftSchema = z.object({ text: z.string(), base: z.string().nullable() }).nullable();
export type NoteDraft = NonNullable<z.output<typeof noteDraftSchema>>;

// Paseo stores all tab state in one device layout record. Bound each draft stored there.
const maxRecoveryJsonLength = 8_192;

export function recoverableDraft(draft: NoteDraft | null): NoteDraft | null {
  if (!draft || draft.text.length + (draft.base?.length ?? 0) > maxRecoveryJsonLength) return null;
  return JSON.stringify(draft).length <= maxRecoveryJsonLength ? draft : null;
}

export function noteWrite(values: HostNotes, key: string, draft: NoteDraft | null, legacy: string) {
  const saved = values.notes[key] ?? null;

  if (draft) {
    if (saved === draft.text) return { status: "unchanged" } as const;
    if (saved !== draft.base) return { status: "conflict" } as const;
  } else if (saved !== null || legacy === "") {
    return { status: "unchanged" } as const;
  }

  return {
    status: "write",
    values: { notes: { ...values.notes, [key]: draft?.text ?? legacy } },
  } as const;
}
