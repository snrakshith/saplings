import React from 'react';
export interface PaginationProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}
export function Pagination({ page, pageCount, onChange }: PaginationProps) {
  const total = Math.max(1, Math.floor(pageCount) || 1);
  const current = Math.min(total, Math.max(1, Math.floor(page) || 1));
  return (
    <nav aria-label="Pagination" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button type="button" disabled={current <= 1} onClick={() => onChange(current - 1)}>
        Previous
      </button>
      <span aria-live="polite">
        Page {current} of {total}
      </span>
      <button type="button" disabled={current >= total} onClick={() => onChange(current + 1)}>
        Next
      </button>
    </nav>
  );
}
