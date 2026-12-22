.. _installation:

Installation and Setup
======================

TethysDash uses `Tethys Platform <https://www.tethysplatform.org/>`_ as the backend and React for the frontend.

Quick Installation
------------------

1. Create and activate a Python virtual environment (optional but recommended):

.. code-block:: bash

   python3 -m venv test_env
   source test_env/bin/activate

2. Install TethysDash:

.. code-block:: bash

   pip install tethysdash

3. Setup Tethys and TethysDash databases/services:

.. code-block:: bash

   tethysdash setup

4. Start Tethys Portal:

.. code-block:: bash

   tethysdash start

Development Installation
------------------------

Install both Python/Tethys dependencies and Node dependencies for full development.

1. Create and activate a Python virtual environment (optional but recommended):

.. code-block:: bash

   python3 -m venv test_env
   source test_env/bin/activate

2. Clone the repository:

.. code-block:: bash

   git clone https://github.com/tethysplatform/tethysapp-tethys_dash
   cd tethysapp-tethys_dash/

3. Install the app in editable mode:

.. code-block:: bash

   pip install -e .

4. Setup Tethys and TethysDash databases/services:

.. code-block:: bash

   tethysdash setup

5. (Optional) Install plugin examples:

.. code-block:: bash

   cd ..
   git clone https://github.com/FIRO-Tethys/tethysdash_examples
   cd tethysdash_examples
   pip install -e .

6. Start Tethys Portal:

.. code-block:: bash

   tethysdash start

Frontend Development
--------------------

The webpack dev server proxies the Tethys development server. Run both in separate terminals.

1. Install Node dependencies:

.. code-block:: bash

   cd tethysapp-tethys_dash/
   npm install --dev

2. Start Tethys development server:

.. code-block:: bash

   tethys manage start

3. Start webpack development server (separate terminal):

.. code-block:: bash

   npm start

Frontend Build
--------------

Build frontend assets before creating a Python distribution:

.. code-block:: bash

   npm run build

Frontend Test
-------------

Lint and test the React frontend:

.. code-block:: bash

   npm run lint
   npm run test

Testing uses tools such as `eslint <https://eslint.org/>`_, `jest <https://jestjs.io/>`_, `jsdom <https://github.com/jsdom/jsdom#readme>`_, and `Testing Library <https://testing-library.com/>`_.

Websocket Configuration
-----------------------

Some visualizations (for example, Live Chat and Progress Updating) require WebSocket support.  
To enable this, configure a Redis server and update the Tethys Portal configuration file accordingly.

For setup details, see the `Tethys Platform Django Channels documentation <https://docs.tethysplatform.org/en/stable/installation/production/manual/configuration/advanced/django_channels_layer.html>`_.

Portal Header and Footer
------------------------

TethysDash's controls float over the dashboard as a toolbar at its bottom right, so a portal's own header and footer can sit around the app, for example ones its web server adds, with no change to the app and no rebuild of the frontend.

To put a header above the app with no template at all, set the ``header`` app setting: in the app's settings page in the portal admin, or with ``tethys app_settings set tethysdash header <value>``. Its values, in any case:

- ``none`` (the default): nothing above the app. Use it where the web server already adds a header.
- ``site``: a header and footer built from the portal's **Site Settings** (Admin > Site Settings): the brand image and text, the primary and text colors, the Apps link, the sign-in link or user menu, the footer copyright and any terms documents. Change those settings and the app's header and footer follow. Suits a portal where TethysDash is the only app, or the main one.
- ``app``: a bar like the one Tethys shows for other apps, in the app's color (the portal's primary color when the app has none) with its icon and name, the sign-in link or user menu, Settings for staff, and Exit to the app's back URL or the apps library (no Exit in single-app mode). Suits a portal with several apps, so TethysDash looks like its siblings.

Any other value shows no header and logs a warning.

