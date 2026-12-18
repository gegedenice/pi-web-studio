"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MarkdownBody } from "@/components/MarkdownBody";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import type { PackUsageGrid } from "@/lib/studio/usage/grid";
import { isBlocking, type UsageEvaluation, type UsageGrid, type UsageGridItem } from "@/lib/studio/usage/types";
import { Dialog, formatStudioDate, Notice } from "../StudioUi";

// « Tests d'usage » (STUDIO-NOTES §27): what testers said of the Chatbot's
// conversations. Critical anomalies first; per criterion, the spread of
// ratings; free comments grouped; no single score, so that a good average
// never hides a serious failure.

interface Loaded {
  evaluations: UsageEvaluation[];
  grid: PackUsageGrid;
  me: string;
}

const COMMENT_FIELDS = ["issues", "improvements", "positives"] as const;

/** A conversation as people name it: its first question, else its technical name. */
function titleOf(evaluation: UsageEvaluation): string {
  const first = evaluation.exchange[0]?.user.trim().split("\n")[0] ?? "";
  return first ? (first.length > 90 ? `${first.slice(0, 90)}…` : first) : evaluation.conversation;
}

export function UsageTab({ packId, onOpenConversation }: { packId: string; onOpenConversation: (sessionId: string) => void }) {
  const { t, locale } = useI18n();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [tester, setTester] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [editingGrid, setEditingGrid] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoaded(await studioFetch<Loaded>(packPath(packId, "/usage")));
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, t]);
  useEffect(() => { void load(); }, [load]);

  const all = useMemo(() => loaded?.evaluations ?? [], [loaded]);
  const models = useMemo(() => [...new Set(all.flatMap((item) => item.models))].sort(), [all]);
  const testers = useMemo(() => [...new Map(all.map((item) => [item.evaluator, item.evaluatorName])).entries()], [all]);
  const shown = all
    .filter((item) => (!model || item.models.includes(model)) && (!tester || item.evaluator === tester))
    .sort((a, b) => Number(isBlocking(b)) - Number(isBlocking(a)) || b.updatedAt.localeCompare(a.updatedAt));
  const blocking = shown.filter(isBlocking);
  const conversations = new Set(shown.map((item) => item.sessionId)).size;

  if (error && !loaded) return <Notice kind="error">{error}</Notice>;
  if (!loaded) return <p className="studio-muted">{t("studio.common.loading")}</p>;

  const criteria = loaded.grid.grid.criteria;
  const spread = (criterion: UsageGridItem) => {
    const counts = { ko: 0, partiel: 0, ok: 0, na: 0, none: 0 };
    for (const evaluation of shown) {
      const rating = evaluation.ratings.find((item) => item.id === criterion.id)?.rating;
      counts[rating ?? "none"]++;
    }
    return counts;
  };

  return (
    <div className="studio-section">
      <header className="studio-section-header is-row">
        <div>
          <p className="studio-muted">{t("studio.usage.tabIntro")}</p>
          <p className="studio-usage-totals">
            <strong>{t("studio.usage.totals", { evaluations: shown.length, conversations })}</strong>
            {" · "}
            <span className={blocking.length ? "studio-usage-blocking-count" : ""}>{t("studio.usage.blockingCount", { count: blocking.length })}</span>
          </p>
        </div>
        <div className="studio-list-actions">
          <button type="button" className="studio-button" onClick={() => setEditingGrid(true)}>{t("studio.usage.editGrid")}</button>
        </div>
      </header>
      {!loaded.grid.saved && <p className="studio-hint">{t("studio.usage.defaultGrid")}</p>}
      {all.length === 0 ? (
        <div className="studio-empty"><p>{t("studio.usage.none")}</p></div>
      ) : (
        <>
          <div className="studio-compare-toolbar">
            <div className="studio-field">
              <label htmlFor="studio-usage-model">{t("studio.usage.filterModel")}</label>
              <select id="studio-usage-model" className="studio-input" value={model} onChange={(event) => setModel(event.target.value)}>
                <option value="">{t("studio.usage.allModels")}</option>
                {models.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div className="studio-field">
              <label htmlFor="studio-usage-tester">{t("studio.usage.filterTester")}</label>
              <select id="studio-usage-tester" className="studio-input" value={tester} onChange={(event) => setTester(event.target.value)}>
                <option value="">{t("studio.usage.allTesters")}</option>
                {testers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
          </div>

          <section className="studio-card studio-usage-anomalies-report">
            <h3 className="studio-subtitle">{t("studio.usage.anomaliesReport")}</h3>
            {blocking.length === 0 ? <p className="studio-muted">{t("studio.usage.noAnomaly")}</p> : (
              <ul className="studio-plain-list">
                {blocking.flatMap((evaluation) => evaluation.anomalies.map((anomaly) => (
                  <li key={`${evaluation.sessionId}/${evaluation.evaluator}/${anomaly.id}`} className="studio-usage-anomaly-row">
                    <span className="studio-badge is-verdict-ko">{anomaly.label}</span>
                    {anomaly.note && <span>« {anomaly.note} »</span>}
                    <span className="studio-hint">{titleOf(evaluation)}</span>
                    <span className="studio-hint">
                      {evaluation.evaluatorName} · {formatStudioDate(evaluation.updatedAt, locale)} ·{" "}
                      <button type="button" className="studio-link-button" onClick={() => setOpen(`${evaluation.sessionId}/${evaluation.evaluator}`)}>{t("studio.usage.see")}</button>
                    </span>
                  </li>
                )))}
              </ul>
            )}
          </section>

          <div className="studio-table-wrap">
            <table className="studio-table studio-leaderboard">
              <thead>
                <tr>
                  <th scope="col">{t("studio.usage.criterion")}</th>
                  <th scope="col">{t("studio.usage.spread")}</th>
                  <th scope="col" className="studio-num">{t("studio.usage.okShare")}</th>
                </tr>
              </thead>
              <tbody>
                {criteria.map((criterion) => {
                  const counts = spread(criterion);
                  const rated = counts.ko + counts.partiel + counts.ok;
                  return (
                    <tr key={criterion.id}>
                      <th scope="row" title={criterion.help}>{criterion.label}</th>
                      <td className="studio-stack-cell">
                        <span className="studio-stack">
                          {(["ok", "partiel", "ko", "na", "none"] as const).map((kind) => counts[kind] > 0 && (
                            <span key={kind} className={`studio-stack-part is-${kind === "none" ? "unjudged" : kind === "na" ? "na" : kind}`} style={{ flexGrow: counts[kind] }} title={`${t(kind === "none" ? "studio.usage.unrated" : `studio.usage.rating.${kind}`)} : ${counts[kind]}`}>{counts[kind]}</span>
                          ))}
                        </span>
                      </td>
                      <td className="studio-num">{rated ? `${Math.round((counts.ok / rated) * 100)} %` : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="studio-hint">{t("studio.usage.spreadHint")}</p>
          </div>

          <section className="studio-usage-comments">
            {COMMENT_FIELDS.map((field) => {
              const items = shown.filter((evaluation) => evaluation[field].trim());
              return (
                <div key={field} className="studio-card">
                  <h3 className="studio-subtitle">{t(`studio.usage.field.${field}`)}</h3>
                  {items.length === 0 ? <p className="studio-muted">—</p> : (
                    <ul className="studio-plain-list">
                      {items.map((evaluation) => (
                        <li key={evaluation.sessionId + evaluation.evaluator}>
                          <p className="studio-prewrap">{evaluation[field]}</p>
                          <p className="studio-hint">{evaluation.evaluatorName} · {titleOf(evaluation)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </section>

          <h3 className="studio-subtitle">{t("studio.usage.list")}</h3>
          <ul className="studio-case-list">
            {shown.map((evaluation) => {
              const key = `${evaluation.sessionId}/${evaluation.evaluator}`;
              const isOpen = open === key;
              const count = (rating: string) => evaluation.ratings.filter((item) => item.rating === rating).length;
              return (
                <li key={key} className="studio-case">
                  <button type="button" className="studio-case-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                    <span className="studio-case-query" title={evaluation.conversation}>{titleOf(evaluation)}</span>
                    {isBlocking(evaluation) && <span className="studio-badge is-verdict-ko">{t("studio.usage.badgeBlocking")}</span>}
                    <span className="studio-hint">{t("studio.usage.counts", { ok: count("ok"), partiel: count("partiel"), ko: count("ko") })}</span>
                    <span className="studio-hint">{evaluation.evaluatorName} · {formatStudioDate(evaluation.updatedAt, locale)}</span>
                  </button>
                  {isOpen && (
                    <div className="studio-case-body">
                      <p className="studio-hint">
                        {t("studio.usage.meta", { models: evaluation.models.join(", ") || "—", version: evaluation.packCommit || "—" })}
                        {" · "}
                        <button type="button" className="studio-link-button" onClick={() => onOpenConversation(evaluation.sessionId)}>{t("studio.usage.openConversation")}</button>
                      </p>
                      {evaluation.context && <p className="studio-hint">{t("studio.usage.context", { context: evaluation.context })}</p>}
                      <div className="studio-case-columns">
                        <section>
                          <h4 className="studio-subtitle">{t("studio.usage.ratingsTitle")}</h4>
                          <ul className="studio-plain-list studio-usage-ratings">
                            {evaluation.ratings.map((item) => (
                              <li key={item.id}>
                                <span>{item.label}</span>
                                <span className={`studio-badge is-rating-${item.rating ?? "none"}`}>{item.rating ? t(`studio.usage.rating.${item.rating}`) : t("studio.usage.unrated")}</span>
                              </li>
                            ))}
                          </ul>
                          {evaluation.anomalies.map((anomaly) => (
                            <Notice key={anomaly.id} kind="error"><strong>{anomaly.label}</strong>{anomaly.note ? ` — ${anomaly.note}` : ""}</Notice>
                          ))}
                        </section>
                        <section>
                          <h4 className="studio-subtitle">{t("studio.usage.exchangeTitle", { count: evaluation.exchange.length })}</h4>
                          <ol className="studio-exchange">
                            {evaluation.exchange.map((turn, index) => (
                              <li key={index}>
                                <p className="studio-exchange-user"><strong>{t("studio.runs.turnUser", { n: index + 1 })}</strong> {turn.user}</p>
                                {turn.answer ? <div className="studio-answer"><MarkdownBody>{turn.answer}</MarkdownBody></div> : <p className="studio-muted">{t("studio.runs.noAnswer")}</p>}
                              </li>
                            ))}
                          </ol>
                        </section>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {editingGrid && (
        <UsageGridDialog
          packId={packId}
          grid={loaded.grid.grid}
          onClose={() => setEditingGrid(false)}
          onSaved={() => { setEditingGrid(false); void load(); }}
        />
      )}
    </div>
  );
}

function UsageGridDialog({ packId, grid, onClose, onSaved }: { packId: string; grid: UsageGrid; onClose: () => void; onSaved: () => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<UsageGrid>(grid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const update = (kind: keyof UsageGrid, index: number, patch: Partial<UsageGridItem> | null) => setDraft((current) => {
    const list = [...current[kind]];
    if (patch === null) list.splice(index, 1);
    else list[index] = { ...list[index], ...patch };
    return { ...current, [kind]: list };
  });
  const move = (kind: keyof UsageGrid, index: number, delta: number) => setDraft((current) => {
    const list = [...current[kind]];
    const target = index + delta;
    if (target < 0 || target >= list.length) return current;
    [list[index], list[target]] = [list[target], list[index]];
    return { ...current, [kind]: list };
  });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await studioFetch(packPath(packId, "/usage/grid"), { method: "PUT", body: { grid: draft } });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause, t));
      setBusy(false);
    }
  };
  const list = (kind: keyof UsageGrid) => (
    <section className="studio-usage-grid-editor">
      <h4 className="studio-subtitle">{t(kind === "criteria" ? "studio.usage.gridCriteria" : "studio.usage.gridAnomalies")}</h4>
      <p className="studio-hint">{t(kind === "criteria" ? "studio.usage.gridCriteriaHint" : "studio.usage.gridAnomaliesHint")}</p>
      {draft[kind].map((item, index) => (
        <div key={`${kind}-${index}`} className="studio-usage-grid-row">
          <input className="studio-input" aria-label={t("studio.usage.gridLabel")} placeholder={t("studio.usage.gridLabel")} maxLength={160} value={item.label} onChange={(event) => update(kind, index, { label: event.target.value })} />
          <input className="studio-input" aria-label={t("studio.usage.gridHelp")} placeholder={t("studio.usage.gridHelp")} maxLength={400} value={item.help ?? ""} onChange={(event) => update(kind, index, { help: event.target.value })} />
          <span className="studio-usage-grid-actions">
            <button type="button" className="studio-icon-button" aria-label={t("studio.usage.moveUp")} title={t("studio.usage.moveUp")} onClick={() => move(kind, index, -1)}>↑</button>
            <button type="button" className="studio-icon-button" aria-label={t("studio.usage.moveDown")} title={t("studio.usage.moveDown")} onClick={() => move(kind, index, 1)}>↓</button>
            <button type="button" className="studio-icon-button" aria-label={t("studio.usage.remove")} title={t("studio.usage.remove")} onClick={() => update(kind, index, null)}>×</button>
          </span>
        </div>
      ))}
      <button type="button" className="studio-button" onClick={() => setDraft((current) => ({ ...current, [kind]: [...current[kind], { id: "", label: "" }] }))}>{t("studio.usage.add")}</button>
    </section>
  );
  return (
    <Dialog
      title={t("studio.usage.gridTitle")}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="studio-button" onClick={onClose} disabled={busy}>{t("studio.common.cancel")}</button>
          <button type="button" className="studio-button is-primary" disabled={busy || !draft.criteria.some((item) => item.label.trim())} onClick={() => void save()}>{t("studio.usage.gridSave")}</button>
        </>
      )}
    >
      <p className="studio-hint">{t("studio.usage.gridIntro")}</p>
      {list("criteria")}
      {list("anomalies")}
      {error && <Notice kind="error">{error}</Notice>}
    </Dialog>
  );
}
