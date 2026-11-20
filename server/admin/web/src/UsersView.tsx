import type { SubmitEvent } from 'react';
import { Badge, Button, Card, Heading, Table, Text, TextField } from '@radix-ui/themes';
import { formValues, post, type Users } from './api';
import { ActionError, DataTable, LoadStatus } from './components';
import { useAction, usePage } from './requests';

export function UsersView() {
  const { data, loading, loadError, load } = usePage<Users>('users');
  const { pending, actionError, run } = useAction();

  function addUser(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form, event.nativeEvent);
    void run(() => post('users', values), async () => {
      form.reset();
      await load();
    });
  }

  function setStatus(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = formValues(event.currentTarget, event.nativeEvent);
    void run(() => post('users/status', values), load);
  }

  return (
    <div className="page-stack">
      <Heading as="h1" size="7">用户管理</Heading>
      <LoadStatus loading={loading} error={loadError} retry={load} />
      <ActionError message={actionError} />
      {data && <>
        <DataTable className="users-table">
          <Table.Header><Table.Row>
            <Table.ColumnHeaderCell>用户名</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>权限</Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell>状态</Table.ColumnHeaderCell>
            {data.edit && <Table.ColumnHeaderCell>操作</Table.ColumnHeaderCell>}
          </Table.Row></Table.Header>
          <Table.Body>{data.users.map(user => (
            <Table.Row key={user.id}>
              <Table.RowHeaderCell>{user.name}</Table.RowHeaderCell>
              <Table.Cell>{user.role === 'admin' ? '高级管理员' : '只读用户'}</Table.Cell>
              <Table.Cell><Badge color={user.enabled ? 'teal' : 'gray'}>{user.enabled ? '启用' : '停用'}</Badge></Table.Cell>
              {data.edit && <Table.Cell>{user.role === 'viewer' ? (
                <form method="post" action="/admin/users/status" onSubmit={setStatus}>
                  <input type="hidden" name="id" value={user.id} />
                  <input type="hidden" name="enabled" value={user.enabled ? '0' : '1'} />
                  <Button type="submit" size="1" variant="soft" disabled={pending || loading}>{user.enabled ? '停用' : '启用'}</Button>
                </form>
              ) : <Text size="2" color="gray">受保护</Text>}</Table.Cell>}
            </Table.Row>
          ))}</Table.Body>
        </DataTable>
        {data.edit && <Card asChild size="3">
          <section className="form-stack">
            <Heading as="h2" size="4">添加只读用户</Heading>
            <form className="form-row" method="post" action="/admin/users" onSubmit={addUser}>
              <label><Text size="2" weight="medium">用户名</Text><TextField.Root name="name" required maxLength={48} autoComplete="off" /></label>
              <label><Text size="2" weight="medium">密码（12–72 字节）</Text><TextField.Root type="password" name="password" autoComplete="new-password" required /></label>
              <Button type="submit" disabled={pending || loading}>创建用户</Button>
            </form>
          </section>
        </Card>}
      </>}
    </div>
  );
}
