import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
  MessageSquarePlus,
  RefreshCw,
  Search,
  Send,
  Signal,
  SignalZero,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { api, apiErrorMessage } from "../../api/client";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTrigger,
} from "../../components/ui/dialog";
import { controlClass } from "../../components/ui/control";
import { cn, initials } from "../../lib/utils";
import { useSessionStore } from "../../stores/session-store";
import { useMessaging } from "./messaging-context";
import type {
  ConversationMessage,
  ConversationSummary,
  CursorPage,
  MessageHistoryPage,
  MessagingDirectory,
  OutboxMessage,
} from "./messaging-types";

export function MessagesPage() {
  const user = useSessionStore((state) => state.user)!;
  const queryClient = useQueryClient();
  const {
    status,
    onlineUserIds,
    typingUserIds,
    sendTyping,
    sendMessage,
    retryMessage,
    outboxMessages,
    setActiveConversation,
  } = useMessaging();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [composer, setComposer] = useState("");
  const typingTimer = useRef<number | undefined>(undefined);
  const messageEnd = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  const conversations = useInfiniteQuery({
    queryKey: ["messaging", "conversations"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) =>
      (
        await api.get<CursorPage<ConversationSummary>>(
          "/messaging/conversations",
          { params: { cursor: pageParam ?? undefined, limit: 30 } },
        )
      ).data,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const loadedConversations = useMemo(
    () => conversations.data?.pages.flatMap((page) => page.data) ?? [],
    [conversations.data],
  );
  const filteredConversations = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return loadedConversations;
    return loadedConversations.filter((conversation) =>
      [
        conversation.title,
        conversation.latestMessage?.body,
        ...conversation.participants.map(
          (participant) =>
            `${participant.firstName} ${participant.lastName} ${participant.email}`,
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [loadedConversations, search]);
  const selected = loadedConversations.find((entry) => entry.id === selectedId);

  const history = useInfiniteQuery({
    queryKey: ["messaging", "history", selectedId],
    enabled: Boolean(selectedId),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) =>
      (
        await api.get<MessageHistoryPage>(
          `/messaging/conversations/${selectedId}/messages`,
          { params: { cursor: pageParam ?? undefined, limit: 40 } },
        )
      ).data,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
  const serverMessages = useMemo(
    () =>
      (history.data?.pages.flatMap((page) => page.data) ?? [])
        .filter(
          (message, index, rows) =>
            rows.findIndex((candidate) => candidate.id === message.id) ===
            index,
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [history.data],
  );
  const visibleOptimistic = outboxMessages(selectedId ?? "").filter(
    (pending) =>
      !serverMessages.some(
        (message) => message.clientMessageId === pending.clientMessageId,
      ),
  );

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ block: "end" });
  }, [selectedId, serverMessages.length, visibleOptimistic.length]);

  useEffect(() => {
    setActiveConversation(selectedId);
    return () => setActiveConversation(null);
  }, [selectedId, setActiveConversation]);

  useEffect(() => {
    const last = serverMessages.at(-1);
    if (!selectedId || !last || last.sender.id === user.id) return;
    void api
      .patch(`/messaging/conversations/${selectedId}/read`, {
        messageId: last.id,
      })
      .then(() => {
        const clearedUnread = selected?.unreadCount ?? 0;
        queryClient.setQueryData<{ count: number }>(
          ["messaging", "unread"],
          (current) => ({
            count: Math.max(0, (current?.count ?? 0) - clearedUnread),
          }),
        );
        queryClient.setQueryData<InfiniteData<CursorPage<ConversationSummary>>>(
          ["messaging", "conversations"],
          (current) =>
            current
              ? {
                  ...current,
                  pages: current.pages.map((page) => ({
                    ...page,
                    data: page.data.map((conversation) =>
                      conversation.id === selectedId
                        ? { ...conversation, unreadCount: 0 }
                        : conversation,
                    ),
                  })),
                }
              : current,
        );
      })
      .catch(() => undefined);
  }, [queryClient, selected?.unreadCount, selectedId, serverMessages, user.id]);

  useEffect(
    () => () => {
      window.clearTimeout(typingTimer.current);
      if (selectedId) sendTyping(selectedId, false);
    },
    [selectedId, sendTyping],
  );

  function submitMessage(event: FormEvent) {
    event.preventDefault();
    const body = composer.trim();
    if (!body || !selectedId) return;
    sendMessage(selectedId, body);
    setComposer("");
    if (composerRef.current) composerRef.current.style.height = "auto";
    sendTyping(selectedId, false);
    window.clearTimeout(typingTimer.current);
  }

  function composerChanged(value: string) {
    setComposer(value);
    if (!selectedId) return;
    sendTyping(selectedId, Boolean(value.trim()));
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(
      () => sendTyping(selectedId, false),
      2500,
    );
  }

  function resizeComposer(textarea: HTMLTextAreaElement) {
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 192)}px`;
    textarea.style.overflowY = textarea.scrollHeight > 192 ? "auto" : "hidden";
  }

  const typingNames = typingUserIds(selectedId ?? "")
    .map((id) => selected?.participants.find((person) => person.id === id))
    .filter(Boolean)
    .map((person) => person!.firstName);

  return (
    <div className="h-full min-h-0">
      <div className="messaging-frame grid h-full min-h-0 overflow-hidden rounded-lg border border-[#c7d5de] bg-white shadow-[0_12px_36px_rgba(23,59,87,.06)] lg:grid-cols-[310px_minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_240px]">
        <section
          className={cn(
            "min-h-0 grid-rows-[auto_minmax(0,1fr)] border-r border-[#d7e1e8] bg-[#f9fbfc]",
            selectedId && "hidden lg:block",
            !selectedId && "grid",
            selectedId && "lg:grid",
          )}
          aria-label="Conversations"
        >
          <div className="border-b border-[#d7e1e8] p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="equipment-label text-[#667987]">
                  Workspace signal
                </p>
                <h1 className="mt-1 text-xl font-medium text-[#173b57]">
                  Messages
                </h1>
              </div>
              {user.permissions.includes("conversation.create") ? (
                <NewConversationDialog
                  compact
                  onCreated={(conversation) => {
                    setSelectedId(conversation.id);
                    void queryClient.invalidateQueries({
                      queryKey: ["messaging", "conversations"],
                    });
                  }}
                />
              ) : (
                <ConnectionState status={status} />
              )}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <label className="relative min-w-0 flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#7b8f9e]"
                />
                <span className="sr-only">Search conversations</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Find a conversation"
                  className={cn(controlClass, "pl-9")}
                />
              </label>
              <ConnectionState status={status} />
            </div>
          </div>
          {conversations.isPending ? (
            <ListState icon={LoaderCircle} label="Loading conversations" spin />
          ) : conversations.isError ? (
            <ListState
              icon={CircleAlert}
              label="Conversations could not be loaded"
              action={() => void conversations.refetch()}
            />
          ) : filteredConversations.length ? (
            <div className="min-h-0 overflow-y-auto">
              {filteredConversations.map((conversation) => (
                <ConversationRow
                  key={conversation.id}
                  conversation={conversation}
                  selected={conversation.id === selectedId}
                  currentUserId={user.id}
                  onlineUserIds={onlineUserIds}
                  onSelect={() => setSelectedId(conversation.id)}
                />
              ))}
              {conversations.hasNextPage && (
                <div className="p-3 text-center">
                  <Button
                    variant="quiet"
                    size="sm"
                    onClick={() => void conversations.fetchNextPage()}
                    disabled={conversations.isFetchingNextPage}
                  >
                    <ChevronDown size={15} />
                    Load older conversations
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <ListState
              icon={MessageSquarePlus}
              label={search ? "No conversations match" : "No conversations yet"}
            />
          )}
        </section>

        <section
          className={cn(
            "min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)_auto]",
            selectedId ? "grid" : "hidden lg:grid",
          )}
          aria-label="Active conversation"
        >
          {selected ? (
            <>
              <header className="flex min-h-[68px] items-center gap-3 border-b border-[#d7e1e8] px-4">
                <Button
                  variant="quiet"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Back to conversations"
                  onClick={() => setSelectedId(null)}
                >
                  <ArrowLeft size={18} />
                </Button>
                <Avatar label={selected.title} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[15px] font-medium text-[#173b57]">
                    {selected.title}
                  </h2>
                  <p className="mt-0.5 truncate text-[11px] text-[#667987]">
                    {selected.type === "group"
                      ? `${selected.participants.length} people`
                      : onlineUserIds.has(
                            selected.participants.find(
                              (person) => person.id !== user.id,
                            )?.id ?? "",
                          )
                        ? "Online now"
                        : "Not currently connected"}
                  </p>
                </div>
                <ConnectionState status={status} verbose />
              </header>
              <div className="min-h-0 overflow-y-auto bg-[linear-gradient(180deg,#f9fbfc_0,#fff_140px)] px-4 py-5 sm:px-6">
                {history.hasNextPage && (
                  <div className="mb-5 text-center">
                    <Button
                      variant="quiet"
                      size="sm"
                      onClick={() => void history.fetchNextPage()}
                    >
                      Load earlier messages
                    </Button>
                  </div>
                )}
                {history.isPending ? (
                  <ListState
                    icon={LoaderCircle}
                    label="Loading messages"
                    spin
                  />
                ) : history.isError ? (
                  <ListState
                    icon={CircleAlert}
                    label="Messages could not be loaded"
                    action={() => void history.refetch()}
                  />
                ) : serverMessages.length || visibleOptimistic.length ? (
                  <div
                    className="space-y-3"
                    role="log"
                    aria-live="polite"
                    aria-label={`Messages in ${selected.title}`}
                  >
                    {serverMessages.map((message) => (
                      <MessageBubble
                        key={message.id}
                        message={message}
                        mine={message.sender.id === user.id}
                      />
                    ))}
                    {visibleOptimistic.map((message) => (
                      <OptimisticBubble
                        key={message.clientMessageId}
                        message={message}
                        onRetry={() => retryMessage(message.clientMessageId)}
                      />
                    ))}
                    <div ref={messageEnd} />
                  </div>
                ) : (
                  <div className="mx-auto mt-24 max-w-sm text-center">
                    <div className="mx-auto grid size-11 place-items-center rounded-full border border-[#9bc8d2] bg-[#e5f4f6] text-[#246d7e]">
                      <Signal size={19} />
                    </div>
                    <h3 className="mt-3 text-base font-medium">
                      Open the signal
                    </h3>
                    <p className="mt-1 text-[13px] text-[#667987]">
                      Send the first message to start this persistent workspace
                      conversation.
                    </p>
                  </div>
                )}
              </div>
              <footer className="border-t border-[#d7e1e8] bg-white p-3 sm:p-4">
                <div className="mb-2 flex min-h-4 items-center justify-between gap-3 text-[11px]">
                  <span className="text-[#4f8795]" aria-live="polite">
                    {typingNames.length
                      ? `${typingNames.join(", ")} ${typingNames.length === 1 ? "is" : "are"} typing…`
                      : status !== "connected"
                        ? "Queued messages will send when the signal is live."
                        : "Live delivery is connected."}
                  </span>
                  <span className="hidden shrink-0 text-[#7b8f9e] sm:inline">
                    Ctrl/⌘ + Enter to send
                  </span>
                </div>
                <form
                  onSubmit={submitMessage}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2"
                >
                  <label className="flex items-end">
                    <span className="sr-only">Message {selected.title}</span>
                    <textarea
                      ref={composerRef}
                      value={composer}
                      onChange={(event) => {
                        composerChanged(event.target.value);
                        resizeComposer(event.currentTarget);
                      }}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          (event.ctrlKey || event.metaKey)
                        ) {
                          event.preventDefault();
                          event.currentTarget.form?.requestSubmit();
                        }
                      }}
                      rows={3}
                      maxLength={4000}
                      placeholder="Write a detailed message"
                      className={cn(
                        controlClass,
                        "max-h-48 min-h-[76px] resize-none overflow-y-hidden py-2.5 leading-5",
                      )}
                    />
                  </label>
                  <Button
                    type="submit"
                    size="icon"
                    className="size-11 self-end"
                    disabled={
                      !composer.trim() ||
                      !user.permissions.includes("message.send")
                    }
                    aria-label="Send message"
                  >
                    <Send size={17} />
                  </Button>
                </form>
              </footer>
            </>
          ) : (
            <ListState icon={Signal} label="Select a conversation" />
          )}
        </section>

        <aside className="hidden border-l border-[#d7e1e8] bg-[#f9fbfc] xl:block">
          {selected ? (
            <div className="p-4">
              <p className="equipment-label text-[#667987]">Signal roster</p>
              <h2 className="mt-2 text-lg font-medium">Participants</h2>
              <ul className="mt-4 space-y-3">
                {selected.participants.map((participant) => (
                  <li key={participant.id} className="flex items-center gap-3">
                    <span className="relative">
                      <Avatar
                        label={`${participant.firstName} ${participant.lastName}`}
                        small
                      />
                      <span
                        className={cn(
                          "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#f9fbfc]",
                          onlineUserIds.has(participant.id)
                            ? "bg-[#4f8795]"
                            : "bg-[#a9b8c2]",
                        )}
                        aria-hidden
                      />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium">
                        {participant.firstName} {participant.lastName}
                        {participant.id === user.id ? " (you)" : ""}
                      </p>
                      <p className="truncate text-[11px] text-[#667987]">
                        {participant.email}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-6 border-t border-[#d7e1e8] pt-4 text-[11px] leading-5 text-[#667987]">
                Message history is stored in this workspace. Consultation-room
                chat remains separate and ends with its live session.
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function NewConversationDialog({
  onCreated,
  compact = false,
}: {
  onCreated: (conversation: ConversationSummary) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"direct" | "group">("direct");
  const [title, setTitle] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const directory = useQuery({
    queryKey: ["messaging", "directory"],
    enabled: open,
    queryFn: async () =>
      (await api.get<MessagingDirectory>("/messaging/directory")).data,
  });
  const create = useMutation({
    mutationFn: async () =>
      (
        await api.post<ConversationSummary>("/messaging/conversations", {
          type,
          title: type === "group" ? title : undefined,
          participantUserIds: [...selected],
        })
      ).data,
    onSuccess: (conversation) => {
      setOpen(false);
      setSelected(new Set());
      setTitle("");
      setError(null);
      onCreated(conversation);
    },
    onError: (cause) => setError(apiErrorMessage(cause)),
  });
  const people =
    directory.data?.people.filter((person) => !person.isCurrentUser) ?? [];
  const valid =
    type === "direct"
      ? selected.size === 1
      : selected.size >= 1 && title.trim().length >= 2;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size={compact ? "icon" : "md"}
          aria-label={compact ? "New conversation" : undefined}
        >
          <MessageSquarePlus size={16} />
          {!compact && "New conversation"}
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Open a workspace signal"
        description="Choose people. Invited teammates haven't signed in yet — the conversation will be waiting for them once they do. Contact groups prefill a fixed participant list."
      >
        <div className="space-y-5 p-5">
          <div
            className="grid grid-cols-2 gap-2"
            role="group"
            aria-label="Conversation type"
          >
            {(["direct", "group"] as const).map((option) => (
              <button
                type="button"
                key={option}
                aria-pressed={type === option}
                onClick={() => {
                  setType(option);
                  setSelected(new Set());
                }}
                className={cn(
                  "rounded-md border px-3 py-2 text-[13px]",
                  type === option
                    ? "border-[#3f7ca6] bg-[#eaf2f7] text-[#173b57]"
                    : "border-[#d7e1e8] text-[#667987] hover:bg-[#f6f9fb]",
                )}
              >
                {option === "direct" ? "Direct message" : "Group conversation"}
              </button>
            ))}
          </div>
          {type === "group" && (
            <label className="block text-[12px] font-medium text-[#435d70]">
              Group name
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={120}
                className={cn(controlClass, "mt-1.5")}
                placeholder="Field response team"
              />
            </label>
          )}
          {type === "group" && directory.data?.groups.length ? (
            <div>
              <p className="equipment-label text-[#667987]">
                Prefill from a contact group
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {directory.data.groups.map((group) => (
                  <button
                    type="button"
                    key={group.id}
                    onClick={() =>
                      setSelected(
                        (current) =>
                          new Set([...current, ...group.participantUserIds]),
                      )
                    }
                    className="rounded-full border border-[#c7d5de] bg-white px-3 py-1.5 text-[11px] text-[#435d70] hover:bg-[#eaf2f7]"
                  >
                    {group.name} · {group.participantUserIds.length}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div>
            <p className="equipment-label text-[#667987]">People</p>
            <div className="mt-2 max-h-64 overflow-y-auto rounded-md border border-[#d7e1e8]">
              {directory.isPending ? (
                <ListState icon={LoaderCircle} label="Loading people" spin />
              ) : people.length ? (
                people.map((person) => {
                  const checked = selected.has(person.id);
                  return (
                    <label
                      key={person.id}
                      className="flex items-center gap-3 border-b border-[#e7edf1] px-3 py-2.5 last:border-0 hover:bg-[#f6f9fb]"
                    >
                      <input
                        type={type === "direct" ? "radio" : "checkbox"}
                        name="conversation-participant"
                        checked={checked}
                        onChange={() =>
                          setSelected((current) => {
                            if (type === "direct") return new Set([person.id]);
                            const next = new Set(current);
                            if (next.has(person.id)) next.delete(person.id);
                            else next.add(person.id);
                            return next;
                          })
                        }
                        className="size-4 accent-[#3f7ca6]"
                      />
                      <Avatar
                        label={`${person.firstName} ${person.lastName}`}
                        small
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="block truncate text-[13px] font-medium">
                            {person.firstName} {person.lastName}
                          </span>
                          {person.status === "invited" && (
                            <Badge>Invited</Badge>
                          )}
                        </span>
                        <span className="block truncate text-[11px] text-[#667987]">
                          {person.contactDisplayName
                            ? `${person.contactDisplayName} · ${person.email}`
                            : person.email}
                        </span>
                      </span>
                    </label>
                  );
                })
              ) : (
                <ListState icon={Users} label="No other people" />
              )}
            </div>
          </div>
          {error && (
            <p className="rounded-md border border-[#dababa] bg-[#fbf1f1] p-3 text-[12px] text-[#874343]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!valid || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? "Opening…" : "Open conversation"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ConversationRow({
  conversation,
  selected,
  currentUserId,
  onlineUserIds,
  onSelect,
}: {
  conversation: ConversationSummary;
  selected: boolean;
  currentUserId: string;
  onlineUserIds: ReadonlySet<string>;
  onSelect: () => void;
}) {
  const other = conversation.participants.find(
    (person) => person.id !== currentUserId,
  );
  const online =
    conversation.type === "direct" && other && onlineUserIds.has(other.id);
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative grid w-full grid-cols-[40px_minmax(0,1fr)_auto] gap-3 border-b border-[#e1e8ed] px-4 py-3 text-left transition-colors",
        selected ? "bg-[#eaf2f7]" : "bg-white hover:bg-[#f4f8fa]",
      )}
    >
      <span className="relative">
        <Avatar label={conversation.title} />
        {conversation.type === "direct" && (
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-white",
              online ? "bg-[#4f8795]" : "bg-[#a9b8c2]",
            )}
            aria-label={online ? "Online" : "Offline"}
          />
        )}
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13px] font-medium text-[#173b57]">
            {conversation.title}
          </span>
          {conversation.type === "group" && (
            <Users size={12} className="text-[#7b8f9e]" />
          )}
        </span>
        <span className="mt-1 block truncate text-[11px] text-[#667987]">
          {conversation.latestMessage?.body ?? "No messages yet"}
        </span>
      </span>
      <span className="flex min-w-8 flex-col items-end gap-1">
        <span className="text-[10px] text-[#7b8f9e]">
          {conversation.lastMessageAt
            ? formatDistanceToNowStrict(new Date(conversation.lastMessageAt), {
                addSuffix: false,
              })
            : ""}
        </span>
        {conversation.unreadCount > 0 && (
          <span className="grid min-w-5 place-items-center rounded-full bg-[#3f7ca6] px-1.5 py-0.5 text-[10px] font-medium text-white">
            {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
          </span>
        )}
      </span>
      {selected && (
        <span className="absolute inset-y-2 left-0 w-0.5 bg-[#3f7ca6]" />
      )}
    </button>
  );
}

function MessageBubble({
  message,
  mine,
}: {
  message: ConversationMessage;
  mine: boolean;
}) {
  return (
    <article className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[min(78%,680px)]", mine && "text-right")}>
        {!mine && (
          <p className="mb-1 px-1 text-[10px] font-medium text-[#667987]">
            {message.sender.firstName} {message.sender.lastName}
          </p>
        )}
        <div
          className={cn(
            "rounded-xl border px-3.5 py-2.5 text-left text-[13px] leading-5 shadow-[0_2px_8px_rgba(23,59,87,.04)]",
            mine
              ? "rounded-br-sm border-[#3f7ca6] bg-[#3f7ca6] text-white"
              : "rounded-bl-sm border-[#d7e1e8] bg-white text-[#173b57]",
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </div>
        <p className="mt-1 flex items-center justify-end gap-1 px-1 text-[10px] text-[#7b8f9e]">
          {new Date(message.createdAt).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}
          {mine && message.readByUserIds.length > 0 && (
            <CheckCheck size={12} aria-label="Read" />
          )}
        </p>
      </div>
    </article>
  );
}

function OptimisticBubble({
  message,
  onRetry,
}: {
  message: OutboxMessage;
  onRetry: () => void;
}) {
  return (
    <article className="flex justify-end">
      <div className="max-w-[min(78%,680px)] text-right">
        <div
          className={cn(
            "rounded-xl rounded-br-sm border px-3.5 py-2.5 text-left text-[13px] leading-5",
            message.status === "failed"
              ? "border-[#d6a9a9] bg-[#fbf1f1] text-[#874343]"
              : message.status === "queued"
                ? "border-[#b8c8d3] bg-[#eaf2f7] text-[#435d70]"
                : "border-[#8caec5] bg-[#5a8dac] text-white opacity-80",
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </div>
        <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#7b8f9e]">
          {message.status === "failed" && message.retryable !== false ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 text-[#974444] hover:underline"
            >
              <RefreshCw size={11} /> Retry
            </button>
          ) : message.status === "failed" ? (
            <span>{message.error ?? "Not delivered"}</span>
          ) : message.status === "queued" ? (
            <>
              <SignalZero size={11} /> Queued
            </>
          ) : (
            <>
              <LoaderCircle size={11} className="animate-spin" /> Sending
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function ConnectionState({
  status,
  verbose = false,
}: {
  status: string;
  verbose?: boolean;
}) {
  const connected = status === "connected";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[10px] font-medium",
        connected ? "text-[#356f7a]" : "text-[#825513]",
      )}
    >
      {connected ? <Signal size={13} /> : <SignalZero size={13} />}
      {verbose ? (connected ? "Live" : status.replaceAll("_", " ")) : null}
      <span className="sr-only">Messaging {status}</span>
    </span>
  );
}

function Avatar({ label, small = false }: { label: string; small?: boolean }) {
  const [first = "", second = ""] = label.split(/\s+/);
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full border border-[#aac2d1] bg-[#eaf2f7] font-medium text-[#2f668a]",
        small ? "size-8 text-[10px]" : "size-10 text-[11px]",
      )}
      aria-hidden
    >
      {initials(first, second || first)}
    </span>
  );
}

function ListState({
  icon: Icon,
  label,
  spin = false,
  action,
}: {
  icon: typeof Signal;
  label: string;
  spin?: boolean;
  action?: () => void;
}) {
  return (
    <div className="grid min-h-44 place-items-center p-6 text-center">
      <div>
        <Icon
          size={20}
          className={cn("mx-auto text-[#7b8f9e]", spin && "animate-spin")}
        />
        <p className="mt-2 text-[12px] text-[#667987]">{label}</p>
        {action && (
          <Button variant="quiet" size="sm" className="mt-2" onClick={action}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
