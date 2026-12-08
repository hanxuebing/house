import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { type AdminUserRow, type Users, apiGet, apiPost, errorMessage } from '@/api/http';
import { ActionError, LoadStatus } from '@/components/status-feedback';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/lib/toast';

const createUserSchema = z.object({
  name: z.string().trim().min(2, '用户名至少 2 个字符').max(48, '用户名不超过 48 个字符'),
  password: z.string().min(1, '请输入密码'),
});

type CreateUserValues = z.infer<typeof createUserSchema>;

export function UsersPage() {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [statusError, setStatusError] = useState('');

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) => apiGet<Users>('users', undefined, signal),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { name: '', password: '' },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateUserValues) => apiPost('users', values),
    onSuccess: async () => {
      toast.success('只读用户已创建');
      setFormError('');
      reset();
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      setFormError(errorMessage(err));
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: string }) =>
      apiPost('users/status', { id, enabled }),
    onSuccess: async (_res, vars) => {
      setStatusError('');
      toast.success(vars.enabled === '1' ? '已启用账号' : '已停用账号');
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      setStatusError(errorMessage(err));
    },
  });

  const editable = Boolean(data?.edit);
  const busy = statusMutation.isPending || isFetching;

  const columns = useMemo<ColumnDef<AdminUserRow>[]>(() => {
    const base: ColumnDef<AdminUserRow>[] = [
      {
        accessorKey: 'name',
        header: '用户名',
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>,
      },
      {
        accessorKey: 'role',
        header: '权限',
        cell: ({ row }) => (
          <Badge variant={row.original.role === 'admin' ? 'default' : 'secondary'}>
            {row.original.role === 'admin' ? '高级管理员' : '只读用户'}
          </Badge>
        ),
      },
      {
        accessorKey: 'enabled',
        header: '状态',
        cell: ({ row }) => (
          <Badge variant={row.original.enabled ? 'success' : 'secondary'}>
            {row.original.enabled ? '启用' : '停用'}
          </Badge>
        ),
      },
    ];

    if (editable) {
      base.push({
        id: 'actions',
        header: '操作',
        cell: ({ row }) =>
          row.original.role === 'viewer' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                statusMutation.mutate({
                  id: row.original.id,
                  enabled: row.original.enabled ? '0' : '1',
                })
              }
            >
              {row.original.enabled ? '停用' : '启用'}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">受保护</span>
          ),
      });
    }

    return base;
  }, [editable, busy, statusMutation]);

  const table = useReactTable({
    data: data?.users ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div>
            <h1 className="text-base font-semibold text-foreground">用户管理</h1>
            <p className="text-xs text-muted-foreground">
              管理后台账号与只读访问权限，停用后将自动撤销对应会话
            </p>
          </div>
          {editable && (
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setFormError('');
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              添加只读用户
            </Button>
          )}
        </CardContent>
      </Card>

      <LoadStatus
        loading={isLoading}
        error={error ? errorMessage(error) : ''}
        retry={() => void refetch()}
      />
      <ActionError message={statusError} />

      {data && !isLoading && (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <TableHead key={header.id}>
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
                      暂无后台用户记录
                    </TableCell>
                  </TableRow>
                ) : (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.original.id}>
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setFormError('');
            reset();
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>添加只读用户</DialogTitle>
            <DialogDescription>
              只读用户可浏览内容目录、玩家记录与账号列表，不可执行写入操作。
            </DialogDescription>
          </DialogHeader>

          <form
            method="post"
            action="/admin/users"
            onSubmit={(e) => void handleSubmit((v) => createMutation.mutate(v))(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="user-name">用户名</Label>
              <Input
                id="user-name"
                maxLength={48}
                autoComplete="off"
                placeholder="2–48 位字母、数字、点、下划线或短横线"
                {...register('name')}
              />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="user-password">密码（12–72 字节）</Label>
              <Input
                id="user-password"
                type="password"
                autoComplete="new-password"
                placeholder="请输入 12–72 字节口令"
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <ActionError message={formError} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                取消
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? '创建中…' : '创建用户'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
