import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '@/lib/toast';
import { cn } from '@/lib/utils';

export function Toaster() {
  const items = useToastStore((s) => s.items);
  const dismiss = useToastStore((s) => s.dismiss);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className={cn(
            'pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs shadow-lg backdrop-blur',
            item.variant === 'success' &&
              'border-emerald-500/30 bg-card text-foreground',
            item.variant === 'error' &&
              'border-destructive/40 bg-card text-destructive',
            item.variant === 'info' && 'border-border bg-card text-foreground',
          )}
        >
          {item.variant === 'success' && (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
          )}
          {item.variant === 'error' && (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          )}
          {item.variant === 'info' && (
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          )}
          <span className="flex-1 leading-relaxed">{item.message}</span>
          <button
            type="button"
            aria-label="关闭通知"
            onClick={() => dismiss(item.id)}
            className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
