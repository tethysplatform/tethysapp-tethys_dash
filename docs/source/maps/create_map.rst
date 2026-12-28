.. _create_map:

Create a Map
============


To create a map in the dashboard, add or edit a dashboard item (:doc:`../dashboard_editing`).

In the visualization editor, open the **Visualization Type** dropdown and select **Map**.

   .. image:: ../../images/create_map.png
      :align: center

|


The following options are available to configure the map:

--------
Base Map
--------


A list of available basemaps for the map.

-----------------
Layers
-----------------


A table summarizes the configured layers for the map. To add a new layer, click "Add Layer" and complete the necessary configurations. Once saved, layers appear in the table, where they can also be deleted or edited. See the :ref:`layer_configuration` section for more details.

You can also reorder layers in this table to change their rendering order.

----------------
Map Extent
----------------


Choose either **"Use the Previewed Map Extent"** (the map zooms to the current view) or **"Use a Custom Extent"** (enter minimum and maximum latitude/longitude values and optionally an extent variable name).

The map always opens at this extent. To go to a particular layer, use its magnifier in the layer control (see `Layer Controls`_).

Below the extent, two more settings link this map to others on the dashboard:

- **View Group**: The name of the linked view group this map belongs to. Leave it blank for an independent map. See `Linked Map View Groups`_ below.
- **Use as the view group's initial extent**: This map's extent becomes the view the whole group opens at. Available only once a view group name is entered, and only for an extent that is not built from a variable template — a templated extent has no value until the variable does, so it cannot supply an opening view.
- **Linked Extent Group**: The name of the linked extent group this map belongs to. Members keep their own views; a Linked Extents layer on any member outlines where the others are looking. See `Linked Extent Groups`_ below.

.. _view_groups:

-----------------------
Linked Map View Groups
-----------------------

Maps that share a **View Group** name pan and zoom together. Move one and every other member follows; the position the cursor is hovering over on one map is marked on the others, so the same location can be compared across a satellite view, a model output and a basemap side by side.

**Joining a group.** Type the same name into **View Group** on each map that should be linked. Names are trimmed of surrounding spaces and matched exactly, including case — ``Basin`` and ``basin`` are two different groups. An empty name means the map is not in a group.

**The opening view.** By default a group opens wherever its first member happens to start. To control it, tick **Use as the view group's initial extent** on one member; that map's extent then becomes the view every member opens at. At most one map per group can carry the flag — saving a map with it set clears it from any other member of the same group, so the last one saved is the one that wins.

**Plugin-supplied maps.** A map returned by a plugin can join a group by including ``viewGroup`` in its ``map_extent`` (see :ref:`visualizationplugins`), but it cannot supply the group's opening view: the plugin's extent does not exist until the plugin has run. The initial-extent flag is honored only on the built-in **Map** visualization and is set only from this editor.

**Popup layouts.** Maps inside a map's popup layout never join a view group. The setting is hidden there, and any group membership on an imported or copied popup map is dropped.

.. _linked_extent_groups:

---------------------
Linked Extent Groups
---------------------

Maps that share a **Linked Extent Group** name do not move together. Each keeps its own view and reports where it is looking, so a map with a :ref:`Linked Extents layer <linked_extents_layer>` can outline the others. That is how an inset is made: a small map showing the whole region, with a rectangle marking the area a larger, zoomed-in map is showing.

**Making an inset.**

1. Give the zoomed-in map and the zoomed-out map the same **Linked Extent Group** name, for example ``Basin``.
2. Add a **Linked Extents** layer to the zoomed-out map.
3. Save. As viewers pan and zoom the detail map, its outline moves on the inset.

Every member of a group can carry a Linked Extents layer, and a group can have any number of members. An inset tracking three detail maps draws three outlines.

**Names** are trimmed and matched exactly, as view group names are. A map can be in a view group and a linked extent group at once; members of both groups never outline each other, since they always share a view.

**Hidden tabs.** Only maps on the tab being viewed are outlined. A map on another tab drops out of its group's outlines until its tab is shown again.

**Plugin-supplied maps** join by including ``linkedExtentGroup`` in their ``map_extent``. **Popup layouts** never join, and a group name on an imported or copied popup map is dropped.

**Limitations.** A map whose view crosses the antimeridian (180° longitude), or contains a pole, may draw a wrong outline or none at all.


------------
Map Controls
------------


The **Map Controls** section, below **Map Extent**, sets where the map's layer control and legend sit. Click its header to open it. Choose a corner for each from the **Layers** and **Legend** lists, **Top left**, **Top right**, **Bottom left** or **Bottom right**, or **Hidden** to leave it off the map. The preview moves the control as soon as you choose.

