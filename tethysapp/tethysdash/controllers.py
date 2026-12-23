from django.http import JsonResponse, HttpResponse
import ipaddress
import json
import logging
import math
import os
import socket
import time
import types
from importlib import import_module
import requests
from rest_framework.decorators import api_view
import uuid
from urllib.parse import urljoin, urlparse
from datetime import datetime
from django.core.exceptions import RequestDataTooBig
from tethys_sdk.permissions import has_permission
from django.contrib.sessions.backends.db import SessionStore
from django.conf import settings
from django.contrib.auth import get_user
from django.contrib.auth.models import AnonymousUser
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.debug import sensitive_variables
from tethys_sdk.routing import controller
from tethysapp.tethysdash.app import App
from tethysapp.tethysdash.model import (
    get_dashboards,
    add_new_dashboard,
    copy_named_dashboard,
    delete_named_dashboard,
    update_named_dashboard,
    clean_up_dashboard_files,
    get_user_permission_groups,
    update_permission_groups,
    delete_permission_groups,
    get_visualization_permissions,
    get_user_app_permissions,
    update_visualization_permissions as update_viz_perms,
    copy_dashboard_files,
    copy_thumbnail,
    delete_dashboard_files,
    delete_thumbnail,
    can_edit_dashboard,
    can_view_dashboard,
    read_layer_file,
    secret_args_lookup,
    store_layer_file,
)
from django.core.cache import cache
from tethysapp.tethysdash.visualizations import (
    MODE_FEATURES,
    DataRequest,
    get_available_visualizations,
    get_chat_history,
    get_visualization,
    get_restricted_visualizations,
    prepare_run_args,
    secret_values_of,
)
from tethysapp.tethysdash.saved_settings import LIVE_CHAT, blank_secret_args
from tethysapp.tethysdash.tile_secrets import redact
from tethysapp.tethysdash.auth import require_login
from tethysapp.tethysdash.exceptions import (
    CHAT_MALFORMED,
    CHAT_MESSAGE_MAX_LENGTH,
    CHAT_NOT_DELIVERED,
    CHAT_NOT_OPEN,
    CHAT_OPEN_FAILED,
    CHAT_SAVE_FAILED,
    CHAT_SIGN_IN,
    CHAT_TOO_LONG,
    DATA_REQUEST_FAILED,
    INVALID_FILE_PATH,
    PAGE_OUT_OF_DATE,
    DashboardNotFound,
    DashboardUpdateRefused,
    DataRequestRefused,
    LayerStorageQuotaExceeded,
    SecretChangeRefused,
    UnsafePath,
    VisualizationError,
    request_too_large_message,
)
from tethysapp.tethysdash.utilities import sanitize_json_values
from tethysapp.tethysdash.live_chat import (
    ChatRefused,
    chat_author,
    chat_group,
    join_chat,
    owner_of,
    post_chat_message,
)
from sqlalchemy.exc import SQLAlchemyError
from channels.generic.websocket import AsyncWebsocketConsumer
from tethys_sdk.routing import consumer
from asgiref.sync import sync_to_async

logger = logging.getLogger(__name__)

# Values of the header app setting: none, the portal's site header and footer
# (tethysdash/header.html, footer.html), or a Tethys app bar (app_bar.html).
HEADER_CHOICES = ("none", "site", "app")


def _header_choice():
    """The header app setting, read case-insensitively. An unknown value (a typo,
    since the admin offers a text box) shows no header rather than breaking the page."""
    value = (App.get_custom_setting("header") or "none").strip().lower()
    if value in HEADER_CHOICES:
        return value
    logger.warning(
        "Unknown TethysDash header setting %r; use one of %s. Showing no header.",
        value,
        ", ".join(HEADER_CHOICES),
    )
    return "none"


# Bounds for the image proxy behind dashboard captures. The timeout keeps a slow
# host from tying up a worker; the size cap keeps a large image from being read
# into memory, and comfortably exceeds a full-window map image.
IMAGE_PROXY_TIMEOUT = 10
IMAGE_PROXY_MAX_BYTES = 10 * 1024 * 1024
# Redirects are common for image CDNs, but each hop is re-checked, so the chain
# is kept short rather than unbounded.
IMAGE_PROXY_MAX_REDIRECTS = 3
# Requests a caller who is not logged in may make per window. One export costs a
# request per cross-origin image plus one per map layer that has to be re-fetched,
# so this leaves room for several exports a minute and little else.
IMAGE_PROXY_ANONYMOUS_LIMIT = 120
# A logged-in caller is accountable, so gets more room - but not unlimited, since
# any account can otherwise relay images without bound.
IMAGE_PROXY_AUTHENTICATED_LIMIT = 600
IMAGE_PROXY_WINDOW = 60


def _rate_limit_retry_after(key, limit, window):
    """Count one request against key; return seconds to wait when over the limit.

    Returns None while under the limit. Windows are fixed, aligned to the clock,
    and named in the cache key, so a window ends on time whatever the cache does
    to a key's lifetime - the file and database caches restart it on every
    increment. Best-effort: the cache read and write are not atomic, and a
    per-process cache counts per worker.
    """
    now = time.time()
    window_index = int(now // window)
    window_key = f"{key}:{window_index}"

    count = cache.get(window_key, 0)
    if count >= limit:
        return max(1, math.ceil((window_index + 1) * window - now))

    if count == 0:
        cache.set(window_key, 1, timeout=window)
    else:
        try:
            cache.incr(window_key)
        except ValueError:
            # Evicted between the read and the increment.
            cache.set(window_key, 1, timeout=window)
    return None


def _get_error_message(e, fallback):
    """Return the first arg of an exception, or ``fallback`` if unsuitable.

    Args:
        e (Exception): The caught exception.
        fallback (str): Message to use when the exception carries no string first
            arg, or is a database error.

    Returns:
        str: Human-readable error message suitable for an API response.
    """
    if isinstance(e, SQLAlchemyError):
        # The driver's text names constraints and echoes the SQL and its parameters.
        return fallback
    try:
        message = e.args[0]
    except Exception:
        return fallback
    return message if isinstance(message, str) else fallback


_FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "public", "frontend")
_MANIFEST_PATH = os.path.join(_FRONTEND_DIR, "manifest.json")


def _get_main_bundle_path(request):
    """Resolve the entry bundle path under the app's public dir.

    Production builds emit ``main.<contenthash>.js`` and a ``manifest.json``
    mapping logical names to hashed filenames. When webpack-dev-server proxies
    a request to Django it injects ``X-Webpack-Dev-Server: 1``; that signals
    Django to render the unhashed ``main.js`` URL, which the dev-server then
    serves from memory. Direct hits to Django (no header) get the hashed
    bundle from the manifest, served straight from disk.
    """
    if request.headers.get("X-Webpack-Dev-Server"):
        return "frontend/main.js"
    try:
        with open(_MANIFEST_PATH) as f:
            bundle = json.load(f).get("main.js", "main.js")
    except (FileNotFoundError, ValueError):
        bundle = "main.js"
    return f"frontend/{bundle}"


