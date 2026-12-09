import {getToolById} from '../tools/registry';

const ROUTE_EVENT = 'folio:navigate';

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
 * Resolves the active tool ID from the current browser pathname (e.g. "/merge" -> "merge").
 * Ignores root "/", "/index.html", "/pdf-toolkit.html", and unknown paths.
 */
export function getToolIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null;

  // Cleanly parse path segments (works on Vercel clean URLs like /merge or /tool/merge)
  const rawPath = window.location.pathname
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();

  if (!rawPath || rawPath === 'index.html' || rawPath === 'pdf-toolkit.html') {
    return null;
  }

  const segments = rawPath.split('/');
  const candidate =
    segments[0] === 'tool' && segments[1] ? segments[1] : segments[0];

  return getToolById(candidate) ? candidate : null;
}

/**
 * Navigates to a clean URL path using the HTML5 History API (no "#" in URLs).
 * Safely falls back to in-memory event dispatch when opened directly via file://.
 */
export function navigateToToolPath(
  toolId: string | null,
  options: {replace?: boolean} = {},
): void {
  const targetPath = getToolPath(toolId);

  if (isHttpProtocol()) {
    try {
      const currentPath = window.location.pathname;
      if (currentPath !== targetPath || window.location.hash) {
        if (options.replace) {
          window.history.replaceState({toolId}, '', targetPath);
        } else {
          window.history.pushState({toolId}, '', targetPath);
        }
      }
    } catch {
      // Fallback safely if History API is restricted
    }
  }

  window.dispatchEvent(
    new CustomEvent<{toolId: string | null}>(ROUTE_EVENT, {
      detail: {toolId},
    }),
  );
}

/**
 * Subscribes to both browser back/forward (popstate) and programmatic navigation events.
 */
export function subscribeToRouteChange(
  callback: (toolId: string | null) => void,
): () => void {
  const onPopState = () => {
    callback(getToolIdFromLocation());
  };
  const onCustomNav = (e: Event) => {
    const custom = e as CustomEvent<{toolId: string | null}>;
    callback(custom.detail?.toolId ?? null);
  };

  window.addEventListener('popstate', onPopState);
  window.addEventListener(ROUTE_EVENT, onCustomNav);
  return () => {
    window.removeEventListener('popstate', onPopState);
    window.removeEventListener(ROUTE_EVENT, onCustomNav);
  };
}
