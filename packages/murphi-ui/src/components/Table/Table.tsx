import React from 'react';
import styled from '@emotion/styled';
import { MurphUITheme } from '../../theme/types.js';

export interface TableProps extends React.HTMLAttributes<HTMLTableElement> {
  children: React.ReactNode;
  striped?: boolean;
  hoverable?: boolean;
  bordered?: boolean;
  loading?: boolean;
  empty?: boolean;
  emptyMessage?: string;
  columns?: number;
}

const TableContainer = styled.div`
  width: 100%;
  overflow-x: auto;
`;

const StyledTable = styled.table<{ striped?: boolean; hoverable?: boolean; bordered?: boolean }>`
  width: 100%;
  border-collapse: collapse;
  font-family: ${(props) => (props.theme as MurphUITheme).typography.fontFamily};
  font-size: ${(props) => (props.theme as MurphUITheme).typography.body2.fontSize};

  ${(props) =>
    props.bordered &&
    `
    border: 1px solid ${(props.theme as MurphUITheme).colors.neutral[200]};
  `}
`;

const TableHead = styled.thead`
  background-color: ${(props) => (props.theme as MurphUITheme).colors.neutral[50]};
  border-bottom: 2px solid ${(props) => (props.theme as MurphUITheme).colors.neutral[200]};
`;

const TableBody = styled.tbody<{ striped?: boolean; hoverable?: boolean }>`
  ${(props) =>
    props.striped &&
    `
    tr:nth-of-type(even) {
      background-color: ${(props.theme as MurphUITheme).colors.neutral[50]};
    }
  `}

  ${(props) =>
    props.hoverable &&
    `
    tr:hover {
      background-color: ${(props.theme as MurphUITheme).colors.neutral[100]};
    }
  `}
`;

const TableRow = styled.tr`
  border-bottom: 1px solid ${(props) => (props.theme as MurphUITheme).colors.neutral[200]};
`;

const TableHeader = styled.th`
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(1.5)} ${(props.theme as MurphUITheme).spacing(2)}`};
  text-align: left;
  font-weight: ${(props) => (props.theme as MurphUITheme).typography.subtitle2.fontWeight};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
`;

const TableCell = styled.td`
  padding: ${(props) => `${(props.theme as MurphUITheme).spacing(1.5)} ${(props.theme as MurphUITheme).spacing(2)}`};
  color: ${(props) => (props.theme as MurphUITheme).colors.text.primary};
`;

export const Table: React.FC<TableProps> & {
  Head: typeof TableHead;
  Body: typeof TableBody;
  Row: typeof TableRow;
  Header: typeof TableHeader;
  Cell: typeof TableCell;
} = ({
  children,
  striped = false,
  hoverable = false,
  bordered = false,
  loading = false,
  empty = false,
  emptyMessage = 'No rows',
  columns = 1,
  ...props
}) => {
  return (
    <TableContainer>
      <StyledTable
        striped={striped}
        hoverable={hoverable}
        bordered={bordered}
        {...props}
        aria-busy={loading}
      >
        {React.Children.map(children, (child) => {
          if ((loading || empty) && React.isValidElement(child) && child.type === TableBody)
            return null;
          if (React.isValidElement(child) && child.type === TableBody) {
            return React.cloneElement(child, { striped, hoverable } as any);
          }
          return child;
        })}
        {(loading || empty) && (
          <TableBody>
            <TableRow>
              <TableCell colSpan={Math.max(1, columns)}>
                {loading ? 'Loading…' : emptyMessage}
              </TableCell>
            </TableRow>
          </TableBody>
        )}
      </StyledTable>
    </TableContainer>
  );
};

Table.Head = TableHead;
Table.Body = TableBody;
Table.Row = TableRow;
Table.Header = TableHeader;
Table.Cell = TableCell;

Table.displayName = 'Table';
TableHead.displayName = 'Table.Head';
TableBody.displayName = 'Table.Body';
TableRow.displayName = 'Table.Row';
TableHeader.displayName = 'Table.Header';
TableCell.displayName = 'Table.Cell';
