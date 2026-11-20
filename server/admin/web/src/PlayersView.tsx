import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { Badge, Button, Card, Heading, Table, Text } from '@radix-ui/themes';
import { Link, useSearchParams } from 'react-router';
import { adminPlayerMessage, type AdminPlayerMessageId } from '@district17/survival-engine/admin-players';
import type { PlayerActivity, PlayerDetail, Players } from './api';
import { DataTable, LoadStatus, Pagination } from './components';
import { pageHref, pages } from './navigation';
import { playerTimestamp } from './player-timestamp';
import { usePage } from './requests';

const playerText = (id: AdminPlayerMessageId, value?: string | number) => adminPlayerMessage('zh-Hans', id, value);

export function PlayersView() {
  const [query] = useSearchParams();
  const fromPage = query.get('page');
  const { data, loading, loadError, load } = usePage<Players>('players');

  return (
    <div className="page-stack">
      <header className="page-intro">
        <Heading as="h1" size="7" id="players-heading">玩家记录</Heading>
        <Text as="p" color="gray" size="2">{playerText('playerListSummary')}</Text>
      </header>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      {data && <>
        <div className="table-scroll" role="region" aria-labelledby="players-heading" tabIndex={0}>
          <DataTable className="players-table">
            <Table.Header><Table.Row>
              <Table.ColumnHeaderCell>匿名标识</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{playerText('locale')}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{playerText('new')}</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>{playerText('continues')}</Table.ColumnHeaderCell>
            </Table.Row></Table.Header>
            <Table.Body>
              {data.players.map(player => (
                <Table.Row key={player.key}>
                  <Table.RowHeaderCell><Link aria-label={playerText('open', player.id)}
                    to={pageHref(pages.player, fromPage ? { id: player.key, page: fromPage } : { id: player.key })}>
                    {player.id}
                  </Link></Table.RowHeaderCell>
                  <Table.Cell>{player.locale}</Table.Cell><Table.Cell>{player.new}</Table.Cell><Table.Cell>{player.continues}</Table.Cell>
                </Table.Row>
              ))}
              {data.players.length === 0 && <Table.Row><Table.Cell colSpan={4}>{playerText('emptyPlayers')}</Table.Cell></Table.Row>}
            </Table.Body>
          </DataTable>
        </div>
        <Pagination prev={data.prev} next={data.next} />
      </>}
    </div>
  );
}

function platformVersionLabel(platform?: string, version?: string) {
  if (!version || platform !== 'Windows') return version;

  // On Windows the hint is the Universal API Contract version, not the OS build number.
  const [major, minor] = version.split('.').map(Number);
  const release = major >= 13 ? 'Windows 11'
    : major >= 1 && major <= 10 ? 'Windows 10'
    : major === 0 ? ['', 'Windows 7', 'Windows 8', 'Windows 8.1'][minor] : undefined;
  const hint = playerText('platformVersionHint', version);
  return release ? `${release} · ${hint}` : hint;
}

function playerFields({ player, progress, device }: PlayerDetail) {
  return [
    { title: 'visits', rows: [
      ['locale', player.locale],
      ['new', player.new], ['continues', player.continues]
    ] },
    { title: 'progress', rows: [
      ['stage', progress && playerText(progress.stage)], ['explored', progress && `${progress.explored.toFixed(1)}%`],
      ['saveExport', progress && playerText(progress.exported ? 'exported' : 'unrecorded')],
      ['reportedAt', progress && playerTimestamp(progress.reportedAt).label]
    ] },
    { title: 'device', rows: [
      ['model', device?.model], ['platform', device?.platform], ['platformVersion', platformVersionLabel(device?.platform, device?.platformVersion)],
      ['browser', device?.browser], ['architecture', device?.architecture], ['bitness', device?.bitness && playerText('bits', device.bitness)],
      ['logicalCores', device?.logicalCores], ['memoryGiB', device?.memoryGiB && playerText('gib', device.memoryGiB)]
    ] }
  ] as const;
}

