import React from 'react';
import { useTheme } from '../../theme/index.js';
export interface PopoverProps {
  label: string;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}
export function Popover({ label, children, open, onOpenChange }: PopoverProps) {
  const [local, setLocal] = React.useState(false);
  const shown = open ?? local;
  const id = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const { theme } = useTheme();
  const change = React.useCallback(
    (v: boolean) => {
      if (open === undefined) setLocal(v);
      onOpenChange?.(v);
    },
    [open, onOpenChange],
  );
  React.useEffect(() => {
    if (!shown) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) change(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [shown, change]);
  return (
    <div
      ref={root}
      style={{ position: 'relative', display: 'inline-block' }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && shown) {
          e.stopPropagation();
          change(false);
          trigger.current?.focus();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        onClick={() => change(!shown)}
      >
        {label}
      </button>
      {shown && (
        <div
          id={id}
          style={{
            position: 'absolute',
            zIndex: 20,
            insetInlineStart: 0,
            top: '100%',
            minWidth: 160,
            padding: 12,
            background: theme.colors.background.paper,
            color: theme.colors.text.primary,
            border: '1px solid ' + theme.colors.neutral[300],
            borderRadius: theme.shape.borderRadius,
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
