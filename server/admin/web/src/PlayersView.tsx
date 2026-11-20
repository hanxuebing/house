import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { Badge, Card, Heading, Table, Text } from '@radix-ui/themes';
import { Link, useSearchParams } from 'react-router';
import { adminPlayerMessage, type AdminPlayerMessageId } from '@district17/survival-engine/admin-players';
import type { PlayerDetail, Players } from './api';
import { DataTable, LoadStatus, Pagination } from './components';
import { pageHref, pages } from './navigation';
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
        <Text as="p" color="gray" size="2">按浏览器汇总成功进入游戏的次数。清除站点数据或更换浏览器会生成新记录。时间为 UTC。</Text>
      </header>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      {data && <>
        <div className="table-scroll" role="region" aria-labelledby="players-heading" tabIndex={0}>
          <DataTable className="players-table">
            <Table.Header><Table.Row>
              <Table.ColumnHeaderCell>匿名标识</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>首次进入</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>最近进入</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>最近语言</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>新游戏</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell>继续游戏</Table.ColumnHeaderCell>
            </Table.Row></Table.Header>
            <Table.Body>
              {data.players.map(player => (
                <Table.Row key={player.key}>
                  <Table.RowHeaderCell><Link aria-label={playerText('open', player.id)}
                    to={pageHref(pages.player, fromPage ? { id: player.key, page: fromPage } : { id: player.key })}>
                    {player.id}
                  </Link></Table.RowHeaderCell>
                  <Table.Cell>{player.first}</Table.Cell><Table.Cell>{player.last}</Table.Cell>
                  <Table.Cell>{player.locale}</Table.Cell><Table.Cell>{player.new}</Table.Cell><Table.Cell>{player.continues}</Table.Cell>
                </Table.Row>
              ))}
              {data.players.length === 0 && <Table.Row><Table.Cell colSpan={6}>尚无进入记录</Table.Cell></Table.Row>}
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
      ['first', player.first], ['last', player.last], ['locale', player.locale],
      ['new', player.new], ['continues', player.continues]
    ] },
    { title: 'progress', rows: [
      ['stage', progress && playerText(progress.stage)], ['explored', progress && `${progress.explored.toFixed(1)}%`],
      ['saveExport', progress && playerText(progress.exported ? 'exported' : 'unrecorded')], ['reportedAt', progress?.reportedAt]
    ] },
    { title: 'device', rows: [
      ['model', device?.model], ['platform', device?.platform], ['platformVersion', platformVersionLabel(device?.platform, device?.platformVersion)],
      ['browser', device?.browser], ['architecture', device?.architecture], ['bitness', device?.bitness && playerText('bits', device.bitness)],
      ['logicalCores', device?.logicalCores], ['memoryGiB', device?.memoryGiB && playerText('gib', device.memoryGiB)]
    ] }
  ] as const;
}

export function PlayerDetailView() {
  const [query] = useSearchParams();
  const fromPage = query.get('page');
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
      {data && <div className="player-grid">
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
      </div>}
    </div>
  );
}
