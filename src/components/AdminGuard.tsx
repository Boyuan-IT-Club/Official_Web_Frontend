import React, { useEffect, useState } from 'react';
import { Button, Result, Spin } from 'antd';
import { getToken } from '@/utils';
import { hasConsoleAccess } from '@/utils/jwt';
import {
  buildUnifiedLoginUrl,
  exchangeSsoSession,
  getUnifiedLoginOrigin,
  globalLogout,
} from '@/utils/sso';

/**
 * 管理端准入守卫：
 * - 未登录时先尝试跨子域静默换票，失败则携带当前完整深链接跳统一登录页；
 * - 已登录但缺少管理类权限码时，展示明确的 403 无权限说明页，绝不回跳 /login，避免死循环。
 * 注：这里只是界面层拦截，真正的权限裁决仍在后端 @PreAuthorize（RBAC）。
 */
export const AdminGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialToken = getToken();
  const initialHasAccess = Boolean(initialToken && hasConsoleAccess(initialToken));
  const [token, setToken] = useState<string | null>(() => (initialHasAccess ? initialToken : null));
  const [checking, setChecking] = useState<boolean>(() => !initialHasAccess);

  useEffect(() => {
    const existing = getToken();
    if (existing && hasConsoleAccess(existing)) {
      setToken(existing);
      setChecking(false);
      return;
    }
    // 本地无 token 或当前 token 无管理权限时，均先核对一次最新 SSO 会话：
    // 若用户在另一标签页已切换为管理员账号或已退出，刷新后立刻同步最新身份。
    let active = true;
    exchangeSsoSession().then((res) => {
      if (!active) return;
      if (res.ok && res.token) {
        setToken(res.token);
        setChecking(false);
      } else {
        window.location.replace(buildUnifiedLoginUrl(window.location.href));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (checking) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <Spin size="large" tip="正在校验管理后台权限..." />
      </div>
    );
  }

  if (!token) {
    return null;
  }

  if (!hasConsoleAccess(token)) {
    const handleSwitchAccount = async () => {
      await globalLogout();
      window.location.replace(buildUnifiedLoginUrl(window.location.href, { promptLogin: true }));
    };

    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '70vh', padding: 24 }}>
        <Result
          status="403"
          title="无管理后台访问权限"
          subTitle="当前账号已登录，但缺少「社团管理后台访问角色/权限」，无法进入管理端。如需使用管理员身份，请切换账号。"
          extra={[
            <Button
              key="home"
              type="primary"
              onClick={() => {
                window.location.href = getUnifiedLoginOrigin();
              }}
            >
              返回官网
            </Button>,
            <Button key="switch" onClick={handleSwitchAccount}>
              切换账号登录
            </Button>,
          ]}
        />
      </div>
    );
  }

  return <>{children}</>;
};
