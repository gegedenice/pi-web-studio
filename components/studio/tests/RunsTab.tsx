"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MarkdownBody } from "@/components/MarkdownBody";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import { campaignGroupKey, campaignSuitesLabel, caseKey, failedCount, isFailedCase, isJudgeableCase, type JudgeOpinion, type RunCase, type RunFile, type RunSummary, type Verdict, VERDICTS } from "@/lib/studio/tests/run-types";
import { Dialog, formatStudioDate, Notice, useUnsavedGuard } from "../StudioUi";
import { splitFollowUps } from "@/lib/studio/tests/parse";
import { splitContextBlock } from "@/lib/studio/user-context";
import { wordDiff } from "@/lib/studio/word-diff";
import { JudgePanel } from "./JudgePanel";
import type { SuiteSummary } from "./SuitesTab";

interface ModelOption { id: string; name: string; provider: string }
interface JudgingInfo { cases: string[]; batch: { done: number; total: number; failed: number; lastError?: string } | null; lastFailures: { failed: number; total: number; lastError?: string } | null }
interface RunState { run: RunFile; startedByName?: string; active: boolean; judging?: JudgingInfo; currentExpected?: Record<string, string>; missingCases?: string[] }

const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh"] as const;
const POLL_MS = 2000;

const runPath = (packId: string, runId: string) => packPath(packId, `/runs/${encodeURIComponent(runId)}`);

function formatDuration(ms: number): string {
  if (!ms) return "";
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
}

export function RunsTab({ packId, suites, defaultModel, externalChangeCount, selected, onSelect, onChanged, onDirtyChange }: {
  packId: string;
  suites: SuiteSummary[];
  defaultModel: { provider: string; modelId: string } | null;
  externalChangeCount: number;
  selected: string | null;
  onSelect: (runId: string | null) => void;
  onChanged: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useI18n();
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRuns((await studioFetch<{ runs: RunSummary[] }>(packPath(packId, "/runs"))).runs);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, t]);
  useEffect(() => { void load(); }, [load]);

  const started = (run: RunFile, unsavedChanges: number) => {
    setLaunching(false);
    setNotice(unsavedChanges ? t("studio.runs.startedUnsaved", { count: unsavedChanges }) : null);
    void load();
    onChanged();
    onSelect(run.runId);
  };

  const current = selected && runs?.some((run) => run.runId === selected) ? selected : null;
  const titles = Object.fromEntries(suites.map((suite) => [suite.name, suite.titre]));
  return (
    <div className="studio-split">
      <aside className="studio-list-pane" aria-label={t("studio.runs.list")}>
        <div className="studio-list-actions">
          <button type="button" className="studio-button is-primary" disabled={!suites.length} onClick={() => setLaunching(true)}>{t("studio.runs.new")}</button>
        </div>
        {error && <Notice kind="error">{error}</Notice>}
        {runs === null && !error && <p className="studio-muted">{t("studio.common.loading")}</p>}
        {runs?.length === 0 && (
          <div className="studio-empty"><p>{suites.length ? t("studio.runs.empty") : t("studio.runs.noSuites")}</p></div>
        )}
        {runs && runs.length > 0 && (
          <RunGroups runs={runs} titles={titles} current={current} onSelect={onSelect} />
        )}
      </aside>
      <div className="studio-detail-pane">
        {notice && <Notice kind="warning">{notice}</Notice>}
        {current ? (
          <RunView
            key={current}
            titles={titles}
            packId={packId}
            runId={current}
            onChanged={() => { void load(); onChanged(); }}
            onDeleted={() => { onDirtyChange(false); void load(); onChanged(); onSelect(null); }}
            onDirtyChange={onDirtyChange}
          />
        ) : (
          <p className="studio-muted studio-placeholder">{runs?.length ? t("studio.runs.pick") : t("studio.runs.emptyHint")}</p>
        )}
      </div>
      {launching && (
        <LaunchDialog packId={packId} suites={suites} defaultModel={defaultModel} externalChangeCount={externalChangeCount} onClose={() => setLaunching(false)} onStarted={started} />
      )}
    </div>
  );
}

