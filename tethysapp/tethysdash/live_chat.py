"""Live Chat: who may read and write a chat, and its messages.

A chat belongs to a top-level Live Chat tile of a saved dashboard. Reading it takes
view permission on that dashboard; sending a message also takes a signed-in user, and
the message carries the account's username. A message's ``session_id`` column holds
its owner as :func:`owner_of` names it, and only that owner may edit the message.
Messages are shaped for the browser by :func:`message_entry`, which tags each with
its owner's :func:`chat_author` rather than the owner itself.

The browser reaches a chat two ways: its history comes with the tile's data request
(``get_chat_history``), and the socket (``VisualizationConsumer``) joins the chat and
sends messages. Both answer through :func:`join_chat`.
"""

import hashlib
from datetime import datetime, timezone

from better_profanity import profanity
from django.utils.crypto import salted_hmac

from tethysapp.tethysdash.exceptions import (
    CHAT_IN_POPUP,
    CHAT_NOT_SAVED,
    CHAT_NOT_YOURS,
)
from tethysapp.tethysdash.model import Message, find_viewable_dashboard
from tethysapp.tethysdash.saved_settings import (
    LIVE_CHAT,
    SavedSettingsError,
    locate_tile,
)

profanity.load_censor_words()


class ChatRefused(Exception):
    """Raised for a chat that cannot be opened or a message that cannot be saved; the
    message is the one the browser shows."""


def owner_of(user):
    """The owner a signed-in user's messages are saved under."""
    return f"user:{user.pk}"


def chat_author(owner):
    """An opaque tag, the same for every message one owner sends, that lets the
    browser tell its own messages from the rest."""
    return salted_hmac("tethysdash.live_chat.author", owner).hexdigest()[:32]


def chat_group(schema, tile_uuid):
    """The channel group a chat's messages are sent to, one per chat and tenant."""
    key = f"{schema or ''}:{tile_uuid.lower()}"
    return "chat." + hashlib.sha256(key.encode()).hexdigest()


def message_entry(message):
    """A saved message as the browser receives it, in history and over the socket."""
    return {
        "messageId": message.message_id,
        "message": message.message,
        "sender": message.sender,
        "author": chat_author(message.session_id),
        "timestamp": message.timestamp.isoformat() + "Z",
        "edited": message.edited,
    }


def _chat_tile(session, dashboard_uuid, tile_uuid, user):
    """Return the saved uuid of a chat the user may read.

    Raises:
        DashboardNotFound: The user may not view the dashboard, or it does not exist.
        ChatRefused: The dashboard has no saved top-level Live Chat tile of that uuid.
    """
    dashboard = find_viewable_dashboard(
        session, dashboard_uuid, user, "open the chat of"
    )
    try:
        tile = locate_tile(dashboard.grid_items, tile_uuid)
    except SavedSettingsError:
        raise ChatRefused(CHAT_NOT_SAVED)
    if tile.source != LIVE_CHAT:
        raise ChatRefused(CHAT_NOT_SAVED)
    if len(tile.path) != 1:
        raise ChatRefused(CHAT_IN_POPUP)
    return tile.uuid


def _messages(session, tile_uuid):
    return [
        message_entry(m)
        for m in session.query(Message)
        .filter_by(request_id=tile_uuid)
        .order_by(Message.timestamp.asc(), Message.id.asc())
    ]


def _session():
    from tethysapp.tethysdash.app import App

    Session = App.get_persistent_store_database("primary_db", as_sessionmaker=True)
    return Session()


def join_chat(user, dashboard_uuid, tile_uuid):
    """Open a chat for reading.

    Args:
        user: User object, authenticated or anonymous
        dashboard_uuid (str): The dashboard the chat tile is on
        tile_uuid (str): The chat tile, in any case

    Returns:
        tuple: The tile's saved uuid, and its messages oldest first.

    Raises:
        DashboardNotFound, ChatRefused: As :func:`_chat_tile` does.
    """
    session = _session()
    try:
        tile = _chat_tile(session, dashboard_uuid, tile_uuid, user)
        return tile, _messages(session, tile)
    finally:
        session.close()


def post_chat_message(user, dashboard_uuid, tile_uuid, text, message_id):
    """Save a signed-in user's message, or their edit of one they sent.

    The chat is checked again, so a user who lost access, or a chat that was removed,
    takes no more messages. An edit keeps the message's place: its time is when it
    was first sent.

    Returns:
        tuple: The message as :func:`message_entry` shapes it, and whether anything
        was saved (an edit that changes nothing saves nothing).

    Raises:
        DashboardNotFound, ChatRefused: The chat cannot be opened, or the message id
            is another owner's.
    """
    owner = owner_of(user)
    text = profanity.censor(text)
    session = _session()
    try:
        tile = _chat_tile(session, dashboard_uuid, tile_uuid, user)
        message = (
            session.query(Message)
            .filter_by(request_id=tile, message_id=message_id)
            .first()
        )
        if message is not None:
            if message.session_id != owner:
                raise ChatRefused(CHAT_NOT_YOURS)
            if message.message == text:
                return message_entry(message), False
            message.message = text
            message.edited = True
        else:
            message = Message(
                timestamp=datetime.now(timezone.utc).replace(tzinfo=None),
                request_id=tile,
                session_id=owner,
                sender=user.get_username(),
                message=text,
                message_id=message_id,
            )
            session.add(message)
        session.commit()
        return message_entry(message), True
    finally:
        session.close()