The header, footer and app bar are the templates ``tethysdash/header.html``, ``tethysdash/footer.html`` and ``tethysdash/app_bar.html``, with styles of their own that do not reach the dashboards. A portal can replace any of them by putting a template of that name in a directory Tethys searches first, as below. To show a portal theme's own header in the app, the replacement can be one line, ``{% include "header.html" %}``. That header then needs what the portal's own pages load for it: the theme's styles, and Bootstrap's script, which opens its menus. An override of ``tethysdash/index.html``, below, can load them in ``head_extra`` and ``scripts_extra``. A second Bootstrap stylesheet can restyle parts of the app, so check the dashboards after adding one.

Put a ``tethysdash/index.html`` in a template directory that Tethys searches before the app's own, for example one listed in ``ADDITIONAL_TEMPLATE_DIRS`` in ``portal_config.yml``, and extend ``tethysdash/base.html``:

.. code-block:: django

   {% extends "tethysdash/base.html" %}
   {% load static %}

   {% block head_extra %}
     <link rel="stylesheet" href="{% static 'my_theme/css/branding.css' %}" />
   {% endblock %}

   {% block page_header %}{% include "my_theme/header.html" %}{% endblock %}
   {% block page_footer %}{% include "my_theme/footer.html" %}{% endblock %}

The blocks are:

- ``page_header`` and ``page_footer``: markup placed before and after the app.
- ``head_extra`` and ``scripts_extra``: extra tags at the end of ``<head>`` and ``<body>``.
- ``title``, ``html_attrs`` and ``body_attrs``: the page title and the attributes of ``<html>`` and ``<body>``.

The app measures where its space starts and ends as the page scrolls, so full-viewport items, alerts and the toolbar stay below the portal's header and above its footer, and popups open between them. The dashboard leaves room at its bottom so its last row can scroll clear of the toolbar. A portal's stylesheet can restyle the toolbar through its ``tethysdash-toolbar`` class.

Theming
-------

TethysDash's brand colors, link colors, font and toolbar come from CSS variables. A page hosting the app restyles it by setting them on ``:root``, for example in a stylesheet a portal or its web server adds to every page, with no rebuild of the frontend. Bootstrap's components (``bg-primary``, ``btn-primary``, links) follow them too.

These variables style TethysDash's own page only. The portal's other pages, such as sign-in and the apps library, take their look from Tethys Portal's own settings (its primary and secondary colors, brand image and custom styles), so set both for a site that looks the same throughout.

.. code-block:: css

   :root {
     --ts-color-primary: #112646;
     --ts-color-primary-rgb: 17, 38, 70;
     --ts-color-action: #b65300;
     --ts-color-action-hover: #8f4100;
     --ts-color-action-active: #7a3700;
     --ts-color-link: #316f89;
     --ts-color-link-rgb: 49, 111, 137;
     --ts-color-link-hover: #27596e;
     --ts-color-link-hover-rgb: 39, 89, 110;
     --ts-font-family: "Source Sans Pro", sans-serif;
   }

Each token defaults to today's look; set only the ones to change. A host's ``:root`` rule takes precedence over the defaults whichever stylesheet loads first.