function LaunchDialog({ packId, suites, defaultModel, externalChangeCount, onClose, onStarted }: {
  packId: string;
  suites: SuiteSummary[];
  defaultModel: { provider: string; modelId: string } | null;
  externalChangeCount: number;
  onClose: () => void;
  onStarted: (run: RunFile, unsavedChanges: number) => void;
}) {
  const { t } = useI18n();
  const runnable = suites.filter((suite) => !suite.issues.some((issue) => issue.severity === "error") && suite.caseCount > 0);
  // Nothing ticked: the person picks the suites, so no campaign runs everything by mistake.
  const [chosen, setChosen] = useState<string[]>([]);
  const [pickCases, setPickCases] = useState(false);
  const [caseIds, setCaseIds] = useState<Record<string, string[]>>({});
  const [chosenCases, setChosenCases] = useState<Set<string>>(new Set());
  const [models, setModels] = useState<ModelOption[] | null>(null);
  const [model, setModel] = useState(defaultModel ? `${defaultModel.provider}/${defaultModel.modelId}` : "");
  const [thinking, setThinking] = useState("");
  const [minutes, setMinutes] = useState(5);
  const [concurrency, setConcurrency] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    studioFetch<{ modelList?: ModelOption[] }>(packPath(packId, "/models"))
      .then((data) => {
        if (cancelled) return;
        const list = data.modelList ?? [];
        setModels(list);
        setModel((current) => current || (list[0] ? `${list[0].provider}/${list[0].id}` : ""));
      })
      .catch(() => { if (!cancelled) setModels([]); });
    return () => { cancelled = true; };
  }, [packId]);

  useEffect(() => {
    if (!pickCases) return;
    let cancelled = false;
    for (const name of chosen) {
      if (caseIds[name]) continue;
      studioFetch<{ suite: { cases: { id: string }[] } }>(packPath(packId, `/tests/${encodeURIComponent(name)}`))
        .then((data) => {
          if (cancelled) return;
          const ids = data.suite.cases.map((item) => item.id);
          setCaseIds((current) => ({ ...current, [name]: ids }));
          setChosenCases((current) => new Set([...current, ...ids.map((id) => `${name}/${id}`)]));
        })
        .catch(() => undefined);
    }
    return () => { cancelled = true; };
  }, [pickCases, chosen, caseIds, packId]);

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  const selectedCases = pickCases ? [...chosenCases].filter((key) => chosen.includes(key.split("/")[0])) : null;
  const caseTotal = selectedCases ? selectedCases.length : runnable.filter((suite) => chosen.includes(suite.name)).reduce((sum, suite) => sum + suite.caseCount, 0);

  const submit = async () => {
    const slash = model.indexOf("/");
    setBusy(true);
    setError(null);
    try {
      const data = await studioFetch<{ run: RunFile; unsavedChanges: number }>(packPath(packId, "/runs"), {
        method: "POST",
        body: {
          model: { provider: model.slice(0, slash), modelId: model.slice(slash + 1) },
          suites: chosen,
          ...(selectedCases ? { cases: selectedCases } : {}),
          ...(thinking ? { thinkingLevel: thinking } : {}),
          timeoutMs: minutes * 60_000,
          concurrency,
        },
      });
      onStarted(data.run, data.unsavedChanges);
    } catch (cause) {
      setError(errorMessage(cause, t));
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={t("studio.runs.launchTitle")}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="studio-button" onClick={onClose}>{t("studio.common.cancel")}</button>
          <button type="button" className="studio-button is-primary" disabled={busy || !model || caseTotal === 0} onClick={() => void submit()}>
            {t("studio.runs.launch", { count: caseTotal })}
          </button>
        </>
      )}
    >
      {externalChangeCount > 0 && <Notice kind="warning">{t("studio.runs.unsavedWarning", { count: externalChangeCount })}</Notice>}
      <fieldset className="studio-fieldset">
        <legend>{t("studio.runs.suites")}</legend>
        {suites.map((suite) => {
          const disabled = !runnable.includes(suite);
          return (
            <div key={suite.name}>
              <label className="studio-check-row">
                <input type="checkbox" disabled={disabled} checked={chosen.includes(suite.name)} onChange={() => setChosen((list) => toggle(list, suite.name))} />
                <span>{suite.titre} <span className="studio-muted">({disabled ? t("studio.runs.suiteNotRunnable") : t("studio.tests.caseCount", { count: suite.caseCount })})</span></span>
              </label>
              {pickCases && chosen.includes(suite.name) && (
                <div className="studio-case-picks">
                  {(caseIds[suite.name] ?? []).map((id) => {
                    const key = `${suite.name}/${id}`;
                    return (
                      <label key={key} className="studio-check-row is-compact">
                        <input type="checkbox" checked={chosenCases.has(key)} onChange={() => setChosenCases((set) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next; })} />
                        <span className="studio-mono">{id}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        <label className="studio-check-row">
          <input type="checkbox" checked={pickCases} onChange={(event) => setPickCases(event.target.checked)} />
          <span>{t("studio.runs.pickCases")}</span>
        </label>
      </fieldset>
      <div className="studio-field">
        <label htmlFor="studio-run-model">{t("studio.config.model")}</label>
        <select id="studio-run-model" className="studio-input" value={model} disabled={models === null} onChange={(event) => setModel(event.target.value)}>
          {!model && <option value="">{t("studio.runs.chooseModel")}</option>}
          {model && models !== null && !models.some((option) => `${option.provider}/${option.id}` === model) && (
            <option value={model}>{t("studio.config.modelUnavailable", { model })}</option>
          )}
          {models?.map((option) => (
            <option key={`${option.provider}/${option.id}`} value={`${option.provider}/${option.id}`}>{option.name || option.id} — {option.provider}</option>
          ))}
        </select>
        {models?.length === 0 && <p className="studio-hint">{t("studio.config.modelsEmpty")}</p>}
      </div>
      <div className="studio-field-row">
        <div className="studio-field">
          <label htmlFor="studio-run-thinking">{t("studio.runs.thinking")}</label>
          <select id="studio-run-thinking" className="studio-input" value={thinking} onChange={(event) => setThinking(event.target.value)}>
            <option value="">{t("studio.runs.thinkingDefault")}</option>
            {THINKING_LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
          </select>
        </div>
        <div className="studio-field">
          <label htmlFor="studio-run-timeout">{t("studio.runs.timeout")}</label>
          <input id="studio-run-timeout" type="number" className="studio-input" min={1} max={60} value={minutes} onChange={(event) => setMinutes(Math.min(60, Math.max(1, Math.round(Number(event.target.value) || 1))))} />
        </div>
        <div className="studio-field">
          <label htmlFor="studio-run-concurrency">{t("studio.runs.concurrency")}</label>
          <input id="studio-run-concurrency" type="number" className="studio-input" min={1} max={4} value={concurrency} onChange={(event) => setConcurrency(Math.min(4, Math.max(1, Math.round(Number(event.target.value) || 1))))} />
        </div>
      </div>
      <p className="studio-hint">{t("studio.runs.launchHint")}</p>
      {error && <Notice kind="error">{error}</Notice>}
    </Dialog>
  );
}

/** How much of a run is judged, at a glance: green done, amber partly, red none, blue running. */
export function JudgedGauge({ run }: { run: RunSummary }) {
  const { t } = useI18n();
  const judgeable = Math.max(0, run.total - failedCount(run.counts));
  const state = run.status === "en-cours" ? "running" : judgeable > 0 && run.reviewed >= judgeable ? "done" : run.reviewed > 0 ? "partial" : "none";
  return (
    <span className={`studio-gauge is-${state}`} title={t(`studio.runs.gauge.${state}`)}>
      <span className="studio-gauge-text">{state === "done" ? "✓ " : ""}{t("studio.runs.gaugeCount", { reviewed: run.reviewed, total: run.total })}</span>
      <span className="studio-gauge-bar" aria-hidden="true"><span style={{ width: `${run.total ? Math.round((run.reviewed / run.total) * 100) : 0}%` }} /></span>
    </span>
  );
}

/**
 * The campaigns on the left (STUDIO-NOTES §24): runs of the same suites under
 * one heading, one line per model; the group holding the open run is unfolded.
 */
function RunGroups({ runs, titles, current, onSelect }: { runs: RunSummary[]; titles: Readonly<Record<string, string>>; current: string | null; onSelect: (runId: string) => void }) {
  const { t, locale } = useI18n();
  const groups = useMemo(() => {
    const byKey = new Map<string, RunSummary[]>();
    for (const run of runs) {
      const key = campaignGroupKey(run.suites);
      byKey.set(key, [...(byKey.get(key) ?? []), run]);
    }
    return [...byKey.entries()].map(([key, items]) => ({ key, items: items.sort((a, b) => b.startedAt.localeCompare(a.startedAt)) }))
      .sort((a, b) => b.items[0].startedAt.localeCompare(a.items[0].startedAt));
  }, [runs]);
  const currentGroup = groups.find((group) => group.items.some((run) => run.runId === current))?.key ?? groups[0]?.key;
  const [open, setOpen] = useState<Set<string>>(() => new Set(currentGroup ? [currentGroup] : []));
  useEffect(() => {
    if (currentGroup) setOpen((previous) => (previous.has(currentGroup) ? previous : new Set(previous).add(currentGroup)));
  }, [currentGroup]);
  const toggle = (key: string) => setOpen((previous) => {
    const next = new Set(previous);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  return (
    <ul className="studio-run-groups">
      {groups.map((group) => {
        const isOpen = open.has(group.key);
        const latest = group.items[0];
        const toJudge = group.items.filter((run) => run.status !== "en-cours" && run.reviewed < run.total - failedCount(run.counts)).length;
        const fullSize = Math.max(...group.items.map((run) => run.total));
        return (
          <li key={group.key} className="studio-run-group">
            <button type="button" className="studio-run-group-head" aria-expanded={isOpen} onClick={() => toggle(group.key)}>
              <span className="studio-run-group-caret" aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
              <span className="studio-run-group-title" title={latest.suites.map((name) => titles[name] || name).join(", ")}>{campaignSuitesLabel(latest.suites, titles)}</span>
              <span className="studio-hint">{formatStudioDate(latest.startedAt, locale).split(",")[0]}</span>
              {group.items.some((run) => run.status === "en-cours")
                ? <span className="studio-gauge-dot is-running" title={t("studio.runs.gauge.running")}>●</span>
                : toJudge > 0
                ? <span className="studio-gauge-dot is-partial" title={t("studio.runs.groupToJudge", { count: toJudge })}>● {toJudge}</span>
                : <span className="studio-gauge-dot is-done" title={t("studio.runs.groupDone")}>✓</span>}
            </button>
            {isOpen && (
              <ul className="studio-run-group-runs">
                {group.items.map((run) => (
                  <li key={run.runId}>
                    <button type="button" className={`studio-run-line${current === run.runId ? " is-selected" : ""}`} aria-current={current === run.runId ? "true" : undefined} title={`${run.model.provider}/${run.model.id} · ${run.startedByName}`} onClick={() => onSelect(run.runId)}>
                      <span className="studio-run-line-top">
                        <span className="studio-run-line-model studio-mono">{run.model.id}</span>
                        <JudgedGauge run={run} />
                      </span>
                      <span className="studio-run-line-bottom">
                        <span className="studio-hint">{formatStudioDate(run.startedAt, locale)}</span>
                        {failedCount(run.counts) > 0 && <span className="studio-badge is-rerun-count" title={t("studio.runs.failedHint", { count: failedCount(run.counts) })}>↻ {failedCount(run.counts)}</span>}
                        {run.total < fullSize && <span className="studio-hint">{t("studio.runs.partialRun", { count: run.total })}</span>}
                        {run.status !== "terminee" && <span className={`studio-badge is-run-${run.status}`}>{t(`studio.runs.runStatus.${run.status}`)}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface Review { verdict: Verdict; comment: string }

const CASE_FILTERS = ["all", "failed", "unjudged", "expected", "disagree"] as const;
type CaseFilter = (typeof CASE_FILTERS)[number];

function RunView({ packId, runId, titles, onChanged, onDeleted, onDirtyChange }: {
  packId: string;
  titles: Readonly<Record<string, string>>;
  runId: string;
  onChanged: () => void;
  onDeleted: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const [state, setState] = useState<RunState | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Record<string, Review>>({});
  const [openCase, setOpenCase] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    try {
      setState(await studioFetch<RunState>(runPath(packId, runId)));
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, runId, t]);
  useEffect(() => { void load(); }, [load]);

  const active = state?.active ?? false;
  const judgingBatch = Boolean(state?.judging?.batch);
  useEffect(() => {
    if (!active && !judgingBatch) return;
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, judgingBatch, load]);
  useEffect(() => { if (state && !state.active) onChanged(); }, [state?.active]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes = useMemo(() => {
    if (!state) return [];
    return state.run.cases.flatMap((item) => {
      const review = reviews[caseKey(item)];
      if (!review || (review.verdict === item.verdict && review.comment.trim() === item.comment)) return [];
      return [{ suite: item.suite, id: item.id, verdict: review.verdict, comment: review.comment }];
    });
  }, [state, reviews]);
  const dirty = changes.length > 0;
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useUnsavedGuard(dirty);

  const review = (item: RunCase): Review => reviews[caseKey(item)] ?? { verdict: item.verdict, comment: item.comment };
  const setReview = (item: RunCase, patch: Partial<Review>) => {
    setSaved(false);
    setReviews((current) => ({ ...current, [caseKey(item)]: { ...review(item), ...patch } }));
  };

  const saveVerdicts = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await studioFetch<{ run: RunFile }>(runPath(packId, runId), { method: "PUT", body: { verdicts: changes } });
      setState((current) => (current ? { ...current, run: data.run } : current));
      setReviews({});
      setSaved(true);
      onChanged();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  const stop = async () => {
    setBusy(true);
    setError(null);
    try {
      await studioFetch<{ run: RunFile }>(runPath(packId, runId), { method: "POST", body: { action: "stop" } });
      await load();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  /** « Relancer » (STUDIO-NOTES §21): `cases` run again in this campaign; "failed": every error and timeout. */
  const retry = async (cases: string[] | "failed", judged: number) => {
    if (judged > 0 && !window.confirm(t("studio.runs.retryConfirm", { count: judged }))) return;
    setBusy(true);
    setError(null);
    setRetryNotice(null);
    try {
      const data = await studioFetch<{ run: RunFile; unsavedChanges: number; packChanged: boolean }>(runPath(packId, runId), { method: "POST", body: { action: "retry", cases } });
      const retried = new Set(data.run.cases.filter((item) => item.status === "en-attente").map(caseKey));
      setReviews((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !retried.has(key))));
      const notes = [
        ...(data.packChanged ? [t("studio.runs.retryPackChanged")] : []),
        ...(data.unsavedChanges ? [t("studio.runs.retryUnsaved", { count: data.unsavedChanges })] : []),
      ];
      setRetryNotice(notes.length ? notes.join(" ") : null);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };

  // Which cases the list shows (STUDIO-NOTES §23).
  const [filter, setFilter] = useState<CaseFilter>("all");
  // Spec S4: which expected answer each case shows, the run's (the verdict's reference) by default.
  const [expectedTab, setExpectedTab] = useState<Record<string, "run" | "current">>({});

  // « Demander l'avis de l'IA » (STUDIO-NOTES §22): the request waits for the judge.
  const [asking, setAsking] = useState<Set<string>>(new Set());
  const askJudge = async (key: string) => {
    setAsking((current) => new Set(current).add(key));
    setError(null);
    try {
      const data = await studioFetch<{ run: RunFile }>(runPath(packId, runId), { method: "POST", body: { action: "judge", case: key } });
      setState((current) => (current ? { ...current, run: data.run } : current));
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setAsking((current) => { const next = new Set(current); next.delete(key); return next; });
    }
  };
  const judgeAll = async () => {
    setBusy(true);
    setError(null);
    try {
      await studioFetch(runPath(packId, runId), { method: "POST", body: { action: "judge-all" } });
      await load();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setBusy(false);
    }
  };
  /** « Reprendre cet avis »: the verdict and a line in the comment, still to be saved by the tester. */
  const adopt = (item: RunCase, opinion: JudgeOpinion) => {
    const current = review(item);
    const line = t("studio.judge.commentLine", { summary: opinion.summary });
    setReview(item, { verdict: opinion.verdict, comment: current.comment.includes(line) ? current.comment : [current.comment.trim(), line].filter(Boolean).join("\n") });
  };

  if (!state) return error ? <Notice kind="error">{error}</Notice> : <p className="studio-muted">{t("studio.common.loading")}</p>;
  const { run } = state;
  const done = run.cases.filter((item) => item.status !== "en-attente" && item.status !== "en-cours").length;
  const failed = run.cases.filter(isFailedCase);
  const unjudged = run.cases.filter((item) => isJudgeableCase(item) && !item.judge);
  const judging = state.judging;
  const judgingKeys = new Set([...(judging?.cases ?? []), ...asking]);
  const currentExpected = state.currentExpected ?? {};
  const missing = new Set(state.missingCases ?? []);
  const changedCount = Object.keys(currentExpected).length;
  const filterTests: Record<CaseFilter, (item: RunCase) => boolean> = {
    all: () => true,
    failed: isFailedCase,
    unjudged: (item) => item.status === "termine" && !review(item).verdict,
    expected: (item) => caseKey(item) in currentExpected || missing.has(caseKey(item)),
    disagree: (item) => Boolean(item.judge && review(item).verdict && review(item).verdict !== item.judge.verdict),
  };
  const shown = run.cases.filter(filterTests[filter]);
  const caseErrorText = (code: string) => { const key = `studio.error.${code}`; const text = t(key); return text === key ? code : text; };
  const caseError = (code: string) => {
    const key = `studio.runs.caseError.${code}`;
    const text = t(key);
    return text === key ? code : text;
  };

  return (
    <div className="studio-section">
      <header className="studio-section-header is-row">
        <div>
          <h2 className="studio-title">{campaignSuitesLabel([...new Set(run.cases.map((item) => item.suite))], titles)}</h2>
          <p className="studio-mono">{run.model.provider}/{run.model.id}</p>
          <p className="studio-muted">
            {t("studio.runs.meta", { date: formatStudioDate(run.startedAt, locale), by: state.startedByName ?? run.startedBy })}
            {" · "}{t(`studio.runs.runStatus.${run.status}`)}
            {" · "}{t("studio.runs.progress", { done, total: run.cases.length })}
          </p>
          <p className="studio-hint">{t("studio.runs.options", { tools: run.options.tools.join(", "), timeout: Math.round(run.options.timeoutMs / 60_000), concurrency: run.options.concurrency })}</p>
        </div>
        <div className="studio-list-actions">
          {state.active && <button type="button" className="studio-button is-danger" disabled={busy} onClick={() => void stop()}>{t("studio.runs.stop")}</button>}
          {judging?.batch ? (
            <span className="studio-badge is-judge-verdict" aria-live="polite">{t("studio.judge.batchProgress", { done: judging.batch.done, total: judging.batch.total })}</span>
          ) : !state.active && unjudged.length > 0 && (
            <button type="button" className="studio-button is-ai" disabled={busy || judgingKeys.size > 0} title={t("studio.judge.allHint")} onClick={() => void judgeAll()}>
              {t("studio.judge.all", { count: unjudged.length })}
            </button>
          )}
          {!state.active && failed.length > 0 && (
            <button type="button" className="studio-button is-rerun" disabled={busy} onClick={() => void retry("failed", 0)}>{failed.length === 1 ? t("studio.runs.retryFailedOne") : t("studio.runs.retryFailed", { count: failed.length })}</button>
          )}
          <button
            type="button"
            className="studio-button is-danger"
            disabled={busy || state.active}
            title={state.active ? t("studio.runs.deleteActive") : undefined}
            onClick={() => setDeleting(true)}
          >
            {t("studio.runs.delete")}
          </button>
        </div>
      </header>
      {deleting && (
        <DeleteRunDialog
          packId={packId}
          run={run}
          onClose={() => setDeleting(false)}
          onDeleted={() => { setDeleting(false); onDeleted(); }}
        />
      )}
      {state.active && <progress className="studio-progress" max={run.cases.length} value={done} aria-label={t("studio.runs.progressLabel")} />}
      {error && <Notice kind="error">{error}</Notice>}
      {retryNotice && <Notice kind="warning">{retryNotice}</Notice>}
      {judging?.lastFailures && (
        <Notice kind="warning">{t("studio.judge.batchFailed", { failed: judging.lastFailures.failed, total: judging.lastFailures.total, reason: caseErrorText(judging.lastFailures.lastError ?? "") })}</Notice>
      )}
      {changedCount > 0 && (
        <Notice kind="warning" actions={filter !== "expected" ? <button type="button" className="studio-button" onClick={() => setFilter("expected")}>{t("studio.runs.expectedShow")}</button> : undefined}>
          {changedCount === 1 ? t("studio.runs.expectedChangedNoticeOne") : t("studio.runs.expectedChangedNotice", { count: changedCount })}
        </Notice>
      )}
      <div className="studio-case-filters" role="group" aria-label={t("studio.runs.filterLabel")}>
        {CASE_FILTERS.map((entry) => {
          const count = run.cases.filter(filterTests[entry]).length;
          if (entry !== "all" && count === 0 && filter !== entry) return null;
          return (
            <button key={entry} type="button" className="studio-chip" aria-pressed={filter === entry} onClick={() => setFilter(entry)}>
              {t(`studio.runs.filter.${entry}`)} <span className="studio-count">{count}</span>
            </button>
          );
        })}
      </div>
      {shown.length === 0 && <p className="studio-muted">{t("studio.runs.filterEmpty")}</p>}
      <ul className="studio-case-list">
        {shown.map((item) => {
          const key = caseKey(item);
          const current = review(item);
          const finished = item.status !== "en-attente" && item.status !== "en-cours";
          const open = openCase === key;
          const newExpected = currentExpected[key];
          const judgePending = judgingKeys.has(key);
          return (
            <li key={key} className={`studio-case is-${item.status}`}>
              <div className="studio-case-row">
                <button type="button" className="studio-case-head" aria-expanded={open} onClick={() => setOpenCase(open ? null : key)}>
                  <span className="studio-mono">{item.suite} · {item.id}</span>
                  <span className="studio-case-query">{item.requete}</span>
                  {newExpected !== undefined && <span className="studio-badge is-changed" title={t("studio.runs.expectedChangedHint")}>{t("studio.runs.expectedChanged")}</span>}
                  {missing.has(key) && <span className="studio-badge is-muted" title={t("studio.runs.caseMissingHint")}>{t("studio.runs.caseMissing")}</span>}
                  <span className={`studio-badge is-case-${item.status}`}>{t(`studio.runs.status.${item.status}`)}</span>
                  {current.verdict && <span className={`studio-badge is-verdict-${current.verdict}`}>{t(`studio.runs.verdict.${current.verdict}`)}</span>}
                  {item.judge && <span className={`studio-badge is-judge-verdict is-verdict-${item.judge.verdict}`} title={t("studio.judge.badgeHint")}>{t("studio.judge.badge", { verdict: t(`studio.runs.verdict.${item.judge.verdict}`) })}</span>}
                  {judgePending && <span className="studio-badge is-judge-verdict">{t("studio.judge.pending")}</span>}
                  {(item.attempts ?? 1) > 1 && <span className="studio-badge is-muted" title={t("studio.runs.attemptsHint")}>{t("studio.runs.attempts", { count: item.attempts ?? 1 })}</span>}
                  <span className="studio-muted">{formatDuration(item.durationMs)}</span>
                </button>
                {!state.active && isFailedCase(item) && (
                  <button type="button" className="studio-button is-rerun studio-case-retry" disabled={busy} title={t("studio.runs.retryCaseHint")} onClick={() => void retry([key], 0)}>
                    {t("studio.runs.retryCase")}
                  </button>
                )}
              </div>
              {open && (
                <div className="studio-case-body">
                  <div className="studio-case-columns">
                    <section>
                      <h3 className="studio-subtitle">{t("studio.runs.query")}</h3>
                      <p className="studio-prewrap">{item.requete}</p>
                      {item.contexte && (
                        <>
                          <h3 className="studio-subtitle">{t("studio.runs.context")}</h3>
                          <p className="studio-prewrap studio-context-cell">{item.contexte}</p>
                        </>
                      )}
                      {item.relances && (
                        <>
                          <h3 className="studio-subtitle">{t("studio.runs.followUps")}</h3>
                          <ol className="studio-follow-ups">{splitFollowUps(item.relances).map((text, index) => <li key={index}>{text}</li>)}</ol>
                        </>
                      )}
                      {missing.has(key) && <Notice kind="info">{t("studio.runs.caseMissingHint")}</Notice>}
                      {newExpected === undefined ? (
                        <>
                          <h3 className="studio-subtitle">{t("studio.runs.expected")}</h3>
                          <p className="studio-prewrap">{item.attendu || t("studio.runs.none")}</p>
                        </>
                      ) : (
                        <div className="studio-expected-tabs">
                          <div className="studio-tabs is-small" role="tablist" aria-label={t("studio.runs.expected")}>
                            {(["run", "current"] as const).map((tab) => (
                              <button
                                key={tab}
                                type="button"
                                role="tab"
                                className="studio-tab"
                                aria-selected={(expectedTab[key] ?? "run") === tab}
                                onClick={() => setExpectedTab((current) => ({ ...current, [key]: tab }))}
                              >
                                {tab === "run" ? t("studio.runs.expectedRun") : t("studio.runs.expectedCurrent")}
                              </button>
                            ))}
                            <span className="studio-badge is-changed">{t("studio.runs.expectedChanged")}</span>
                          </div>
                          {(expectedTab[key] ?? "run") === "run" ? (
                            <>
                              <p className="studio-hint">{t("studio.runs.expectedRunHint")}</p>
                              <p className="studio-prewrap">{item.attendu || t("studio.runs.none")}</p>
                            </>
                          ) : (
                            <div className="studio-expected-current">
                              <p className="studio-hint">{t("studio.runs.expectedCurrentHint")}</p>
                              <p className="studio-prewrap studio-diff">
                                {wordDiff(item.attendu, newExpected).map((part, index) => (
                                  part.kind === "same" ? <span key={index}>{part.text}</span>
                                    : part.kind === "added" ? <ins key={index}>{part.text}</ins>
                                      : <del key={index}>{part.text}</del>
                                ))}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                      {item.expectedUpdatedAt && <p className="studio-hint">{t("studio.runs.expectedUpdated", { date: formatStudioDate(item.expectedUpdatedAt, locale) })}</p>}
                      {item.sources && (<><h3 className="studio-subtitle">{t("studio.runs.sources")}</h3><p className="studio-prewrap">{item.sources}</p></>)}
                    </section>
                    <section>
                      <h3 className="studio-subtitle">{t("studio.runs.answer")}</h3>
                      {item.error && <Notice kind="error">{caseError(item.error)}</Notice>}
                      {item.relances && finished && (
                        <p className="studio-hint">{t("studio.runs.turnsPlayed", { played: item.turnsPlayed ?? 0, total: splitFollowUps(item.relances).length + 1 })}</p>
                      )}
                      {(item.exchange?.length ?? 0) > 1 ? (
                        <ol className="studio-exchange">
                          {item.exchange!.map((turn, index) => (
                            <li key={index}>
                              <p className="studio-exchange-user"><strong>{t("studio.runs.turnUser", { n: index + 1 })}</strong> {splitContextBlock(turn.user).context !== null && <span className="studio-badge is-muted">{t("studio.chat.contextAttached")}</span>} {splitContextBlock(turn.user).message}</p>
                              {turn.answer ? <div className="studio-answer"><MarkdownBody>{turn.answer}</MarkdownBody></div> : <p className="studio-muted">{t("studio.runs.noAnswer")}</p>}
                            </li>
                          ))}
                        </ol>
                      ) : item.answer ? <div className="studio-answer"><MarkdownBody>{item.answer}</MarkdownBody></div> : !item.error && <p className="studio-muted">{finished ? t("studio.runs.noAnswer") : t("studio.runs.waiting")}</p>}
                    </section>
                  </div>
                  {item.mermaid && item.mermaid.length > 0 && (
                    <p className={`studio-hint${item.mermaid.some((check) => check.status === "erreur") ? " is-error" : ""}`} title={item.mermaid.filter((check) => check.error).map((check) => check.error).join("\n") || undefined}>
                      {t("studio.runs.mermaidChecks", { ok: item.mermaid.filter((check) => check.status === "rendu").length, ko: item.mermaid.filter((check) => check.status === "erreur").length })}
                    </p>
                  )}
                  {item.retriedAt && (
                    <p className="studio-hint">{t("studio.runs.retried", { count: item.attempts ?? 2, date: formatStudioDate(item.retriedAt, locale), by: item.retriedBy ?? "" })}</p>
                  )}
                  {item.packCommit && <Notice kind="warning">{t("studio.runs.retriedOtherVersion", { version: item.packCommit, campaign: run.packCommit })}</Notice>}
                  {item.toolCalls && item.toolCalls.length > 0 && (
                    <section>
                      <h3 className="studio-subtitle">{t("studio.runs.toolCalls", { count: item.toolCalls.length })}</h3>
                      {item.toolCalls.map((call, index) => (
                        <details key={index} className="studio-tool-call">
                          <summary>
                            <span className="studio-mono">{call.name}</span>
                            {call.blocked ? <span className="studio-badge is-warning">{t("studio.runs.blocked")}</span> : call.isError && <span className="studio-badge is-error">{t("studio.runs.toolError")}</span>}
                          </summary>
                          {call.blocked && <p className="studio-hint">{t("studio.runs.blockedHint")}</p>}
                          <pre className="studio-pre">{call.input}</pre>
                          <pre className="studio-pre">{call.result}</pre>
                        </details>
                      ))}
                    </section>
                  )}
                  {(item.judge || judgePending) && (
                    <JudgePanel opinion={item.judge} pending={judgePending} onAdopt={(opinion) => adopt(item, opinion)} />
                  )}
                  {finished && (
                    <section className="studio-review">
                      <h3 className="studio-subtitle">{t("studio.runs.yourVerdict")}</h3>
                      <div className="studio-segmented" role="group" aria-label={t("studio.runs.verdictLabel")}>
                        {VERDICTS.map((verdict) => (
                          <button key={verdict} type="button" aria-pressed={current.verdict === verdict} onClick={() => setReview(item, { verdict: current.verdict === verdict ? null : verdict })}>
                            {t(`studio.runs.verdict.${verdict}`)}
                          </button>
                        ))}
                      </div>
                      <label className="studio-visually-hidden" htmlFor={`studio-comment-${key}`}>{t("studio.runs.comment")}</label>
                      <textarea id={`studio-comment-${key}`} className="studio-textarea" rows={2} maxLength={2000} placeholder={t("studio.runs.comment")} value={current.comment} onChange={(event) => setReview(item, { comment: event.target.value })} />
                      {item.reviewedBy && <p className="studio-hint">{t("studio.runs.reviewedBy", { by: item.reviewedBy, date: formatStudioDate(item.reviewedAt, locale) })}</p>}
                    </section>
                  )}
                  {finished && (
                    <div className="studio-case-actions">
                      {!state.active && (
                        <button
                          type="button"
                          className="studio-button is-rerun"
                          disabled={busy}
                          title={newExpected !== undefined ? t("studio.runs.retryCaseExpectedHint") : t("studio.runs.retryCaseHint")}
                          onClick={() => void retry([key], item.verdict || item.comment ? 1 : 0)}
                        >
                          {t("studio.runs.retryCase")}
                        </button>
                      )}
                      {isJudgeableCase(item) && (
                        <button
                          type="button"
                          className="studio-button is-ai"
                          disabled={judgePending || Boolean(judging?.batch)}
                          title={t("studio.judge.intro")}
                          onClick={() => void askJudge(key)}
                        >
                          {judgePending ? t("studio.judge.pending") : item.judge ? t("studio.judge.askAgain") : t("studio.judge.ask")}
                        </button>
                      )}
                      {item.sessionId && <a className="studio-button" href={`/?session=${encodeURIComponent(item.sessionId)}`} target="_blank" rel="noreferrer">{t("studio.runs.openSession")}</a>}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="studio-savebar">
        <span className={`studio-dirty${dirty ? " is-dirty" : ""}`} aria-live="polite">
          {dirty ? t("studio.runs.unsavedVerdicts", { count: changes.length }) : saved ? t("studio.runs.verdictsSaved") : t("studio.runs.reviewHint")}
        </span>
        <button type="button" className="studio-button is-primary" disabled={!dirty || busy} onClick={() => void saveVerdicts()}>{t("studio.runs.saveVerdicts")}</button>
      </div>
    </div>
  );
}

function DeleteRunDialog({ packId, run, onClose, onDeleted }: { packId: string; run: RunFile; onClose: () => void; onDeleted: () => void }) {
  const { t, locale } = useI18n();
  const [sessions, setSessions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionCount = new Set(run.cases.map((item) => item.sessionId).filter(Boolean)).size;
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await studioFetch(`${runPath(packId, run.runId)}${sessions ? "?sessions=1" : ""}`, { method: "DELETE" });
      onDeleted();
    } catch (cause) {
      setError(errorMessage(cause, t));
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={t("studio.runs.deleteTitle", { model: run.model.id, date: formatStudioDate(run.startedAt, locale) })}
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="studio-button" onClick={onClose}>{t("studio.common.cancel")}</button>
          <button type="button" className="studio-button is-danger" disabled={busy} onClick={() => void submit()}>{t("studio.runs.delete")}</button>
        </>
      )}
    >
      <p>{t("studio.runs.deleteMessage", { count: run.cases.length })}</p>
      {sessionCount > 0 && (
        <label className="studio-check-row">
          <input type="checkbox" checked={sessions} onChange={(event) => setSessions(event.target.checked)} />
          <span>{t("studio.runs.deleteSessions", { count: sessionCount })}</span>
        </label>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </Dialog>
  );
}
