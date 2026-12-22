import { useContext, useState, useRef, useEffect, Fragment, memo } from "react";
import PropTypes from "prop-types";
import { LayoutContext } from "components/contexts/Contexts";
import { WebsocketContext } from "components/contexts/WebSocketContext";
import { getTethysPortalBase } from "services/utilities";
import styled from "styled-components";
import { v4 as uuidv4 } from "uuid";
import { format } from "date-fns";
import { valuesEqual } from "components/modals/utilities";

const PaddedContainer = styled.div`
  padding: 16px;
  display: flex;
  height: 100%;
  /* The padding has to come out of the grid item's height rather than add to
     it, or the input row below the log is pushed past the bottom of the tile. */
  box-sizing: border-box;
  flex-direction: column;
`;

const ChatLogArea = styled.div`
  flex: 1 1 0%;
  /* A flex item's automatic minimum size is its content size, so without this
     the log refuses to shrink below the full height of the message list: it
     grows instead of scrolling, pushing the input row out of the grid item and
     down the page (and leaving the messages above the fold). min-height: 0 lets
     it shrink so overflow-y actually scrolls inside the tile. */
  min-height: 0;
  overflow-y: auto;
  margin-bottom: 8px;
`;

const ChatRow = styled.div`
  display: flex;
  flex-direction: column;
  align-items: ${(props) => (props.isUser ? "flex-end" : "flex-start")};
  margin-bottom: 12px;
`;

const ChatBubble = styled.div`
  background: ${(props) => (props.isUser ? "#e3f2fd" : "#f1f1f1")};
  color: #222;
  border-radius: 16px;
  padding: 8px 14px;
  padding-right: ${(props) => (props.isUser ? "28px" : "14px")};
  max-width: 75%;
  font-size: 15px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  align-self: ${(props) => (props.isUser ? "flex-end" : "flex-start")};
  margin-top: 2px;
  position: relative;
`;

const EditButton = styled.button`
  background: none;
  border: none;
  color: #1976d2;
  cursor: pointer;
  font-size: 16px;
  margin-left: 8px;
  margin-top: 2px;
  padding: 0;
  display: none;
  position: absolute;
  top: 6px;
  right: 8px;

  ${ChatBubble}:hover & {
    display: block;
  }
`;

const ChatMetaRow = styled.div`
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: ${(props) => (props.isUser ? "flex-end" : "flex-start")};
  gap: 8px;
  margin-bottom: 2px;
  max-width: 75%;
`;

const ChatMetaText = styled.span`
  font-size: 12px;
  color: #888;
`;

const ChatMetaName = styled.span`
  font-size: 12px;
  color: #1976d2;
  font-weight: bold;
`;

const SendButton = styled.button`
  padding: 8px 12px;
  border-radius: 8px;
  background: #1976d2;
  color: #fff;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 36px;
  position: relative;
  transition:
    background 0.2s,
    color 0.2s;
  &:disabled {
    background: #b0b8c1;
    color: #e0e0e0;
    cursor: not-allowed;
    opacity: 1;
  }
`;

const Spinner = styled.div`
  border: 2px solid #fff;
  border-top: 2px solid #1976d2;
  border-radius: 50%;
  width: 18px;
  height: 18px;
  animation: spin 0.8s linear infinite;
  margin: 0 2px;
  @keyframes spin {
    0% {
      transform: rotate(0deg);
    }
    100% {
      transform: rotate(360deg);
    }
  }
`;

const MessageTextarea = styled.textarea`
  flex: 1;
  resize: none;
  min-height: 32px;
  max-height: 80px;
`;

const ChatNotice = styled.div`
  color: #555;
  text-align: center;
  padding: 8px;
`;

// The longest message the server takes.
export const CHAT_MESSAGE_MAX_LENGTH = 2000;
const NOT_SAVED = "Save the dashboard to chat here.";
const NOT_CONNECTED = "Not connected. Try again in a moment.";

// Messages from the server, in its order, followed by any this chat holds that
// it does not (ones that arrived after it read them).
function mergeMessages(chatLog, messages) {
  if (valuesEqual(chatLog, messages)) return chatLog;
  const ids = new Set(messages.map((msg) => msg.messageId));
  return [...messages, ...chatLog.filter((msg) => !ids.has(msg.messageId))];
}

// A new message goes at the end; an edited one keeps its place.
function upsertMessage(chatLog, message) {
  const index = chatLog.findIndex((msg) => msg.messageId === message.messageId);
  if (index === -1) return [...chatLog, message];
  return chatLog.map((msg, i) => (i === index ? message : msg));
}

