import React from 'react';
export interface FileInputProps {
  label: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  onChange: (files: File[]) => void;
}
export function FileInput({ label, accept, multiple, disabled, onChange }: FileInputProps) {
  const id = React.useId();
  const filter = (files: File[]) => {
    const rules =
      accept
        ?.split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean) ?? [];
    const accepted = rules.length
      ? files.filter((f) =>
          rules.some((r) =>
            r.startsWith('.')
              ? f.name.toLowerCase().endsWith(r)
              : r.endsWith('/*')
                ? f.type.toLowerCase().startsWith(r.slice(0, -1))
                : f.type.toLowerCase() === r,
          ),
        )
      : files;
    return multiple ? accepted : accepted.slice(0, 1);
  };
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => onChange(filter(Array.from(e.target.files ?? [])))}
      />
      <div
        onDragOver={(e) => {
          if (!disabled) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (!disabled) {
            const files = Array.from(e.dataTransfer.files);
            onChange(filter(files));
          }
        }}
      >
        Or drop files here
      </div>
    </div>
  );
}
