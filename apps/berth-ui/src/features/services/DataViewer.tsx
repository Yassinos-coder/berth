import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, RefreshCw, Table2 } from 'lucide-react';
import { QueryBoundary } from '@/components/shared/QueryBoundary';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { NativeSelect } from '@/features/incidents/NativeSelect';
import { dataService } from '@/services/backupsService';
import { cn } from '@/lib/utils';

interface TableRef {
  schema: string;
  name: string;
}

const qualified = (table: TableRef) => (table.schema && table.schema !== 'public' ? `${table.schema}.${table.name}` : table.name);

/** A read-only look at what is in a database service. */
export function DataViewer({ serviceId }: { serviceId: string }) {
  const [database, setDatabase] = useState('');
  const [selected, setSelected] = useState<TableRef | null>(null);
  const [filter, setFilter] = useState('');
  const tables = useQuery({
    queryKey: ['data', serviceId, database],
    queryFn: () => dataService.tables(serviceId, database),
    retry: false,
  });
  const listed = (tables.data?.tables ?? []).filter((table) => qualified(table).toLowerCase().includes(filter.toLowerCase()));

  return (
    <QueryBoundary
      isLoading={tables.isLoading}
      isError={tables.isError}
      error={tables.error}
      onRetry={() => void tables.refetch()}
      loadingFallback={<Skeleton className="h-[520px]" />}
    >
      <Card className="grid gap-0 overflow-hidden p-0 md:h-[70dvh] md:min-h-[420px] md:grid-cols-[16rem_minmax(0,1fr)]">
        <aside className="border-border flex min-h-0 flex-col border-b md:border-r md:border-b-0">
          <div className="space-y-2 p-3">
            {(tables.data?.databases.length ?? 0) > 1 ? (
              <NativeSelect
                label="Database"
                value={tables.data?.database ?? ''}
                options={(tables.data?.databases ?? []).map((name) => [name, name])}
                onChange={(name) => {
                  setDatabase(name);
                  setSelected(null);
                }}
              />
            ) : null}
            <Input aria-label="Find a table" placeholder="Find a table" value={filter} onChange={(event) => setFilter(event.target.value)} />
          </div>
          <ul className="max-h-48 overflow-y-auto px-2 pb-2 md:max-h-none md:flex-1">
            {listed.map((table) => {
              const active = selected?.name === table.name && selected.schema === table.schema;
              return (
                <li key={`${table.schema}.${table.name}`}>
                  <button
                    type="button"
                    aria-current={active}
                    onClick={() => setSelected(table)}
                    className={cn(
                      'hover:bg-muted flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                      active && 'bg-muted font-medium',
                    )}
                  >
                    <span className="truncate" title={qualified(table)}>
                      {qualified(table)}
                    </span>
                    {table.rows !== null && table.rows >= 0 ? (
                      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                        {table.rows.toLocaleString()}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
            {listed.length === 0 ? <li className="text-muted-foreground px-2 py-1.5 text-sm">No tables.</li> : null}
          </ul>
        </aside>
        <section className="flex min-h-[420px] min-w-0 flex-col md:min-h-0">
          {selected ? (
            <Rows
              key={`${tables.data?.database}.${selected.schema}.${selected.name}`}
              serviceId={serviceId}
              database={tables.data?.database ?? ''}
              table={selected}
            />
          ) : (
            <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-2 p-8 text-sm">
              <Table2 className="size-6" aria-hidden="true" />
              Choose a table to see its rows.
            </div>
          )}
        </section>
      </Card>
    </QueryBoundary>
  );
}

function Rows({ serviceId, database, table }: { serviceId: string; database: string; table: TableRef }) {
  // Where each page began, so going back works with cursors as well as offsets.
  const [trail, setTrail] = useState([0]);
  const offset = trail[trail.length - 1];
  const rows = useQuery({
    queryKey: ['data', serviceId, database, table.schema, table.name, offset],
    queryFn: () => dataService.rows(serviceId, database, table.schema, table.name, offset),
    retry: false,
  });
  const next = rows.data?.next ?? null;

  return (
    <>
      <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-2">
        <h3 className="truncate text-sm font-semibold">{qualified(table)}</h3>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Reload rows" onClick={() => void rows.refetch()}>
            <RefreshCw className={cn(rows.isFetching && 'animate-spin')} aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Previous page" disabled={trail.length === 1} onClick={() => setTrail(trail.slice(0, -1))}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span className="text-muted-foreground text-xs tabular-nums">Page {trail.length}</span>
          <Button variant="ghost" size="icon" aria-label="Next page" disabled={next === null} onClick={() => next !== null && setTrail([...trail, next])}>
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      {rows.isError ? (
        <p role="alert" className="text-destructive p-4 text-sm">
          {rows.error.message}
        </p>
      ) : rows.isLoading ? (
        <Skeleton className="m-3 h-64" />
      ) : (
        <div className="max-h-[60dvh] min-h-0 flex-1 overflow-auto md:max-h-none" tabIndex={0} aria-label={`Rows of ${qualified(table)}`}>
          <table className="w-max min-w-full border-separate border-spacing-0 font-mono text-xs">
            <thead>
              <tr>
                {rows.data?.columns.map((column) => (
                  <th key={column} scope="col" className="bg-card border-border sticky top-0 border-b px-3 py-2 text-left font-semibold whitespace-nowrap">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.data?.rows.map((row, index) => (
                <tr key={index} className="hover:bg-muted/60">
                  {row.map((value, column) => (
                    <td key={column} title={value ?? undefined} className="border-border/60 max-w-[28rem] truncate border-b px-3 py-1.5 whitespace-pre">
                      {value === null ? <span className="text-muted-foreground italic">null</span> : value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.data?.rows.length === 0 ? <p className="text-muted-foreground p-4 text-sm">This table is empty.</p> : null}
        </div>
      )}
    </>
  );
}
