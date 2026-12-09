import { AlertCircle, ChevronLeft, ChevronRight, Loader2, RotateCcw } from 'lucide-react';
import { Link } from 'react-router';
import type { PageLinks } from '@/api/http';
import { Button } from '@/components/ui/button';

export function ActionError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="leading-relaxed">{message}</span>
    </div>
  );
}

export function LoadStatus({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  if (loading) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 py-8 text-sm text-muted-foreground"
      >
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>加载中…</span>
      </div>
    );
  }
  if (!error) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <ActionError message={error} />
      <Button type="button" variant="outline" size="sm" onClick={retry}>
        <RotateCcw className="h-3.5 w-3.5" />
        重试
      </Button>
    </div>
  );
}

export function PaginationBar({
  prev,
  next,
  summary,
}: PageLinks & { summary?: string }) {
  if (!prev && !next && !summary) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
      <span>{summary ?? ''}</span>
      {(prev || next) && (
        <nav aria-label="分页" className="flex items-center gap-2">
          {prev ? (
            <Button asChild variant="outline" size="sm">
              <Link to={prev}>
                <ChevronLeft className="h-3.5 w-3.5" />
                上一页
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              <ChevronLeft className="h-3.5 w-3.5" />
              上一页
            </Button>
          )}
          {next ? (
            <Button asChild variant="outline" size="sm">
              <Link to={next}>
                下一页
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>
              下一页
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </nav>
      )}
    </div>
  );
}
