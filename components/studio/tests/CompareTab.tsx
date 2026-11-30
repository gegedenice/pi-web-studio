"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MarkdownBody } from "@/components/MarkdownBody";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import type { GroupCell, GroupComparison, ModelColumn } from "@/lib/studio/tests/compare";
import { campaignSuitesLabel } from "@/lib/studio/tests/run-types";
import type { SynthesisListItem } from "@/lib/studio/tests/synthesis";
import { ConfirmDialog, formatStudioDate, Notice } from "../StudioUi";

// Comparaison (STUDIO-NOTES §24): one campaign at a time, its models side by
// side. « Synthèse »: one line per model, a stacked bar of its results;
// « Par cas »: a compact grid. « ✦ Synthèse IA »: the judge model's reading
// of the whole campaign, kept with the pack.

type View = "summary" | "cases";
type SortKey = "score" | "model" | "judged" | "duration";
type Shown = "ok" | "partiel" | "ko" | null;

interface Payload {
  comparison: GroupComparison & { titles: Record<string, string>; columns: (ModelColumn & { startedByName?: string })[] };
  syntheses: SynthesisListItem[];
}

const shortModel = (model: string) => model.split("/").slice(1).join("/") || model;

/** A cell as shown: the human verdict, or (when asked) the AI's, marked as such. */
function shownVerdict(cell: GroupCell | undefined, withAi: boolean): { verdict: Shown; ai: boolean } {
  if (!cell) return { verdict: null, ai: false };
  if (cell.verdict) return { verdict: cell.verdict, ai: false };
  if (withAi && cell.judgeVerdict) return { verdict: cell.judgeVerdict, ai: true };
  return { verdict: null, ai: false };
}

function scoreOf(column: ModelColumn, withAi: boolean): { ok: number; judged: number; rate: number | null } {
  const ok = column.counts.ok + (withAi ? column.aiCounts.ok : 0);
  const judged = column.judged + (withAi ? column.aiCounts.ok + column.aiCounts.partiel + column.aiCounts.ko : 0);
  return { ok, judged, rate: judged ? ok / judged : null };
}

