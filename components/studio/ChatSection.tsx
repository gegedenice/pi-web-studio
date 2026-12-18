"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChatWindow } from "@/components/ChatWindow";
import { useI18n } from "@/hooks/useI18n";
import type { PackChat } from "@/lib/studio/chat";
import { errorMessage, packPath, studioFetch } from "@/lib/studio/client";
import type { SessionInfo } from "@/lib/types";
import { contextBlock, splitContextBlock, withContext } from "@/lib/studio/user-context";
import { ConfirmDialog, formatStudioDate, Notice } from "./StudioUi";
import { type SavedContext, UserContextPanel } from "./UserContextPanel";
import { UsageEvaluationPanel } from "./usage/UsageEvaluationPanel";
import type { ChatEvaluationState } from "@/lib/studio/usage/types";

// Spec S1: the context version each conversation last received, per browser.
const SENT_KEY = "pi-studio-context-sent";
const SENT_MAX = 300;

function readSent(): Record<string, string> {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(SENT_KEY) ?? "{}");
    return data && typeof data === "object" ? data as Record<string, string> : {};
  } catch {
    return {};
  }
}

function markSent(sessionId: string, version: string): void {
  try {
    const entries = Object.entries({ ...readSent(), [sessionId]: version }).slice(-SENT_MAX);
    window.localStorage.setItem(SENT_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // remembered for this page only: the block may go once more
  }
}

// « Discuter » (STUDIO-NOTES §19.3): the pack's conversations on the left,
// pi-web's own chat on the right. The Studio starts each conversation (the
// pack's folder, test tools and default model); pi-web's chat does the rest:
// streaming, tool cards, extension dialogs, model choice.

const LIST_REFRESH_MS = 5000;

function chatTitle(chat: PackChat, fallback: string): string {
  // The first message without the « Mon contexte » block it may carry (spec S1).
  const message = splitContextBlock(chat.firstMessage).message.trim();
  // Cut in the list before the block's end: no title from it.
  if (message.startsWith("<contexte_usager>")) return fallback;
  return message.split("\n")[0]?.slice(0, 80) || fallback;
}

export function ChatSection({ packId, item, onSelect }: {
  packId: string;
  item: string | null;
  onSelect: (chatId: string | null) => void;
}) {
  const { t, locale } = useI18n();
  const [chats, setChats] = useState<PackChat[] | null>(null);
  // Usage tests (STUDIO-NOTES §27): each conversation's evaluations, and the panel.
  const [evaluations, setEvaluations] = useState<Record<string, ChatEvaluationState>>({});
  const [evaluating, setEvaluating] = useState(false);
  const [packDir, setPackDir] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState<PackChat | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  // The conversation just started: shown before the list knows it.
  const [fresh, setFresh] = useState<PackChat | null>(null);
  // « Mon contexte » (spec S1): the person's, from the server.
  const [userContext, setUserContext] = useState<SavedContext | null>(null);
  useEffect(() => {
    studioFetch<SavedContext>("/me/context").then(setUserContext, () => setUserContext({ context: {}, updatedAt: null }));
  }, []);
  /**
   * The block goes with the first message of a conversation and with the next
   * message after each change of the context; nothing when it is empty.
   */
  const prepareFor = useCallback((sessionId: string) => (message: string) => {
    if (!userContext || !contextBlock(userContext.context)) return message;
    const version = userContext.updatedAt ?? "initial";
    if (readSent()[sessionId] === version) return message;
    markSent(sessionId, version);
    return withContext(message, userContext.context);
  }, [userContext]);

  const load = useCallback(async () => {
    try {
      const data = await studioFetch<{ chats: PackChat[]; dir: string; evaluations?: Record<string, ChatEvaluationState> }>(packPath(packId, "/chats"));
      setChats(data.chats);
      setEvaluations(data.evaluations ?? {});
      setPackDir(data.dir);
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [packId, t]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), LIST_REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const { chat } = await studioFetch<{ chat: PackChat & { cwd: string } }>(packPath(packId, "/chats"), { method: "POST", body: {} });
      setPackDir(chat.cwd);
      setFresh(chat);
      onSelect(chat.id);
      void load();
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setStarting(false);
    }
  };

  const remove = async (chat: PackChat) => {
    setDeleteBusy(true);
    try {
      await studioFetch(packPath(packId, `/chats/${encodeURIComponent(chat.id)}`), { method: "DELETE" });
      setDeleting(null);
      if (item === chat.id) onSelect(null);
      if (fresh?.id === chat.id) setFresh(null);
      await load();
    } catch (cause) {
      setError(errorMessage(cause, t));
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const listed = useMemo(() => {
    const list = chats ?? [];
    return fresh && !list.some((chat) => chat.id === fresh.id) ? [fresh, ...list] : list;
  }, [chats, fresh]);
  const selected = listed.find((chat) => chat.id === item) ?? null;

  // What pi-web's chat needs to open an existing session.
  const session: SessionInfo | null = useMemo(() => selected && packDir ? {
    id: selected.id,
    path: "",
    cwd: packDir,
    name: `[chat] ${selected.name}`,
    created: selected.created,
    modified: selected.modified,
    messageCount: selected.messageCount,
    firstMessage: selected.firstMessage,
    transient: selected.transient,
  } : null, [selected, packDir]);

  const piWebHref = selected ? `/?pi-web&session=${encodeURIComponent(selected.id)}` : null;

  return (
    <div className="studio-section studio-chat-section">
      <header className="studio-section-header is-row">
        <div>
          <h2 className="studio-title">{t("studio.nav.chat")}</h2>
          <p className="studio-muted">{t("studio.chat.intro")}</p>
        </div>
        <div className="studio-list-actions">
          {selected && selected.messageCount > 0 && !selected.transient && (
            <button type="button" className={`studio-button${evaluations[selected.id]?.mine ? "" : " is-usage"}`} aria-pressed={evaluating} onClick={() => setEvaluating((value) => !value)}>
              {evaluations[selected.id]?.mine ? t("studio.usage.editMine") : t("studio.usage.evaluate")}
            </button>
          )}
          {piWebHref && (
            // A plain link: a page load is what tells the Studio pi-web was chosen (lib/studio/home.ts).
            <a className="studio-button" href={piWebHref} target="_blank" rel="noreferrer">{t("studio.chat.openInPiWeb")}</a>
          )}
          <button type="button" className="studio-button is-primary" disabled={starting} onClick={() => void start()}>
            {starting ? t("studio.chat.starting") : t("studio.chat.new")}
          </button>
        </div>
      </header>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="studio-chat-layout">
        <aside className="studio-chat-list" aria-label={t("studio.chat.list")}>
          {chats === null && !fresh && <p className="studio-muted">{t("studio.common.loading")}</p>}
          {chats !== null && listed.length === 0 && <p className="studio-muted">{t("studio.chat.none")}</p>}
          <ul className="studio-plain-list">
            {listed.map((chat) => (
              <li key={chat.id} className={`studio-chat-row${chat.id === item ? " is-selected" : ""}`}>
                <button type="button" className="studio-chat-open" aria-current={chat.id === item ? "true" : undefined} onClick={() => onSelect(chat.id)}>
                  <span className="studio-chat-title">{chatTitle(chat, t("studio.chat.untitled"))}</span>
                  <span className="studio-hint">
                    {formatStudioDate(chat.modified, locale)}
                    {evaluations[chat.id] && (
                      <span className={`studio-badge ${evaluations[chat.id].blocking ? "is-verdict-ko" : "is-muted"} studio-usage-badge`} title={t("studio.usage.badgeHint", { count: evaluations[chat.id].count })}>
                        {evaluations[chat.id].blocking ? t("studio.usage.badgeBlocking") : t("studio.usage.badgeEvaluated", { count: evaluations[chat.id].count })}
                      </span>
                    )}
                  </span>
                </button>
                <button type="button" className="studio-icon-button" title={t("studio.chat.delete")} aria-label={t("studio.chat.delete")} onClick={() => setDeleting(chat)}>×</button>
              </li>
            ))}
          </ul>
        </aside>
        <div className="studio-chat-pane">
          {session ? (
            <div className="studio-chat-window">
              <ChatWindow
                key={session.id}
                session={session}
                newSessionCwd={null}
                newSessionDraftKey={null}
                prepareMessage={prepareFor(session.id)}
                composerAccessory={<UserContextPanel saved={userContext} onSaved={setUserContext} />}
              />
              {evaluating && (
                <UsageEvaluationPanel key={session.id} packId={packId} sessionId={session.id} onClose={() => setEvaluating(false)} onSaved={() => void load()} />
              )}
            </div>
          ) : (
            <div className="studio-empty">
              <p>{t("studio.chat.empty")}</p>
              <button type="button" className="studio-button is-primary" disabled={starting} onClick={() => void start()}>{t("studio.chat.new")}</button>
            </div>
          )}
        </div>
      </div>
      {deleting && (
        <ConfirmDialog
          title={t("studio.chat.deleteTitle")}
          message={t("studio.chat.deleteMessage", { name: chatTitle(deleting, t("studio.chat.untitled")) })}
          confirmLabel={t("studio.chat.delete")}
          danger
          busy={deleteBusy}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
