import { getPaseoClient, type PluginWorkspacePanelProps, useSettings, useTabState } from "@getpaseo/plugin/client";
import { copyText, useToast } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { isLegacyDraft, migrationWrite, normalizeRemote, projectNoteWrite, syncPreference } from "../shared/project-notes";
import { hostNotes, noteDraftSchema, noteWrite, recoverableDraft, workspaceNotes, type NoteDraft } from "../shared/workspace-notes";
import { type SaveResult, useProjectNote } from "./use-project-note";

export function Notepad(props: PluginWorkspacePanelProps) {
  const remoteKey = useRemoteKey(props.host.id, props.workspaceId);
  const preference = useSettings(syncPreference);
  // Set when this host can't store shared notes (no workspace metadata); carries the unsaved draft over.
  const [unsupported, setUnsupported] = useState<{ draft: NoteDraft | null } | null>(null);
  const key = `${props.host.id}:${props.workspaceId}`;
  if (remoteKey === undefined || preference.status === "loading") return null;
  // An unreadable preference falls back to the default (sharing on).
  const share = preference.status !== "ready" || preference.values.shareAcrossHosts;
  if (unsupported) return <Editor key={`${key}:fallback`} initialDraft={unsupported.draft} {...props} />;
  if (remoteKey === null || !share) return <Editor key={key} {...props} />;
  return (
    <ProjectEditor
      key={`${key}:${remoteKey}`}
      remoteKey={remoteKey}
      onUnsupported={(draft) => setUnsupported({ draft })}
      {...props}
    />
  );
}

// undefined while resolving; null when the workspace has no git remote.
function useRemoteKey(hostId: string, workspaceId: string) {
  const [remoteKey, setRemoteKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const workspace = getPaseoClient(hostId).workspaces.ref(workspaceId);
    const current = workspace.current();
    const resolved = current ? Promise.resolve(current) : workspace.refresh().catch(() => null);
    void resolved.then((descriptor) => {
      if (active) setRemoteKey(normalizeRemote(descriptor?.gitRuntime?.remoteUrl));
    });
    return () => { active = false; };
  }, [hostId, workspaceId]);
  return remoteKey;
}

function useDraft(tab: PluginWorkspacePanelProps["tab"], initialDraft?: NoteDraft | null) {
  const [restoredDraft, persistDraft] = useTabState(tab, noteDraftSchema, null);
  const start = initialDraft !== undefined ? initialDraft : restoredDraft;
  const [draft, setDraft] = useState(start);
  const draftRef = useRef(start);
  const storeDraft = useCallback((next: NoteDraft | null) => {
    draftRef.current = next;
    setDraft(next);
    persistDraft(recoverableDraft(next));
  }, [persistDraft]);
  return { draft, draftRef, storeDraft };
}

function useMounted() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return mounted;
}

function ProjectEditor({ remoteKey, onUnsupported, workspaceId, host, tab, theme, layout }: PluginWorkspacePanelProps & {
  remoteKey: string;
  onUnsupported: (draft: NoteDraft | null) => void;
}) {
  const project = useProjectNote(remoteKey, host.id);
  const settings = useSettings(hostNotes);
  const copyNote = useCopyNote();
  const { draft, draftRef, storeDraft } = useDraft(tab);
  const mounted = useMounted();
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastSave, setLastSave] = useState<SaveResult | null>(null);
  const { note, ready, settled, refresh } = project;
  // Keep the debounce keyed on values, not on objects rebuilt by every workspace update.
  const saveRef = useRef(project.save);
  saveRef.current = project.save;
  const onUnsupportedRef = useRef(onUnsupported);
  onUnsupportedRef.current = onUnsupported;
  const noteText = note?.text;
  const noteStamp = note?.updatedAt;
  const savedText = noteText ?? null;
  const settingsLoaded = settings.status !== "loading";
  const oldNote = settings.status === "ready" ? settings.values.notes[workspaceNotes(workspaceId).id] ?? "" : "";
  // Move this workspace's old host note in only once every host has reported, so a shared copy is seen first.
  const migrating = !draft && ready && settled && savedText === null && oldNote !== "";
  const text = draft?.text ?? savedText ?? (migrating ? oldNote : "");
  const modified = draft !== null;
  const conflict = draft !== null && ready && savedText !== draft.base && savedText !== draft.text;
  const showOldCopy = oldNote !== "" && savedText !== null && oldNote !== savedText;
  const { setModified } = tab;

  useEffect(() => {
    setModified(modified);
  }, [modified, setModified]);

  // A tab draft from the per-workspace release was based on the old note, not a shared one.
  useEffect(() => {
    if (ready && draft && isLegacyDraft(draft, savedText, oldNote)) storeDraft({ ...draft, base: null });
  }, [draft, oldNote, ready, savedText, storeDraft]);

  useEffect(() => {
    if (!ready || saving || saveFailed) return;
    // A draft that assumes no shared note exists waits until every host has reported, like migration.
    if (draft?.base === null && !settled) return;
    const current = noteText === undefined || noteStamp === undefined ? null : { text: noteText, updatedAt: noteStamp };
    const change = draft
      ? projectNoteWrite(current, draft, new Date().toISOString())
      : migrationWrite(current, settled ? oldNote : "");
    if (change.status === "unchanged" && draft !== null) {
      storeDraft(null);
      return;
    }
    if (change.status !== "write") return;

    const timeout = setTimeout(async () => {
      if (draftRef.current !== draft) return;
      setSaving(true);
      const result = await saveRef.current(change.note);
      if (!mounted.current) return;
      setSaving(false);
      if (result.ownRejected) {
        onUnsupportedRef.current(draftRef.current);
        return;
      }
      if (result.synced.length === 0) {
        setSaveFailed(true);
        return;
      }
      setLastSave(result);
      const latest = draftRef.current;
      if (latest === draft || latest?.text === change.note.text) storeDraft(null);
      else if (latest) storeDraft({ ...latest, base: change.note.text });
    }, 250);

    return () => clearTimeout(timeout);
  }, [draft, draftRef, mounted, noteStamp, noteText, oldNote, ready, saveFailed, saving, settled, storeDraft]);

  let status = "Loading note…";
  if (conflict) status = "The shared note changed while you were editing";
  else if (saveFailed) status = "Couldn’t save note to any host";
  else if (modified || migrating) status = "Saving to hosts…";
  else if (ready) status = project.upToDate.length ? `Synced to ${project.upToDate.length} ${project.upToDate.length === 1 ? "host" : "hosts"}` : "Shared across hosts for this repo";
  const skipped = !conflict && !saveFailed && lastSave?.skipped.length ? `Not synced: ${lastSave.skipped.join(", ")}` : null;

  return (
    <NoteView
      canEdit={ready && settingsLoaded}
      danger={conflict || saveFailed}
      draftTooLarge={modified && recoverableDraft(draft) === null}
      layout={layout}
      onChange={(next) => storeDraft({ text: next, base: draftRef.current ? draftRef.current.base : savedText })}
      status={status}
      text={text}
      theme={theme}
      warning={skipped}
      toolbar={showOldCopy ? (
        <LinkButton color={theme.colors.accent} label="Copy previous workspace note" onPress={() => copyNote(oldNote)} />
      ) : null}
      actions={conflict ? (
        <>
          <LinkButton color={theme.colors.accent} label="Keep my edit" onPress={() => draft && storeDraft({ ...draft, base: savedText })} />
          <LinkButton color={theme.colors.accent} label="Use shared note" onPress={() => storeDraft(null)} />
        </>
      ) : saveFailed ? (
        <LinkButton color={theme.colors.accent} label="Retry" onPress={async () => { await refresh(); setSaveFailed(false); }} />
      ) : null}
    />
  );
}