@controller(login_required=False)
@ensure_csrf_cookie
@never_cache
def home(request):
    """
    Controller for the app home page.

    Renders the main application interface by loading the React frontend
    through the index.html template.

    Every visitor, signed in or not, leaves with a CSRF cookie, and the page
    carries the token and the cookie's name for the frontend's request
    interceptor (``services/api/client.js``), which falls back to the embedded
    token when the cookie cannot be read. The shell is never cached, so a cached
    copy cannot hand out a stale token. Both decorators sit beneath
    ``@controller``, which registers the function it is given.

    Args:
        request: Django HTTP request object

    Returns:
        Rendered HTML response containing the React application
    """
    # The index.html template loads the React frontend
    return App.render(
        request,
        "index.html",
        context={
            "main_bundle_path": _get_main_bundle_path(request),
            "csrf_cookie_name": settings.CSRF_COOKIE_NAME,
            "header": _header_choice(),
        },
    )


@api_view(["GET"])
@controller(url="tethysdash/app/permissions", login_required=False)
def permissions(request):
    """
    API controller for retrieving user permissions.

    Gets the current user's permissions for the TethysDash application.

    Args:
        request: Django HTTP request object

    Returns:
        JsonResponse: Dictionary containing user permissions
    """
    user_permissions = get_user_app_permissions(request.user)

    return JsonResponse({"permissions": user_permissions})


@api_view(["GET"])
@controller(login_required=False)
def ping(request):
    """
    API controller for checking application activity and session status.

    Monitors user session activity and handles session security. Updates the last
    activity time if the user is active and validates session expiration.

    Args:
        request: Django HTTP request object

    Returns:
        JsonResponse: Dictionary containing session status and timeout settings
            - status: Integer indicating session state
                -1: Session security not set up
                -2: User is logged out
                 1: User is logged in
                 2: Public login (no session)
            - EXPIRE_AFTER: Session expiration timeout in seconds
            - WARN_AFTER: Session warning timeout in seconds
    """
    session_id = request.COOKIES.get("sessionid", None)

    if not session_id:
        # Session is missing meaning this is a public login
        return JsonResponse({"status": 2, "EXPIRE_AFTER": 0, "WARN_AFTER": 0})

    session = SessionStore(session_key=session_id)
    session_security = session.get("_session_security", None)

    if not session_security:
        # User is logged out (session missing)
        # This could also mean that the django-session-security package isn't installed
        return JsonResponse({"status": -1, "EXPIRE_AFTER": 0, "WARN_AFTER": 0})

    EXPIRE_AFTER = getattr(settings, "SESSION_SECURITY_EXPIRE_AFTER", 600)  # 10 minutes
    WARN_AFTER = getattr(settings, "SESSION_SECURITY_WARN_AFTER", 540)  # 9 minutes
    request.session = session

    try:
        from tethysapp.tethysdash.sessions import SessionSecurityMiddleware

        middleware = SessionSecurityMiddleware()
        is_user_logged_out = middleware.is_user_session_expired(request)
        if is_user_logged_out:
            return JsonResponse({"status": -2, "EXPIRE_AFTER": 0, "WARN_AFTER": 0})

        now = datetime.now()
        middleware.update_last_activity(request, now)
        return JsonResponse(
            {
                "status": 1,
                "EXPIRE_AFTER": EXPIRE_AFTER + 1,
                "WARN_AFTER": WARN_AFTER + 1,
            }
        )
    except NameError:
        # This is caused by trying to use a function that doesn't exist
        # Useful for resetting a website that used to have the session security.
        try:
            del request.session
        except AttributeError:  # pragma: no cover
            pass  # pragma: no cover
        print(
            "Deleting session information due to django-session-security being uninstalled."  # noqa: E501
        )
        return JsonResponse({"status": -1, "EXPIRE_AFTER": 0, "WARN_AFTER": 0})


def _scrubbed_log(text, secret_values):
    """Log a line scrubbed of a request's secret values (see tile_secrets.redact)."""
    print(redact(text, secret_values))


def _data_error(message, secret_values=(), status=200, log=None):
    """
    The response to a data request that was refused or failed.

    Every error the data endpoint returns, and every line it logs about one, goes
    through here, so what reaches the browser and the log is decided in one place.
    Both are scrubbed of the run's secret values, an editor's typed ones included,
    and of any URL password (see tile_secrets.redact).

    Args:
        message (str): The error the browser shows
        secret_values (sequence): The secret values of the request's run
        status (int): The HTTP status
        log: What to log, if anything

    Returns:
        JsonResponse: ``{"success": False, "data": {"error": message},
            "viz_type": None}``
    """
    if log is not None:
        _scrubbed_log(log, secret_values)
    return JsonResponse(
        {
            "success": False,
            "data": {"error": redact(message, secret_values)},
            "viz_type": None,
        },
        status=status,
    )


@sensitive_variables()
def _answer_data_request(request, secret_values):
    """
    Run the data request in the body for the caller, after the dashboard check.

    The secret values the run takes are added to ``secret_values`` as soon as they
    are known, before the plugin is constructed, so whatever fails from then on is
    scrubbed of them.
    """
    data_request = DataRequest.from_body(json.loads(request.body))
    try:
        if data_request.source == LIVE_CHAT:
            history = get_chat_history(request.user, data_request)
            return JsonResponse(
                {"success": True, "data": history, "viz_type": LIVE_CHAT}
            )
        run_args = prepare_run_args(request.user, data_request)
    except (DashboardNotFound, DataRequestRefused) as refusal:
        return _data_error(str(refusal), secret_values)
    secret_values.extend(secret_values_of(run_args))

    try:
        viz_type, data = get_visualization(
            data_request.source,
            run_args,
            request.user,
            data_request.request_id,
            mode=data_request.mode,
        )
    except VisualizationError as e:
        return _data_error(str(e), secret_values, log=f"VisualizationError: {e}")
    except Exception as e:
        # For runtime feature fetches, pass the plugin's exception message
        # through so authors can self-diagnose from the per-layer error UI.
        # Scaffold callers keep the existing sanitized message to preserve
        # backward-compatible info-disclosure posture.
        message = str(e) if data_request.mode == MODE_FEATURES else DATA_REQUEST_FAILED
        return _data_error(message, secret_values, log=e)

    return JsonResponse({"success": True, "data": data, "viz_type": viz_type})