export const ChatMessage = ({ msg, isUser, onEdit }) => {
  const [editInput, setEditInput] = useState(msg.message);
  const [isEditing, setIsEditing] = useState(false);
  const [updateError, setUpdateError] = useState("");

  let timestamp = format(new Date(msg.timestamp), "MMM dd, hh:mm a");

  const handleEditClick = () => {
    setEditInput(msg.message);
    setUpdateError("");
    setIsEditing(true);
  };

  const handleEditCancel = () => {
    setIsEditing(false);
  };

  const handleEditSave = () => {
    if (onEdit(msg.messageId, editInput)) {
      setIsEditing(false);
    } else {
      setUpdateError("Failed to update message. Please try again.");
    }
  };

  return (
    <ChatRow isUser={isUser}>
      <ChatMetaRow isUser={isUser}>
        {!isUser && <ChatMetaName>{msg.sender}</ChatMetaName>}
        <ChatMetaText>
          {timestamp}
          {msg.edited ? " - Edited" : ""}
        </ChatMetaText>
      </ChatMetaRow>
      <ChatBubble isUser={isUser}>
        {isEditing ? (
          <>
            <MessageTextarea
              value={editInput}
              onChange={(e) => setEditInput(e.target.value)}
              maxLength={CHAT_MESSAGE_MAX_LENGTH}
              style={{ marginBottom: 4 }}
              autoFocus
            />
            <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
              {updateError && (
                <div
                  style={{ color: "#d32f2f", marginBottom: 4, fontSize: 13 }}
                >
                  {updateError}
                </div>
              )}
              <SendButton
                aria-label="Save Button"
                type="button"
                onClick={handleEditSave}
                disabled={!editInput.trim()}
                style={{ minWidth: 32, fontSize: 14 }}
              >
                Save
              </SendButton>
              <SendButton
                type="button"
                onClick={handleEditCancel}
                style={{
                  background: "#eee",
                  color: "#1976d2",
                  minWidth: 32,
                  fontSize: 14,
                }}
              >
                Cancel
              </SendButton>
            </div>
          </>
        ) : (
          <>
            {msg.message.split("\n").map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </Fragment>
            ))}
            {isUser && (
              <EditButton
                type="button"
                title="Edit message"
                aria-label="Edit message"
                onClick={handleEditClick}
              >
                &#9998;
              </EditButton>
            )}
          </>
        )}
      </ChatBubble>
    </ChatRow>
  );
};

