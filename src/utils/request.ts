// axios的封装处理
import axios, {
  AxiosInstance,
  InternalAxiosRequestConfig,
  AxiosResponse,
  AxiosError,
} from "axios";
import { getToken, removeToken } from "./token";
import { buildUnifiedLoginUrl, exchangeSsoSession } from "./sso";

/** 业务码：无权限/认证失败（常见为 400 + 2100，Token 可能仍有效） */
export const AUTH_FAILED_CODE = 2100;

/** 仅 HTTP 401 表示登录态失效，需要清 Token 并跳转统一登录 */
const shouldForceLogout = (status?: number): boolean => status === 401;

let redirectingToLogin = false;

const redirectToLogin = async (requestUrl?: string): Promise<void> => {
  if (
    requestUrl &&
    (requestUrl.includes("/api/auth/login") ||
      requestUrl.includes("/api/auth/session/exchange") ||
      requestUrl.includes("/api/auth/logout"))
  ) {
    return;
  }
  removeToken();
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  if (path.startsWith("/login") || redirectingToLogin) return;

  // 先尝试基于跨子域 SSO Cookie 静默换票一次，避免仅单端短期 JWT 失效就打断用户；
  // 用 5 秒时间窗防止极端情况下换票成功但接口仍持续 401 造成无限刷新。
  const RELOAD_GUARD_KEY = "sso-401-reloaded-at";
  const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || "0");
  if (!Number.isFinite(lastReload) || Date.now() - lastReload > 5000) {
    const recovered = await exchangeSsoSession();
    if (recovered.ok) {
      sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
      window.location.reload();
      return;
    }
  }

  redirectingToLogin = true;
  window.location.replace(buildUnifiedLoginUrl(window.location.href, { promptLogin: true }));
};

/**
 * 取出 Retry-After（秒）。HTTP 允许这个头是秒数或 HTTP 日期，后端目前只发秒数，
 * 这里两种都认，解析不出来就返回 undefined 交给调用方兜底。
 */
const parseRetryAfter = (headers: unknown): number | undefined => {
  const raw = (headers as Record<string, unknown> | undefined)?.["retry-after"];
  if (raw === undefined || raw === null) return undefined;

  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);

  const timestamp = Date.parse(String(raw));
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, Math.ceil((timestamp - Date.now()) / 1000));
};

// 是否已设置拦截器
let isInterceptorSet = false;

// 生产环境默认走同源相对路径（由 nginx 将 /api 反代到后端集群），
// 从而彻底规避跨域(CORS)与 http/https 混合内容问题，并复用双机负载均衡。
// 本地开发可用 .env.development 覆盖 REACT_APP_API_URL 指向后端地址。
const request: AxiosInstance = axios.create({
  baseURL: process.env.REACT_APP_API_URL ?? "",
  timeout: 10000,
});

/**
 * 设置请求拦截器（只执行一次）
 */
/*
  给用户看的错误文案。

  原来是 String(resData?.message || ...) || error.message ——
  超时、断网时根本没有响应体，resData 为 undefined，String(undefined) 得到的是
  字符串 "undefined"，它是真值，后面的 || error.message 永远走不到。
  于是所有超时都在页面上显示成一个「undefined」（线上截图：获取简历列表失败 undefined）。
*/
export const describeError = (error: AxiosError, resData?: Record<string, unknown>): string => {
  const fromServer = resData?.message ?? (resData?.data as any)?.message;
  if (typeof fromServer === 'string' && fromServer.trim()) return fromServer;
  if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
    return '网络较慢，请求超时了，请稍后重试';
  }
  if (!error.response) return '网络连接失败，请检查网络后重试';
  return error.message || `请求失败（${error.response.status}）`;
};

const setupRequestInterceptor = (): void => {
  if (isInterceptorSet) return;
  isInterceptorSet = true;

  // 请求拦截器
  request.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
      const token = getToken();

      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }

      // 认证相关请求携带跨子域 SSO Cookie（支持本地 localhost 跨端口联调与生产同源反代）
      if (config.url && config.url.includes("/api/auth/")) {
        config.withCredentials = true;
      }

      // FormData 让浏览器自动处理 Content-Type
      if (config.data instanceof FormData && config.headers) {
        delete config.headers["Content-Type"];
      }

      return config;
    },
    (error: AxiosError) => Promise.reject(error),
  );

  // 响应拦截器
  request.interceptors.response.use(
    (response: AxiosResponse) => {
      // 文件下载直接返回 response
      if (
        response.config?.responseType === "blob" ||
        response.config?.responseType === "arraybuffer"
      ) {
        return response;
      }

      return response.data;
    },
    (error: AxiosError) => {
      const resData = error.response?.data as Record<string, unknown> | undefined;
      const bizCode = resData?.code ?? (resData?.data as any)?.code;

      if (shouldForceLogout(error.response?.status)) {
        void redirectToLogin(error.config?.url);
      }

      return Promise.reject({
        status: error.response?.status,
        message: describeError(error, resData),
        code: bizCode,
        // 限流时后端会带 Retry-After（秒）。不透出来的话调用方只知道「失败了」，
        // 只能靠用户自己停手——线上出现过按住回车 11 分钟重试 211 次的情况。
        retryAfter: parseRetryAfter(error.response?.headers),
        data: error.response?.data,
      });
    },
  );
};

// 初始化拦截器
setupRequestInterceptor();

export { request };
