import React from 'react';
import { Popover } from '../Popover/index.js';
export interface MenuProps {
  label: string;
  items: readonly { id: string; label: string; disabled?: boolean; onSelect: () => void }[];
}
export function Menu({ label, items }: MenuProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover label={label} open={open} onOpenChange={setOpen}>
      <div aria-label={label}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            style={{ display: 'block', width: '100%', textAlign: 'start' }}
            onClick={() => {
              item.onSelect();
              setOpen(false);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </Popover>
  );
}
