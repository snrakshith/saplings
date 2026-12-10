import React from 'react';
export interface MultiSelectProps {
  label: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  value: readonly string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
}
export function MultiSelect({ label, options, value, onChange, disabled }: MultiSelectProps) {
  const [search, setSearch] = React.useState('');
  return (
    <fieldset disabled={disabled}>
      <legend>{label}</legend>
      <input
        aria-label={'Search ' + label}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {options
        .filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
        .map((o) => (
          <label key={o.value} style={{ display: 'block' }}>
            <input
              type="checkbox"
              checked={value.includes(o.value)}
              disabled={o.disabled}
              onChange={(e) =>
                onChange(
                  e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value),
                )
              }
            />
            {o.label}
          </label>
        ))}
    </fieldset>
  );
}
