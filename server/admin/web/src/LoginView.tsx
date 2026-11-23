import type { SubmitEvent } from 'react';
import { term } from '@district17/survival-engine/startup';
import { Button, Card, Heading, Text, TextField } from '@radix-ui/themes';
import { useNavigate } from 'react-router';
import { formValues, post } from './api';
import { ActionError } from './components';
import { pages } from './navigation';
import { useAction } from './requests';

export function LoginView() {
  const navigate = useNavigate();
  const { pending, actionError, run } = useAction(false);

  function login(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = formValues(event.currentTarget, event.nativeEvent);
    void run(() => post('login', data), () => navigate(pages.catalog, { replace: true }));
  }

  return (
    <main className="login-layout">
      <Card size="4" className="login-card">
        <Heading as="h1" size="6">{term('game.title')} · 管理登录</Heading>
        <form className="form-stack" method="post" action="/admin/login" onSubmit={login}>
          <label><Text size="2" weight="medium">用户名</Text><TextField.Root name="name" autoComplete="username" required autoFocus /></label>
          <label><Text size="2" weight="medium">密码</Text><TextField.Root name="password" type="password" autoComplete="current-password" required /></label>
          <ActionError message={actionError} />
          <Button type="submit" disabled={pending}>登录</Button>
        </form>
      </Card>
    </main>
  );
}
