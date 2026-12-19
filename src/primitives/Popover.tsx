import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './Popover.css';

export type PopoverPlacement = 'top' | 'bottom' | 'start' | 'end';

export interface PopoverProps {
  /** Content rendered inside the trigger button */
  trigger: React.ReactNode;
  /** Content rendered inside the popover panel when open */
  children: React.ReactNode;
  /** Preferred placement relative to the trigger */
  placement?: PopoverPlacement;
  /** Controlled open state */
  open?: boolean;
  /** Initial open state when uncontrolled */
  defaultOpen?: boolean;
  /** Callback invoked when open state changes */
  onOpenChange?: (open: boolean) => void;
  /** Optional DOM element to render the popover panel into via a portal */
  portalContainer?: HTMLElement | null;
  /** Accessible label for the trigger button */
  triggerLabel?: string;
  /** Accessible label for the popover panel */
  panelLabel?: string;
  /** Disable opening the popover */
  disabled?: boolean;
  /** Optional extra CSS class on the root container */
  className?: string;
  /** Optional extra CSS class on the trigger button */
  triggerClassName?: string;
  /** Optional extra CSS class on the popover panel */
  panelClassName?: string;
}

export function Popover({
  trigger,
  children,
  placement = 'bottom',
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  portalContainer,
  triggerLabel,
  panelLabel,
  disabled = false,
  className = '',
  triggerClassName = '',
  panelClassName = '',
}: PopoverProps): React.ReactElement {
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const panelId = useId();
  const triggerId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  const handleToggle = useCallback(() => {
    if (disabled) return;
    setOpen(!isOpen);
  }, [disabled, isOpen, setOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleOutsidePointer = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handleOutsidePointer);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handleOutsidePointer);
    };
  }, [isOpen, setOpen]);

  const panel = isOpen ? (
    <div
      ref={panelRef}
      id={panelId}
      role="region"
      aria-label={panelLabel}
      aria-labelledby={panelLabel ? undefined : triggerId}
      data-placement={placement}
      className={`loom-popover-panel loom-popover-panel-${placement} ${panelClassName}`.trim()}
    >
      {children}
    </div>
  ) : null;

  return (
    <div className={`loom-popover ${className}`.trim()}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-label={triggerLabel}
        className={`loom-popover-trigger ${triggerClassName}`.trim()}
        onClick={handleToggle}
      >
        {trigger}
      </button>
      {panel && (portalContainer ? createPortal(panel, portalContainer) : panel)}
    </div>
  );
}
