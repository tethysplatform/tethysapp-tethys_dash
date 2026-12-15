import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ANNOTATIONS_METADATA_KEY,
  normalizeAnnotationGroups,
  withAnnotationGroups,
} from "components/map/annotationGroups";

/**
 * The data viewer's side of the annotation button: the groups it edits, how it
 * writes them, and the open drawing session.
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
 * @param {boolean} params.offered whether the preview can be annotated: a map,
 *   outside a popup layout, with nothing else being drawn on it
 * @returns {object|null} the AnnotationControl's props, or null when the
 *   button is not offered
 */
export default function useAnnotationEditing({
  settings,
  setSettings,
  offered,
}) {
  const groups = useMemo(
    () => normalizeAnnotationGroups(settings?.[ANNOTATIONS_METADATA_KEY]),
    [settings],
  );

  const [session, setSession] = useState(null);

  // A session ends if the button stops being offered, rather than coming back
  // open with it. Nothing the data viewer shows during a session can do that
  // (its inputs are hidden), and the completed edits are already in the
  // settings, so nothing is lost either way.
  useEffect(() => {
    if (!offered) setSession(null);
  }, [offered]);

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
        ? { groups, onGroupsChange, session, onSessionChange: setSession }
        : null,
    [offered, groups, onGroupsChange, session],
  );
}