Controls placed in the same corner stack, with the layer control nearest the corner. When two open controls share a side of the map, each shrinks and scrolls so that both fit. A new map shows the layer control at the bottom right and the legend at the bottom left.

A map from a plugin may choose where its own controls sit, and a choice made here takes precedence over it. For such a map, the section follows the plugin's own inputs, and its lists become available once the map preview has loaded.


----------------
Map Drawing
----------------


Map drawing lets you add features directly to the map:

- **Drawn Feature Limit**: Maximum number of items that can be drawn. Once the limit is reached, each new shape replaces the oldest.
- **Allowed Types**: Select which shapes can be drawn: **Point**, **LineString**, **Polygon**, **Rectangle**.
- **Variable Name**: Save drawings under a variable name for use in other visualizations. The variable holds every shape on the map and is updated each time you finish a shape, whether or not a limit is set. **Clear All Features** empties it, so visualizations that use it go back to how they looked before anything was drawn.

To stop drawing, click **Stop Drawing** or press **Escape**. Escape also discards a shape you have started but not finished; shapes you have finished stay on the map. Escape does nothing while you are typing in a field.

.. _map_selection:

----------------
Map Selection
----------------


Clicking a feature drops a pin where the map was clicked and outlines the selected feature. The **Map Selection** section controls both for the whole map:

- **Clicked location**: the pin at the click point.
- **Selected feature**: the outline around the selected feature.

Each row has three checkboxes:

- **Show on map**: draw it on the map. Both are on by default. Turning one off changes nothing else a click does: the attribute table, the popup layout and the variable inputs still update.
- **Show in legend**: list it in the map's legend as "Clicked location" or "Selected feature", with its symbol. The entry is always listed, even before anything has been clicked. Available only while **Show on map** is on.
- **Show in layer control**: list it in the map's layer control, under the same name, so viewers can hide and show it there. It appears there once something has been clicked. On by default; available only while **Show on map** is on.

A layer's click tolerance ring still draws when the pin is hidden. Hovering never draws the pin or the outline. Changes take effect from the next click.





   .. image:: ../../images/create_map_completed.png
      :align: center

|

-------------------
Layer Controls
-------------------


The layer control lists the map's layers. Each layer in it has a checkbox to toggle its visibility and a magnifier button to zoom to it. It sits at the bottom right of the map unless it is moved or hidden under `Map Controls`_.

Layers are listed in the order they are drawn, with the top layer first and the basemap last. This is the reverse of the layer table in the editor, where the last row is drawn on top. Reordering the table reorders the list.

The map's annotation groups are listed in their own **Annotations** section, below the layers. See :ref:`annotations_layer`.

**Zoom to layer.** Clicking a layer's magnifier fits the map to that layer's extent, with a small margin on every side. It works whether or not the layer is currently visible. A map in a view group moves the rest of its group with it, as any pan or zoom would.

- **Vector layers** (GeoJSON, KML, Shapefile, annotations) zoom to their features. A layer that has not been shown yet may take a moment to load before the map moves. An **ESRI Feature Service** zooms to the part of the service in the current view. A layer with no features does not move the map.
- **Raster layers** (GeoTIFF, Zarr, static image) zoom to the extent of the file or image. A raster whose file failed to open has its button disabled.
- **Tile layers**, including the basemap, zoom to their full tile coverage, which for a basemap is the whole world.
- **ESRI Image and Map Service** and **WMS** layers cannot be zoomed to, so their button is disabled.

A layer that is a single point, or very small, is zoomed to no closer than its **Zoom Limit**, set on the layer's :ref:`Layer tab <layer_tab>` (zoom level 16 when left blank). The map never zooms to where the layer is hidden by its own **Min Zoom**, **Max Zoom**, **Min Resolution** or **Max Resolution**.

-------------------------
Map Status and Alerts
-------------------------

Maps report what they are doing in messages across the top of the map itself, rather than leaving a layer that is still working — or has failed — looking like an empty map.

- **Loading** (informational): Names every layer currently loading, on one line, e.g. ``Loading Flowlines, Depth Grid…``; a list too long for the line is cut short. A plugin layer that reports progress with ``self.send_update(...)`` shows its percentage alongside its name. The message clears itself when the layers settle, and the map's controls stay where they are while it shows.
- **Failure** (red): Names each layer that failed and why — an unreachable host, an unreadable coordinate system, a file over the size limit, a plugin that is not installed. Dismiss it to get it out of the way; it returns if a later load fails differently. The same message is repeated inside the layer control next to the layer it belongs to.

The layer control lists each layer's failure message beside its visibility checkbox. Loading is reported only by the map's loading message, since the layer control is collapsed by default.


