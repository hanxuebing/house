import { useRef, useState, type SubmitEvent } from 'react';
import * as Collapsible from '@radix-ui/react-collapsible';
import { MagnifyingGlassIcon, PlusIcon } from '@radix-ui/react-icons';
import { Badge, Button, Card, Heading, Table, Text, TextField } from '@radix-ui/themes';
import { Link, useLocation, useNavigate } from 'react-router';
import { formValues, post, type Catalog } from './api';
import { ActionError, DataTable, LoadStatus, Pagination } from './components';
import { pageHref, pages } from './navigation';
import { useAction, usePage } from './requests';

export function CatalogView() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const { data, loading, loadError, load } = usePage<Catalog>('catalog');
  const { pending, actionError, run } = useAction();
  const [languageOpen, setLanguageOpen] = useState(false);
  const languageTrigger = useRef<HTMLButtonElement>(null);

  function searchCatalog(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const href = pageHref(pages.catalog, formValues(event.currentTarget, event.nativeEvent));
    if (href === pathname + search) void load();
    else void navigate(href);
  }

  function addLanguage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form, event.nativeEvent);
    void run(() => post('languages', values), () => {
      form.reset();
      setLanguageOpen(false);
      languageTrigger.current?.focus();
    });
  }

  return (
    <Collapsible.Root className="page-stack" open={languageOpen} onOpenChange={setLanguageOpen}>
      <header className="page-heading">
        <Heading as="h1" size="7">内容目录</Heading>
        {data?.edit && <Collapsible.Trigger asChild>
          <Button ref={languageTrigger} type="button" variant="soft"><PlusIcon aria-hidden="true" />添加语言</Button>
        </Collapsible.Trigger>}
      </header>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      {data && <>
        {data.edit && <Collapsible.Content>
          <Card size="2">
            <form className="form-stack" method="post" action="/admin/languages" onSubmit={addLanguage}>
              <div className="form-row">
                <label><Text size="2" weight="medium">语言代码</Text><TextField.Root name="code" placeholder="fr" maxLength={35} required /></label>
                <label><Text size="2" weight="medium">游戏内语言名称</Text><TextField.Root name="label" placeholder="Français" maxLength={64} required /></label>
                <Button type="submit" disabled={pending}>确认添加</Button>
              </div>
              <ActionError message={actionError} />
              <Text as="p" size="2" color="gray">未填写译文的条目沿用简体中文。</Text>
            </form>
          </Card>
        </Collapsible.Content>}
        <Card size="2">
          <form className="form-row catalog-filters" method="get" action={pages.catalog} onSubmit={searchCatalog}>
            <label>
              <Text size="2" weight="medium">搜索条目或译文</Text>
              <TextField.Root type="search" name="q" defaultValue={data.query}>
                <TextField.Slot><MagnifyingGlassIcon aria-hidden="true" /></TextField.Slot>
              </TextField.Root>
            </label>
            <label>
              <Text size="2" weight="medium">分类</Text>
              <select name="group" defaultValue={data.group}>
                <option value="">全部分类</option>
                {data.groups.map(group => <option key={group} value={group}>{group}</option>)}
              </select>
            </label>
            <Button type="submit">搜索</Button>
          </form>
        </Card>
        <Text as="p" size="2" color="gray">共 {data.total} 个条目</Text>
        <DataTable className="catalog-table">
          <Table.Header>
            <Table.Row><Table.ColumnHeaderCell>条目</Table.ColumnHeaderCell><Table.ColumnHeaderCell>简体中文</Table.ColumnHeaderCell></Table.Row>
          </Table.Header>
          <Table.Body>
            {data.items.map(item => (
              <Table.Row key={item.id}>
                <Table.Cell>
                  <div className="catalog-item">
                    <Badge color="gray" variant="soft">{item.group}</Badge>
                    <Link to={pageHref(pages.entry, { id: item.id })}>{item.id}</Link>
                  </div>
                </Table.Cell>
                <Table.Cell>{item.text}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </DataTable>
        <Pagination prev={data.prev} next={data.next} />
      </>}
    </Collapsible.Root>
  );
}
