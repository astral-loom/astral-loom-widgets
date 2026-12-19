import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Container that overlay content (modals, popovers, toasts) should render
 * into. `HTMLElement` for a custom mount point, `ShadowRoot` when the widget
 * tree lives inside a shadow DOM, or `null` to fall back to `document.body`.
 */
export type LoomPortalContainer = HTMLElement | ShadowRoot | null;

const LoomPortalContext = createContext<LoomPortalContainer>(null);

export interface LoomPortalProviderProps {
  /**
   * Custom container for overlay content. Pass the `ShadowRoot` (or an
   * element inside it) when embedding inside a shadow DOM so overlays keep
   * the scoped `--loom-*` theme tokens instead of escaping to
   * `document.body`. Omit or pass `null` for the default `document.body`
   * behavior.
   */
  container?: LoomPortalContainer;
  children: ReactNode;
}

/**
 * Provides the portal container for descendant {@link LoomPortal} overlays.
 * Standard `document.body` apps need no provider: without one, overlays
 * render into `document.body` exactly as before.
 */
export function LoomPortalProvider({ container = null, children }: LoomPortalProviderProps) {
  return <LoomPortalContext.Provider value={container}>{children}</LoomPortalContext.Provider>;
}

/** The configured portal container, or `null` for the `document.body` default. */
export function useLoomPortalContainer(): LoomPortalContainer {
  return useContext(LoomPortalContext);
}

export interface LoomPortalProps {
  children: ReactNode;
  /** Per-portal override; wins over the provider container when provided. */
  container?: LoomPortalContainer;
}

/**
 * Renders overlay content into the configured portal container, falling
 * back to `document.body` when none is configured (or during SSR, where
 * there is no document).
 */
export function LoomPortal({ children, container }: LoomPortalProps) {
  const contextContainer = useLoomPortalContainer();
  const target = container !== undefined ? container : contextContainer;
  if (target) {
    return createPortal(children, target);
  }
  if (typeof document === 'undefined') {
    return null;
  }
  return createPortal(children, document.body);
}
