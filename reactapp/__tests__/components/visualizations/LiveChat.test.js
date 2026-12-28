import { act } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import LiveChat, {
  ChatMessage,
  CHAT_MESSAGE_MAX_LENGTH,
} from "components/visualizations/LiveChat";
import { LayoutContext } from "components/contexts/Contexts";
import { WebsocketContext } from "components/contexts/WebSocketContext";

const chatHistory = [
  {
    message: "Hello world!",
    author: "alice",
    sender: "Alice",
    timestamp: Date.now(),
    messageId: "msg-1",
    edited: false,
  },
  {
    message: "Hi Alice!",
    author: "bob",
    sender: "Bob",
    timestamp: Date.now(),
    messageId: "msg-2",
    edited: false,
  },
];

// A socket context that records each chat listener, so a test can deliver the
// server's frames to it, and each frame the chat sends.
function chatContext({ websocketReady = true, sendWorks = true } = {}) {
  const listeners = new Set();
  const value = {
    websocketReady,
    joinChat: jest.fn((dashboard, tile, listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
    sendChat: jest.fn(() => sendWorks),
  };
  return {
    value,
    listeners,
    deliver: (frame) =>
      act(() => listeners.forEach((listener) => listener(frame))),
    sent: () => value.sendChat.mock.calls.map(([frame]) => frame),
  };
}

function openChat({
  context = chatContext(),
  layout = { uuid: "dash-1" },
  ...props
} = {}) {
  const view = render(
    <LayoutContext.Provider value={layout}>
      <WebsocketContext.Provider value={context.value}>
        <LiveChat requestId="req-1" chatHistory={chatHistory} {...props} />
      </WebsocketContext.Provider>
    </LayoutContext.Provider>,
  );
  return { ...context, ...view };
}

const joined = (extra = {}) => ({
  type: "chat.joined",
  requestId: "req-1",
  messages: chatHistory,
  canSend: true,
  author: "me",
  ...extra,
});

const answer = (frame, extra = {}) => ({
  type: "chat.message",
  requestId: "req-1",
  message: {
    messageId: frame.messageId,
    message: frame.message,
    author: "me",
    sender: "me_user",
    timestamp: Date.now(),
    edited: false,
    ...extra,
  },
});

function type(text) {
  fireEvent.change(screen.getByPlaceholderText(/type a message/i), {
    target: { value: text },
  });
}

describe("LiveChat", () => {
  it("joins its chat and waits for it to open", () => {
    const chat = openChat();

    expect(chat.value.joinChat).toHaveBeenCalledWith(
      "dash-1",
      "req-1",
      expect.any(Function),
    );
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
    expect(screen.getByText("Hi Alice!")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Connecting...")).toBeDisabled();

    // A join that brings no messages keeps the history shown
    chat.deliver(joined({ messages: undefined }));
    expect(screen.getByPlaceholderText(/type a message/i)).toBeEnabled();
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
  });

  it("leaves its chat when it unmounts", () => {
    const chat = openChat();
    expect(chat.listeners.size).toBe(1);
    chat.unmount();
    expect(chat.listeners.size).toBe(0);
  });

  it("renders chat history with a new line in a message", () => {
    openChat({
      chatHistory: [{ ...chatHistory[0], message: "first line\nsecond line" }],
    });
    const bubble = screen.getByText(/first line/);
    expect(bubble).toHaveTextContent("first line");
    expect(bubble).toHaveTextContent("second line");
    expect(bubble.querySelector("br")).not.toBeNull(); // eslint-disable-line testing-library/no-node-access
  });

  it("renders with no chat history", () => {
    openChat({ chatHistory: undefined });
    expect(screen.getByPlaceholderText("Connecting...")).toBeInTheDocument();
  });

  it("joins nothing without a tile", () => {
    const chat = openChat({ requestId: undefined });
    expect(chat.value.joinChat).not.toHaveBeenCalled();
  });

  it("does not take focus on mount", () => {
    // Focusing an input scrolls its scrollable ancestors to reveal it, which
    // on the dashboard scrolls the page down to this widget and hides the
    // chat history above it.
    const focusSpy = jest.spyOn(HTMLElement.prototype, "focus");
    openChat();
    expect(focusSpy).not.toHaveBeenCalled();
    focusSpy.mockRestore();
  });

  it("updates the log when a re-fetch delivers new history", () => {
    const chat = openChat();
    chat.deliver(answer({ messageId: "live", message: "live only" }));
    const later = {
      ...chatHistory[0],
      messageId: "msg-3",
      message: "From the refetch",
    };

    chat.rerender(
      <LayoutContext.Provider value={{ uuid: "dash-1" }}>
        <WebsocketContext.Provider value={chat.value}>
          <LiveChat requestId="req-1" chatHistory={[...chatHistory, later]} />
        </WebsocketContext.Provider>
      </LayoutContext.Provider>,
    );

    expect(screen.getByText("From the refetch")).toBeInTheDocument();
    // A message that came over the socket after the refetch read history stays
    expect(screen.getByText("live only")).toBeInTheDocument();
  });

  it("takes the chat's messages each time it joins, keeping newer ones", () => {
    const chat = openChat();
    chat.deliver(answer({ messageId: "live", message: "live only" }));
    chat.deliver(
      joined({
        messages: [
          ...chatHistory,
          { ...chatHistory[0], messageId: "missed", message: "while away" },
        ],
      }),
    );
    expect(screen.getByText("while away")).toBeInTheDocument();
    expect(screen.getByText("live only")).toBeInTheDocument();
  });

  it("shows every message, back to back, and an edit in its place", () => {
    const chat = openChat();
    chat.deliver(joined());
    chat.deliver(answer({ messageId: "a", message: "one" }));
    chat.deliver(answer({ messageId: "b", message: "two" }));
    chat.deliver(
      answer(
        { messageId: "msg-1", message: "Hello again!" },
        { author: "alice", sender: "Alice", edited: true },
      ),
    );

    const texts = ["Hello again!", "Hi Alice!", "one", "two"].map((text) =>
      screen.getByText(text),
    );
    texts.reduce((previous, next) => {
      expect(
        previous.compareDocumentPosition(next) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      return next;
    });
    expect(screen.getAllByText(/- Edited/)).toHaveLength(1);
  });

  it("sends a message and marks its own", () => {
    const chat = openChat();
    chat.deliver(joined());
    expect(screen.queryByLabelText("Edit message")).not.toBeInTheDocument();

    type("Test message");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const [frame] = chat.sent();
    expect(frame).toEqual({
      type: "chat.send",
      tile: "req-1",
      message: "Test message",
      messageId: expect.anything(),
    });
    expect(screen.getByRole("button", { name: "Sending" })).toBeDisabled();

    chat.deliver(answer(frame));
    expect(screen.getByPlaceholderText(/type a message/i)).toHaveValue("");
    expect(screen.getByLabelText("Edit message")).toBeInTheDocument();

    // The same text again is refused before it is sent
    type("Test message");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(chat.sent()).toHaveLength(1);
    expect(
      screen.getByText(
        "Duplicate message detected. Please send a different message.",
      ),
    ).toBeInTheDocument();
  });

  it("keeps a message being typed when an edit is answered", () => {
    const chat = openChat();
    chat.deliver(
      joined({
        messages: [{ ...chatHistory[0], author: "me", sender: "me_user" }],
      }),
    );
    type("Half a thought");
    fireEvent.click(screen.getByLabelText("Edit message"));
    fireEvent.change(screen.getByDisplayValue("Hello world!"), {
      target: { value: "Hello, edited" },
    });
    fireEvent.click(screen.getByLabelText("Save Button"));
    const [frame] = chat.sent();
    chat.deliver(answer(frame, { edited: true }));

    expect(screen.getByText("Hello, edited")).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/type a message/i)).toHaveValue(
      "Half a thought",
    );
  });

  it("sends an edit of its own message and shows a refusal of it", () => {
    const chat = openChat();
    chat.deliver(
      joined({
        messages: [{ ...chatHistory[0], author: "me", sender: "me_user" }],
      }),
    );

    fireEvent.click(screen.getByLabelText("Edit message"));
    fireEvent.change(screen.getByDisplayValue("Hello world!"), {
      target: { value: "Hello, edited" },
    });
    fireEvent.click(screen.getByLabelText("Save Button"));
    expect(chat.sent()).toEqual([
      {
        type: "chat.send",
        tile: "req-1",
        message: "Hello, edited",
        messageId: "msg-1",
      },
    ]);

    chat.deliver({
      type: "chat.error",
      requestId: "req-1",
      messageId: "msg-1",
      error: "Only the person who sent a message can edit it.",
    });
    expect(
      screen.getByText("Only the person who sent a message can edit it."),
    ).toBeInTheDocument();
  });

  it("sends with Enter and adds a line with Shift+Enter", () => {
    const chat = openChat();
    chat.deliver(joined());
    const textarea = screen.getByPlaceholderText(/type a message/i);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(chat.sent()).toHaveLength(0);
    type("hi");

    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(chat.sent()).toHaveLength(0);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(chat.sent()).toHaveLength(1);
  });

  it("shows the server's refusal of a message it sent, not another's", () => {
    const chat = openChat();
    chat.deliver(joined());
    type("too much");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const [frame] = chat.sent();

    chat.deliver({
      type: "chat.error",
      requestId: "req-1",
      messageId: "someone else's",
      error: "Not this one",
    });
    expect(screen.queryByText("Not this one")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sending" })).toBeInTheDocument();

    chat.deliver({
      type: "chat.error",
      requestId: "req-1",
      messageId: frame.messageId,
      error: "Rate limit exceeded.",
    });
    expect(screen.getByText("Rate limit exceeded.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("stops waiting on a message when the chat is joined again", () => {
    const chat = openChat();
    chat.deliver(joined());
    type("as the socket closed");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(screen.getByRole("button", { name: "Sending" })).toBeInTheDocument();

    chat.deliver(joined());
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("says when the socket cannot take a message", () => {
    const chat = openChat({ context: chatContext({ sendWorks: false }) });
    chat.deliver(joined());
    type("hi");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(
      screen.getByText("Not connected. Try again in a moment."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  it("shows why a chat could not be opened instead of the input", () => {
    const chat = openChat();
    chat.deliver({
      type: "chat.refused",
      requestId: "req-1",
      error: "Live Chat works only as a tile on the dashboard, not in a popup.",
    });
    expect(
      screen.getByText(
        "Live Chat works only as a tile on the dashboard, not in a popup.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("asks again after a save while its chat is not open", () => {
    const chat = chatContext();
    const view = (savedTabsVersion) => (
      <LayoutContext.Provider value={{ uuid: "dash-1", savedTabsVersion }}>
        <WebsocketContext.Provider value={chat.value}>
          <LiveChat requestId="req-1" chatHistory={chatHistory} />
        </WebsocketContext.Provider>
      </LayoutContext.Provider>
    );
    const { rerender } = render(view(0));
    chat.deliver({
      type: "chat.refused",
      requestId: "req-1",
      error: "Save the dashboard to chat here.",
    });
    expect(chat.value.joinChat).toHaveBeenCalledTimes(1);

    rerender(view(1));
    expect(chat.value.joinChat).toHaveBeenCalledTimes(2);
    chat.deliver(joined());
    expect(screen.getByPlaceholderText(/type a message/i)).toBeEnabled();

    // An open chat is left alone by a later save
    rerender(view(2));
    expect(chat.value.joinChat).toHaveBeenCalledTimes(2);
  });

  it("asks to save a chat that has no dashboard yet", () => {
    const chat = openChat({ layout: null });
    expect(chat.value.joinChat).not.toHaveBeenCalled();
    expect(
      screen.getByText("Save the dashboard to chat here."),
    ).toBeInTheDocument();
  });

  it("asks a signed-out viewer to sign in to send", () => {
    const chat = openChat();
    chat.deliver(joined({ canSend: false, author: null }));
    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("href")).toMatch(/\/accounts\/login\?next=/);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("Hi Alice!")).toBeInTheDocument();
  });

  it("disables sending while the socket is not ready", () => {
    const chat = openChat({
      context: chatContext({ websocketReady: false }),
    });
    chat.deliver(joined());
    expect(screen.getByPlaceholderText("Connecting...")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("limits the length of a message to what the server takes", () => {
    const chat = openChat();
    chat.deliver(joined());
    expect(screen.getByPlaceholderText(/type a message/i)).toHaveAttribute(
      "maxLength",
      String(CHAT_MESSAGE_MAX_LENGTH),
    );
  });

  it("shows rate limit message and disables send", () => {
    jest.useFakeTimers();
    const chat = openChat();
    chat.deliver(joined());
    const sendAll = () => {
      for (let i = 0; i < 6; i++) {
        type(`msg${i}`);
        fireEvent.click(screen.getByLabelText("Send"));
        if (i < 5) chat.deliver(answer(chat.sent().at(-1)));
      }
    };

    sendAll();
    expect(
      screen.getByText(/please wait 10 seconds before/i),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Send")).toBeDisabled();

    act(() => {
      jest.advanceTimersByTime(9000);
    });
    expect(
      screen.getByText(/please wait 1 second before/i),
    ).toBeInTheDocument();
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(
      screen.queryByText(/sending messages too quickly/i),
    ).not.toBeInTheDocument();

    sendAll();
    expect(
      screen.getByText(/sending messages too quickly/i),
    ).toBeInTheDocument();
    jest.useRealTimers();
  });
});

describe("ChatMessage", () => {
  const msg = chatHistory[0];

  it("edits its own message", () => {
    const onEdit = jest.fn(() => true);
    render(<ChatMessage msg={msg} isUser onEdit={onEdit} />);

    fireEvent.click(screen.getByLabelText("Edit message"));
    fireEvent.change(screen.getByDisplayValue("Hello world!"), {
      target: { value: "Changed" },
    });
    fireEvent.click(screen.getByLabelText("Save Button"));

    expect(onEdit).toHaveBeenCalledWith("msg-1", "Changed");
    expect(screen.queryByLabelText("Save Button")).not.toBeInTheDocument();
  });

  it("stays open when the edit cannot be sent", () => {
    render(<ChatMessage msg={msg} isUser onEdit={() => false} />);
    fireEvent.click(screen.getByLabelText("Edit message"));
    fireEvent.click(screen.getByLabelText("Save Button"));
    expect(
      screen.getByText("Failed to update message. Please try again."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Save Button")).toBeInTheDocument();
  });

  it("cancels an edit", () => {
    const onEdit = jest.fn();
    render(<ChatMessage msg={msg} isUser onEdit={onEdit} />);
    fireEvent.click(screen.getByLabelText("Edit message"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByText("Hello world!")).toBeInTheDocument();
  });

  it("names another's message and offers no edit", () => {
    render(<ChatMessage msg={{ ...msg, edited: true }} onEdit={jest.fn()} />);
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText(/- Edited/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Edit message")).not.toBeInTheDocument();
  });
});
