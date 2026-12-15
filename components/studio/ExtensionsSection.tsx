"use client";

import { useCallback, useEffect, useState } from "react";
import { CodeBlock } from "@/components/MermaidBlock";
import { useI18n } from "@/hooks/useI18n";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import type { PackExtension } from "@/lib/studio/extensions";
import type { PackDetails } from "@/lib/studio/types";
import { Notice } from "./StudioUi";

// « Extensions » (STUDIO-NOTES §26): the pack's Pi extensions, read-only, as pi
// loads them, with what their code says about the pack's tests. Edited outside
// the Studio, then kept with « Modifié en dehors du Studio ».

const LANGUAGES: Record<string, string> = { ts: "typescript", mts: "typescript", cts: "typescript", js: "javascript", mjs: "javascript", cjs: "javascript", json: "json", md: "markdown" };

function languageOf(path: string): string {
  return LANGUAGES[path.split(".").pop()?.toLowerCase() ?? ""] ?? "text";
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} o` : `${Math.round(bytes / 1024)} Ko`;
}

export function ExtensionsSection({ packId, pack, item, onSelect }: {
  packId: string;
  pack: PackDetails;
  item: string | null;
  onSelect: (name: string) => void;
}) {
  const { t } = useI18n();
  const [extensions, setExtensions] = useState<PackExtension[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [content, setContent] = useState<{ path: string; text: string } | { path: string; error: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setExtensions((await studioFetch<{ extensions: PackExtension[] }>(packPath(packId, "/extensions"))).extensions);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, t]);
  useEffect(() => { void load(); }, [load, pack.updatedAt, pack.externalChanges.length]);

  const selected = extensions?.find((extension) => extension.name === item) ?? extensions?.[0] ?? null;
  useEffect(() => { setOpenFile(selected?.entry ?? null); }, [selected?.name, selected?.entry]);
  useEffect(() => {
    if (!openFile) {
      setContent(null);
      return;
    }
    let cancelled = false;
    studioFetch<{ file: { path: string; content: string } }>(packPath(packId, `/extensions?path=${encodeURIComponent(openFile)}`))
      .then((data) => { if (!cancelled) setContent({ path: openFile, text: data.file.content }); })
      .catch((cause) => { if (!cancelled) setContent({ path: openFile, error: errorMessage(cause, t) }); });
    return () => { cancelled = true; };
  }, [openFile, packId, t]);

  return (
    <div className="studio-section">
      <header className="studio-section-header">
        <h2 className="studio-title">{t("studio.nav.extensions")}</h2>
        <p className="studio-muted">{t("studio.extensions.intro")}</p>
      </header>
      {error && <Notice kind="error">{error}</Notice>}
      {!pack.piLoadsProject && <Notice kind="warning">{t("studio.extensions.notTrusted")}</Notice>}
      {extensions === null && !error && <p className="studio-muted">{t("studio.common.loading")}</p>}
      {extensions?.length === 0 && (
        <div className="studio-empty"><p>{t("studio.extensions.none")}</p></div>
      )}
      {extensions && extensions.length > 0 && selected && (
        <div className="studio-split">
          <aside className="studio-list-pane" aria-label={t("studio.nav.extensions")}>
            <ul className="studio-item-list">
              {extensions.map((extension) => (
                <li key={extension.name}>
                  <button
                    type="button"
                    className={`studio-item${extension.name === selected.name ? " is-selected" : ""}`}
                    aria-current={extension.name === selected.name ? "true" : undefined}
                    onClick={() => onSelect(extension.name)}
                  >
                    <span className="studio-item-title studio-mono">{extension.name}</span>
                    <span className={`studio-badge${extension.loaded ? " is-verdict-ok" : " is-muted"}`}>
                      {extension.loaded ? t("studio.extensions.loaded") : t("studio.extensions.ignored")}
                    </span>
                    <span className="studio-item-sub">
                      {t(extension.kind === "folder" ? "studio.extensions.folder" : "studio.extensions.file", { count: extension.files.length })}
                      {extension.notes.some((note) => note !== "notLoaded") ? ` · ${t("studio.extensions.notesCount", { count: extension.notes.filter((note) => note !== "notLoaded").length })}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>
          <div className="studio-detail-pane studio-section">
            <header className="studio-section-header">
              <h3 className="studio-subtitle studio-mono">{selected.name}</h3>
              <p className="studio-hint">
                {selected.loaded ? t("studio.extensions.entry", { path: `.pi/extensions/${selected.entry}` }) : t("studio.extensions.notLoaded")}
              </p>
            </header>
            {selected.notes.filter((note) => note !== "notLoaded").map((note) => (
              <Notice key={note} kind={note === "inlineSecret" ? "error" : "warning"}>{t(`studio.extensions.note.${note}`)}</Notice>
            ))}
            {(selected.tools.length > 0 || selected.commands.length > 0) && (
              <div className="studio-card">
                {selected.tools.length > 0 && (
                  <p><strong>{t("studio.extensions.tools")}</strong> {selected.tools.map((name) => <code key={name} className="studio-mono studio-extension-name">{name}</code>)}</p>
                )}
                {selected.commands.length > 0 && (
                  <p><strong>{t("studio.extensions.commands")}</strong> {selected.commands.map((name) => <code key={name} className="studio-mono studio-extension-name">/{name}</code>)}</p>
                )}
                <p className="studio-hint">{t("studio.extensions.fromCode")}</p>
              </div>
            )}
            <ul className="studio-plain-list studio-file-list">
              {selected.files.map((file) => (
                <li key={file.path}>
                  <button
                    type="button"
                    className={`studio-file-row${openFile === file.path ? " is-selected" : ""}`}
                    aria-expanded={openFile === file.path}
                    disabled={!file.text}
                    onClick={() => setOpenFile(openFile === file.path ? null : file.path)}
                  >
                    <span className="studio-mono">{file.path}</span>
                    {file.path === selected.entry && <span className="studio-badge is-muted">{t("studio.extensions.entryBadge")}</span>}
                    <span className="studio-hint">{formatSize(file.size)}{file.text ? "" : ` · ${t("studio.skills.fileBinary")}`}</span>
                  </button>
                </li>
              ))}
            </ul>
            {content && content.path === openFile && (
              "error" in content
                ? <Notice kind="error">{content.error}</Notice>
                : <div className="studio-extension-code"><CodeBlock code={content.text} lang={languageOf(content.path)} /></div>
            )}
            <p className="studio-hint">{t("studio.extensions.editHint")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
