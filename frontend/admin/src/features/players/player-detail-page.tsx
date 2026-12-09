import { type AdminPlayerMessageId, adminPlayerMessage } from '@district17/survival-engine/admin-players';
import { useQuery } from '@tanstack/react-query';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { ArrowLeft } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import {
  type PlayerActivity,
  type PlayerActivityRecord,
  type PlayerDetail,
  apiGet,
  errorMessage,
} from '@/api/http';
import { LoadStatus, PaginationBar } from '@/components/status-feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { playerTimestamp } from '@/player-timestamp';
import { pageHref, pages } from '@/router/types';

const playerText = (id: AdminPlayerMessageId, value?: string | number) =>
  adminPlayerMessage('zh-Hans', id, value);

function platformVersionLabel(platform?: string, version?: string) {
  if (!version || platform !== 'Windows') return version;

  // On Windows the hint is the Universal API Contract version, not the OS build number.
  const [major, minor] = version.split('.').map(Number);
  const release =
    major >= 13
      ? 'Windows 11'
      : major >= 1 && major <= 10
        ? 'Windows 10'
        : major === 0
          ? ['', 'Windows 7', 'Windows 8', 'Windows 8.1'][minor]
          : undefined;
  const hint = playerText('platformVersionHint', version);
  return release ? `${release} · ${hint}` : hint;
}

function playerFields({ player, progress, device }: PlayerDetail) {
  return [
    {
      title: 'visits' as const,
      rows: [
        ['locale', player.locale],
        ['new', player.new],
        ['continues', player.continues],
      ] as const,
    },
    {
      title: 'progress' as const,
      rows: [
        ['stage', progress && playerText(progress.stage)],
        ['explored', progress && `${progress.explored.toFixed(1)}%`],
        ['saveExport', progress && playerText(progress.exported ? 'exported' : 'unrecorded')],
        ['reportedAt', progress && playerTimestamp(progress.reportedAt).label],
      ] as const,
    },
    {
      title: 'device' as const,
      rows: [
        ['model', device?.model],
        ['platform', device?.platform],
        ['platformVersion', platformVersionLabel(device?.platform, device?.platformVersion)],
        ['browser', device?.browser],
        ['architecture', device?.architecture],
        ['bitness', device?.bitness && playerText('bits', device.bitness)],
        ['logicalCores', device?.logicalCores],
        ['memoryGiB', device?.memoryGiB && playerText('gib', device.memoryGiB)],
      ] as const,
    },
  ];
}

const activityLabels = new Map<string, AdminPlayerMessageId>([
  ['new', 'entryNew'],
  ['continue', 'entryContinue'],
  ['save-import', 'actionImport'],
  ['save-export', 'actionExport'],
  ['expedition-start', 'actionExpedition'],
  ['liftoff', 'actionLiftoff'],
  ['flight-win', 'actionWin'],
]);

const sections = [
  { value: 'basic', label: 'basicInfo' },
  { value: 'entries', label: 'entryTimes' },
  { value: 'actions', label: 'keyActions' },
] as const;

function ActivityHistory({ section }: { section: 'entries' | 'actions' }) {
  const { search } = useLocation();
  const entries = section === 'entries';
  const title = playerText(entries ? 'entryTimes' : 'keyActions');

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['player-activity', search],
    queryFn: ({ signal }) =>
      apiGet<PlayerActivity>('player-activity', new URLSearchParams(search), signal),
  });

  const columns = useMemo<ColumnDef<PlayerActivityRecord>[]>(
    () => [
      {
        accessorKey: 'occurredAt',
        header: playerText('activityTime'),
        cell: ({ row }) => {
          const { dateTime, label } = playerTimestamp(row.original.occurredAt);
          return (
            <time dateTime={dateTime} className="font-mono text-xs tabular-nums">
              {label}
            </time>
          );
        },
      },
      {
        accessorKey: 'action',
        header: playerText(entries ? 'entryMode' : 'actionType'),
        cell: ({ row }) => playerText(activityLabels.get(row.original.action) ?? 'unavailable'),
      },
      {
        accessorKey: 'locale',
        header: playerText('activityLocale'),
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.locale}</span>,
      },
    ],
    [entries],
  );

  const table = useReactTable({
    data: data?.records ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <section className="space-y-3">
      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />
      {data && !isLoading && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle id="player-activity-heading" className="text-base">
              {title}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div role="region" aria-labelledby="player-activity-heading" tabIndex={0}>
              <Table className="min-w-[25rem] whitespace-nowrap tabular-nums">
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
                        {playerText(entries ? 'emptyEntries' : 'emptyActions')}
                      </TableCell>
                    </TableRow>
                  ) : (
                    table.getRowModel().rows.map((row) => (
                      <TableRow key={row.original.id}>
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
    </section>
  );
}

export function PlayerDetailPage() {
  const { search } = useLocation();
  const [query] = useSearchParams();
  const fromPage = query.get('page');
  const requestedSection = query.get('section');
  const section =
    requestedSection === 'entries' || requestedSection === 'actions' ? requestedSection : 'basic';

  const playerParams = useMemo(() => {
    const id = query.get('id');
    return new URLSearchParams(id ? { id } : {});
  }, [query]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['player', playerParams.toString()],
    queryFn: ({ signal }) => apiGet<PlayerDetail>('player', playerParams, signal),
  });

  return (
    <div className="space-y-4">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link to={pageHref(pages.players, fromPage ? { page: fromPage } : {})}>
            <ArrowLeft className="h-4 w-4" />
            {playerText('back')}
          </Link>
        </Button>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-base font-semibold text-foreground">{playerText('title')}</h1>
            {data && (
              <Badge variant="secondary" className="font-mono tabular-nums">
                {data.player.id}
              </Badge>
            )}
          </div>

          {data && (
            <nav
              aria-label={playerText('detailSections')}
              className="flex flex-wrap items-center gap-1.5"
            >
              {sections.map((item) => {
                const active = section === item.value;
                return (
                  <Button
                    key={item.value}
                    asChild
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                  >
                    <Link
                      aria-current={active ? 'page' : undefined}
                      to={pageHref(pages.player, {
                        id: data.player.key,
                        ...(fromPage ? { page: fromPage } : {}),
                        ...(item.value !== 'basic' ? { section: item.value } : {}),
                      })}
                    >
                      {playerText(item.label)}
                    </Link>
                  </Button>
                );
              })}
            </nav>
          )}
        </CardContent>
      </Card>

      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />

      {data && !isLoading && (
        <>
          {section !== 'basic' ? (
            <ActivityHistory key={section} section={section} />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {playerFields(data).map(({ title, rows }) => (
                <Card key={title} className={title === 'device' ? 'lg:col-span-2' : undefined}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{playerText(title)}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="divide-y divide-border text-sm">
                      {rows.map(([label, value]) => (
                        <div
                          key={label}
                          className="grid grid-cols-1 gap-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-4"
                        >
                          <dt className="text-xs font-medium text-muted-foreground">
                            {playerText(label)}
                          </dt>
                          <dd className="break-words text-foreground tabular-nums">
                            {value ?? playerText('unavailable')}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
