import {
  createContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from "react";
import LoadingAnimation from "components/loader/LoadingAnimation";
import PropTypes from "prop-types";
import { getWebsocketUrl } from "services/utilities";

export const WebsocketContext = createContext();

// A socket that closes is opened again, after a delay that doubles from the first
// to the last while it keeps failing.
export const RECONNECT_FIRST_DELAY_MS = 1000;
export const RECONNECT_MAX_DELAY_MS = 30000;
const SOCKET_OPEN = 1;

function sendJoin(socket, chat) {
  if (socket?.readyState !== SOCKET_OPEN) return;
  socket.send(
    JSON.stringify({
      type: "chat.join",
      dashboard: chat.dashboard,
      tile: chat.tile,
    }),
  );
}

const WebsocketProvider = ({ children }) => {
  const [websocketReady, setWebsocketReady] = useState(false);
  const [messagesByRequestId, setMessagesByRequestId] = useState({});
  const [errorMessagesByRequestId, setErrorMessagesByRequestId] = useState({});
  // The page waits for the socket's first open, at most 5 s. After that it is
  // shown whatever the socket does: a socket that closes and reopens must never
  // swap the dashboard out for the loader.
  const [doneWaiting, setDoneWaiting] = useState(false);
  const ws = useRef(null);
  // The Live Chat tiles listening, by lower-cased tile uuid: the dashboard, the
  // tile as named and each listener. Each is joined again whenever the socket
  // opens, so a chat picks up what it missed while the socket was closed.
  const chats = useRef(new Map());

  const websocketUrl = useMemo(() => getWebsocketUrl(), []);
  const hasWebSocketUrl = Boolean(websocketUrl);

  useEffect(() => {
    if (!hasWebSocketUrl) return;

    let socket;
    let retryTimer;
    let delay = RECONNECT_FIRST_DELAY_MS;
    let stopped = false;

    const connect = () => {
      socket = new WebSocket(websocketUrl);
      ws.current = socket;
      socket.onopen = () => {
        delay = RECONNECT_FIRST_DELAY_MS;
        setWebsocketReady(true);
        setDoneWaiting(true);
        chats.current.forEach((chat) => sendJoin(socket, chat));
      };
      socket.onclose = () => {
        setWebsocketReady(false);
        if (stopped) return;
        retryTimer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, RECONNECT_MAX_DELAY_MS);
      };
      socket.onmessage = onMessage;
    };
    connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasWebSocketUrl) return;

    const timer = setTimeout(() => setDoneWaiting(true), 5000);
    return () => clearTimeout(timer);
  }, [hasWebSocketUrl]);

  const onMessage = (event) => {
    let messageData;
    try {
      messageData = JSON.parse(event.data);
    } catch (e) {
      return;
    }

    // A chat's frames go to its listeners one by one, none replacing another
    if (
      typeof messageData?.type === "string" &&
      messageData.type.startsWith("chat.")
    ) {
      const chat =
        typeof messageData.requestId === "string" &&
        chats.current.get(messageData.requestId.toLowerCase());
      if (chat) chat.listeners.forEach((listener) => listener(messageData));
      return;
    }

    if (Object.prototype.hasOwnProperty.call(messageData, "requestId")) {
      const { requestId } = messageData;

      if (Object.prototype.hasOwnProperty.call(messageData, "message")) {
        setMessagesByRequestId((prevMessages) => {
          const updatedMessages = { ...prevMessages };
          updatedMessages[requestId] = event.data;
          return updatedMessages;
        });
      } else if (Object.prototype.hasOwnProperty.call(messageData, "error")) {
        setErrorMessagesByRequestId((prevErrors) => {
          const updatedErrors = { ...prevErrors };
          updatedErrors[requestId] = event.data;
          return updatedErrors;
        });
      }
    }
  };

  // Listen to a Live Chat tile's chat: join it now if the socket is open, and
  // again each time it opens. Returns the function that stops listening.
  const joinChat = useCallback((dashboard, tile, listener) => {
    const key = tile.toLowerCase();
    const chat = chats.current.get(key) ?? { listeners: new Set() };
    Object.assign(chat, { dashboard, tile });
    chat.listeners.add(listener);
    chats.current.set(key, chat);
    // Asked even when already joined, so this listener gets the messages too
    sendJoin(ws.current, chat);
    return () => {
      chat.listeners.delete(listener);
      if (!chat.listeners.size) chats.current.delete(key);
    };
  }, []);

  // Send a chat frame; false when the socket is not open to take it.
  const sendChat = useCallback((frame) => {
    const socket = ws.current;
    if (socket?.readyState !== SOCKET_OPEN) return false;
    socket.send(JSON.stringify(frame));
    return true;
  }, []);

  const getMessageForRequest = useCallback(
    (requestId) =>
      messagesByRequestId[requestId] && messagesByRequestId[requestId],
    [messagesByRequestId],
  );

  const getErrorMessageForRequest = useCallback(
    (requestId) =>
      errorMessagesByRequestId[requestId] &&
      errorMessagesByRequestId[requestId],
    [errorMessagesByRequestId],
  );

  const contextValue = useMemo(
    () => ({
      websocketReady,
      messagesByRequestId,
      errorMessagesByRequestId,
      getMessageForRequest,
      getErrorMessageForRequest,
      joinChat,
      sendChat,
    }),
    [
      websocketReady,
      messagesByRequestId,
      errorMessagesByRequestId,
      getMessageForRequest,
      getErrorMessageForRequest,
      joinChat,
      sendChat,
    ],
  );

  if (hasWebSocketUrl && !doneWaiting) {
    return <LoadingAnimation text="Connecting to WebSocket..." />;
  }

  return (
    <WebsocketContext.Provider value={contextValue}>
      {children}
    </WebsocketContext.Provider>
  );
};

WebsocketProvider.propTypes = {
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.element),
    PropTypes.element,
  ]),
};

export default WebsocketProvider;
