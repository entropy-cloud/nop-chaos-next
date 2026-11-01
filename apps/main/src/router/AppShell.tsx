import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MainLayout, Sidebar, TabsBar } from '@nop-chaos/core';
import {
  filterMenusByRoles,
  findMenuItemByPath,
  sortMenus,
  type MenuItem,
} from '@nop-chaos/shared';
import { Button, Skeleton, toast } from '@nop-chaos/ui';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppBrand } from '../components/layout/AppBrand';
import { MobileTabBar } from '../components/layout/MobileTabBar';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { OfflineBanner } from '../components/layout/OfflineBanner';
import { SidebarUserMenu } from '../components/layout/SidebarUserMenu';
import { mergeRouteOnlySystemMenus } from '../config/systemMenus';
import { getCurrentHomePath } from '../config/homePath';
import { getShellProfile } from '../config/profile';
import { toRem } from '../config/layout';
import { useAuth } from '../hooks/useAuth';
import { useMenuConfigQuery } from '../hooks/useMenuConfig';
import { useShellConfig } from '../hooks/useShellConfig';
import { useTabManagement } from '../hooks/useTabManagement';
import { logoutRequest } from '../services/authApi';
import { confirmInApp } from '../services/confirm';
import { useLayoutStore } from '../store/layoutStore';
import { useTabStore } from '../store/tabStore';

function localizeMenus(items: MenuItem[], t: (key: string) => string): MenuItem[] {
  return items.map((item) => ({
    ...item,
    title: item.titleKey ? t(item.titleKey) : item.title,
    children: item.children ? localizeMenus(item.children, t) : undefined,
  }));
}

function LoadingView() {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Skeleton className="h-40 rounded-3xl" />
      <Skeleton className="h-40 rounded-3xl" />
      <Skeleton className="h-40 rounded-3xl" />
    </div>
  );
}

/**
 * Chromeless shell: renders only the content area, no Sidebar / TabsBar / TopBar.
 * Used when the resolved shell profile has `chromeMode === 'chromeless'`
 * (e.g. mobile / kiosk profiles). See docs/design/shell-profiles.md §4.2.
 */
function ChromelessShell() {
  return (
    <div className="min-h-screen bg-background text-foreground" data-nop-shell-chromeless="true">
      <main id="main-content" tabIndex={-1} className="nop-chromeless-main">
        <Outlet />
      </main>
      <MobileTabBar />
    </div>
  );
}

export function AppShell() {
  const profile = getShellProfile();

  if (profile.chromeMode === 'chromeless') {
    return <ChromelessShell />;
  }

  return <FullShell />;
}