const activityLabels = new Map<string, AdminPlayerMessageId>([
  ['new', 'entryNew'], ['continue', 'entryContinue'], ['save-import', 'actionImport'], ['save-export', 'actionExport'],
  ['expedition-start', 'actionExpedition'], ['liftoff', 'actionLiftoff'], ['flight-win', 'actionWin'],
]);

const sections = [
  { value: 'basic', label: 'basicInfo' },
  { value: 'entries', label: 'entryTimes' },
  { value: 'actions', label: 'keyActions' },
] as const;

function ActivityHistory({ section }: { section: 'entries' | 'actions' }) {
  const { data, loading, loadError, load } = usePage<PlayerActivity>('player-activity');
  const entries = section === 'entries';
  const title = playerText(entries ? 'entryTimes' : 'keyActions');

  return <section className="page-stack">
    <Heading as="h2" size="4" id="player-activity-heading">{title}</Heading>
    <LoadStatus loading={loading} error={loadError} retry={load} />
    {data && <>
      <div className="table-scroll" role="region" aria-labelledby="player-activity-heading" tabIndex={0}>
        <DataTable className="player-activity-table">
          <Table.Header><Table.Row>
            <Table.ColumnHeaderCell>{playerText('activityTime')}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{playerText(entries ? 'entryMode' : 'actionType')}</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>{playerText('activityLocale')}</Table.ColumnHeaderCell>
          </Table.Row></Table.Header>
          <Table.Body>
            {data.records.map(record => {
              const { dateTime, label } = playerTimestamp(record.occurredAt);
              return <Table.Row key={record.id}>
                <Table.Cell><time dateTime={dateTime}>{label}</time></Table.Cell>
                <Table.Cell>{playerText(activityLabels.get(record.action) ?? 'unavailable')}</Table.Cell>
                <Table.Cell>{record.locale}</Table.Cell>
              </Table.Row>;
            })}
            {data.records.length === 0 && <Table.Row><Table.Cell colSpan={3}>
              {playerText(entries ? 'emptyEntries' : 'emptyActions')}
            </Table.Cell></Table.Row>}
          </Table.Body>
        </DataTable>
      </div>
      <Pagination prev={data.prev} next={data.next} />
    </>}
  </section>;
}

export function PlayerDetailView() {
  const [query] = useSearchParams();
  const fromPage = query.get('page');
  const requestedSection = query.get('section');
  const section = requestedSection === 'entries' || requestedSection === 'actions' ? requestedSection : 'basic';
  const { data, loading, loadError, load } = usePage<PlayerDetail>('player');

  return (
    <div className="page-stack">
      <Link className="back-link" to={pageHref(pages.players, fromPage ? { page: fromPage } : {})}>
        <ArrowLeftIcon aria-hidden="true" />{playerText('back')}
      </Link>
      <header className="page-heading">
        <Heading as="h1" size="7">{playerText('title')}</Heading>
        {data && <Badge color="gray" className="player-id">{data.player.id}</Badge>}
      </header>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      {data && <>
        <nav className="page-heading player-sections" aria-label={playerText('detailSections')}>
          {sections.map(item => <Button key={item.value} asChild variant={section === item.value ? 'solid' : 'soft'}>
            <Link aria-current={section === item.value ? 'page' : undefined} to={pageHref(pages.player, {
              id: data.player.key,
              ...(fromPage && { page: fromPage }),
              ...(item.value !== 'basic' && { section: item.value }),
            })}>{playerText(item.label)}</Link>
          </Button>)}
        </nav>
        {section !== 'basic' ? <ActivityHistory key={section} section={section} /> : (
          <div className="player-grid">
            {playerFields(data).map(({ title, rows }) => (
              <Card asChild size="3" key={title}>
                <section>
                  <Heading as="h2" size="4">{playerText(title)}</Heading>
                  <dl className="player-fields">
                    {rows.map(([label, value]) => (
                      <div key={label}>
                        <Text asChild size="2" color="gray"><dt>{playerText(label)}</dt></Text>
                        <dd>{value ?? playerText('unavailable')}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </Card>
            ))}
          </div>
        )}
      </>}
    </div>
  );
}
