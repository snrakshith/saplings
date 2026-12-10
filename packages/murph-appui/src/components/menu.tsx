import React from 'react';
import { Button } from './feedback.js';
import { Popover } from './popover.js';
export interface MenuProps {
  label: string;
  items: readonly { id: string; label: string; disabled?: boolean; onSelect: () => void }[];
}
export function Menu({ label, items }: MenuProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <Popover label={label} open={open} onOpenChange={setOpen}>
      {items.map((item) => (
        <Button
          key={item.id}
          disabled={item.disabled}
          onPress={() => {
            item.onSelect();
            setOpen(false);
          }}
        >
          {item.label}
        </Button>
      ))}
    </Popover>
  );
}
