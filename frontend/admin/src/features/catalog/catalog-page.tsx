import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Plus, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import {
  type Catalog,
  type CatalogItem,
  apiGet,
  apiPost,
  errorMessage,
} from '@/api/http';
import { ActionError, LoadStatus, PaginationBar } from '@/components/status-feedback';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/lib/toast';
import { pageHref, pages } from '@/router/types';

const addLanguageSchema = z.object({
  code: z.string().trim().min(1, '请输入语言代码').max(35, '语言代码不超过 35 个字符'),
  label: z.string().trim().min(1, '请输入游戏内语言名称').max(64, '语言名称不超过 64 个字符'),
});

type AddLanguageValues = z.infer<typeof addLanguageSchema>;

export function CatalogPage() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const queryClient = useQueryClient();

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const [keyword, setKeyword] = useState(urlParams.get('q') ?? '');
  const [group, setGroup] = useState(urlParams.get('group') ?? '');
  const [languageOpen, setLanguageOpen] = useState(false);
  const [languageError, setLanguageError] = useState('');

  useEffect(() => {
    const next = new URLSearchParams(search);
    setKeyword(next.get('q') ?? '');
    setGroup(next.get('group') ?? '');
  }, [search]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['catalog', search],
    queryFn: ({ signal }) => apiGet<Catalog>('catalog', new URLSearchParams(search), signal),
  });

  const {
    register,
    handleSubmit,
    reset: resetLanguageForm,
    formState: { errors: languageErrors },
  } = useForm<AddLanguageValues>({
    resolver: zodResolver(addLanguageSchema),
    defaultValues: { code: '', label: '' },
  });

  const addLanguageMutation = useMutation({
    mutationFn: (values: AddLanguageValues) => apiPost('languages', values),
    onSuccess: () => {
      toast.success('语言添加成功');
      resetLanguageForm();
      setLanguageError('');
      setLanguageOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['entry'] });
    },
    onError: (err) => {
      setLanguageError(errorMessage(err));
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params: Record<string, string> = {};
    if (keyword.trim()) params.q = keyword.trim();
    if (group) params.group = group;
    const href = pageHref(pages.catalog, params);
    if (href === pathname + search) {
      void refetch();
    } else {
      void navigate(href);
    }
  };

  const handleResetFilters = () => {
    setKeyword('');
    setGroup('');
    if (pathname + search === pages.catalog) {
      void refetch();
    } else {
      void navigate(pages.catalog);
    }
  };

  const groupOptions = useMemo(
    () => [
      { value: '', label: '全部分类' },
      ...(data?.groups ?? []).map((g) => ({ value: g, label: g })),
    ],
    [data?.groups],
  );

  const columns = useMemo<ColumnDef<CatalogItem>[]>(
    () => [
      {
        accessorKey: 'id',
        header: '条目',
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1.5">
            <Badge variant="secondary">{row.original.group}</Badge>
            <Link
              to={pageHref(pages.entry, { id: row.original.id })}
              className="font-mono text-xs font-medium text-primary underline-offset-4 hover:underline break-all"
            >
              {row.original.id}
            </Link>
          </div>
        ),
      },
      {
        accessorKey: 'text',
        header: '简体中文',
        cell: ({ row }) => (
          <span className="whitespace-pre-wrap text-foreground leading-relaxed">
            {row.original.text}
          </span>
        ),
      },
    ],
    [],
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      {/* Page Title & Filter Bar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-semibold text-foreground">内容目录</h1>
              <p className="text-xs text-muted-foreground">
                管理游戏共享名词、物品说明、事件与界面多语言文案
              </p>
            </div>
            {data?.edit && (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setLanguageError('');
                  setLanguageOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                添加语言
              </Button>
            )}
          </div>

          <form onSubmit={handleSearch} className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1 sm:max-w-sm">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                name="q"
                aria-label="搜索条目或译文"
                placeholder="搜索条目或译文..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                className="pl-9"
              />
            </div>

            <Select
              aria-label="分类"
              value={group}
              onValueChange={setGroup}
              options={groupOptions}
              placeholder="全部分类"
              className="w-44"
            />

            <Button type="submit" size="sm">
              搜索
            </Button>

            <Button type="button" variant="outline" size="sm" onClick={handleResetFilters}>
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          </form>
        </CardContent>
      </Card>

      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />

      {data && !isLoading && (
        <Card>
          <CardContent className="p-0">
            <Table className="table-fixed">
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header, idx) => (
                      <TableHead key={header.id} className={idx === 0 ? 'w-[38%]' : undefined}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length}
                      className="h-24 text-center text-muted-foreground"
                    >
                      未找到匹配的条目
                    </TableCell>
                  </TableRow>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id} className="align-top">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>

            <PaginationBar
              prev={data.prev}
              next={data.next}
              summary={`共 ${data.total} 个条目`}
            />
          </CardContent>
        </Card>
      )}

      {/* Add Language Dialog */}
      <Dialog
        open={languageOpen}
        onOpenChange={(open) => {
          setLanguageOpen(open);
          if (!open) {
            setLanguageError('');
            resetLanguageForm();
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>添加语言</DialogTitle>
            <DialogDescription>未填写译文的条目沿用简体中文。</DialogDescription>
          </DialogHeader>

          <form
            method="post"
            action="/admin/languages"
            onSubmit={(e) => void handleSubmit((v) => addLanguageMutation.mutate(v))(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="lang-code">语言代码</Label>
              <Input
                id="lang-code"
                placeholder="fr"
                maxLength={35}
                {...register('code')}
              />
              {languageErrors.code && (
                <p className="text-xs text-destructive">{languageErrors.code.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lang-label">游戏内语言名称</Label>
              <Input
                id="lang-label"
                placeholder="Français"
                maxLength={64}
                {...register('label')}
              />
              {languageErrors.label && (
                <p className="text-xs text-destructive">{languageErrors.label.message}</p>
              )}
            </div>

            <ActionError message={languageError} />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLanguageOpen(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={addLanguageMutation.isPending}>
                {addLanguageMutation.isPending ? '添加中…' : '确认添加'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
