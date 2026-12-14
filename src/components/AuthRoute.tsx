import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Spin } from "antd";
import { getToken } from "@/utils";
import { buildUnifiedLoginUrl, exchangeSsoSession } from "@/utils/sso";

export interface AuthRouteProps {
  children: React.ReactNode;
}

/**
 * 受保护路由守卫：
 * 1. 本地已有 token 直接放行；
 * 2. 本地无 token 时先尝试基于跨子域 SSO Cookie 静默换票（跨站免登）；
 * 3. 仍未登录则携带完整原页面地址（含查询参数与锚点）跳转统一登录页。
 */
export function AuthRoute({ children }: AuthRouteProps) {
  const routerLocation = useLocation();
  const [status, setStatus] = useState<"checking" | "authed" | "guest">(() =>
    getToken() ? "authed" : "checking",
  );

  useEffect(() => {
    if (getToken()) {
      setStatus("authed");
      return;
    }
    let active = true;
    exchangeSsoSession().then((res) => {
      if (!active) return;
      if (res.ok) {
        setStatus("authed");
        return;
      }
      if (process.env.REACT_APP_MODE === "admin") {
        window.location.replace(buildUnifiedLoginUrl(window.location.href));
        return;
      }
      setStatus("guest");
    });
    return () => {
      active = false;
    };
  }, [routerLocation.pathname, routerLocation.search, routerLocation.hash]);

  if (status === "authed") return <>{children}</>;

  if (status === "checking") {
    return (
      <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "60vh" }}>
        <Spin size="large" tip="正在校验登录状态..." />
      </div>
    );
  }

  const fullPath = `${routerLocation.pathname}${routerLocation.search}${routerLocation.hash}`;
  return (
    <Navigate
      to={`/login?redirect=${encodeURIComponent(fullPath)}`}
      replace
      state={{ from: routerLocation }}
    />
  );
}
