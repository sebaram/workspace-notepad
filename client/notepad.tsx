import { type PluginWorkspacePanelProps, useSettings, useTabState } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { hostNotes, noteDraftSchema, noteWrite, recoverableDraft, workspaceNotes, type NoteDraft } from "../shared/workspace-notes";

export function Notepad(props: PluginWorkspacePanelProps) {
  return <Editor key={`${props.host.id}:${props.workspaceId}`} {...props} />;
}

function Editor({ workspaceId, tab, theme, layout }: PluginWorkspacePanelProps) {
  const deviceDefinition = useMemo(() => workspaceNotes(workspaceId), [workspaceId]);
  const deviceNote = useSettings(deviceDefinition);
  const settings = useSettings(hostNotes);
  const toast = useToast();
  const [restoredDraft, persistDraft] = useTabState(tab, noteDraftSchema, null);
  const [draft, setDraft] = useState(restoredDraft);
  const draftRef = useRef(restoredDraft);
  const mounted = useRef(false);
  const retryAvailable = useRef(true);
  const [saveFailure, setSaveFailure] = useState<{ revision: string; retryOnNewRevision: boolean } | null>(null);
  const [skipDeviceImport, setSkipDeviceImport] = useState(false);
  const { colors } = theme;
  const { save, saving, reload } = settings;
  const values = settings.status === "ready" ? settings.values : null;
  const revision = settings.status === "ready" ? settings.revision : null;
  const key = deviceDefinition.id;
  const savedText = values?.notes[key] ?? null;
  const legacyText = deviceNote.status === "ready" ? deviceNote.values.text : "";
  const legacyToImport = skipDeviceImport ? "" : legacyText;
  const needsDeviceRead = values !== null && savedText === null && !draft && !skipDeviceImport;
  const legacyLoadFailed = needsDeviceRead &&
    (deviceNote.status === "error" || deviceNote.status === "invalid");
  const canEdit = values !== null && (!needsDeviceRead || deviceNote.status === "ready");
  const text = draft?.text ?? savedText ?? legacyToImport;
  const modified = draft !== null;
  const draftTooLarge = modified && recoverableDraft(draft) === null;
  const { setModified } = tab;
  const saveFailed = saveFailure !== null &&
    (!saveFailure.retryOnNewRevision || saveFailure.revision === revision);
  const conflict = draft !== null && values !== null &&
    savedText !== draft.base && savedText !== draft.text;
  const importing = values !== null && savedText === null && legacyToImport !== "" && !modified;
  const showLegacyCopy = legacyText !== "" && savedText !== null && legacyText !== savedText;

  const storeDraft = useCallback((next: NoteDraft | null) => {
    draftRef.current = next;
    setDraft(next);
    persistDraft(recoverableDraft(next));
  }, [persistDraft]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    setModified(modified);
  }, [modified, setModified]);

  useEffect(() => {
    if (values === null || revision === null || saving) return;

    const change = noteWrite(values, key, draft, legacyToImport);
    if (change.status === "unchanged" && draft !== null) {
      storeDraft(null);
      setSaveFailure(null);
      return;
    }
    if (change.status !== "write" || saveFailed) return;

    const timeout = setTimeout(async () => {
      if (draftRef.current !== draft) return;
      const saved = await save(change.values, revision);
      if (!mounted.current) return;
      if (!saved) {
        setSaveFailure({ revision, retryOnNewRevision: retryAvailable.current });
        if (retryAvailable.current) {
          retryAvailable.current = false;
          await reload();
        }
        return;
      }

      retryAvailable.current = true;
      setSaveFailure(null);
      const writtenText = change.values.notes[key];
      const current = draftRef.current;
      if (current === draft || current?.text === writtenText) {
        storeDraft(null);
      } else if (current) {
        storeDraft({ ...current, base: writtenText });
      }
    }, 250);

    return () => clearTimeout(timeout);
  }, [draft, key, legacyToImport, reload, revision, save, saving, saveFailed, storeDraft, values]);

  function editNote(nextText: string) {
    const current = draftRef.current;
    storeDraft({ text: nextText, base: current ? current.base : savedText });
  }

  async function retrySave() {
    await reload();
    retryAvailable.current = true;
    setSaveFailure(null);
  }

  function keepMyEdit() {
    const current = draftRef.current;
    if (current) storeDraft({ ...current, base: savedText });
    retryAvailable.current = true;
    setSaveFailure(null);
  }

  function useHostNote() {
    storeDraft(null);
    retryAvailable.current = true;
    setSaveFailure(null);
  }

  async function copyNote(note: string) {
    try {
      await copyText(note);
      toast.show("Note copied");
    } catch {
      toast.error("Couldn’t copy the note");
    }
  }

  const loadFailed = settings.status === "error" || settings.status === "invalid";
  let status = "Loading note…";
  if (loadFailed) status = "Couldn’t load note from host";
  else if (conflict) status = "The host note changed while you were editing";
  else if (saveFailed) status = "Couldn’t save note to host";
  else if (modified || importing) status = "Saving to host…";
  else if (legacyLoadFailed) status = "Previous device note could not be loaded";
  else if (canEdit) status = "Saved on host";

  const statusColor = loadFailed || legacyLoadFailed || saveFailed || conflict ? colors.statusDanger : colors.foregroundMuted;

  return (
    <View style={[styles.panel, { backgroundColor: colors.surface0, padding: layout.compact ? 8 : 12 }]}>
      <View style={styles.toolbar}>
        {showLegacyCopy ? (
          <Pressable accessibilityRole="button" onPress={() => copyNote(legacyText)} style={styles.button}>
            <Text style={{ color: colors.accent }}>Copy previous device note</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={text.length === 0}
          onPress={() => copyNote(text)}
          style={[styles.button, { backgroundColor: colors.surface2 }]}
        >
          <Text style={{ color: text.length ? colors.foreground : colors.foregroundMuted }}>Copy all</Text>
        </Pressable>
      </View>
      <TextInput
        accessibilityLabel="Workspace note"
        autoCapitalize="none"
        editable={canEdit}
        multiline
        onChangeText={editNote}
        placeholder={canEdit ? "Write a note…" : undefined}
        placeholderTextColor={colors.foregroundMuted}
        style={[styles.input, { backgroundColor: colors.surface1, borderColor: colors.border, color: colors.foreground }]}
        value={text}
      />
      <View style={[styles.footer, { borderColor: colors.border }]}>
        <Text style={[styles.footerText, { color: colors.statusWarning }]}>
          Notes are saved unencrypted. Keep API keys, passwords, and private keys out of this notepad.
        </Text>
        {draftTooLarge ? (
          <Text accessibilityLiveRegion="polite" style={[styles.footerText, { color: colors.statusWarning }]}>
            This draft is too large for local recovery. Keep this tab open until it saves, or copy the draft.
          </Text>
        ) : null}
        <View style={styles.toolbar}>
          <Text accessibilityLiveRegion="polite" style={[styles.footerText, { color: statusColor }]}>
            {status}
          </Text>
          {conflict ? (
            <>
              <Pressable accessibilityRole="button" onPress={keepMyEdit} style={styles.button}>
                <Text style={{ color: colors.accent }}>Keep my edit</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={useHostNote} style={styles.button}>
                <Text style={{ color: colors.accent }}>Use host note</Text>
              </Pressable>
            </>
          ) : legacyLoadFailed ? (
            <>
              <Pressable accessibilityRole="button" onPress={deviceNote.reload} style={styles.button}>
                <Text style={{ color: colors.accent }}>Retry device note</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setSkipDeviceImport(true)} style={styles.button}>
                <Text style={{ color: colors.accent }}>Continue without importing</Text>
              </Pressable>
            </>
          ) : saveFailed || loadFailed ? (
            <Pressable accessibilityRole="button" onPress={retrySave} style={styles.button}>
              <Text style={{ color: colors.accent }}>Retry</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, gap: 8 },
  toolbar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  footer: { borderTopWidth: 1, paddingTop: 8, gap: 4 },
  footerText: { fontSize: 12, lineHeight: 17 },
  button: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  input: {
    flex: 1,
    minHeight: 0,
    padding: 12,
    borderWidth: 1,
    borderRadius: 6,
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: "top",
  },
});
