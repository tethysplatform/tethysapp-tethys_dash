import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import {
  ANNOTATIONS_METADATA_KEY,
  normalizeAnnotationGroups,
  withAnnotationGroups,
} from "components/map/annotationGroups";

/**
 * The data viewer's annotation editing: the groups its Map Annotations
 * section lists and its preview map draws, how it writes them, and the open
 * drawing session.
 *
 * The groups are the tile's settings as the data viewer is editing them, not
 * the substituted copy the map draws: a `${Variable}` in annotation text must
 * be written back as the template, not as today's value. A write changes those
 * settings and nothing else, so the data viewer's Save takes it into the
 * dashboard's unsaved edits like any other setting, and its Close discards it.
 *
 * @param {object} params
 * @param {object} params.settings the tile's settings being edited
 * @param {Function} params.setSettings their state setter, given an updater
 * @param {boolean} params.offered whether the tile's annotations are edited
 *   here: a map visualization, outside a popup layout
 * @param {boolean} params.canDraw whether a group can be drawn now: the
 *   preview has loaded as a map, and nothing else is being drawn on it
 * @returns {object|null} the groups, their writer, the session and whether
 *   one can start, or null when the annotations are not edited here
 */
export default function useAnnotationEditing({
  settings,
  setSettings,
  offered,
  canDraw,
}) {
  const groups = useMemo(
    () => normalizeAnnotationGroups(settings?.[ANNOTATIONS_METADATA_KEY]),
    [settings],
  );

  const [session, setSession] = useState(null);

  // A session ends if drawing stops being possible, rather than coming back
  // open with it. Nothing the data viewer shows during a session can do that
  // (its inputs are hidden), and the completed edits are already in the
  // settings, so nothing is lost either way.
  const drawable = Boolean(offered && canDraw);
  useEffect(() => {
    if (!drawable) setSession(null);
  }, [drawable]);

  // And one starts only on a map that can be drawn on. The Draw buttons are
  // disabled until then; a session with no map would leave the data viewer
  // hiding its Save and Close with no Done to come back from.
  const onSessionChange = useCallback(
    (next) => {
      if (next === null || drawable) setSession(next);
    },
    [drawable],
  );

  const onGroupsChange = useCallback(
    (update) => {
      // Always an updater, given the groups as they are when the write lands
      // rather than as they rendered: two writes in one tick then both count.
      setSettings((previous) =>
        withAnnotationGroups(
          previous,
          update(
            normalizeAnnotationGroups(previous?.[ANNOTATIONS_METADATA_KEY]),
          ),
        ),
      );
    },
    [setSettings],
  );

  return useMemo(
    () =>
      offered
        ? {
            groups,
            onGroupsChange,
            session,
            onSessionChange,
            canDraw: drawable,
          }
        : null,
    [offered, groups, onGroupsChange, session, onSessionChange, drawable],
  );
}

/** What useAnnotationEditing returns when the annotations are edited here. */
export const annotationEditingPropType = PropTypes.shape({
  /** The map's groups as saved, before variable substitution. */
  groups: PropTypes.arrayOf(
    PropTypes.shape({
      name: PropTypes.string.isRequired,
      defaults: PropTypes.object.isRequired,
      items: PropTypes.array.isRequired,
    }),
  ).isRequired,
  /**
   * Writes the groups into the settings being edited, through an updater
   * `(groups) => groups` applied to the groups as they are then.
   */
  onGroupsChange: PropTypes.func.isRequired,
  /** The open drawing session, or null. */
  session: PropTypes.shape({
    groupName: PropTypes.string.isRequired,
    layerName: PropTypes.string.isRequired,
    title: PropTypes.string,
    defaults: PropTypes.object,
    items: PropTypes.array,
    startItems: PropTypes.array,
  }),
  onSessionChange: PropTypes.func.isRequired,
  /** Whether a group can be drawn now: the preview has loaded as a map. */
  canDraw: PropTypes.bool.isRequired,
});
