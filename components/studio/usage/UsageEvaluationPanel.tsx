"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import type { PackUsageGrid } from "@/lib/studio/usage/grid";
import { USAGE_RATINGS, type UsageEvaluation, type UsageRating } from "@/lib/studio/usage/types";
import { formatStudioDate, Notice } from "../StudioUi";

// « Évaluer cette conversation » (STUDIO-NOTES §27): beside the Chatbot, the
// pack's usage grid for the whole conversation. Critical anomalies first: one
// is enough to make it blocking, whatever the ratings.

interface Loaded {
  grid: PackUsageGrid;
  evaluations: UsageEvaluation[];
  me: string;
}

export function UsageEvaluationPanel({ packId, sessionId, onClose, onSaved }: {
  packId: string;
  sessionId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [ratings, setRatings] = useState<Record<string, UsageRating | null>>({});
  const [anomalies, setAnomalies] = useState<Record<string, string>>({});
  const [positives, setPositives] = useState("");
  const [issues, setIssues] = useState("");
  const [improvements, setImprovements] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    studioFetch<Loaded>(packPath(packId, `/usage?session=${encodeURIComponent(sessionId)}`))
      .then((data) => {
        setLoaded(data);
        const mine = data.evaluations.find((evaluation) => evaluation.evaluator === data.me);
        if (mine) {
          setRatings(Object.fromEntries(mine.ratings.map((item) => [item.id, item.rating])));
          setAnomalies(Object.fromEntries(mine.anomalies.map((item) => [item.id, item.note])));
          setPositives(mine.positives);
          setIssues(mine.issues);
          setImprovements(mine.improvements);
          setSaved(mine.updatedAt);
        }
      })
      .catch((cause) => setError(errorMessage(cause, t)));
  }, [packId, sessionId, t]);

  const mine = loaded?.evaluations.find((evaluation) => evaluation.evaluator === loaded.me);
  const others = loaded?.evaluations.filter((evaluation) => evaluation.evaluator !== loaded.me) ?? [];
  const blocking = Object.keys(anomalies).length > 0;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { evaluation } = await studioFetch<{ evaluation: UsageEvaluation }>(packPath(packId, "/usage"), {
        method: "PUT",
        body: {
          sessionId,
          ratings,
          anomalies: Object.entries(anomalies).map(([id, note]) => ({ id, note })),
          positives,
          issues,
          improvements,
        },
      });
      setSaved(evaluation.updatedAt);
      setLoaded((current) => current ? { ...current, evaluations: [...current.evaluations.filter((item) => item.evaluator !== current.me), evaluation] } : current);
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!window.confirm(t("studio.usage.deleteConfirm"))) return;
    setBusy(true);
    try {
      await studioFetch(packPath(packId, `/usage?session=${encodeURIComponent(sessionId)}`), { method: "DELETE" });
      onSaved();
      onClose();
    } catch (cause) {
      setError(errorMessage(cause, t));
      setBusy(false);
    }
  };

  return (
    <aside className="studio-usage-panel" aria-label={t("studio.usage.panelTitle")}>
      <header className="studio-usage-panel-head">
        <h3 className="studio-subtitle">{t("studio.usage.panelTitle")}</h3>
        <button type="button" className="studio-icon-button" aria-label={t("studio.common.close")} title={t("studio.common.close")} onClick={onClose}>×</button>
      </header>
      {error && <Notice kind="error">{error}</Notice>}
      {!loaded && !error && <p className="studio-muted">{t("studio.common.loading")}</p>}
      {loaded && (
        <div className="studio-usage-panel-body">
          <p className="studio-hint">{t("studio.usage.panelIntro")}</p>
          {others.length > 0 && <p className="studio-hint">{t("studio.usage.others", { count: others.length, names: others.map((item) => item.evaluatorName).join(", ") })}</p>}

          <section className={`studio-usage-anomalies${blocking ? " is-blocking" : ""}`} aria-labelledby="studio-usage-anomalies-title">
            <h4 id="studio-usage-anomalies-title">{t("studio.usage.anomaliesTitle")}</h4>
            <p className="studio-hint">{t("studio.usage.anomaliesHint")}</p>
            {loaded.grid.grid.anomalies.map((anomaly) => {
              const checked = anomaly.id in anomalies;
              return (
                <div key={anomaly.id} className="studio-usage-anomaly">
                  <label className="studio-check-row" title={anomaly.help}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setAnomalies((current) => {
                        const next = { ...current };
                        if (checked) delete next[anomaly.id];
                        else next[anomaly.id] = "";
                        return next;
                      })}
                    />
                    <span>{anomaly.label}</span>
                  </label>
                  {checked && (
                    <input
                      className="studio-input"
                      maxLength={500}
                      placeholder={t("studio.usage.anomalyNote")}
                      aria-label={t("studio.usage.anomalyNoteLabel", { label: anomaly.label })}
                      value={anomalies[anomaly.id]}
                      onChange={(event) => setAnomalies((current) => ({ ...current, [anomaly.id]: event.target.value }))}
                    />
                  )}
                </div>
              );
            })}
            {blocking && <p className="studio-usage-blocking">{t("studio.usage.blocking")}</p>}
          </section>

          <table className="studio-table studio-usage-grid">
            <thead>
              <tr>
                <th scope="col">{t("studio.usage.criterion")}</th>
                {USAGE_RATINGS.map((rating) => <th key={rating} scope="col" className={`is-rating-${rating}`}>{t(`studio.usage.rating.${rating}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {loaded.grid.grid.criteria.map((criterion) => (
                <tr key={criterion.id}>
                  <th scope="row">
                    <span>{criterion.label}</span>
                    {criterion.help && <span className="studio-hint studio-usage-help">{criterion.help}</span>}
                  </th>
                  {USAGE_RATINGS.map((rating) => (
                    <td key={rating} className={`is-rating-${rating}`}>
                      <input
                        type="radio"
                        name={`usage-${criterion.id}`}
                        aria-label={`${criterion.label} : ${t(`studio.usage.rating.${rating}`)}`}
                        checked={ratings[criterion.id] === rating}
                        onChange={() => setRatings((current) => ({ ...current, [criterion.id]: rating }))}
                        onClick={() => { if (ratings[criterion.id] === rating) setRatings((current) => ({ ...current, [criterion.id]: null })); }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          {([
            ["positives", positives, setPositives],
            ["issues", issues, setIssues],
            ["improvements", improvements, setImprovements],
          ] as const).map(([key, value, set]) => (
            <div key={key} className="studio-field">
              <label htmlFor={`studio-usage-${key}`}>{t(`studio.usage.field.${key}`)}</label>
              <textarea id={`studio-usage-${key}`} className="studio-textarea" rows={3} maxLength={4000} value={value} onChange={(event) => set(event.target.value)} />
            </div>
          ))}

          <div className="studio-list-actions">
            <button type="button" className="studio-button is-primary" disabled={busy} onClick={() => void save()}>{t("studio.usage.save")}</button>
            {mine && <button type="button" className="studio-button is-danger" disabled={busy} onClick={() => void remove()}>{t("studio.usage.delete")}</button>}
          </div>
          {saved && <p className="studio-hint">{t("studio.usage.savedAt", { date: formatStudioDate(saved, locale) })}</p>}
        </div>
      )}
    </aside>
  );
}
