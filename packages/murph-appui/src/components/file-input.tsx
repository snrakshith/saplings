import React from 'react';
import { Button } from './feedback.js';
export interface SelectedFile {
  name: string;
  uri: string;
  size?: number;
  type?: string;
}
export interface FileInputProps {
  label: string;
  multiple?: boolean;
  disabled?: boolean;
  pickFiles: () => Promise<readonly SelectedFile[]>;
  onChange: (files: SelectedFile[]) => void;
  onError?: (error: unknown) => void;
}
export function FileInput({
  label,
  multiple,
  disabled,
  pickFiles,
  onChange,
  onError,
}: FileInputProps) {
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false);
  return (
    <Button
      loading={busy}
      disabled={disabled || busy}
      onPress={() => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        void Promise.resolve()
          .then(pickFiles)
          .then((files) => onChange(multiple ? [...files] : files.slice(0, 1)))
          .catch((e) => onError?.(e))
          .finally(() => {
            lock.current = false;
            setBusy(false);
          });
      }}
    >
      {label}
    </Button>
  );
}