@api_view(["POST"])
@controller(url="tethysdash/visualizations/get", login_required=False)
def visualization(request):
    """
    API controller for retrieving visualization data.

    Runs a tile's plugin, or a dynamic map layer's within a Map tile, for any caller
    who may view the tile's dashboard, signed out on a public one included. A caller
    who may also edit the dashboard runs the args as sent; anyone else runs the
    tile's or layer's saved settings, taking from the request only the values the
    browser fills in (see visualizations.prepare_run_args). Nothing about the plugin
    is loaded before the dashboard check.

    POST only, with a JSON body. ``@api_view`` is not in the request path, so the
    method is checked here.

    Args:
        request: Django HTTP request object with a JSON body containing:
            - dashboard: The dashboard's uuid
            - tile: The tile's uuid, top-level or in a layer popup
            - layer: Optional; a dynamic layer's layerId within the tile
            - source: String identifying the visualization source
            - args: Object of the args the browser resolved
            - mode: "scaffold" (default) or "features"
            - requestId: Optional; only correlates progress messages

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if the request was successful
            - data: Visualization data, or ``{"error": message}``
            - viz_type: Type of visualization returned, or None
            Refusals and failures answer 200 with ``success`` False, except a
            method other than POST (405) and a body over the portal's limit (413).
            Anything unexpected, a malformed body included, answers a generic
            error rather than Django's error page.

    A plugin's secret args take their values on the server (see
    visualizations.prepare_run_args), so the whole view answers through one
    handler: every error it returns and every line it logs is scrubbed of them,
    and nothing reaches Django's error page. A result holding one is refused.
    """
    if request.method != "POST":
        response = _data_error(PAGE_OUT_OF_DATE, status=405)
        response["Allow"] = "POST"
        return response
    secret_values = []
    try:
        return _answer_data_request(request, secret_values)
    except RequestDataTooBig:
        return _data_error(
            request_too_large_message(settings.DATA_UPLOAD_MAX_MEMORY_SIZE),
            status=413,
        )
    except Exception as e:
        return _data_error(
            DATA_REQUEST_FAILED,
            secret_values,
            log=f"Failed to answer a data request: {e}",
        )


@api_view(["GET"])
@controller(url="tethysdash/dashboards/list", login_required=False)
def dashboards(request):
    """
    API controller for retrieving user and public dashboards.

    Gets all dashboards accessible to the current user, along with their
    permission groups.

    Args:
        request: Django HTTP request object

    Returns:
        JsonResponse: Dictionary containing:
            - dashboards: List of dashboard objects accessible to the user
            - permission_groups: List of permission groups for the user
            - support_info: Dictionary containing support email and GitHub URL
    """
    user = request.user
    response = {
        "dashboards": get_dashboards(user),
        "permission_groups": get_user_permission_groups(user),
    }

    support_info = {}
    support_email = App.get_custom_setting("support_email")
    support_github = App.get_custom_setting("support_github")

    if support_email:
        support_info["support_email"] = support_email
    if support_github:
        support_info["support_github"] = support_github

    if support_info:
        response["support_info"] = support_info

    return JsonResponse(response)


@api_view(["GET"])
@controller(url="tethysdash/visualizations/list", login_required=False)
def visualizations(request):
    """
    API controller for retrieving available visualizations.

    Gets all visualizations that are available to the current user based on
    their permissions and access rights.

    Args:
        request: Django HTTP request object

    Returns:
        JsonResponse: Dictionary containing available visualizations
    """
    visualizations = get_available_visualizations(request.user)

    return JsonResponse(visualizations)


def _socket_tenant_schema(scope):
    """Return the tenant schema for a socket's host, as django-tenants does for HTTP.

    Returns None without django-tenants, and False for a host that matches no tenant
    when the portal does not fall back to the public schema.
    """
    if not getattr(settings, "TENANT_MODEL", None):
        return None
    from django_tenants.utils import (
        get_public_schema_name,
        get_tenant_domain_model,
        remove_www,
        schema_context,
    )

    # The host Django's request.get_host() gives the middleware: the proxy's
    # X-Forwarded-Host when the portal trusts it, otherwise Host
    headers = dict(scope.get("headers") or [])
    forwarded = settings.USE_X_FORWARDED_HOST and headers.get(b"x-forwarded-host")
    host = (forwarded or headers.get(b"host", b"")).decode("latin-1")
    hostname = remove_www(host.split(":")[0].lower())
    with schema_context(get_public_schema_name()):
        domain = (
            get_tenant_domain_model()
            .objects.select_related("tenant")
            .filter(domain=hostname)
            .first()
        )
    if domain:
        return domain.tenant.schema_name
    if getattr(settings, "SHOW_PUBLIC_IF_NO_TENANT_FOUND", False):
        return get_public_schema_name()
    return False


def _in_schema(schema, func, *args):
    """Call func in the given tenant schema, or as is when there is none."""
    if not schema:
        return func(*args)
    from django_tenants.utils import schema_context

    with schema_context(schema):
        return func(*args)


def _tenant_user(scope):
    """Return the user a socket's session signs in, read from the current schema.

    Channels reads the user as the socket opens, before its tenant is known, so a
    tenant's sign-ins are read again here, in that tenant's schema.
    """
    session_key = (scope.get("cookies") or {}).get(settings.SESSION_COOKIE_NAME)
    session = import_module(settings.SESSION_ENGINE).SessionStore(session_key)
    return get_user(types.SimpleNamespace(session=session))


def _chat_id(value):
    """Whether a value sent for a dashboard, tile or message id has that form."""
    return isinstance(value, str) and 0 < len(value) <= 64


