import { term } from '@district17/survival-engine/startup';
import { zodResolver } from '@hookform/resolvers/zod';
import { Layers, Lock, Moon, Sun, User } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { apiPost, errorMessage } from '@/api/http';
import { ActionError } from '@/components/status-feedback';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/lib/toast';
import { pages } from '@/router/types';
import { useAuthStore } from '@/stores/auth-store';
import { useThemeStore } from '@/stores/theme-store';

const loginSchema = z.object({
  name: z.string().min(1, '请输入用户名'),
  password: z.string().min(1, '请输入密码'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function LoginIllustration() {
  return (
    <svg
      viewBox="0 0 360 240"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="animate-vben-float h-56 w-80 max-w-full"
      aria-hidden="true"
    >
      <rect
        x="24"
        y="28"
        width="312"
        height="184"
        rx="14"
        className="fill-card stroke-border"
        strokeWidth="1.5"
      />
      <rect x="24" y="28" width="74" height="184" rx="14" className="fill-muted/70" />
      <circle cx="48" cy="52" r="7" className="fill-primary" />
      <rect x="62" y="48" width="26" height="8" rx="4" className="fill-foreground/20" />
      <rect x="38" y="76" width="46" height="8" rx="4" className="fill-primary/25" />
      <rect x="38" y="96" width="38" height="7" rx="3.5" className="fill-muted-foreground/25" />
      <rect x="38" y="114" width="42" height="7" rx="3.5" className="fill-muted-foreground/25" />
      <rect x="38" y="132" width="34" height="7" rx="3.5" className="fill-muted-foreground/25" />
      <rect x="114" y="48" width="62" height="44" rx="8" className="fill-primary/12" />
      <rect x="186" y="48" width="62" height="44" rx="8" className="fill-muted" />
      <rect x="258" y="48" width="62" height="44" rx="8" className="fill-muted" />
      <rect x="124" y="60" width="24" height="6" rx="3" className="fill-primary/60" />
      <rect x="124" y="72" width="38" height="10" rx="3" className="fill-primary" />
      <rect x="114" y="106" width="206" height="88" rx="8" className="fill-muted/50" />
      <path
        d="M128 176 C158 148, 178 164, 206 138 C234 114, 266 142, 304 120"
        className="stroke-primary"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="206" cy="138" r="4.5" className="fill-primary" />
      <circle cx="304" cy="120" r="4.5" className="fill-primary" />
    </svg>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const setLoginUser = useAuthStore((s) => s.setLoginUser);
  const mode = useThemeStore((s) => s.mode);
  const toggleMode = useThemeStore((s) => s.toggleMode);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const gameTitle = term('game.title');
  const modeActionLabel = mode === 'dark' ? '切换白天模式' : '切换夜间模式';

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      name: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitting(true);
    setSubmitError('');
    try {
      await apiPost('login', values, { expiresOn401: false });
      setLoginUser(values.name);
      toast.success(`欢迎回来，${values.name}`);
      void navigate(pages.catalog, { replace: true });
    } catch (error) {
      setSubmitError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen w-full overflow-x-hidden bg-background select-none">
      {/* Top-left floating Logo */}
      <div className="absolute top-4 left-5 z-20 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Layers className="h-4 w-4" />
        </div>
        <span className="text-lg font-medium tracking-tight text-foreground">
          {gameTitle} · 游戏管理
        </span>
      </div>

      {/* Top-right day/night toggle only (color picker removed) */}
      <div className="absolute top-4 right-5 z-20 flex items-center rounded-full border border-border bg-card/85 p-1 backdrop-blur">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 rounded-full"
          aria-label={modeActionLabel}
          title={modeActionLabel}
          onClick={toggleMode}
        >
          {mode === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </Button>
      </div>

      {/* Left blurred-glow showcase */}
      <div className="relative hidden w-0 flex-1 lg:block">
        <div className="absolute inset-0 flex size-full flex-col items-center justify-center bg-background-deep px-12 dark:bg-[#070709]">
          <div className="login-background pointer-events-none absolute inset-0 size-full" />
          <div className="relative z-10 flex max-w-md flex-col items-center text-center">
            <LoginIllustration />
            <h1 className="mt-6 text-2xl font-medium tracking-tight text-foreground">
              {gameTitle} · 遥测与内容管理后台
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              多语言词条配置 · 玩家访问与关键操作遥测 · 后台权限管理
            </p>
          </div>
        </div>
      </div>

      {/* Right clean authentication panel */}
      <main className="relative flex min-h-screen w-full flex-col items-center justify-center bg-background px-6 py-12 lg:w-[42%] lg:border-l lg:border-border xl:w-[38%]">
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold tracking-tight text-foreground">
              {gameTitle} · 管理登录
            </h2>
            <p className="text-sm text-muted-foreground">请输入后台账号与口令进入管理系统</p>
          </div>

          <form
            method="post"
            action="/admin/login"
            onSubmit={(e) => void handleSubmit(onSubmit)(e)}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="name">用户名</Label>
              <div className="relative">
                <User className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="name"
                  autoComplete="username"
                  autoFocus
                  placeholder="请输入用户名"
                  className="h-10 pl-9"
                  {...register('name')}
                />
              </div>
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">密码</Label>
              <div className="relative">
                <Lock className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="请输入密码"
                  className="h-10 pl-9"
                  {...register('password')}
                />
              </div>
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <ActionError message={submitError} />

            <Button type="submit" className="h-10 w-full text-sm font-medium" disabled={submitting}>
              {submitting ? '登录中…' : '登 录'}
            </Button>
          </form>
        </div>

        <p className="absolute bottom-4 text-xs text-muted-foreground">
          {gameTitle} · 运营与遥测管理服务
        </p>
      </main>
    </div>
  );
}
