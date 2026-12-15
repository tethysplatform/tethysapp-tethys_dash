.. _layer_tab:

---------
Layer Tab
---------


The layer tab is used to configure the overall layer, including its name and properties. These properties are based on the `OpenLayers Layer class <https://openlayers.org/en/latest/apidoc/module-ol_layer_Layer-Layer.html>`_.


**Name:** The name of the map layer. This appears in the layer control menu and summary table.


**Default Visibility:** Choose whether the layer is visible by default when the map loads.


The rest of the tab is three tables of properties. A row that does not apply to the layer's type is left out, and so is a table with no rows left. Hover over a row's value for a description of it.


**Layer Properties:** how the layer is drawn.
    - **Opacity:** Transparency of the layer (0 to 1).
    - **Min Resolution:** Minimum resolution (inclusive) for layer visibility.
    - **Max Resolution:** Maximum resolution (exclusive) for layer visibility.
    - **Min Zoom:** Minimum zoom level (exclusive) for layer visibility.
    - **Max Zoom:** Maximum zoom level (inclusive) for layer visibility.
    - **Render As Image:** Draw the whole layer to an intermediate canvas and re-use that image while panning, instead of redrawing every feature on every frame. Much smoother on layers with many features, at the cost of some precision. See `Render As Image`_ below.
    - **Image Ratio:** Used only when **Render As Image** is on — the size of that intermediate canvas relative to the viewport (default ``1``). About ``1.5`` keeps the edges of the map clean while panning, at the cost of drawing more than is on screen. Changing it rebuilds the layer, because OpenLayers only accepts the value when the layer is created.


**Clicks & Snapping:** how clicks and the cursor find the layer's features. Annotations and Linked Extents layers do not show this table.
    - **Min Zoom Query:** Minimum zoom level (inclusive) at which the layer can be queried. If the map is clicked beyond this zoom, it will zoom in to the **Min Zoom Query**.
    - **Click Tolerance:** Pixel tolerance for clicking (and hovering) features. For ``ESRI Image and Map Service`` layers this is the server identify tolerance (default ``10``). For ``GeoJSON``, ``ESRI Feature Service`` and ``Shapefile`` layers it widens the on-screen hit area for clicks and hover popups (default ``0`` — exact hit). When **Snap To Features** is enabled, this value also sets the snap radius (default ``15``). See `Feature Snapping and Click Tolerance`_ below.
    - **Show Click Tolerance:** Draw a dashed circle around each click showing this layer's click tolerance, sized by **Click Tolerance** (or its default). The circle stays put on the map, growing as you zoom in, until the next click. Nothing is drawn when the tolerance is ``0`` or for layer types **Click Tolerance** does not apply to. With **Snap To Features** on, the circle shows the snap radius; a click where several features meet can also list nearby features just outside it.
    - **Snap To Features:** Snap the cursor to the nearest feature of this layer while hovering, and select that feature on click. Supported for ``ESRI Image and Map Service``, ``GeoJSON``, ``ESRI Feature Service`` and ``Shapefile`` sources. See `Feature Snapping and Click Tolerance`_ below.
    - **Snap Sublayer:** For ``ESRI Image and Map Service`` snap layers only — the MapServer sublayer used to load snapping features. Defaults to the first id in the source's ``LAYERS`` ``show:N`` parameter, or ``0``. Set it explicitly when the sublayer you want to snap to differs from that default.


**Zoom To Layer:** how the map zooms to the layer, from the layer control's magnifier button or on its own. WMS, ESRI Image and Map Service, ESRI Feature Service, tile and vector tile layers do not show this table.
    - **Zoom To Layer On Change:** When ticked, the map zooms to the layer when the dashboard opens and whenever a variable input used in the layer's source changes, the same way the layer control's zoom-to-layer button does. Use it for a layer whose source names a variable input, such as a GeoJSON URL or a dynamic plugin's arguments, so the map follows the data as the input changes. Refreshing the dashboard never moves the map, and neither does editing the layer. If the new data has no features, the map stays where it is. If several layers have it ticked, the map follows whichever finishes loading last. The checkbox is offered for ``GeoJSON``, ``KML``, ``Shapefile``, ``GeoPackage``, ``GeoParquet``, ``GeoTIFF``, ``Zarr`` and ``Static Image`` layers, and for dynamic plugin layers. It is not offered for WMS, ESRI, tile or vector tile layers, because the map cannot tell where their data is. On a dynamic plugin layer, pressing **Fetch defaults** on the Source tab unticks it.
    - **Zoom Limit:** The closest zoom level the map goes to when it zooms to this layer, from the layer control's magnifier button or from **Zoom To Layer On Change**. Only a layer small enough to fit closer than the limit is affected, such as a layer holding a single gauge: the map stops at the limit instead of zooming in on the point. A larger layer, such as a watershed or a GeoTIFF, still fits its whole extent. Leave it blank to stop at zoom level ``16``. Higher values are allowed, up to the map's own maximum zoom, but past ``16`` the ESRI Light Gray and Dark Gray basemaps show "Map data not yet available". The row is offered wherever **Zoom To Layer On Change** is, and also for Annotations and Linked Extents layers. On a dynamic plugin layer, pressing **Fetch defaults** on the Source tab clears it.