@consumer(
    name="visualization_notifications", url="tethysdash/visualizations/notifications/"
)
class VisualizationConsumer(AsyncWebsocketConsumer):
    """
    WebSocket consumer for visualization progress and Live Chat.

    Carries the progress messages plugins send. A Live Chat tile joins
    its chat with ``{"type": "chat.join", "dashboard", "tile"}`` and is answered
    ``chat.joined`` with the chat's messages, or ``chat.refused``; it then sends and
    edits with ``{"type": "chat.send", "tile", "message", "messageId"}``, answered
    ``chat.error`` when refused. Each saved message goes, as ``chat.message``, to the
    sockets that joined that chat. See live_chat.py for who may read and write.
    """

    tenant_schema = None

    async def connect(self):
        """
        Handles a new WebSocket connection.

        Adds the connection to the 'dashboard_updates' group and accepts the connection.
        """
        # A socket skips the tenant middleware, so the store is picked from its host here
        self.tenant_schema = await sync_to_async(_socket_tenant_schema)(self.scope)
        if self.tenant_schema is False:
            await self.close()
            return
        if self.tenant_schema:
            self.scope["user"] = await sync_to_async(_in_schema)(
                self.tenant_schema, _tenant_user, self.scope
            )
        # The chats this socket joined: tile uuid, lower-cased, to its saved uuid,
        # dashboard and group
        self.chats = {}

        # Add to groups
        await self.channel_layer.group_add("dashboard_updates", self.channel_name)

        await self.accept()

    async def disconnect(self, code):
        """
        Handles WebSocket disconnection.

        Removes the connection from the 'dashboard_updates' group and its chats.
        Args:
            code (int): The close code for the disconnect event.
        """
        await self.channel_layer.group_discard("dashboard_updates", self.channel_name)
        for chat in getattr(self, "chats", {}).values():
            await self.channel_layer.group_discard(chat["group"], self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        """
        Handles a message from the browser: a chat to join, or a chat message.

        Args:
            text_data (str, optional): JSON string containing the message data.
            bytes_data (bytes, optional): Not used.
        """
        try:
            data = json.loads(text_data)
        except (TypeError, ValueError):
            data = None
        kind = data.get("type") if isinstance(data, dict) else None
        if kind == "chat.join":
            await self._join_chat(data)
        elif kind == "chat.send":
            await self._send_chat(data)
        else:
            # A page loaded before chats joined over the socket sends its messages
            # bare; it shows an error naming its request and message
            fields = data if isinstance(data, dict) else {}
            await self._send_json(
                {
                    "requestId": fields.get("requestId"),
                    "messageId": fields.get("messageId"),
                    "error": PAGE_OUT_OF_DATE,
                }
            )

    async def _send_json(self, frame):
        await self.send(json.dumps(frame))

    def _chat_user(self):
        return self.scope.get("user") or AnonymousUser()

    async def _join_chat(self, data):
        tile, dashboard = data.get("tile"), data.get("dashboard")
        if not (_chat_id(tile) and _chat_id(dashboard)):
            await self._send_json(
                {"type": "chat.refused", "requestId": tile, "error": CHAT_MALFORMED}
            )
            return
        user = self._chat_user()
        try:
            saved_tile, messages = await sync_to_async(_in_schema)(
                self.tenant_schema, join_chat, user, dashboard, tile
            )
        except (DashboardNotFound, ChatRefused) as e:
            await self._send_json(
                {"type": "chat.refused", "requestId": tile, "error": str(e)}
            )
            return
        except Exception:
            logger.exception("Live Chat could not be opened")
            await self._send_json(
                {"type": "chat.refused", "requestId": tile, "error": CHAT_OPEN_FAILED}
            )
            return

        group = chat_group(self.tenant_schema, saved_tile)
        await self.channel_layer.group_add(group, self.channel_name)
        self.chats[saved_tile.lower()] = {
            "tile": saved_tile,
            "dashboard": dashboard,
            "group": group,
        }
        signed_in = user.is_authenticated
        await self._send_json(
            {
                "type": "chat.joined",
                "requestId": tile,
                "messages": messages,
                "canSend": signed_in,
                "author": chat_author(owner_of(user)) if signed_in else None,
            }
        )

    async def _send_chat(self, data):
        tile, message_id, text = (
            data.get("tile"),
            data.get("messageId"),
            data.get("message"),
        )

        async def refuse(error):
            await self._send_json(
                {
                    "type": "chat.error",
                    "requestId": tile,
                    "messageId": message_id,
                    "error": error,
                }
            )

        chat = self.chats.get(tile.lower()) if isinstance(tile, str) else None
        user = self._chat_user()
        if chat is None:
            await refuse(CHAT_NOT_OPEN)
            return
        if not user.is_authenticated:
            await refuse(CHAT_SIGN_IN)
            return
        if not _chat_id(message_id) or not isinstance(text, str) or not text.strip():
            await refuse(CHAT_MALFORMED)
            return
        if len(text) > CHAT_MESSAGE_MAX_LENGTH:
            await refuse(CHAT_TOO_LONG)
            return

        retry_after = await sync_to_async(_rate_limit_retry_after)(
            f"chat_rate_{chat['tile']}_{user.pk}", limit=5, window=10
        )
        if retry_after is not None:
            await refuse(
                f"Rate limit exceeded. Please wait {retry_after} seconds before sending more messages."  # noqa: E501
            )
            return

        try:
            entry, saved = await sync_to_async(_in_schema)(
                self.tenant_schema,
                post_chat_message,
                user,
                chat["dashboard"],
                chat["tile"],
                text,
                message_id,
            )
        except (DashboardNotFound, ChatRefused) as e:
            await refuse(str(e))
            return
        except Exception:
            logger.exception("Live Chat message was not saved")
            await refuse(CHAT_SAVE_FAILED)
            return

        frame = {"type": "chat.message", "requestId": chat["tile"], "message": entry}
        if not saved:
            # An edit that changed nothing: only its sender needs the answer
            await self._send_json(frame)
            return
        try:
            await self.channel_layer.group_send(
                chat["group"], {"type": "chat_message", "frame": frame}
            )
        except Exception:
            logger.exception("Live Chat message was saved but not sent")
            await refuse(CHAT_NOT_DELIVERED)

    async def chat_message(self, event):
        """Sends a chat message to a socket that joined its chat."""
        await self._send_json(event["frame"])

    async def send_message(self, event):
        """
        Sends a message to the WebSocket client.

        Args:
            event (dict): Event containing the message payload under the 'message' key.
        """
        message = event["message"]
        await self.send(json.dumps(message))


@api_view(["GET"])
@controller(url="tethysdash/visualizations/permissions/list", login_required=True)
@require_login
def visualization_permissions(request):
    """
    API controller for retrieving visualization permissions.

    Gets visualization permissions for users who have the 'manage_visualizations'
    permission. Returns empty dictionary if user lacks this permission.

    Args:
        request: Django HTTP request object

    Returns:
        JsonResponse: Dictionary containing:
            - visualization_permissions: Dictionary of visualization permissions
              (empty if user lacks manage_visualizations permission)
    """
    try:
        if has_permission(request, "manage_visualizations"):
            visualization_permissions = get_restricted_visualizations()
            db_perms = get_visualization_permissions()
        else:
            return JsonResponse(
                {
                    "success": False,
                    "message": "User doesn't have permission to view visualization permissions.",  # noqa: E501
                }
            )

        for viz_name in db_perms.keys():
            visualization_permissions[viz_name]["users"] = db_perms[viz_name]["users"]
            visualization_permissions[viz_name]["groups"] = db_perms[viz_name]["groups"]

    except Exception as e:
        return JsonResponse(
            {
                "success": False,
                "message": f"Failed to get visualization permissions: {str(e)}",
            }
        )

    return JsonResponse(
        {"success": True, "visualization_permissions": visualization_permissions}
    )


@controller(url="tethysdash/visualizations/permissions/update", login_required=True)
@require_login
def update_visualization_permissions(request):
    """
    API controller for updating visualization permissions.

    Updates visualization permissions for users who have the 'manage_visualizations'
    permission. Expects JSON data with permissions structure.

    Args:
        request: Django HTTP request object with JSON body containing:
            - permissions: Dictionary mapping visualization names to permission data

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating operation success
            - message: Success or error message
    """
    if not has_permission(request, "manage_visualizations"):
        return JsonResponse(
            {
                "success": False,
                "message": "User does not have permission to manage visualization permissions.",  # noqa: E501
            }
        )

    try:
        permission_updates = json.loads(request.body)
        update_viz_perms(permission_updates.get("permissions", {}))

        return JsonResponse({"success": True})

    except Exception as e:
        return JsonResponse(
            {
                "success": False,
                "message": f"Failed to update visualization permissions: {str(e)}",
            }
        )


@api_view(["GET"])
@controller(url="tethysdash/dashboards/get", login_required=False)
def get_dashboard(request):
    """
    API controller for retrieving a specific dashboard.

    Gets a single dashboard by ID for the current user in dashboard view mode.

    Args:
        request: Django HTTP request object with query parameter:
            - id: String ID of the dashboard to retrieve

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if the request was successful
            - dashboard: Dashboard object if successful
            - message: Error message if unsuccessful
    """
    user = request.user
    dashboard_id = request.GET["id"]

    try:
        dashboard = get_dashboards(user, id=dashboard_id, dashboard_view=True)
        return JsonResponse({"success": True, "dashboard": dashboard})
    except Exception as e:
        print(e)
        message = _get_error_message(
            e, "Failed to get the dashboard. Check server for logs."
        )
        return JsonResponse({"success": False, "message": message})


@api_view(["POST"])
@controller(url="tethysdash/dashboards/add", login_required=True)
@require_login
def add_dashboard(request):
    """
    API controller for creating a new dashboard.

    Creates a new dashboard with the provided metadata and generates a default
    dashboard image. Requires user to be logged in.

    Args:
        request: Django HTTP request object with JSON body containing:
            - name: String name for the dashboard
            - description: Optional string description
            - notes: Optional string notes
            - public: Optional boolean for public access
            - unrestrictedPlacement: Optional boolean for placement restrictions,
              defaulting to True. Existing dashboards keep whatever they were
              created with; this only sets the starting point for new ones.
            - gridItems: Optional list of grid items
            - tabs: Optional list of tabs, each with a name and gridItems; when
              given, gridItems is ignored
            A uuid in the body is ignored: the server mints one and returns it as
            new_dashboard.uuid, which layer files are then uploaded under.

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if creation was successful
            - new_dashboard: New dashboard object if successful
            - message: Error message if unsuccessful
    """

    dashboard_metadata = json.loads(request.body)
    name = dashboard_metadata["name"]
    description = dashboard_metadata.get("description", "")
    notes = dashboard_metadata.get("notes", "")
    public = dashboard_metadata.get("public", False)
    unrestricted_placement = dashboard_metadata.get("unrestrictedPlacement", True)
    tabs = dashboard_metadata.get("tabs", [])
    grid_items = dashboard_metadata.get("gridItems", [])
    owner = request.user
    # Always minted here: a uuid the caller chose could name the folder of files a
    # deleted dashboard left behind, and creating the dashboard would hand them over.
    dashboard_uuid = str(uuid.uuid4())
    print(f"Creating a dashboard named {name}")

    try:
        new_dashboard_id = add_new_dashboard(
            owner,
            dashboard_uuid,
            name,
            description,
            notes,
            public,
            unrestricted_placement,
            grid_items,
            tabs,
        )

        # No placeholder image is written: a dashboard has no thumbnail until one
        # is captured on save or uploaded by hand.
        new_dashboard = get_dashboards(owner, id=new_dashboard_id)
        print(f"Successfully created the dashboard named {name}")

        return JsonResponse({"success": True, "new_dashboard": new_dashboard})
    except Exception as e:
        print(e)
        message = _get_error_message(
            e, f"Failed to create the dashboard named {name}. Check server for logs."
        )
        return JsonResponse({"success": False, "message": message})


@api_view(["POST"])
@controller(url="tethysdash/dashboards/copy", login_required=True)
@require_login
def copy_dashboard(request):
    """
    API controller for copying an existing dashboard.

    Creates a copy of an existing dashboard with a new name and UUID.
    Copies the dashboard image if it exists.

    Args:
        request: Django HTTP request object with JSON body containing:
            - id: String ID of the dashboard to copy
            - newName: String name for the copied dashboard

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if copy was successful
            - new_dashboard: New dashboard object if successful
            - message: Error message if unsuccessful
    """

    dashboard_metadata = json.loads(request.body)
    dashboard_id = dashboard_metadata["id"]
    new_name = dashboard_metadata["newName"]
    user = request.user
    dashboard_uuid = str(uuid.uuid4())
    print(f"Creating a dashboard {dashboard_id}")

    try:
        new_dashboard_id, copied_dashboard_uuid = copy_named_dashboard(
            user, dashboard_id, new_name, dashboard_uuid
        )

        # The copy is committed by now, so a thumbnail or layer files the storage fails
        # to copy must not report it as failed; a retry would only make a second copy.
        try:
            copy_thumbnail(copied_dashboard_uuid, dashboard_uuid)
        except Exception as error:
            print(f"Could not copy the thumbnail of dashboard {dashboard_id}: {error}")
        try:
            copy_dashboard_files(copied_dashboard_uuid, dashboard_uuid)
        except Exception as error:
            print(
                f"Could not copy the layer files of dashboard {dashboard_id}: {error}"
            )
        new_dashboard = get_dashboards(user, id=new_dashboard_id)
        print(f"Successfully copied dashboard {dashboard_id}")

        return JsonResponse({"success": True, "new_dashboard": new_dashboard})
    except Exception as e:
        print(e)
        message = _get_error_message(
            e,
            f"Failed to create the dashboard named {new_name}. Check server for logs.",
        )  # noqa:E501
        return JsonResponse({"success": False, "message": message})


@api_view(["POST"])
@controller(url="tethysdash/dashboards/delete", login_required=True)
@require_login
def delete_dashboard(request):
    """
    API controller for deleting a dashboard.

    Deletes the specified dashboard, its thumbnail and its layer files.
    Requires user to be logged in.

    Args:
        request: Django HTTP request object with JSON body containing:
            - id: String ID of the dashboard to delete

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if deletion was successful
            - message: Error message if unsuccessful
    """

    dashboard_metadata = json.loads(request.body)
    dashboard_id = dashboard_metadata["id"]
    user = request.user

    try:
        dashboard_uuid = delete_named_dashboard(user, dashboard_id)
        print(f"Successfully deleted dashboard {dashboard_id}")

        # The dashboard is gone by now, so a thumbnail the storage fails to delete must
        # not report the deletion as failed.
        try:
            delete_thumbnail(dashboard_uuid)
        except Exception as error:
            print(
                f"Could not delete the thumbnail of dashboard {dashboard_id}: {error}"
            )
        try:
            delete_dashboard_files(dashboard_uuid)
        except Exception as error:
            print(
                f"Could not delete the layer files of dashboard {dashboard_id}: {error}"
            )

        return JsonResponse({"success": True})
    except Exception as e:
        print(e)
        message = _get_error_message(
            e, f"Failed to delete the dashboard {dashboard_id}. Check server for logs."
        )
        return JsonResponse({"success": False, "message": message})


# The answer to a dashboard save that failed for any reason not written for the editor.
UPDATE_FAILED = "Failed to update the dashboard. Check server for logs."

# The errors a dashboard save is refused with whose messages are written for the
# editor. Any other error's text is internal, such as a KeyError's bare key name, so
# it is logged and the editor told only UPDATE_FAILED.
_UPDATE_REFUSALS = (
    DashboardNotFound,
    DashboardUpdateRefused,
    LayerStorageQuotaExceeded,
    SecretChangeRefused,
)


def _dict_members(value):
    """The members of a list that are dicts; nothing for anything else."""
    if isinstance(value, list):
        yield from (member for member in value if isinstance(member, dict))


def _collect_update_secrets(dashboard_updates, found):
    """
    Add to found every secret value a dashboard save carries.

    That is the value of each of its ``secretChanges``, and any value in a secret
    arg of its tabs' tiles, which the save blanks rather than stores (see
    saved_settings.blank_secret_args). A body of another shape carries none that
    can be found.
    """
    if not isinstance(dashboard_updates, dict):
        return
    for change in _dict_members(dashboard_updates.get("secretChanges")):
        if isinstance(change.get("value"), str):
            found.append(change["value"])
    secret_args_of = secret_args_lookup()
    for tab in _dict_members(dashboard_updates.get("tabs")):
        for item in _dict_members(tab.get("gridItems")):
            found.extend(
                blank_secret_args(
                    item.get("source"), item.get("args_string"), secret_args_of
                )[1]
            )


def _update_error(message, secret_values, log=None):
    """
    The answer to a dashboard save that was refused or failed.

    Every error the save endpoint returns, and every line it logs about one, goes
    through here or _scrubbed_log, scrubbed of every secret value the save carried
    (see _collect_update_secrets).

    Args:
        message (str): The error the browser shows
        secret_values (list): The secret values the save carried
        log: What to log, if anything

    Returns:
        JsonResponse: ``{"success": False, "message": message}``
    """
    if log is not None:
        _scrubbed_log(log, secret_values)
    return JsonResponse({"success": False, "message": redact(message, secret_values)})


def _save_dashboard_update(request, secret_values):
    """Save the dashboard update in the body, adding the secrets it carries to
    secret_values before anything can fail on them."""
    dashboard_updates = json.loads(request.body)
    _collect_update_secrets(dashboard_updates, secret_values)
    dashboard_id = dashboard_updates.pop("id")
    saves_layers = "tabs" in dashboard_updates

    try:
        updated_dashboard = update_named_dashboard(
            request.user, dashboard_id, dashboard_updates
        )
    except _UPDATE_REFUSALS as refusal:
        message = _get_error_message(refusal, UPDATE_FAILED)
        return _update_error(message, secret_values, log=refusal)
    except Exception as e:
        return _update_error(UPDATE_FAILED, secret_values, log=e)
    _scrubbed_log(f"Successfully updated the dashboard {dashboard_id}", secret_values)

    # The save is committed by now, so a sweep that fails must not report it as
    # failed; the files it missed are swept with the next save.
    if saves_layers:
        try:
            clean_up_dashboard_files(dashboard_id)
        except Exception as error:
            _scrubbed_log(
                f"Could not remove the unused layer files of dashboard "
                f"{dashboard_id}: {error}",
                secret_values,
            )

    return JsonResponse({"success": True, "updated_dashboard": updated_dashboard})


@api_view(["POST"])
@controller(url="tethysdash/dashboards/update", login_required=True)
@require_login
def update_dashboard(request):
    """
    API controller for updating an existing dashboard.

    Updates dashboard properties based on the provided data. Handles request
    size limitations and provides appropriate error messages.

    A save can carry secrets, in ``secretChanges`` and as values typed into secret
    args, so the whole view answers through one handler: every error it returns
    and every line it logs is scrubbed of them, and nothing reaches Django's error
    page.

    Args:
        request: Django HTTP request object with JSON body containing:
            - id: String ID of the dashboard to update
            - Additional fields to update (name, description, etc.)
            - secretChanges: Optional, with tabs only; a list of
              ``{"tile", "layer", "arg", "value"}``, setting a secret arg of a tile,
              or of a dynamic layer within it, to a string value, or clearing it
              with a null one (see model._save_tile_secrets)

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if update was successful
            - updated_dashboard: Updated dashboard object if successful, its
              secret args blank and the places holding a stored secret listed
              in storedSecrets
            - message: Error message if unsuccessful
    """
    secret_values = []
    try:
        return _save_dashboard_update(request, secret_values)
    except RequestDataTooBig:
        return _update_error(
            f"File size too big. Total request must be less than {settings.DATA_UPLOAD_MAX_MEMORY_SIZE/1024} KB",  # noqa: E501
            secret_values,
        )
    except Exception as e:
        return _update_error(
            UPDATE_FAILED, secret_values, log=f"Failed to update a dashboard: {e}"
        )


@api_view(["POST"])
@controller(url="tethysdash/permission_groups/update", login_required=True)
@require_login
def update_permission_group(request):
    """
    API controller for updating or creating permission groups.

    Updates an existing permission group or creates a new one if no ID is provided.
    Requires user to be logged in.

    Args:
        request: Django HTTP request object with JSON body containing:
            - id: Optional string ID of existing permission group
            - name: String name for the permission group
            - Additional permission group fields

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if operation was successful
            - updated_permission_group: Permission group object if successful
            - message: Error message if unsuccessful
    """
    permission_group_updates = json.loads(request.body)
    user = request.user
    existing_permission_group = True if permission_group_updates.get("id") else False

    try:
        updated_permission_group = update_permission_groups(
            user, permission_group_updates
        )

        if updated_permission_group.get("status") == "error":
            return JsonResponse(
                {
                    "success": False,
                    "message": updated_permission_group["message"],
                }
            )

        if existing_permission_group:
            print(
                f"Successfully updated the permission group {permission_group_updates['name']}"  # noqa: E501
            )
        else:
            print(
                f"Successfully created a new permission group {updated_permission_group['name']}"  # noqa: E501
            )

        return JsonResponse(
            {
                "success": True,
                "updated_permission_group": updated_permission_group,
            }
        )
    except Exception as e:
        print(e)
        message = _get_error_message(
            e,
            f"Failed to update the permission group {permission_group_updates['name']}. Check server for logs.",  # noqa: E501
        )  # noqa: E501
        return JsonResponse({"success": False, "message": message})


@api_view(["POST"])
@controller(url="tethysdash/permission_groups/delete", login_required=True)
@require_login
def delete_permission_group(request):
    """
    API controller for deleting a permission group.

    Deletes the specified permission group. Requires user to be logged in.

    Args:
        request: Django HTTP request object with JSON body containing:
            - id: String ID of the permission group to delete

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if deletion was successful
            - message: Error message if unsuccessful
    """
    request_body = json.loads(request.body)
    user = request.user
    permission_group_id = request_body.get("id")

    try:
        delete_response = delete_permission_groups(user, permission_group_id)

        if delete_response["status"] == "error":
            return JsonResponse(
                {
                    "success": False,
                    "message": delete_response["message"],
                }
            )

        return JsonResponse({"success": True})
    except Exception as e:
        print(e)
        message = _get_error_message(
            e,
            f"Failed to delete the permission group {permission_group_id}. Check server for logs.",  # noqa: E501
        )  # noqa: E501
        return JsonResponse({"success": False, "message": message})


@api_view(["POST"])
@controller(url="tethysdash/json/upload", login_required=True)
@require_login
def upload_json(request):
    """
    API controller for uploading a map layer's JSON file.

    Sanitizes the JSON and stores it through the default storage among the
    dashboard's layer files, counted against the uploader's layer storage limit.
    The file is named here, with a fresh uuid, and never by the caller: a
    web-served media storage takes a file's content type from its name, so a
    caller-chosen ``page.html`` would be served as a page from the portal's domain.

    Args:
        request: Django HTTP request object with JSON body containing:
            - data: String containing JSON data to upload
            - dashboard_uuid: uuid of an existing dashboard the caller holds
              editor or admin permission on; any refusal answers
              "Invalid file path."

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if upload was successful
            - filename: The name the file was stored under, if successful
            - message: Error message if unsuccessful
    """

    json_data = json.loads(request.body)

    try:
        data = json_data["data"]
        dashboard_uuid = json_data["dashboard_uuid"]
        if not can_edit_dashboard(request.user, dashboard_uuid):
            print(
                f"Refused a json upload to dashboard {dashboard_uuid} "
                f"for {request.user.username}"
            )
            return JsonResponse({"success": False, "message": INVALID_FILE_PATH})
        filename = f"{uuid.uuid4()}.json"
        print(f"Uploading {filename}")

        try:
            parsed = json.loads(data)
        except (TypeError, ValueError):
            # Fail here, where the cause can be named, rather than at download
            # time where every failure reports the same refusal.
            return JsonResponse(
                {"success": False, "message": "The uploaded content is not valid JSON."}
            )
        clean_data = json.dumps(sanitize_json_values(parsed))

        store_layer_file(
            request.user, dashboard_uuid, filename, clean_data.encode("utf-8")
        )

        return JsonResponse({"success": True, "filename": filename})

    except KeyError:
        return JsonResponse({"success": False, "message": INVALID_FILE_PATH})
    except (UnsafePath, LayerStorageQuotaExceeded) as e:
        return JsonResponse({"success": False, "message": str(e)})
    except Exception as e:
        # A storage backend's own message names its bucket, keys or credentials, so
        # it stays in the log.
        print(f"Failed to upload a layer file: {e}")
        return JsonResponse(
            {
                "success": False,
                "message": "Failed to upload the json. Check server for logs.",
            }
        )


@api_view(["GET"])
@controller(url="tethysdash/json/download", login_required=False)
def download_json(request):
    """
    API controller for downloading a map layer's JSON file.

    Reads one of the dashboard's layer files from the default storage and sanitizes
    it. The app hands out no storage URL for these files, so the reads it makes all
    come through here and take the dashboard's view permission. A storage that is
    itself served on the web, as media usually is, still answers anyone who has a
    file's exact name, as it does for thumbnails.

    Args:
        request: Django HTTP request object with query parameters:
            - filename: String name of the JSON file to download
            - dashboard_uuid: uuid of a dashboard the caller may view (public
              dashboards included, signed out); any refusal answers
              "Invalid file path."

    Returns:
        JsonResponse: Dictionary containing:
            - success: Boolean indicating if download was successful
            - data: JSON data if successful
            - message: Error message if unsuccessful
    """
    try:
        filename = request.GET["filename"]
        dashboard_uuid = request.GET["dashboard_uuid"]
        if not can_view_dashboard(request.user, dashboard_uuid):
            print(f"Refused a json download from dashboard {dashboard_uuid}")
            return JsonResponse({"success": False, "message": INVALID_FILE_PATH})
        print(f"Getting data from {filename}")

        data = sanitize_json_values(read_layer_file(dashboard_uuid, filename))

        return JsonResponse({"success": True, "data": data})
    except Exception as e:
        # Every failure gives the same answer, whatever its cause.
        print(e)
        return JsonResponse({"success": False, "message": INVALID_FILE_PATH})


NAT64_WELL_KNOWN_PREFIX = ipaddress.ip_network("64:ff9b::/96")


def _is_blocked_address(address_string):
    """True for an address this server must never be aimed at.

    A proxy that fetches whatever URL it is handed is a server-side request
    forgery primitive: without this it would reach services bound to the
    server's own loopback, anything on the private network, and the cloud
    metadata endpoint (169.254.169.254) that hands out instance credentials.
    """
    try:
        address = ipaddress.ip_address(address_string)
    except ValueError:
        return True

    # An IPv4 address written as IPv6 is judged as the IPv4 address it is - and
    # so is one behind the well-known NAT64 prefix, which a NAT64 gateway on the
    # server's network translates straight to that IPv4 address. (The other
    # IPv4-carrying ranges - 6to4, Teredo, the local-use NAT64 prefix - are not
    # global, so the check below already refuses them.)
    if getattr(address, "ipv4_mapped", None):
        address = address.ipv4_mapped
    elif address in NAT64_WELL_KNOWN_PREFIX:
        address = ipaddress.IPv4Address(int(address) & 0xFFFFFFFF)

    # Anything not routable on the public internet is refused, which also covers
    # ranges none of the named checks below do - shared address space
    # (100.64.0.0/10), where Alibaba Cloud serves instance metadata at
    # 100.100.100.200, among them.
    return (
        not address.is_global
        or address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or address.is_unspecified
    )


def _is_blocked_image_host(hostname):
    """True when any address a hostname resolves to is off limits."""
    try:
        addresses = socket.getaddrinfo(hostname, None)
    except socket.gaierror:
        # Fail closed: a name that will not resolve is refused, not attempted.
        return True

    return any(_is_blocked_address(info[4][0]) for info in addresses)


def _connected_peer_is_blocked(response):
    """True when the address actually connected to is off limits.

    Checking the hostname is not enough on its own. That check resolves the
    name, and requests resolves it again when it opens the connection - two
    lookups a hostile DNS server is free to answer differently, returning a
    public address to be inspected and a private one to be connected to. This
    inspects the socket, so it judges the connection that was really made
    rather than a separate lookup that may no longer describe it.

    Only meaningful for a response whose body is still unread. urllib3 returns
    the connection to the pool as soon as a body is finished, and a redirect's
    body is empty, so by the time one is inspected there is no socket left to
    look at. Redirect hops are therefore covered by the hostname check alone;
    this guards the response that actually hands bytes back to the caller.

    Fails closed: if the peer cannot be determined the response is refused,
    which costs one image in a thumbnail rather than trusting a connection that
    was never verified.
    """
    try:
        peer = response.raw._connection.sock.getpeername()[0]
    except Exception:
        return True

    return _is_blocked_address(peer)


def _image_proxy_client_address(request):
    """The address an anonymous proxy caller is throttled under.

    The last X-Forwarded-For entry: the Tethys nginx and Apache templates both
    append the address that actually connected to them, after whatever the client
    sent. Every other source can be chosen by the client - the earlier entries,
    X-Real-IP where Apache never sets it, and REMOTE_ADDR itself, which Daphne's
    --proxy-headers fills from the first entry. Behind more than one proxy the
    last entry is the nearer proxy, so callers share a bucket - stricter, never
    looser. Without the header, REMOTE_ADDR is used; a server reached directly with
    no proxy in front could be handed a forged header, which is why production
    portals sit behind one.
    """
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    address = hops[-1] if hops else request.META.get("REMOTE_ADDR", "")

    # One home or server is handed a whole /64 of IPv6 addresses, so per address
    # it could rotate past the throttle; it is counted per /64 instead.
    try:
        parsed = ipaddress.ip_address(address)
    except ValueError:
        return address
    if parsed.version == 4:
        return str(parsed)
    if parsed.ipv4_mapped:
        return str(parsed.ipv4_mapped)
    return str(ipaddress.ip_network(f"{parsed}/64", strict=False))


def _redacted_url(url):
    """A URL without its query string or credentials, safe to log.

    Image URLs carry access tokens in their query strings (ArcGIS, signed CDN
    links), and this proxy will fetch them for anyone viewing a public dashboard.
    """
    parsed = urlparse(url)
    host = parsed.hostname or ""
    if parsed.port:
        host = f"{host}:{parsed.port}"
    return f"{parsed.scheme}://{host}{parsed.path}"


@controller(url="tethysdash/images/proxy", login_required=False)
def image_proxy(request):
    """
    Fetch a cross-origin image and return it from this origin.

    Exists for dashboard captures - the thumbnail and the PNG export. Capturing
    serialises the page, which means re-fetching every <img> from JavaScript, and
    that re-fetch is subject to CORS - so an image whose host sends no
    Access-Control-Allow-Origin comes out blank in the capture even though it
    displays fine in the dashboard. Nothing in the browser can work around that.
    Fetching server-side can, because server-to-server requests are not subject
    to CORS.

    Anyone who can view a dashboard can export it, including a visitor to a public
    dashboard who is not logged in, so the gate is viewing rights on the dashboard
    the request names rather than a login. That does not tie the URL to that
    dashboard: anyone naming a public dashboard can fetch any image through this.
    The residual is a throttled public image relay, accepted on the grounds that it
    cannot reach anything internal (the SSRF checks below), serves images only,
    caps their size, and rate-limits every caller: a logged-in one per account,
    anyone else per the address the fronting proxy appends to X-Forwarded-For.

    Args:
        request: Django HTTP request object with query parameters:
            - url: The absolute http(s) image URL to fetch
            - dashboard: The uuid of the dashboard being captured

    Returns:
        HttpResponse: The image bytes with their upstream content type, or a
            plain-text error with an appropriate status code.
    """
    if request.user.is_authenticated:
        rate_key = f"image_proxy_rate_user_{request.user.pk}"
        limit = IMAGE_PROXY_AUTHENTICATED_LIMIT
    else:
        rate_key = f"image_proxy_rate_{_image_proxy_client_address(request)}"
        limit = IMAGE_PROXY_ANONYMOUS_LIMIT
    retry_after = _rate_limit_retry_after(
        rate_key, limit=limit, window=IMAGE_PROXY_WINDOW
    )
    if retry_after is not None:
        throttled = HttpResponse("Too many image requests", status=429)
        throttled["Retry-After"] = str(retry_after)
        return throttled

    # One answer for a missing, malformed, unknown or private dashboard, so the
    # proxy cannot be used to learn which dashboards exist.
    if not can_view_dashboard(request.user, request.GET.get("dashboard", "")):
        return HttpResponse("Not permitted", status=403)

    url = request.GET.get("url", "")
    response = None

    for _ in range(IMAGE_PROXY_MAX_REDIRECTS + 1):
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            return HttpResponse("Only absolute http(s) URLs are allowed", status=400)

        if _is_blocked_image_host(parsed.hostname):
            return HttpResponse("That host is not permitted", status=403)

        try:
            response = requests.get(
                url,
                timeout=IMAGE_PROXY_TIMEOUT,
                stream=True,
                allow_redirects=False,
            )
        except requests.RequestException as e:
            # The exception's own text repeats the URL, query string and all.
            print(
                f"Image proxy failed to fetch {_redacted_url(url)}: "
                f"{type(e).__name__}"
            )
            return HttpResponse("Could not fetch the image", status=502)

        if not response.is_redirect:
            break

        location = response.headers.get("Location", "")
        response.close()
        if not location:
            return HttpResponse("Could not fetch the image", status=502)
        # Relative Locations are legal, so resolve against the URL just fetched.
        url = urljoin(url, location)
    else:
        return HttpResponse("Too many redirects", status=502)

    # Checked here rather than per hop: this is the response whose body is read,
    # and the only one still holding a socket to inspect.
    if _connected_peer_is_blocked(response):
        response.close()
        return HttpResponse("That host is not permitted", status=403)

    try:
        response.raise_for_status()
    except requests.RequestException:
        print(
            f"Image proxy failed to fetch {_redacted_url(url)}: "
            f"HTTP {response.status_code}"
        )
        response.close()
        return HttpResponse("Could not fetch the image", status=502)

    content_type = response.headers.get("Content-Type", "").split(";")[0].strip()
    if not content_type.startswith("image/"):
        # An error page answering 200 must not be passed off as an image.
        response.close()
        return HttpResponse("That URL is not an image", status=415)

    # Read with a cap rather than trusting Content-Length, which a server may
    # understate or omit entirely. decode_content bounds the decompressed size,
    # so a compressed payload cannot expand past the cap.
    content = response.raw.read(IMAGE_PROXY_MAX_BYTES + 1, decode_content=True)
    response.close()
    if len(content) > IMAGE_PROXY_MAX_BYTES:
        return HttpResponse("That image is too large to proxy", status=413)

    proxied = HttpResponse(content, content_type=content_type)
    # This body is written by whoever controls the remote host and is served
    # from our own origin, so it is pinned down as tightly as an image allows.
    # image/svg+xml matters most: an SVG can carry script, and opening one at
    # the top level would run it as this origin. Marking every response an
    # attachment stops that navigation from rendering, while leaving <img> and
    # the capture's own fetch unaffected.
    proxied["X-Content-Type-Options"] = "nosniff"
    proxied["Content-Security-Policy"] = "default-src 'none'; sandbox"
    proxied["Content-Disposition"] = "attachment"
    # No Access-Control-Allow-Origin: the capture is same-origin and needs none,
    # and a wildcard is refused by browsers alongside credentialed requests
    # anyway, so it would be surface without benefit.
    return proxied
