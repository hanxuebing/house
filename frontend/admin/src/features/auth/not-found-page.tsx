import { FileQuestion } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { pages } from '@/router/types';

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileQuestion className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-foreground">找不到请求的内容。</h1>
            <p className="text-xs text-muted-foreground">请确认访问路径或返回内容目录继续浏览。</p>
          </div>
          <Button asChild size="sm">
            <Link to={pages.catalog}>返回内容目录</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
