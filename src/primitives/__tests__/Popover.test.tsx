import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Popover } from '../Popover';

describe('Popover', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('implements WAI-ARIA disclosure semantics and toggles open/closed', () => {
    render(<Popover trigger="Details">Popover body</Popover>);

    const trigger = screen.getByRole('button', { name: 'Details' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const controlsId = trigger.getAttribute('aria-controls');
    expect(controlsId).toBeTruthy();
    expect(screen.queryByText('Popover body')).toBeNull();

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    const panel = screen.getByRole('region', { name: 'Details' });
    expect(panel.id).toBe(controlsId);
    expect(panel.textContent).toBe('Popover body');

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Popover body')).toBeNull();
  });

  it('closes on Escape and restores keyboard focus to the trigger', () => {
    render(
      <Popover trigger="Open menu">
        <button type="button">Inside action</button>
      </Popover>,
    );

    const trigger = screen.getByRole('button', { name: 'Open menu' });
    fireEvent.click(trigger);

    const insideButton = screen.getByRole('button', { name: 'Inside action' });
    insideButton.focus();
    expect(document.activeElement).toBe(insideButton);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Inside action' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on outside pointer click but stays open when clicking inside the panel', () => {
    render(
      <div>
        <button type="button">Outside</button>
        <Popover trigger="Info">
          <span>Panel content</span>
        </Popover>
      </div>,
    );

    const trigger = screen.getByRole('button', { name: 'Info' });
    fireEvent.click(trigger);
    expect(screen.getByText('Panel content')).toBeTruthy();

    fireEvent.pointerDown(screen.getByText('Panel content'));
    expect(screen.getByText('Panel content')).toBeTruthy();

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByText('Panel content')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('generates unique IDs via useId() for multiple independent popovers', () => {
    render(
      <div>
        <Popover trigger="First" defaultOpen>
          First content
        </Popover>
        <Popover trigger="Second" defaultOpen>
          Second content
        </Popover>
      </div>,
    );

    const firstTrigger = screen.getByRole('button', { name: 'First' });
    const secondTrigger = screen.getByRole('button', { name: 'Second' });

    const firstControls = firstTrigger.getAttribute('aria-controls');
    const secondControls = secondTrigger.getAttribute('aria-controls');

    expect(firstControls).toBeTruthy();
    expect(secondControls).toBeTruthy();
    expect(firstControls).not.toBe(secondControls);
    expect(firstTrigger.id).not.toBe(secondTrigger.id);
  });

  it.each(['top', 'bottom', 'start', 'end'] as const)(
    'applies placement class and data-placement for %s',
    (placement) => {
      render(
        <Popover trigger="Place" placement={placement} defaultOpen>
          Content
        </Popover>,
      );

      const panel = screen.getByRole('region', { name: 'Place' });
      expect(panel.getAttribute('data-placement')).toBe(placement);
      expect(panel.className).toContain(`loom-popover-panel-${placement}`);
    },
  );

  it('renders panel into portalContainer when provided and handles outside click', () => {
    const portalHost = document.createElement('div');
    document.body.appendChild(portalHost);

    try {
      render(
        <Popover trigger="Portal trigger" portalContainer={portalHost} defaultOpen>
          <span>Portaled content</span>
        </Popover>,
      );

      const panel = screen.getByRole('region', { name: 'Portal trigger' });
      expect(portalHost.contains(panel)).toBe(true);

      fireEvent.pointerDown(screen.getByText('Portaled content'));
      expect(screen.getByText('Portaled content')).toBeTruthy();

      fireEvent.pointerDown(document.body);
      expect(screen.queryByText('Portaled content')).toBeNull();
    } finally {
      document.body.removeChild(portalHost);
    }
  });

  it('supports controlled open state and disabled prop', () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <Popover trigger="Controlled" open={false} onOpenChange={onOpenChange}>
        Controlled content
      </Popover>,
    );

    const trigger = screen.getByRole('button', { name: 'Controlled' });
    fireEvent.click(trigger);
    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(screen.queryByText('Controlled content')).toBeNull();

    rerender(
      <Popover trigger="Controlled" open={true} onOpenChange={onOpenChange}>
        Controlled content
      </Popover>,
    );
    expect(screen.getByText('Controlled content')).toBeTruthy();

    rerender(
      <Popover trigger="Controlled" disabled>
        Controlled content
      </Popover>,
    );
    expect(trigger.hasAttribute('disabled')).toBe(true);
  });

  it('tears down document event listeners cleanly on unmount', () => {
    const addSpy = vi.spyOn(document, 'addEventListener');
    const removeSpy = vi.spyOn(document, 'removeEventListener');

    const { unmount } = render(
      <Popover trigger="Cleanup" defaultOpen>
        Body
      </Popover>,
    );

    expect(addSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(addSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function));

    unmount();

    expect(removeSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(removeSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function));
  });

  it('renders cleanly inside a dark theme container', () => {
    const { container } = render(
      <div data-loom-theme="dark">
        <Popover trigger="Dark" panelLabel="Dark panel" defaultOpen>
          Dark content
        </Popover>
      </div>,
    );

    expect(container.querySelector('[data-loom-theme="dark"]')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Dark panel' })).toBeTruthy();
  });
});