A zoom to a layer always lands where the layer is drawn. If the layer's **Min Zoom**, **Max Zoom**, **Min Resolution** or **Max Resolution** would hide it at the zoom the map would otherwise land at, the map stops at the nearest zoom where the layer is drawn, even when that goes past the **Zoom Limit**. A layer whose **Min Zoom** or **Max Resolution** hides it when zoomed out far enough to see all of it cannot be shown whole: the map zooms in where it already is when the middle of the map is within the layer's extent, and otherwise centres on the layer's extent.


**Layer Template:** At the bottom of all tabs, you can choose a layer template. This loads a preconfigured layer. Use the dropdown menu to select from available options.


.. _feature_snapping:

Feature Snapping and Click Tolerance
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

Clicking exactly on a thin line or a small point is hard — especially on dense datasets like river networks. Two layer properties make features easier to interact with:

**Click Tolerance** simply widens the clickable (and hoverable) area around every feature by the given number of screen pixels. It is the one setting that governs *all* pointer interaction with a layer: feature clicks, hover popups, and (when snapping is enabled) the snap radius.

**Snap To Features** goes further: as the cursor approaches a feature, a highlighted preview traces the feature with a dot marking the exact snapped point, the cursor changes to a pointer, and a click selects that feature directly — no precise aim required. When several features run close together (for example, rivers meeting at a confluence), a click gathers all of the nearby features so the popup can page between them.

.. image:: ../../images/snapping_example.png
   :align: center

|

How snapping behaves:

- **Where the features come from.** ``GeoJSON``, ``ESRI Feature Service`` and ``Shapefile`` layers snap against the features already rendered in the browser — what you see is exactly what you can snap to, with no extra network requests. ``ESRI Image and Map Service`` layers load their features for the current view from the service's ``/query`` endpoint after each pan or zoom (respecting any ``LAYERDEFS`` filter, and the sublayer chosen by **Snap Sublayer**).
- **Snapping follows visibility.** A layer only snaps while it is actually drawn: turning the layer off in the layer control, or moving outside its **Min Zoom** / **Max Zoom** / **Min Resolution** / **Max Resolution** bounds, disables snapping immediately.
- **Min Zoom Query applies.** Like popup queries, snapping is inactive below the layer's **Min Zoom Query** zoom level.
- **Radius.** The hover snap radius is **Click Tolerance** when set, otherwise ``15`` pixels. The confluence gather radius is at least ``35`` pixels and never narrower than the snap radius.
- **Very large services.** If an ``ESRI Image and Map Service`` snap query is truncated by the server (its ``maxRecordCount``), snapping quietly turns off for that view — clicks fall back to the normal identify behavior — and resumes when you zoom in. A single console warning notes the affected service.
- **Polygons** snap to their boundary, not their interior. Regular clicks inside a polygon still work as usual.

**Example** — a GEOGLOWS river layer that is easy to click:

- **Name:** ``Flowlines``
- **Min Zoom Query:** ``12``
- **Click Tolerance:** ``20``
- **Snap To Features:** checked

Zoomed past level 12, hovering within 20 pixels of a river highlights the nearest reach and a click selects it (updating any connected variable inputs) — even when the cursor is not exactly on the line.


.. _render_as_image:

Render As Image
^^^^^^^^^^^^^^^

A vector layer normally issues one drawing call per feature on every rendered frame. That is fine for hundreds of features and visibly choppy for tens of thousands: panning a layer of ~25,000 points spends most of each frame on drawing calls alone.

**Render As Image** switches the layer to OpenLayers' ``VectorImageLayer``, which draws the features once to an off-screen canvas and re-uses that image while the map is panned — one drawing call per frame instead of one per feature. On a large point layer the difference between choppy and smooth panning.

It is off by default, and deliberately per-layer, because it trades away two things:

- **Features blur slightly while zooming**, until the map settles and the image is redrawn.
- **Hit detection becomes approximate.** Clicks and hover resolve less precisely than the exact hit TethysDash otherwise uses. A popup that opens on a *neighbouring* feature is the expected cost; a popup that does not open at all is not.

Turn it on for layers with enough features to be slow, and leave it off for layers whose features are clicked precisely.

**Which layers it applies to.** Layers that draw individual features in the browser: ``GeoJSON``, ``Shapefile``, ``KML``, ``ESRI Feature Service``, ``GeoPackage``, ``GeoParquet``, and plugin-backed **Dynamic Map Layers**. Ticking it on a raster, tile or vector-tile layer has no effect — those layers do not draw features one at a time, so the setting is ignored rather than producing a layer that cannot draw its source.

The layer repaints as soon as the setting is saved; no dashboard save or page reload is needed.