.. list-table::
   :header-rows: 1

   * - Token
     - Styles
   * - ``--ts-color-primary``, ``--ts-color-primary-rgb``, ``--ts-color-on-primary``
     - The brand color (Bootstrap's primary), and text on it
   * - ``--ts-color-action``, ``-hover``, ``-active``, ``--ts-color-on-action``
     - Primary buttons. Hover and press default to darker shades of ``--ts-color-action``.
   * - ``--ts-color-link``, ``--ts-color-link-rgb``, ``--ts-color-link-hover``, ``--ts-color-link-hover-rgb``
     - Links. The hover color does not follow the link color: set it too whenever you change ``--ts-color-link`` or ``--ts-color-primary``.
   * - ``--ts-font-family``
     - The app's text
   * - ``--ts-radius``
     - Corner radius of buttons, inputs and cards
   * - ``--ts-toolbar-bg``, ``--ts-toolbar-fg``
     - The toolbar, and the text and icons on it. The background defaults to the primary color. Its buttons are clear, and tinted with ``--ts-toolbar-fg`` on hover.

Colors Bootstrap uses with opacity come in two forms, a color and an ``r, g, b`` triplet; set both.

Upgrading
---------

After installing a new version of TethysDash on an existing portal, update the app's database before starting the portal:

.. code-block:: bash

   tethys syncstores tethysdash

``tethys db sync`` migrates only the portal's own database, not the app's. Among other changes, ``syncstores`` creates the table that holds plugin secrets (see `Plugin Secrets`_).

Plugin Secrets
--------------

Plugins can take secrets, such as API keys and passwords, which dashboard editors enter in a dashboard item's settings. TethysDash stores each one encrypted in the app's database and never sends it back to a browser.

Encryption Keys
^^^^^^^^^^^^^^^

Give TethysDash keys of its own with the ``TETHYSDASH_SECRET_KEYS`` setting, a list of Fernet keys, in the ``settings`` section of ``portal_config.yml``. Generate a key with:

.. code-block:: bash

   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

.. code-block:: yaml

   settings:
     TETHYSDASH_SECRET_KEYS:
       - <generated key>

The first key in the list encrypts every secret saved from then on, and any key in the list can read one. To rotate, put the new key first and keep the old keys after it. Secrets saved under an old key stay readable, and each moves to the new key when an editor enters it again. Remove an old key only once every secret saved under it has been entered again. Guard the keys as you guard ``SECRET_KEY``: a secret whose key is lost cannot be recovered.

Without ``TETHYSDASH_SECRET_KEYS``, secrets are encrypted with a key derived from the portal's ``SECRET_KEY``, and the portal logs a warning saying so the first time it saves one. Adding ``TETHYSDASH_SECRET_KEYS`` later keeps those secrets readable, as long as ``SECRET_KEY`` stays the same.

.. warning::

   If ``portal_config.yml`` sets no ``SECRET_KEY``, Tethys generates a random one each time a process starts. Without ``TETHYSDASH_SECRET_KEYS``, stored secrets then cannot be read after a restart, nor by any worker process but the one that saved them. Set ``TETHYSDASH_SECRET_KEYS``, or a fixed ``SECRET_KEY``.

Changing ``SECRET_KEY`` makes every secret saved without a ``TETHYSDASH_SECRET_KEYS`` key unreadable, unless the old value stays in ``SECRET_KEY_FALLBACKS``:

.. code-block:: yaml

   settings:
     SECRET_KEY: <new secret key>
     SECRET_KEY_FALLBACKS:
       - <old secret key>

A secret that cannot be read counts as missing: editors are asked to enter it again, and viewers are told the dashboard item is not set up yet.

Error Reports
^^^^^^^^^^^^^

Secrets travel to the server in request bodies: when an editor saves a dashboard, and in the editor's data requests until then. TethysDash keeps them out of its own error messages and logs. Keep them out of everything else:

- Keep ``DEBUG`` off in production. Tethys turns it on when ``portal_config.yml`` does not set it, so set ``DEBUG: false``.
- Configure error reporting services not to capture request bodies. For Sentry, set ``max_request_body_size="never"``.

Request Size
^^^^^^^^^^^^

Each dashboard item sends its settings to the server in the body of its data request: all of them for someone who can edit the dashboard, and for everyone else the values its variable inputs and dates fill in. Django refuses a body larger than ``DATA_UPLOAD_MAX_MEMORY_SIZE``, 2.5 MB by default, and the dashboard item says the values sent are too large. Set nginx's ``client_max_body_size`` at or above that limit, so that Django's limit is the one that applies. The configuration ``tethys gen nginx`` writes uses 75M, but nginx's own default is 1 MB. If you raise ``DATA_UPLOAD_MAX_MEMORY_SIZE``, raise ``client_max_body_size`` with it.

Sign-In and Embedding
^^^^^^^^^^^^^^^^^^^^^

TethysDash sends the portal's CSRF token with every POST request, data requests included. On a portal that sets ``CSRF_COOKIE_HTTPONLY`` or ``CSRF_USE_SESSIONS``, a tab that was open when its user signed in from another tab keeps the old token, and its requests fail until the tab is reloaded.

Tethys sends ``X-Frame-Options: DENY`` by default, so dashboards cannot be shown in an iframe. Loosening that to embed dashboards in another site does not work: browsers do not send the portal's CSRF cookie from inside a cross-site iframe, so the dashboard's data requests fail.