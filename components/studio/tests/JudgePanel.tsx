"use client";

import { useI18n } from "@/hooks/useI18n";
import type { JudgeOpinion } from "@/lib/studio/tests/run-types";
import { formatStudioDate } from "../StudioUi";

// « Avis du juge IA » in a campaign case (STUDIO-NOTES §22): advice next to
// the tester's verdict, never in its place.

export function JudgePanel({ opinion, pending, disabled, onAsk, onAdopt }: {
  opinion?: JudgeOpinion;
  pending: boolean;
  disabled: boolean;
  onAsk: () => void;
  onAdopt: (opinion: JudgeOpinion) => void;
}) {
  const { t, locale } = useI18n();
  const ask = (
    <button type="button" className="studio-button" disabled={disabled || pending} onClick={onAsk}>
      {pending ? t("studio.judge.pending") : opinion ? t("studio.judge.askAgain") : t("studio.judge.ask")}
    </button>
  );
  if (!opinion) {
    return (
      <section className="studio-judge is-empty">
        <div className="studio-judge-head">
          <h3 className="studio-subtitle">{t("studio.judge.title")}</h3>
          {ask}
        </div>
        <p className="studio-hint">{pending ? t("studio.judge.pendingHint") : t("studio.judge.intro")}</p>
      </section>
    );
  }
  const expected = [
    ["matched", opinion.expected.matched],
    ["missing", opinion.expected.missing],
    ["wrong", opinion.expected.wrong],
  ] as const;
  return (
    <section className="studio-judge">
      <div className="studio-judge-head">
        <h3 className="studio-subtitle">{t("studio.judge.title")}</h3>
        <span className={`studio-badge is-verdict-${opinion.verdict}`}>{t("studio.judge.proposes", { verdict: t(`studio.runs.verdict.${opinion.verdict}`) })}</span>
        <span className="studio-hint">{t("studio.judge.meta", { model: opinion.model, date: formatStudioDate(opinion.at, locale), by: opinion.by })}</span>
      </div>
      {opinion.summary && <p>{opinion.summary}</p>}
      <div className="studio-judge-diagnostic">
        <strong>{t("studio.judge.diagnostic")}</strong>{" "}
        <span className={`studio-badge${opinion.diagnostic.source === "aucun-probleme" ? " is-verdict-ok" : " is-warning"}`}>{t(`studio.judge.source.${opinion.diagnostic.source}`)}</span>
        {opinion.diagnostic.explanation && <p>{opinion.diagnostic.explanation}</p>}
      </div>
      {expected.some(([, items]) => items.length > 0) && (
        <div className="studio-judge-expected">
          {expected.map(([kind, items]) => items.length > 0 && (
            <div key={kind}>
              <strong>{t(`studio.judge.expected.${kind}`)}</strong>
              <ul>{items.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
      <details>
        <summary>{t("studio.judge.criteria")}</summary>
        <table className="studio-table">
          <tbody>
            {opinion.criteria.map((criterion) => (
              <tr key={criterion.id}>
                <th scope="row">{t(`studio.grid.${criterion.id}.name`)}</th>
                <td><span className={`studio-badge is-judge-${criterion.state}`}>{t(`studio.judge.state.${criterion.state}`)}</span></td>
                <td>{criterion.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="studio-list-actions">
        <button type="button" className="studio-button" onClick={() => onAdopt(opinion)}>{t("studio.judge.adopt")}</button>
        {ask}
      </div>
      <p className="studio-hint">{t("studio.judge.advice")}</p>
    </section>
  );
}
