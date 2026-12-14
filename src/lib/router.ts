import {CATEGORIES, getToolById} from '../tools/registry';
import type {ToolCategory} from '../types/tool';

const ROUTE_EVENT = 'folio:navigate';

export type AppRoute =
  | {kind: 'home'}
  | {kind: 'tool'; toolId: string}
  | {kind: 'category'; category: ToolCategory};

const VALID_CATEGORIES = new Set<string>(CATEGORIES.map((c) => c.id));

function isValidCategory(value: string | null | undefined): value is ToolCategory {
  return Boolean(value && VALID_CATEGORIES.has(value));
}

function isHttpProtocol(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.protocol === 'http:' ||
    window.location.protocol === 'https:'
  );
}

/**
 * Returns the clean SEO path for a tool (e.g. "/merge") or "/" for home.
 * Never uses "#" hashes.
 */
export function getToolPath(toolId: string | null): string {
  if (!toolId) return '/';
  return `/${encodeURIComponent(toolId)}`;
}

/**
 * Returns the clean SEO path for a category page (e.g. "/category/organize").
 */
export function getCategoryPath(category: ToolCategory): string {
  return `/category/${encodeURIComponent(category)}`;
}

/**
 * Resolves the full application route from window.location.pathname.
 */
export function getRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return {kind: 'home'};

  const rawPath = window.location.pathname
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();

  if (!rawPath || rawPath === 'index.html' || rawPath === 'pdf-toolkit.html') {
    return {kind: 'home'};
  }

  const segments = rawPath.split('/');
  if (segments[0] === 'category' && isValidCategory(segments[1])) {
    return {kind: 'category', category: segments[1]};
  }

  const candidate =
    segments[0] === 'tool' && segments[1] ? segments[1] : segments[0];

  if (getToolById(candidate)) {
    return {kind: 'tool', toolId: candidate};
  }

  return {kind: 'home'};
}

/**
 * Resolves the active tool ID from the current browser pathname (e.g. "/merge" -> "merge").
 */
export function getToolIdFromLocation(): string | null {
  const route = getRouteFromLocation();
  return route.kind === 'tool' ? route.toolId : null;
}

function pushPath(targetPath: string, route: AppRoute, replace?: boolean): void {
  if (isHttpProtocol()) {
    try {
      const currentPath = window.location.pathname;
      if (currentPath !== targetPath || window.location.hash) {
        if (replace) {
          window.history.replaceState(route, '', targetPath);
        } else {
          window.history.pushState(route, '', targetPath);
        }
      }
    } catch {
      // Fallback safely if History API is restricted
    }
  }

  window.dispatchEvent(
    new CustomEvent<{toolId: string | null; route: AppRoute}>(ROUTE_EVENT, {
      detail: {
        toolId: route.kind === 'tool' ? route.toolId : null,
        route,
      },
    }),
  );
}

/**
 * Navigates to a clean tool URL path using the HTML5 History API (no "#" in URLs).
 */
export function navigateToToolPath(
  toolId: string | null,
  options: {replace?: boolean} = {},
): void {
  const targetPath = getToolPath(toolId);
  const route: AppRoute = toolId ? {kind: 'tool', toolId} : {kind: 'home'};
  pushPath(targetPath, route, options.replace);
}

/**
 * Navigates to a dedicated category hub page (e.g. "/category/organize").
 */
export function navigateToCategoryPath(
  category: ToolCategory,
  options: {replace?: boolean} = {},
): void {
  const targetPath = getCategoryPath(category);
  pushPath(targetPath, {kind: 'category', category}, options.replace);
}

/**
 * Subscribes to full application route changes (home, category, tool).
 */
export function subscribeToAppRoute(
  callback: (route: AppRoute) => void,
): () => void {
  const onPopState = () => {
    callback(getRouteFromLocation());
  };
  const onCustomNav = (e: Event) => {
    const custom = e as CustomEvent<{toolId: string | null; route?: AppRoute}>;
    if (custom.detail?.route) {
      callback(custom.detail.route);
    } else if (custom.detail?.toolId) {
      callback({kind: 'tool', toolId: custom.detail.toolId});
    } else {
      callback({kind: 'home'});
    }
  };

  window.addEventListener('popstate', onPopState);
  window.addEventListener(ROUTE_EVENT, onCustomNav);
  return () => {
    window.removeEventListener('popstate', onPopState);
    window.removeEventListener(ROUTE_EVENT, onCustomNav);
  };
}

/**
 * Backwards-compatible subscription returning toolId or null.
 */
export function subscribeToRouteChange(
  callback: (toolId: string | null) => void,
): () => void {
  return subscribeToAppRoute((route) => {
    callback(route.kind === 'tool' ? route.toolId : null);
  });
}