function FullShell() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, token, logout } = useAuth();
  const shellConfig = useShellConfig();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const sidebarCollapsed = useLayoutStore((state) => state.sidebarCollapsed);
  const sidebarWidth = toRem(useLayoutStore((state) => state.sidebarWidthRem));
  const sidebarCollapsedWidth = toRem(useLayoutStore((state) => state.sidebarCollapsedWidthRem));
  const expandedMenuIds = useLayoutStore((state) => state.expandedMenuIds);
  const workspaceFullscreen = useLayoutStore((state) => state.workspaceFullscreen);
  const toggleSidebar = useLayoutStore((state) => state.toggleSidebar);
  const toggleMenuGroup = useLayoutStore((state) => state.toggleMenuGroup);
  const syncSidebarDefaults = useLayoutStore((state) => state.syncSidebarDefaults);
  const setWorkspaceFullscreen = useLayoutStore((state) => state.setWorkspaceFullscreen);
  const registerTab = useTabStore((state) => state.openTab);
  const syncActivePath = useTabStore((state) => state.setActivePath);
  const tabs = useTabManagement();

  const menuQuery = useMenuConfigQuery();

  const menuItems = useMemo(() => {
    const sorted = sortMenus(menuQuery.data?.items ?? []);
    const filtered = filterMenusByRoles(sorted, user?.roles ?? []);
    return localizeMenus(filtered, t);
  }, [menuQuery.data?.items, t, user?.roles]);

  const routeItems = useMemo(() => {
    const routeMenuResponse = mergeRouteOnlySystemMenus(menuQuery.data ?? { items: [] });
    const sorted = sortMenus(routeMenuResponse.items);
    const filtered = filterMenusByRoles(sorted, user?.roles ?? []);
    return localizeMenus(filtered, t);
  }, [menuQuery.data, t, user?.roles]);

  const currentMenu = useMemo(
    () => findMenuItemByPath(routeItems, location.pathname),
    [location.pathname, routeItems],
  );

  useEffect(() => {
    if (!currentMenu) {
      return;
    }

    registerTab({
      path: location.pathname,
      title: currentMenu.title ?? currentMenu.id,
      icon: currentMenu.icon,
      closable: location.pathname !== getCurrentHomePath(),
    });
  }, [currentMenu, location.pathname, registerTab]);

  useEffect(() => {
    syncActivePath(location.pathname);
  }, [location.pathname, syncActivePath]);

  useEffect(() => {
    syncSidebarDefaults({
      sidebarWidthRem: shellConfig.shell.sidebarWidthRem,
      sidebarCollapsedWidthRem: shellConfig.shell.sidebarCollapsedWidthRem,
    });
  }, [
    shellConfig.shell.sidebarCollapsedWidthRem,
    shellConfig.shell.sidebarWidthRem,
    syncSidebarDefaults,
  ]);

  useEffect(() => {
    const syncFullscreenState = () => {
      setWorkspaceFullscreen(document.fullscreenElement === shellRef.current);
    };

    document.addEventListener('fullscreenchange', syncFullscreenState);

    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
    };
  }, [setWorkspaceFullscreen]);

  const handleToggleWorkspaceFullscreen = useCallback(async () => {
    const shellElement = shellRef.current;

    if (!shellElement) {
      return;
    }

    const isShellFullscreen = document.fullscreenElement === shellElement;
    setMobileSidebarOpen(false);

    if (workspaceFullscreen || isShellFullscreen) {
      setWorkspaceFullscreen(false);

      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          return;
        }
      }

      return;
    }

    setWorkspaceFullscreen(true);

    if (document.fullscreenEnabled && typeof shellElement.requestFullscreen === 'function') {
      try {
        await shellElement.requestFullscreen();
      } catch {
        setWorkspaceFullscreen(false);
        return;
      }
    } else {
      setWorkspaceFullscreen(false);
    }
  }, [setWorkspaceFullscreen, workspaceFullscreen]);

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) {
        return false;
      }

      const tagName = target.tagName.toLowerCase();

      return (
        target.isContentEditable ||
        tagName === 'input' ||
        tagName === 'textarea' ||
        tagName === 'select'
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      const key = event.key.toLowerCase();
      const shouldToggle = key === 'f11' || (event.ctrlKey && event.shiftKey && key === 'f');

      if (!shouldToggle) {
        return;
      }

      event.preventDefault();
      void handleToggleWorkspaceFullscreen();
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleToggleWorkspaceFullscreen]);

  const handleLogout = async () => {
    if (
      !(await confirmInApp(t('auth.logoutConfirm'), {
        title: t('common.confirm', { defaultValue: 'Confirm' }),
        confirmText: t('auth.logout', { defaultValue: 'Logout' }),
        destructive: true,
      }))
    ) {
      return;
    }

    let remoteLogoutFailed = false;

    try {
      await logoutRequest(token);
    } catch (error) {
      remoteLogoutFailed = true;
      toast.error(error instanceof Error ? error.message : t('auth.logoutFailed'));
    }

    logout();
    navigate('/auth/login', { replace: true });

    if (!remoteLogoutFailed) {
      toast.success(t('auth.loggedOut'));
    }
  };

  const shellSidebar = (
    <div className="relative h-screen overflow-visible">
      <Sidebar
        items={menuItems}
        activePath={location.pathname}
        expandedIds={expandedMenuIds}
        collapsed={sidebarCollapsed}
        brand={<AppBrand compact={sidebarCollapsed} />}
        footer={
          <SidebarUserMenu
            collapsed={sidebarCollapsed}
            onLogout={() => void handleLogout()}
            onToggleSidebar={toggleSidebar}
          />
        }
        onNavigate={(path) => {
          navigate(path);
          setMobileSidebarOpen(false);
        }}
        onToggleGroup={toggleMenuGroup}
      />
      <Button
        variant="outline"
        size="icon-sm"
        className="absolute -right-4 top-7 z-10 max-lg:hidden rounded-full border border-[hsl(var(--border))] bg-[var(--card-surface)] shadow-md"
        onClick={toggleSidebar}
      >
        {sidebarCollapsed ? (
          <ChevronRight className="size-4" />
        ) : (
          <ChevronLeft className="size-4" />
        )}
      </Button>
    </div>
  );

  return (
    <div
      ref={shellRef}
      style={{
        ['--sidebar-width' as string]: sidebarCollapsed ? sidebarCollapsedWidth : sidebarWidth,
        ['--sidebar-width-expanded' as string]: sidebarWidth,
        ['--sidebar-width-collapsed' as string]: sidebarCollapsedWidth,
      }}
    >
      <MainLayout
        sidebar={shellSidebar}
        topBar={
          <MobileTopBar
            title={currentMenu?.title ?? t('common.loading')}
            onToggleSidebar={() => setMobileSidebarOpen((value) => !value)}
            onLogout={() => void handleLogout()}
            onUserMenuActionComplete={() => setMobileSidebarOpen(false)}
          />
        }
        mobileSidebar={
          <div className="w-[var(--sidebar-width-expanded)] max-w-[80vw]">
            <Sidebar
              items={menuItems}
              activePath={location.pathname}
              expandedIds={expandedMenuIds}
              collapsed={false}
              brand={<AppBrand />}
              footer={
                <SidebarUserMenu
                  onLogout={() => void handleLogout()}
                  onActionComplete={() => setMobileSidebarOpen(false)}
                />
              }
              onNavigate={(path) => {
                navigate(path);
                setMobileSidebarOpen(false);
              }}
              onToggleGroup={toggleMenuGroup}
            />
          </div>
        }
        mobileSidebarOpen={mobileSidebarOpen}
        onCloseMobileSidebar={() => setMobileSidebarOpen(false)}
        workspaceFullscreen={workspaceFullscreen}
        tabsBar={
          <div>
            <OfflineBanner />
            <TabsBar
              tabs={tabs.tabs}
              activePath={location.pathname}
              onSelect={tabs.setActivePath}
              onClose={tabs.closeTab}
              onCloseOthers={tabs.closeOtherTabs}
              onCloseAll={tabs.closeAllTabs}
              onRefresh={() => window.location.reload()}
              onToggleFullscreen={() => void handleToggleWorkspaceFullscreen()}
              isFullscreen={workspaceFullscreen}
            />
          </div>
        }
      >
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="theme-blob blob-a" />
          <div className="theme-blob blob-b" />
          <div className="theme-blob blob-c" />
        </div>
        {menuQuery.isLoading ? (
          <LoadingView />
        ) : (
          <div className="animate-fade-in-up" key={location.pathname}>
            <Outlet />
          </div>
        )}
      </MainLayout>
    </div>
  );
}
