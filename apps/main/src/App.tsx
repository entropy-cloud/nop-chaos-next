import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AppRoutes } from './router/AppRoutes';
import { useAuthBootstrap } from './hooks/useAuth';
import { useMenuConfigQuery } from './hooks/useMenuConfig';
import { registerBaseSharedModules } from './plugins/sharedModules';
import { useThemeStore } from './store/themeStore';
import { useSystemDisplayMode } from './hooks/useSystemDisplayMode';
import { FluxDebuggerPanelMount } from './flux/fluxDebuggerPanelMount';

let didRegisterSharedModules = false;

export default function App() {
  const themeConfig = useThemeStore((state) => state.themeConfig);
  const navigate = useNavigate();
  const location = useLocation();
  const currentPathRef = useRef(location.pathname);
  const navigateRef = useRef(navigate);
  const { isAuthenticated, bootstrapStatus } = useAuthBootstrap();
  const bootstrapPending = bootstrapStatus === 'idle' || bootstrapStatus === 'pending';
  useMenuConfigQuery(isAuthenticated && !bootstrapPending);

  useSystemDisplayMode(themeConfig);

  useLayoutEffect(() => {
    currentPathRef.current = location.pathname;
    navigateRef.current = navigate;
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (didRegisterSharedModules) {
      return;
    }

    registerBaseSharedModules();
    didRegisterSharedModules = true;
  }, []);

  return (
    <>
      <AppRoutes />
      {/* R3.1（nop-entropy plan 2719）：真实页面 debugger 录制控件（__FLUX_DEVTOOLS__ 门控） */}
      <FluxDebuggerPanelMount />
    </>
  );
}
