import { useState, type SubmitEvent } from 'react';
import { ArrowLeftIcon } from '@radix-ui/react-icons';
import { Badge, Button, Card, Flex, Heading, Text, TextArea } from '@radix-ui/themes';
import { Link } from 'react-router';
import { formValues, post, type Entry } from './api';
import { ActionError, LoadStatus } from './components';
import { pages } from './navigation';
import { useAction, usePage } from './requests';

export function EntryView() {
  const { data, loading, loadError, load } = usePage<Entry>('entry');
  const { pending, actionError, run } = useAction();
  const [activeLocale, setActiveLocale] = useState('');

  function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = formValues(event.currentTarget, event.nativeEvent);
    setActiveLocale(values.locale);
    void run(() => post('entry', values), load);
  }

  return (
    <div className="page-stack">
      <Link className="back-link" to={pages.catalog}><ArrowLeftIcon aria-hidden="true" />返回内容目录</Link>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      {data && <>
        <header className="page-heading"><Heading as="h1" size="7">{data.id}</Heading><Badge color="gray">{data.group}</Badge></header>
        {data.cells.map(cell => (
          <Card asChild size="3" key={`${cell.code}:${cell.revision}`}>
            <section className="form-stack">
              <Flex align="center" gap="2" wrap="wrap">
                <Heading as="h2" size="4">{cell.label}</Heading><Badge color="gray">{cell.code}</Badge>
              </Flex>
              <div>
                <Text as="p" size="2" color="gray">内置参考文本</Text>
                <blockquote>{cell.source}</blockquote>
              </div>
              {data.edit ? (
                <form className="form-stack" method="post" action="/admin/entry" onSubmit={save}>
                  <input type="hidden" name="id" value={data.id} />
                  <input type="hidden" name="locale" value={cell.code} />
                  <input type="hidden" name="revision" value={cell.revision} />
                  <label>
                    <Text size="2" weight="medium">游戏显示文本</Text>
                    <TextArea name="value" rows={3} defaultValue={cell.value} resize="vertical" />
                  </label>
                  <Flex gap="2" wrap="wrap">
                    <Button type="submit" disabled={pending || loading}>保存译文</Button>
                    <Button type="submit" variant="soft" name="reset" value="1" disabled={pending || loading}>恢复默认</Button>
                  </Flex>
                  {activeLocale === cell.code && <ActionError message={actionError} />}
                </form>
              ) : <Text as="p" className="preserve-text">{cell.value}</Text>}
            </section>
          </Card>
        ))}
      </>}
    </div>
  );
}
