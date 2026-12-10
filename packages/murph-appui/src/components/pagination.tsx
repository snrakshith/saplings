import React from 'react';
import { Box, Stack, Typography } from './primitives.js';
import { Button } from './feedback.js';
export interface PaginationProps {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}
export function Pagination({ page, pageCount, onChange }: PaginationProps) {
  const total = Math.max(1, Math.floor(pageCount) || 1);
  const current = Math.min(total, Math.max(1, Math.floor(page) || 1));
  return (
    <Stack direction="row" align="center" gap={1}>
      <Button disabled={current <= 1} onPress={() => onChange(current - 1)}>
        Previous
      </Button>
      <Typography accessibilityLiveRegion="polite">
        Page {current} of {total}
      </Typography>
      <Button disabled={current >= total} onPress={() => onChange(current + 1)}>
        Next
      </Button>
    </Stack>
  );
}
