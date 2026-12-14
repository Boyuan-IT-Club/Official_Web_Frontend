import axios from 'axios';
import { getToken, removeToken, setToken } from './token';

const DEFAULT_PROD_ORIGINS = [
  'https://official.boyuan.club',
  'https://admin.boyuan.club',
  'https://workbench.boyuan.club',
  'https://ops.boyuan.club',
];

const isLocalHostName = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '127.0.0.1';

/**
 * 统一登录页所在站点 Origin。
 * 生产固定为 https://official.boyuan.club；本机联调默认 http://localhost:3000。
 */
export function getUnifiedLoginOrigin(): string {
  const configured = process.env.REACT_APP_UNIFIED_LOGIN_ORIGIN?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && isLocalHostName(window.location.hostname)) {
    return 'http://localhost:3000';
  }
  return 'https://official.boyuan.club';
}

export function getTrustedOrigins(): string[] {
  const extra = (process.env.REACT_APP_TRUSTED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return Array.from(new Set([...DEFAULT_PROD_ORIGINS, ...extra]));
}

export function isTrustedOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.username || parsed.password) return false;
    const normalized = parsed.origin.toLowerCase();
    if (parsed.protocol === 'http:' && parsed.hostname === 'localhost' && parsed.port) {
      return true;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    return getTrustedOrigins().some((allowed) => allowed.toLowerCase() === normalized);
  } catch {
    return false;
  }
}

export interface SafeRedirectResult {
  url: string;
  external: boolean;
  rejected: boolean;
}

/**
 * 校验登录后的回跳地址：仅接受受信任业务域名白名单内的 http(s) 地址或站内相对路径，
 * 拒绝外站地址、协议注入、userinfo 伪装以及指向 /login 的回环地址。
 */
export function resolveSafeRedirect(
  raw: string | null | undefined,
  fallbackPath = '/main/dashboard',
  currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://official.boyuan.club',
): SafeRedirectResult {
  if (!raw || !raw.trim()) {
    return { url: fallbackPath, external: false, rejected: false };
  }
  const candidate = raw.trim();
  // 拦截协议相对地址与反斜杠绕过
  if (candidate.startsWith('//') || candidate.startsWith('/\\') || candidate.includes('\\')) {
    return { url: fallbackPath, external: false, rejected: true };
  }

  try {
    const resolved = candidate.startsWith('/')
      ? new URL(candidate, currentOrigin)
      : new URL(candidate);

    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') {
      return { url: fallbackPath, external: false, rejected: true };
    }
    if (resolved.username || resolved.password) {
      return { url: fallbackPath, external: false, rejected: true };
    }
    if (!isTrustedOrigin(resolved.origin)) {
      return { url: fallbackPath, external: false, rejected: true };
    }
    // 禁止回跳到任何服务的 /login，避免死循环
    if (resolved.pathname === '/login' || resolved.pathname.startsWith('/login/')) {
      return { url: fallbackPath, external: false, rejected: true };
    }

    const sameOrigin = resolved.origin.toLowerCase() === currentOrigin.toLowerCase();
    return {
      url: sameOrigin ? `${resolved.pathname}${resolved.search}${resolved.hash}` : resolved.toString(),
      external: !sameOrigin,
      rejected: false,
    };
  } catch {
    return { url: fallbackPath, external: false, rejected: true };
  }
}

export function buildUnifiedLoginUrl(
  targetUrl?: string,
  options?: { promptLogin?: boolean },
): string {
  const loginOrigin = getUnifiedLoginOrigin();
  const params = new URLSearchParams();
  if (targetUrl && targetUrl.trim()) {
    params.set('redirect', targetUrl.trim());
  }
  if (options?.promptLogin) {
    params.set('prompt', 'login');
  }
  const qs = params.toString();
  return `${loginOrigin}/login${qs ? `?${qs}` : ''}`;
}

export interface ExchangeSessionResult {
  ok: boolean;
  token?: string;
  roleNames?: string[];
  permissionCodes?: string[];
  name?: string | null;
  userId?: number;
  status?: number;
}

let inflightExchange: Promise<ExchangeSessionResult> | null = null;

/**
 * 基于跨子域 HttpOnly SSO Cookie（boyuan_sso_sid）静默换取本端 Bearer JWT。
 * 并发调用复用同一个请求，避免页面初始化时重复换票。
 */
export function exchangeSsoSession(): Promise<ExchangeSessionResult> {
  if (inflightExchange) return inflightExchange;
  const apiBase = (process.env.REACT_APP_API_URL ?? '').replace(/\/+$/, '');
  inflightExchange = axios
    .post(
      `${apiBase}/api/auth/session/exchange`,
      {},
      { withCredentials: true, timeout: 10000 },
    )
    .then((res) => {
      const payload = res.data?.data;
      const token = typeof payload?.token === 'string' ? payload.token : '';
      if (res.data?.code === 200 && token) {
        setToken(token);
        return {
          ok: true,
          token,
          roleNames: Array.isArray(payload.roleNames) ? payload.roleNames : [],
          permissionCodes: Array.isArray(payload.permissionCodes) ? payload.permissionCodes : [],
          name: payload.name ?? null,
          userId: payload.userId ?? payload.user_id,
          status: 200,
        };
      }
      return { ok: false, status: res.status };
    })
    .catch((err) => ({
      ok: false,
      status: err?.response?.status,
    }))
    .finally(() => {
      inflightExchange = null;
    });
  return inflightExchange;
}

/**
 * 全局退出登录：调用官网后端销毁 Redis SSO 会话并清除跨子域 Cookie，同时清理本端 token。
 */
export async function globalLogout(): Promise<void> {
  const apiBase = (process.env.REACT_APP_API_URL ?? '').replace(/\/+$/, '');
  const token = getToken();
  try {
    await axios.post(
      `${apiBase}/api/auth/logout`,
      {},
      {
        withCredentials: true,
        timeout: 8000,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );
  } catch {
    // 即使网络异常也继续清理本地状态
  } finally {
    removeToken();
  }
}
