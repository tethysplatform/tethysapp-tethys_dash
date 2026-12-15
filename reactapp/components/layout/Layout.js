import { Route, Routes, useLocation } from "react-router-dom";
import PropTypes from "prop-types";
import { useContext, useLayoutEffect } from "react";
import LoadingAnimation from "components/loader/LoadingAnimation";
import NotFound from "components/error/NotFound";
import { AppContext } from "components/contexts/Contexts";

function Layout({ children }) {
  const { routes } = useContext(AppContext);
  const { pathname } = useLocation();

  // Each page starts at the top. While the controls float (headerMode.js) the
  // window itself scrolls, and moving to another page in the app keeps the
  // window's offset: a dashboard opened from far down the landing page opened
  // at its bottom. Before paint, so the old offset never shows. In fixed mode
  // the window never scrolls, so this does nothing.
  useLayoutEffect(() => {
    if (window.scrollY !== 0) window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="h-100">
      <Routes>
        {routes}
        <Route
          key="route-dashboard-loading"
          path="/dashboard/*"
          element={<LoadingAnimation text="Loading Dashboard..." />}
        />
        <Route key="route-not-found" path="*" element={<NotFound />} />
      </Routes>
      {children}
    </div>
  );
}

Layout.propTypes = {
  navLinks: PropTypes.arrayOf(
    PropTypes.shape({
      title: PropTypes.string,
      to: PropTypes.string,
      eventKey: PropTypes.string,
    }),
  ),
  routes: PropTypes.arrayOf(PropTypes.node),
  children: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.element),
    PropTypes.arrayOf(PropTypes.object),
    PropTypes.element,
  ]),
};

export default Layout;