function useCopyNote() {
  const toast = useToast();
  return useCallback(async (note: string) => {
    try {
      await copyText(note);
      toast.show("Note copied");
    } catch {
      toast.error("Couldn’t copy the note");
    }
  }, [toast]);
}

function Editor({ initialDraft, workspaceId, tab, theme, layout }: PluginWorkspacePanelProps & { initialDraft?: NoteDraft | null }) {
  const deviceDefinition = useMemo(() => workspaceNotes(workspaceId), [workspaceId]);
  const deviceNote = useSettings(deviceDefinition);
  const settings = useSettings(hostNotes);
  const copyNote = useCopyNote();
  const { draft, draftRef, storeDraft } = useDraft(tab, initialDraft);
  const mounted = useMounted();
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
  }, [draft, draftRef, key, legacyToImport, mounted, reload, revision, save, saving, saveFailed, storeDraft, values]);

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

  const loadFailed = settings.status === "error" || settings.status === "invalid";
  let status = "Loading note…";
  if (loadFailed) status = "Couldn’t load note from host";
  else if (conflict) status = "The host note changed while you were editing";
  else if (saveFailed) status = "Couldn’t save note to host";
  else if (modified || importing) status = "Saving to host…";
  else if (legacyLoadFailed) status = "Previous device note could not be loaded";
  else if (canEdit) status = "Saved on host";

  return (
    <NoteView
      canEdit={canEdit}
      danger={loadFailed || legacyLoadFailed || saveFailed || conflict}
      draftTooLarge={draftTooLarge}
      layout={layout}
      onChange={editNote}
      status={status}
      text={text}
      theme={theme}
      toolbar={showLegacyCopy ? (
        <LinkButton color={colors.accent} label="Copy previous device note" onPress={() => copyNote(legacyText)} />
      ) : null}
      actions={conflict ? (
        <>
          <LinkButton color={colors.accent} label="Keep my edit" onPress={keepMyEdit} />
          <LinkButton color={colors.accent} label="Use host note" onPress={useHostNote} />
        </>
      ) : legacyLoadFailed ? (
        <>
          <LinkButton color={colors.accent} label="Retry device note" onPress={deviceNote.reload} />
          <LinkButton color={colors.accent} label="Continue without importing" onPress={() => setSkipDeviceImport(true)} />
        </>
      ) : saveFailed || loadFailed ? (
        <LinkButton color={colors.accent} label="Retry" onPress={retrySave} />
      ) : null}
    />
  );
}

function LinkButton({ color, label, onPress }: { color: string; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}>
      <Text style={{ color }}>{label}</Text>
    </Pressable>
  );
}

function NoteView({ text, canEdit, onChange, status, danger, draftTooLarge, warning, toolbar, actions, theme, layout }: {
  text: string;
  canEdit: boolean;
  onChange: (text: string) => void;
  status: string;
  danger: boolean;
  draftTooLarge: boolean;
  warning?: string | null;
  toolbar?: ReactNode;
  actions?: ReactNode;
  theme: PluginWorkspacePanelProps["theme"];
  layout: PluginWorkspacePanelProps["layout"];
}) {
  const { colors } = theme;
  const copyNote = useCopyNote();

  return (
    <View style={[styles.panel, { backgroundColor: colors.surface0, padding: layout.compact ? 8 : 12 }]}>
      <View style={styles.toolbar}>
        {toolbar}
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
        onChangeText={onChange}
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
          <Text accessibilityLiveRegion="polite" style={[styles.footerText, { color: danger ? colors.statusDanger : colors.foregroundMuted }]}>
            {status}
          </Text>
          {warning ? (
            <Text style={[styles.footerText, { color: colors.statusWarning }]}>{warning}</Text>
          ) : null}
          {actions}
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
