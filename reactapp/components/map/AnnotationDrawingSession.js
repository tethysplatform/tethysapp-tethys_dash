import PropTypes from "prop-types";
import AnnotationEditor from "components/map/AnnotationEditor";
import { replaceAnnotationGroup } from "components/map/annotationGroups";

// The open drawing session's editor, on the data viewer's preview map, which
// draws it only while a group is being drawn (see map/useAnnotationEditing.js).
// Writes the group's items as the editor reports them, and puts them back as
// the session found them on Cancel.
const AnnotationDrawingSession = ({
  visualizationRef,
  session,
  onGroupsChange,
  onSessionChange,
}) => {
  const writeItems = (items) =>
    onGroupsChange((latest) =>
      replaceAnnotationGroup(latest, session.groupName, (group) => ({
        ...group,
        items,
      })),
    );
  return (
    <AnnotationEditor
      visualizationRef={visualizationRef}
      session={session}
      onChange={writeItems}
      onDone={(items) => {
        writeItems(items);
        onSessionChange(null);
      }}
      onCancel={() => {
        writeItems(session.startItems);
        onSessionChange(null);
      }}
    />
  );
};

AnnotationDrawingSession.propTypes = {
  visualizationRef: PropTypes.shape({ current: PropTypes.any }),
  // See annotationEditingPropType (map/useAnnotationEditing.js).
  session: PropTypes.object.isRequired,
  onGroupsChange: PropTypes.func.isRequired,
  onSessionChange: PropTypes.func.isRequired,
};

export default AnnotationDrawingSession;
