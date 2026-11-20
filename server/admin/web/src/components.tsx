import type { ReactNode } from 'react';
import { Button, Callout, Flex, Spinner, Text } from '@radix-ui/themes';
import { Link } from 'react-router';
import type { PageLinks } from './api';

export function DataTable({ children, className }: { children: ReactNode; className: string }) {
  // Radix Themes Table.Root injects a stylesheet through its ScrollArea.
  return <table className={`admin-table ${className}`}>{children}</table>;
}

export function ActionError({ message }: { message: string }) {
  return message ? (
    <Callout.Root color="red" role="alert" size="1"><Callout.Text>{message}</Callout.Text></Callout.Root>
  ) : null;
}

export function LoadStatus({ loading, error, retry }: { loading: boolean; error: string; retry: () => void }) {
  if (loading) {
    return <Flex align="center" gap="2" role="status"><Spinner /><Text color="gray">加载中…</Text></Flex>;
  }
  return error ? (
    <Flex gap="3" align="start" wrap="wrap">
      <ActionError message={error} />
      <Button type="button" variant="soft" onClick={retry}>重试</Button>
    </Flex>
  ) : null;
}

export function Pagination({ prev, next }: PageLinks) {
  return prev || next ? (
    <nav aria-label="分页">
      <Flex gap="2">
        {prev && <Button asChild variant="soft"><Link to={prev}>上一页</Link></Button>}
        {next && <Button asChild variant="soft"><Link to={next}>下一页</Link></Button>}
      </Flex>
    </nav>
  ) : null;
}
