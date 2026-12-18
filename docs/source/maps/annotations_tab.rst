.. _annotations_tab:

------------------------------
Annotations and Linked Extents
------------------------------

Two kinds of map content are placed by you rather than read from a data source:

- **Annotations** are lines, arrows and text that you draw on a map, kept in named groups. You manage them in the visualization editor's **Map Annotations** section and draw them on the map's preview, rather than adding them as a layer.
- A **Linked Extents** layer outlines where other maps on the dashboard are looking. It turns a zoomed-out map into an inset for a zoomed-in one. You add it from the layer editor like any other layer.

Neither opens popups, takes part in map click or hover queries, or snaps the cursor. Both appear in the map's layer control, so viewers can turn them on and off.


.. _annotations_layer:

+++++++++++
Annotations
+++++++++++

Annotations are lines, arrows and text pinned to places on the map. They stay where you drew them as viewers pan and zoom. Lines, arrowheads and text keep the same size on screen at every zoom level, while the distance a line covers stays the same on the ground.

A map keeps its annotations in **groups**, such as one for gauge callouts and one for basin notes. The map's layer control lists each group by name under **Annotations**, below the map's layers, so viewers can show and hide each group and zoom to it. Groups always draw above the map's layers, and a later group draws above an earlier one. Any map can have annotations, including a map from a plugin.

**The Map Annotations section.** Open the map's visualization editor (see :doc:`../dashboard_visualizations`). On the **Visualization** tab, the **Map Annotations** section sits just above **Map Selection**, or after the settings of a map from a plugin. Click its header to open it. It lists the map's groups:

- **Add group** adds an empty group named *Annotations 1*, *Annotations 2*, and so on.
- **Draw** starts drawing in that group on the map. See *Drawing* below. It is available once the map preview has loaded: for a new map, choose its base map first.
- The pencil icon renames the group. Press Enter or click **Rename** to keep the new name, or press Escape to keep the old one. Each group on a map needs its own name, and a name cannot contain ``${``.
- The trash icon deletes the group. A group that holds annotations asks first.
- **Default styles** shows the styles every annotation in the group starts from. See *Default styles and overrides* below.

Annotations cannot be edited on the dashboard itself, and the section is not offered for a map inside a popup layout.

**Saving.** Your changes, in the section or on the map, are saved with the rest of the visualization editor's settings. The editor's **Save** keeps them and **Close** discards them, like any other change you make there. As with every edit, save the dashboard to keep them. Editing annotations never reloads the map.

**Drawing.** Click a group's **Draw** to edit that group on the map, with a toolbar over it:

- **Select** — click an annotation to select it. Drag it to move it, or drag one of its points to reshape it. Alt+click a point to remove it, and double-click text to edit it. Selected text shows a round handle; drag it around the text to rotate it, holding Shift to snap to 15° steps. A side panel opens on the right of the map for the selection: see *Default styles and overrides* below. **Delete** (or the Delete key) removes the selection.
- **Line** and **Arrow** — click to add points, then double-click or press Enter to finish. Escape abandons the line being drawn. An arrow's head goes on its last point.
- **Text** — click the map to place text, or click existing text to edit it. Enter saves, Shift+Enter starts a new line, and Escape reverts.

Dragging anywhere that is not an annotation pans the map in every tool, and the mouse wheel zooms. While you draw, the map fills the visualization editor: its settings and its **Save** and **Close** buttons are hidden, as are the map's own drawing tools. Click **Done** when you have finished, or **Cancel** to put the group back as it was when you clicked **Draw**. Either one brings the settings back, with the **Map Annotations** section still open. Clicking anywhere outside the map finishes a line or arrow you are still drawing, so it is kept.

**Default styles and overrides.** A group's **Default styles** are the styles each of its annotations starts from, in up to two sections. **Lines and arrows** holds the line color and width and the arrowheads; **Text** holds the text color, size, outline color, placement and rotation. Both start folded: click a section's name to open it, and again to fold it. A section you open stays open as you look at the other groups. Rotation is in degrees clockwise, may be zero or negative, and stays relative to the map.

The panel shows only the styles the group's annotations use. A group of text shows only **Text**, and **Arrowheads** appears once the group has an arrow. A group with nothing drawn yet shows every style, and a style you have already set always shows, with the rest of its section, so you can see and change it.

One annotation can override any of those properties for itself. Select it while drawing, and the side panel lists the properties that apply to it, plus its text for a text annotation. An overridden property shows **Reset to default**; every other property shows **Group default** and keeps following the default when it changes. A text field left blank in the panel returns to its previous text: delete the annotation to remove it.

Arrowheads belong to arrows: a plain line never draws them, whatever the default says. Setting an arrow's own arrowheads to **None** turns it into a line.

**Text placement.** Text is drawn beside the point you clicked, on the side its placement names, so a callout can sit next to the end of an arrow. Text never hides behind other text; overlapping annotations are separated only by the outline drawn around each one.

**Variable inputs in text.** Text may include a variable input with the usual ``${Variable Name}`` syntax. Viewers see the variable's value, which updates when the variable changes, while you see and edit the ``${...}`` text itself. A variable with no value draws as empty text rather than holding back the map.

**Annotations layers from earlier versions.** Annotations used to be a layer type. When a dashboard that still has Annotations layers is opened or imported, each one becomes a group with the layer's name, and the dashboard keeps it that way the next time it is saved. The group draws above the map's layers, wherever the layer sat in the layer list. A map inside a popup layout keeps its Annotations layers: they still draw, but their annotations can no longer be edited.


.. _linked_extents_layer:

+++++++++++++++++++++
Linked Extents Layers
+++++++++++++++++++++

A Linked Extents layer draws the current view of every other map in its map's linked extent group as an outline, updated live as those maps pan and zoom. See :ref:`linked_extent_groups` for how maps join a group.

Its layer editor leaves out the Style, Labels, Legend and popup tabs. The **Layer** tab omits the query, snapping and image-rendering properties, and keeps opacity and the zoom and resolution limits.

The **Outline** tab sets the outline color, the outline width, and an optional fill color. All of the layer's outlines share this style. When the map is in no linked extent group, the tab says so: the layer then draws nothing.

What gets outlined:

- Every other member of the group whose map is on the tab being viewed. A map on a hidden tab, or one that has not loaded yet, is not outlined until it is shown.
- Never the map that carries the layer, and never a member that also shares its **View Group**. Those maps always show the same view, so the outline would only trace the map's own edges.
- An outline follows the other map's true footprint. Between maps in different projections it may draw as a slightly skewed shape rather than a rectangle.

Outlines are for display only: dragging or clicking one does not move the map it stands for. While you edit a map in the visualization editor, its preview shows the outlines of the dashboard's other group members, so you can see the result before saving.

Linked Extents layers are not offered for maps inside a popup layout, which never join a group.
