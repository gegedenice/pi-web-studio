"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, studioFetch } from "@/lib/studio/client";
import {
  CONTEXT_DETAILS_MAX,
  CONTEXT_LANGUAGES,
  CONTEXT_LEVELS,
  CONTEXT_PURPOSES,
  contextLine,
  normalizeUserContext,
  type UserContext,
} from "@/lib/studio/user-context";
import { Notice } from "./StudioUi";

// « Mon contexte » (spec S1, STUDIO-NOTES §25.4): above the chat's composer,
// folded to one line; the person describes their situation once, it is kept
// for them on the server and sent with the first message of a conversation
// and with the next message after each change (ChatSection decides when).

export interface SavedContext {
  context: UserContext;
  updatedAt: string | null;
}

export function UserContextPanel({ saved, onSaved }: { saved: SavedContext | null; onSaved: (next: SavedContext) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<UserContext>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (saved) setDraft(saved.context); }, [saved]);

  const line = saved ? contextLine(saved.context) : "";
  const dirty = JSON.stringify(normalizeUserContext(draft)) !== JSON.stringify(saved?.context ?? {});
  const set = (patch: Partial<UserContext>) => setDraft((current) => ({ ...current, ...patch }));
  const toggleLanguage = (language: string) => {
    const languages = draft.langues ?? [];
    set({ langues: languages.includes(language) ? languages.filter((item) => item !== language) : [...languages, language] });
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await studioFetch<SavedContext>("/me/context", { method: "PUT", body: { context: normalizeUserContext(draft) } });
      onSaved(next);
      setOpen(false);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`studio-user-context${open ? " is-open" : ""}`} aria-label={t("studio.context.title")}>
      <button type="button" className="studio-user-context-head" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span aria-hidden="true">{open ? "▾" : "▸"}</span>
        <strong>{t("studio.context.title")}</strong>
        <span className="studio-user-context-line">{line || t("studio.context.empty")}</span>
      </button>
      {open && (
        <div className="studio-user-context-body">
          <p className="studio-hint">{t("studio.context.intro")}</p>
          <div className="studio-field-row">
            <div className="studio-field">
              <label htmlFor="studio-context-level">{t("studio.context.level")}</label>
              <select id="studio-context-level" className="studio-input" value={draft.niveau ?? ""} onChange={(event) => set({ niveau: event.target.value })}>
                <option value="">{t("studio.context.unset")}</option>
                {CONTEXT_LEVELS.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div className="studio-field">
              <label htmlFor="studio-context-purpose">{t("studio.context.purpose")}</label>
              <select id="studio-context-purpose" className="studio-input" value={draft.finalite ?? ""} onChange={(event) => set({ finalite: event.target.value })}>
                <option value="">{t("studio.context.unset")}</option>
                {CONTEXT_PURPOSES.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
          </div>
          <div className="studio-field-row">
            <div className="studio-field">
              <label htmlFor="studio-context-discipline">{t("studio.context.discipline")}</label>
              <input id="studio-context-discipline" className="studio-input" maxLength={300} value={draft.discipline ?? ""} onChange={(event) => set({ discipline: event.target.value })} />
            </div>
            <div className="studio-field">
              <label htmlFor="studio-context-subject">{t("studio.context.subject")}</label>
              <input id="studio-context-subject" className="studio-input" maxLength={300} value={draft.sujet ?? ""} onChange={(event) => set({ sujet: event.target.value })} />
            </div>
          </div>
          <fieldset className="studio-field studio-context-languages">
            <legend>{t("studio.context.languages")}</legend>
            {CONTEXT_LANGUAGES.map((language) => (
              <label key={language} className="studio-check-row">
                <input type="checkbox" checked={(draft.langues ?? []).includes(language)} onChange={() => toggleLanguage(language)} />
                <span>{language}</span>
              </label>
            ))}
          </fieldset>
          <div className="studio-field">
            <label htmlFor="studio-context-details">{t("studio.context.details")}</label>
            <textarea id="studio-context-details" className="studio-textarea" rows={2} maxLength={CONTEXT_DETAILS_MAX} value={draft.precisions ?? ""} onChange={(event) => set({ precisions: event.target.value })} />
            <p className="studio-hint">{t("studio.context.detailsHint", { count: (draft.precisions ?? "").length, max: CONTEXT_DETAILS_MAX })}</p>
          </div>
          {error && <Notice kind="error">{error}</Notice>}
          <div className="studio-list-actions">
            <button type="button" className="studio-button is-primary" disabled={busy || !dirty} onClick={() => void save()}>{t("studio.context.save")}</button>
            <button type="button" className="studio-button" disabled={busy} onClick={() => { setDraft(saved?.context ?? {}); setOpen(false); }}>{t("studio.common.cancel")}</button>
          </div>
        </div>
      )}
    </section>
  );
}