const LiveChat = ({ requestId, chatHistory }) => {
  const { websocketReady, joinChat, sendChat } = useContext(WebsocketContext);
  const { uuid: dashboard, savedTabsVersion } = useContext(LayoutContext) ?? {};
  const [chatLog, setChatLog] = useState(chatHistory ?? []);
  // What the server answered the join: whether this chat is open, whether this
  // user may send, the tag the server gives this user's messages, and why the
  // chat is not open when it refused
  const [chat, setChat] = useState({
    joined: false,
    canSend: false,
    author: null,
    notice: dashboard ? "" : NOT_SAVED,
  });
  const [input, setInput] = useState("");
  const chatLogRef = useRef(null);
  const [rateLimited, setRateLimited] = useState(false);
  const [rateLimitCountdown, setRateLimitCountdown] = useState(0);
  const rateLimitRef = useRef({ count: 0, timer: null, resetAt: null });
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  // The message waiting on the server's answer: its id, and whether it is a new
  // message, whose answer also clears the input, or an edit
  const pending = useRef(null);
  // This chat's listener, to ask the socket to join again with
  const listener = useRef(null);

  // getVisualization hands down a fresh chatHistory on every re-fetch (refresh
  // interval, manual retry, arg change). useState reads its argument only on
  // mount, so without this the log would stay frozen on whatever history it
  // mounted with. Messages that arrived over the websocket after the server
  // took its snapshot are carried over rather than dropped.
  useEffect(() => {
    setChatLog((prev) => mergeMessages(prev, chatHistory ?? []));
  }, [chatHistory]);

  // Join this chat, again each time the socket reopens, and take its messages
  // one by one as they come
  useEffect(() => {
    if (!dashboard || !requestId || !joinChat) return undefined;
    listener.current = (frame) => {
      if (frame.type === "chat.joined") {
        setChat({
          joined: true,
          canSend: Boolean(frame.canSend),
          author: frame.author ?? null,
          notice: "",
        });
        setChatLog((prev) => mergeMessages(prev, frame.messages ?? []));
        // A message sent as the socket closed was saved or not, and its
        // history now shows which: it is no longer waited on
        if (pending.current) {
          pending.current = null;
          setSending(false);
        }
      } else if (frame.type === "chat.refused") {
        setChat({
          joined: false,
          canSend: false,
          author: null,
          notice: frame.error,
        });
      } else if (frame.type === "chat.message" && frame.message) {
        setChatLog((prev) => upsertMessage(prev, frame.message));
        if (pending.current?.messageId === frame.message.messageId) {
          if (pending.current.isNew) setInput("");
          pending.current = null;
          setSending(false);
        }
      } else if (
        frame.type === "chat.error" &&
        frame.messageId &&
        pending.current?.messageId === frame.messageId
      ) {
        pending.current = null;
        setSending(false);
        setSendError(frame.error);
      }
    };
    return joinChat(dashboard, requestId, listener.current);
  }, [joinChat, dashboard, requestId]);

  // A chat refused because its tile was not saved yet opens once the dashboard
  // is saved, so a chat that is not open asks again after each save.
  useEffect(() => {
    if (!savedTabsVersion || chat.joined || !listener.current) return;
    joinChat(dashboard, requestId, listener.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedTabsVersion]);

  // Scroll to bottom on chatLog update, or on initial load if chatHistory exists
  useEffect(() => {
    const el = chatLogRef.current;

    // If this is the initial load and chatHistory exists, always scroll to bottom
    if (
      chatHistory &&
      chatHistory.length > 0 &&
      chatLog.length === chatHistory.length
    ) {
      el.scrollTop = el.scrollHeight;
      return;
    }
    // Otherwise, only scroll if user is already at (or near) the bottom
    const threshold = 100;
    const isAtBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < threshold;
    // istanbul ignore next
    if (isAtBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatLog, chatHistory]);

  const isOwn = (msg) => Boolean(chat.author) && msg.author === chat.author;

  // Send a message or an edit; false when the socket could not take it.
  const send = (messageId, message, isNew) => {
    pending.current = { messageId, isNew };
    if (sendChat({ type: "chat.send", tile: requestId, message, messageId })) {
      return true;
    }
    pending.current = null;
    return false;
  };

  const handleEdit = (messageId, message) => {
    setSendError("");
    return send(messageId, message, false);
  };

  const handleSend = (e) => {
    e.preventDefault();
    setSendError("");
    if (!input.trim()) return;

    // Prevent sending the same text as this user's latest message
    const latestUserMsg = [...chatLog].reverse().find(isOwn);
    if (latestUserMsg && latestUserMsg.message === input) {
      setSendError(
        "Duplicate message detected. Please send a different message.",
      );
      return;
    }

    // Rate limiting logic (client-side, matches server: 5 messages per 10s)
    const now = Date.now();
    if (!rateLimitRef.current.resetAt || now > rateLimitRef.current.resetAt) {
      rateLimitRef.current.count = 0;
      rateLimitRef.current.resetAt = now + 10000;
    }
    rateLimitRef.current.count += 1;
    if (rateLimitRef.current.count > 5) {
      setRateLimited(true);
      const msLeft = rateLimitRef.current.resetAt - now;
      setRateLimitCountdown(Math.ceil(msLeft / 1000));
      if (rateLimitRef.current.timer) clearInterval(rateLimitRef.current.timer);
      rateLimitRef.current.timer = setInterval(() => {
        setRateLimitCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(rateLimitRef.current.timer);
            setRateLimited(false);
            rateLimitRef.current.count = 0;
            rateLimitRef.current.resetAt = null;
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return;
    }

    if (send(uuidv4(), input, true)) {
      setSending(true);
    } else {
      setSendError(NOT_CONNECTED);
    }
  };

  const handleInputKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      handleSend(e);
    }
    // If Shift+Enter, allow default (new line)
  };

  const ready = websocketReady && chat.joined;
  const signInUrl = `${getTethysPortalBase()}/accounts/login?next=${encodeURIComponent(
    window.location.pathname,
  )}`;

  return (
    <PaddedContainer>
      <ChatLogArea ref={chatLogRef}>
        {chatLog.map((msg) => (
          <ChatMessage
            key={msg.messageId}
            msg={msg}
            isUser={isOwn(msg)}
            onEdit={handleEdit}
          />
        ))}
      </ChatLogArea>
      {rateLimited && (
        <div style={{ color: "#d32f2f", marginBottom: 8, textAlign: "center" }}>
          You are sending messages too quickly. Please wait {rateLimitCountdown}{" "}
          second{rateLimitCountdown !== 1 ? "s" : ""} before sending more
          messages.
        </div>
      )}
      {sendError && (
        <div style={{ color: "#d32f2f", marginBottom: 8, textAlign: "center" }}>
          {sendError}
        </div>
      )}
      {chat.notice ? (
        <ChatNotice>{chat.notice}</ChatNotice>
      ) : chat.joined && !chat.canSend ? (
        <ChatNotice>
          <a href={signInUrl}>Sign in</a> to send messages.
        </ChatNotice>
      ) : (
        <form
          onSubmit={handleSend}
          style={{ display: "flex", gap: 8, alignItems: "center" }}
        >
          <MessageTextarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            placeholder={ready ? "Type a message..." : "Connecting..."}
            disabled={!ready || rateLimited}
          />
          <SendButton
            type="submit"
            disabled={sending || rateLimited || !ready || !input.trim()}
            aria-label={sending ? "Sending" : "Send"}
            tabIndex={sending ? -1 : 0}
          >
            {sending ? (
              <Spinner aria-label="Loading" />
            ) : (
              <span role="img" aria-label="send">
                &#10148;
              </span>
            )}
          </SendButton>
        </form>
      )}
    </PaddedContainer>
  );
};

const messageShape = PropTypes.shape({
  message: PropTypes.string.isRequired,
  author: PropTypes.string,
  sender: PropTypes.string,
  timestamp: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  messageId: PropTypes.string,
  edited: PropTypes.bool,
});

ChatMessage.propTypes = {
  msg: messageShape.isRequired,
  isUser: PropTypes.bool,
  onEdit: PropTypes.func.isRequired,
};

LiveChat.propTypes = {
  requestId: PropTypes.string,
  chatHistory: PropTypes.arrayOf(messageShape),
};

export default memo(LiveChat, valuesEqual);
