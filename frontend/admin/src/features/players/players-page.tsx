import { type AdminPlayerMessageId, adminPlayerMessage } from '@district17/survival-engine/admin-players';
import { useQuery } from '@tanstack/react-query';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { type PlayerRow, type Players, apiGet, errorMessage } from '@/api/http';
import { LoadStatus, PaginationBar } from '@/components/status-feedback';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { pageHref, pages } from '@/router/types';

const playerText = (id: AdminPlayerMessageId, value?: string | number) =>
  adminPlayerMessage('zh-Hans', id, value);

export function PlayersPage() {
  const { search } = useLocation();
  const [query] = useSearchParams();
  const fromPage = query.get('page');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['players', search],
    queryFn: ({ signal }) => apiGet<Players>('players', new URLSearchParams(search), signal),
  });

  const columns = useMemo<ColumnDef<PlayerRow>[]>(
    () => [
      {
        accessorKey: 'id',
        header: '匿名标识',
        cell: ({ row }) => (
          <Link
            aria-label={playerText('open', row.original.id)}
            to={pageHref(
              pages.player,
              fromPage ? { id: row.original.key, page: fromPage } : { id: row.original.key },
            )}
            className="font-mono text-xs font-medium text-primary underline-offset-4 hover:underline"
          >
            {row.original.id}
          </Link>
        ),
      },
      {
        accessorKey: 'locale',
        header: playerText('locale'),
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.locale}</span>,
      },
      {
        accessorKey: 'new',
        header: playerText('new'),
        cell: ({ row }) => <span className="tabular-nums">{row.original.new}</span>,
      },
      {
        accessorKey: 'continues',
        header: playerText('continues'),
        cell: ({ row }) => <span className="tabular-nums">{row.original.continues}</span>,
      },
    ],
    [fromPage],
  );

  const table = useReactTable({
    data: data?.players ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="p-4">
          <h1 id="players-heading" className="text-base font-semibold text-foreground">
            玩家记录
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">{playerText('playerListSummary')}</p>
        </CardContent>
      </Card>

      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />

      {data && !isLoading && (
        <Card>
          <CardContent className="p-0">
            <div role="region" aria-labelledby="players-heading" tabIndex={0}>
              <Table className="min-w-[30rem] whitespace-nowrap tabular-nums">
                <TableHeader>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <TableRow key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <TableHead key={header.id}>
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={columns.length}
                        className="h-24 text-center text-muted-foreground"
                      >
                        {playerText('emptyPlayers')}
                      </TableCell>
                    </TableRow>
                  ) : (
                    table.getRowModel().rows.map((row) => (
                      <TableRow key={row.original.key}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <PaginationBar prev={data.prev} next={data.next} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
