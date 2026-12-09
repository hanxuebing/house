import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { type Entry, type Translation, apiGet, apiPost, errorMessage } from '@/api/http';
import { ActionError, LoadStatus } from '@/components/status-feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/lib/toast';
import { pages } from '@/router/types';
import { useTabsStore } from '@/stores/tabs-store';

function LocaleEditorCard({
  entryId,
  editable,
  cell,
  busy,
  onSaved,
}: {
  entryId: string;
  editable: boolean;
  cell: Translation;
  busy: boolean;
  onSaved: () => Promise<unknown>;
}) {
  const [value, setValue] = useState(cell.value);
  const [localError, setLocalError] = useState('');

  const mutation = useMutation({
    mutationFn: (reset: boolean) =>
      apiPost('entry', {
        id: entryId,
        locale: cell.code,
        revision: cell.revision,
        value,
        ...(reset ? { reset: '1' } : {}),
      }),
    onSuccess: async (_res, reset) => {
      setLocalError('');
      toast.success(reset ? `已恢复 ${cell.label} 默认文本` : `已保存 ${cell.label} 译文`);
      await onSaved();
    },
    onError: (err) => {
      setLocalError(errorMessage(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mutation.isPending || busy) return;
    mutation.mutate(false);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{cell.label}</CardTitle>
          <Badge variant="outline" className="font-mono">
            {cell.code}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">内置参考文本</p>
          <blockquote className="rounded-md border-l-2 border-primary/50 bg-muted/40 px-3 py-2 text-sm whitespace-pre-wrap break-words text-muted-foreground">
            {cell.source}
          </blockquote>
        </div>

        {editable ? (
          <form method="post" action="/admin/entry" onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={`entry-${cell.code}`}>游戏显示文本</Label>
              <Textarea
                id={`entry-${cell.code}`}
                name="value"
                rows={3}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" disabled={mutation.isPending || busy}>
                <Save className="h-3.5 w-3.5" />
                保存译文
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={mutation.isPending || busy}
                onClick={() => mutation.mutate(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                恢复默认
              </Button>
            </div>

            <ActionError message={localError} />
          </form>
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">游戏显示文本</p>
            <p className="rounded-md border border-border bg-background px-3 py-2 text-sm whitespace-pre-wrap break-words text-foreground">
              {cell.value}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function EntryPage() {
  const { search } = useLocation();
  const catalogTab = useTabsStore((s) => s.tabs.find((t) => t.key === pages.catalog));
  const backHref = catalogTab?.path ?? pages.catalog;

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['entry', search],
    queryFn: ({ signal }) => apiGet<Entry>('entry', new URLSearchParams(search), signal),
  });

  return (
    <div className="space-y-4">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link to={backHref}>
            <ArrowLeft className="h-4 w-4" />
            返回内容目录
          </Link>
        </Button>
      </div>

      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />

      {data && !isLoading && (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
              <h1 className="font-mono text-lg font-semibold break-all text-foreground">
                {data.id}
              </h1>
              <Badge variant="secondary">{data.group}</Badge>
            </CardContent>
          </Card>

          <div className="space-y-4">
            {data.cells.map((cell) => (
              <LocaleEditorCard
                key={`${data.id}:${cell.code}:${cell.revision}`}
                entryId={data.id}
                editable={data.edit}
                cell={cell}
                busy={isFetching}
                onSaved={() => refetch()}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
