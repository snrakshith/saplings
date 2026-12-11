import React from 'react';
import { createRoot } from 'react-dom/client';
import { DataGrid } from '@saplings/data-grid';
import { BarChart } from '@saplings/charts';
const rows = [{ id: '1', name: 'Example' }];
createRoot(document.getElementById('root')!).render(
  <main>
    <h1>__SAPLINGS_APP_NAME__</h1>
    <DataGrid
      caption="Projects"
      rows={rows}
      rowKey={(row) => row.id}
      columns={[{ id: 'name', header: 'Name', render: (row) => row.name }]}
    />
    <BarChart title="Projects" data={[{ label: 'Active', value: rows.length }]} />
  </main>,
);