export function CompareTab({ packId, onOpenRun }: { packId: string; onOpenRun: (runId: string) => void }) {
  const { t, locale } = useI18n();
  const [group, setGroup] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [view, setView] = useState<View>("summary");
  const [withAi, setWithAi] = useState(false);
  const [divergent, setDivergent] = useState(false);
  const [sort, setSort] = useState<SortKey>("score");
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [synthesizing, setSynthesizing] = useState(false);
  const [deleting, setDeleting] = useState<SynthesisListItem | null>(null);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams();
      if (group) query.set("group", group);
      if (all) query.set("all", "1");
      const next = await studioFetch<Payload>(packPath(packId, `/compare?${query.toString()}`));
      setData(next);
      if (!group && next.comparison.group) setGroup(next.comparison.group);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, group, all, t]);
  useEffect(() => { void load(); }, [load]);

  const comparison = data?.comparison;
  const columns = useMemo(() => {
    if (!comparison) return [];
    const list = [...comparison.columns];
    const by: Record<SortKey, (a: ModelColumn, b: ModelColumn) => number> = {
      // More cases OK first: a model judged on one case only does not lead on a 100 %.
      score: (a, b) => scoreOf(b, withAi).ok - scoreOf(a, withAi).ok || (scoreOf(b, withAi).rate ?? -1) - (scoreOf(a, withAi).rate ?? -1),
      model: (a, b) => a.model.localeCompare(b.model) || b.startedAt.localeCompare(a.startedAt),
      judged: (a, b) => scoreOf(b, withAi).judged / (b.total || 1) - scoreOf(a, withAi).judged / (a.total || 1),
      duration: (a, b) => (a.avgDurationMs ?? Infinity) - (b.avgDurationMs ?? Infinity),
    };
    return list.sort(by[sort]);
  }, [comparison, sort, withAi]);

  const synthesize = async () => {
    if (!comparison?.group) return;
    setSynthesizing(true);
    setError(null);
    try {
      await studioFetch(packPath(packId, "/compare"), { method: "POST", body: { action: "synthesize", group: comparison.group, all } });
      await load();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setSynthesizing(false);
    }
  };

  if (error && !data) return <Notice kind="error">{error}</Notice>;
  if (!comparison) return <p className="studio-muted">{t("studio.common.loading")}</p>;
  if (!comparison.groups.length) return <div className="studio-empty"><p>{t("studio.compare.empty")}</p></div>;

  const label = (suites: string[]) => campaignSuitesLabel(suites, comparison.titles ?? {});
  const rows = comparison.rows.filter((row) => {
    if (!divergent) return true;
    const verdicts = new Set(columns.map((column) => shownVerdict(comparison.cells[row.key]?.[column.runId], withAi).verdict).filter(Boolean));
    return verdicts.size > 1;
  });
  const anyJudged = columns.some((column) => scoreOf(column, true).judged > 0);
  const [latestSynthesis, ...olderSyntheses] = data?.syntheses ?? [];
  const sortHeader = (key: SortKey, text: string) => (
    <th scope="col" aria-sort={sort === key ? "descending" : undefined}>
      <button type="button" className="studio-link-button" onClick={() => setSort(key)}>{text}{sort === key ? " ▾" : ""}</button>
    </th>
  );

  return (
    <div className="studio-section">
      <header className="studio-compare-toolbar">
        <div className="studio-field">
          <label htmlFor="studio-compare-group">{t("studio.compare.campaign")}</label>
          <select id="studio-compare-group" className="studio-input" value={comparison.group ?? ""} onChange={(event) => setGroup(event.target.value)}>
            {comparison.groups.map((item) => (
              <option key={item.key} value={item.key}>
                {t("studio.compare.campaignOption", { label: label(item.suites), models: item.models, date: formatStudioDate(item.latestAt, locale).split(",")[0] })}
              </option>
            ))}
          </select>
        </div>
        <div className="studio-segmented" role="group" aria-label={t("studio.compare.view")}>
          <button type="button" aria-pressed={view === "summary"} onClick={() => setView("summary")}>{t("studio.compare.viewSummary")}</button>
          <button type="button" aria-pressed={view === "cases"} onClick={() => setView("cases")}>{t("studio.compare.viewCases")}</button>
        </div>
        <label className="studio-check-row">
          <input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} />
          <span>{t("studio.compare.allRuns")}{!all && comparison.hiddenRuns > 0 ? ` (+${comparison.hiddenRuns})` : ""}</span>
        </label>
        <label className="studio-check-row" title={t("studio.compare.withAiHint")}>
          <input type="checkbox" checked={withAi} onChange={(event) => setWithAi(event.target.checked)} />
          <span>{t("studio.compare.withAi")}</span>
        </label>
        {view === "cases" && (
          <label className="studio-check-row">
            <input type="checkbox" checked={divergent} onChange={(event) => setDivergent(event.target.checked)} />
            <span>{t("studio.compare.divergent")}</span>
          </label>
        )}
      </header>
      {error && <Notice kind="error">{error}</Notice>}

      {view === "summary" ? (
        <div className="studio-table-wrap">
          <table className="studio-table studio-leaderboard">
            <thead>
              <tr>
                {sortHeader("model", t("studio.compare.colModel"))}
                <th scope="col">{t("studio.compare.colResults")}</th>
                {sortHeader("score", t("studio.compare.colOk"))}
                {sortHeader("judged", t("studio.compare.colJudged"))}
                {sortHeader("duration", t("studio.compare.colDuration"))}
              </tr>
            </thead>
            <tbody>
              {columns.map((column) => {
                const score = scoreOf(column, withAi);
                const segments: [string, number, string][] = [
                  ["ok", column.counts.ok, t("studio.runs.verdict.ok")],
                  ...(withAi ? [["ai-ok", column.aiCounts.ok, t("studio.compare.aiVerdict", { verdict: t("studio.runs.verdict.ok") })] as [string, number, string]] : []),
                  ["partiel", column.counts.partiel, t("studio.runs.verdict.partiel")],
                  ...(withAi ? [["ai-partiel", column.aiCounts.partiel, t("studio.compare.aiVerdict", { verdict: t("studio.runs.verdict.partiel") })] as [string, number, string]] : []),
                  ["ko", column.counts.ko, t("studio.runs.verdict.ko")],
                  ...(withAi ? [["ai-ko", column.aiCounts.ko, t("studio.compare.aiVerdict", { verdict: t("studio.runs.verdict.ko") })] as [string, number, string]] : []),
                  ["unjudged", column.counts.unjudged - (withAi ? column.aiCounts.ok + column.aiCounts.partiel + column.aiCounts.ko : 0), t("studio.compare.unjudged")],
                  ["failed", column.counts.failed, t("studio.compare.failed")],
                ];
                return (
                  <tr key={column.runId}>
                    <th scope="row">
                      <button type="button" className="studio-link-button studio-mono" onClick={() => onOpenRun(column.runId)}>{shortModel(column.model)}</button>
                      <span className="studio-hint">{formatStudioDate(column.startedAt, locale)}{all && !column.latest ? ` · ${t("studio.compare.older")}` : ""}</span>
                    </th>
                    <td className="studio-stack-cell">
                      <span className="studio-stack" role="img" aria-label={segments.filter(([, n]) => n > 0).map(([, n, text]) => `${text} ${n}`).join(", ")}>
                        {segments.map(([kind, n, text]) => n > 0 && (
                          <span key={kind} className={`studio-stack-part is-${kind}`} style={{ flexGrow: n }} title={`${text} : ${n}`}>{n}</span>
                        ))}
                      </span>
                    </td>
                    <td className={`studio-num${score.judged < column.total - column.counts.failed ? " is-partial-score" : ""}`} title={score.rate === null ? undefined : t("studio.compare.okHint", { ok: score.ok, judged: score.judged })}>
                      {score.rate === null ? "—" : `${score.ok} · ${Math.round(score.rate * 100)} %`}
                    </td>
                    <td className="studio-num">{score.judged} / {column.total}</td>
                    <td className="studio-num">{column.avgDurationMs ? `${Math.round(column.avgDurationMs / 1000)} s` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="studio-hint">{t("studio.compare.summaryHint")}</p>
        </div>
      ) : (
        <div className="studio-table-wrap studio-grid-wrap">
          <table className="studio-table studio-case-grid">
            <thead>
              <tr>
                <th scope="col" className="studio-grid-sticky">{t("studio.tests.colId")}</th>
                {columns.map((column) => (
                  <th key={column.runId} scope="col" className="studio-grid-model" title={`${column.model} · ${formatStudioDate(column.startedAt, locale)}`}>
                    <button type="button" className="studio-link-button" onClick={() => onOpenRun(column.runId)}>{shortModel(column.model)}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row" className="studio-grid-sticky" title={`${row.requete}\n— ${row.attendu}`}>
                    <span className="studio-mono">{row.id}</span>
                    <span className="studio-grid-query">{row.requete}</span>
                  </th>
                  {columns.map((column) => {
                    const cell = comparison.cells[row.key]?.[column.runId];
                    if (!cell) return <td key={column.runId} className="studio-muted">—</td>;
                    const { verdict, ai } = shownVerdict(cell, withAi);
                    const failed = cell.status === "erreur" || cell.status === "timeout";
                    const text = verdict ? t(`studio.runs.verdict.${verdict}`) : failed ? t("studio.compare.failed") : t("studio.compare.unjudged");
                    return (
                      <td key={column.runId} className="studio-grid-cell">
                        <button
                          type="button"
                          className={`studio-square ${verdict ? `is-${verdict}` : failed ? "is-failed" : "is-unjudged"}${ai ? " is-ai" : ""}`}
                          title={[ai ? t("studio.compare.aiVerdict", { verdict: text }) : text, cell.expectedChanged ? t("studio.compare.expectedChanged") : "", cell.comment].filter(Boolean).join(" · ")}
                          onClick={() => onOpenRun(column.runId)}
                        >
                          {verdict ? text.charAt(0) : failed ? "↻" : "·"}
                        </button>
                        {cell.expectedChanged && <span className="studio-expected-mark" aria-label={t("studio.compare.expectedChanged")}>≠</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="studio-muted">{t("studio.compare.noDivergent")}</p>}
        </div>
      )}

      <section className="studio-card studio-synthesis">
        <div className="studio-section-header is-row">
          <div>
            <h3 className="studio-subtitle">{t("studio.synthesis.title")}</h3>
            <p className="studio-hint">{t("studio.synthesis.intro")}</p>
          </div>
          <button type="button" className="studio-button is-ai" disabled={synthesizing || !anyJudged} title={anyJudged ? undefined : t("studio.synthesis.needVerdicts")} onClick={() => void synthesize()}>
            {synthesizing ? t("studio.synthesis.pending") : latestSynthesis ? t("studio.synthesis.again") : t("studio.synthesis.make")}
          </button>
        </div>
        {synthesizing && <p className="studio-hint">{t("studio.synthesis.pendingHint")}</p>}
        {latestSynthesis && <SynthesisView synthesis={latestSynthesis} open onDelete={() => setDeleting(latestSynthesis)} />}
        {olderSyntheses.length > 0 && (
          <details>
            <summary className="studio-hint">{t("studio.synthesis.older", { count: olderSyntheses.length })}</summary>
            {olderSyntheses.map((item) => <SynthesisView key={item.id} synthesis={item} open={false} onDelete={() => setDeleting(item)} />)}
          </details>
        )}
      </section>
      {deleting && (
        <ConfirmDialog
          title={t("studio.synthesis.deleteTitle")}
          message={t("studio.synthesis.deleteMessage", { date: formatStudioDate(deleting.at, locale) })}
          confirmLabel={t("studio.synthesis.delete")}
          danger
          onConfirm={() => {
            const target = deleting;
            setDeleting(null);
            studioFetch(packPath(packId, `/compare?synthesis=${encodeURIComponent(target.id)}`), { method: "DELETE" })
              .then(() => load(), (cause) => setError(errorMessage(cause, t)));
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

function SynthesisView({ synthesis, open, onDelete }: { synthesis: SynthesisListItem; open: boolean; onDelete: () => void }) {
  const { t, locale } = useI18n();
  return (
    <details className="studio-synthesis-item" open={open}>
      <summary>
        <span>{t("studio.synthesis.meta", { date: formatStudioDate(synthesis.at, locale), by: synthesis.by, models: synthesis.models.length, judged: synthesis.judged })}</span>
        {synthesis.outdated && <span className="studio-badge is-changed" title={t("studio.synthesis.outdatedHint")}>{t("studio.synthesis.outdated")}</span>}
      </summary>
      <div className="studio-answer"><MarkdownBody>{synthesis.markdown}</MarkdownBody></div>
      <div className="studio-list-actions">
        <span className="studio-hint">{synthesis.model}{synthesis.excerpt ? ` · ${t("studio.synthesis.excerpt", { count: synthesis.excerpt })}` : ` · ${t("studio.synthesis.noExcerpt")}`}</span>
        <button type="button" className="studio-button is-danger" onClick={onDelete}>{t("studio.synthesis.delete")}</button>
      </div>
    </details>
  );
}
