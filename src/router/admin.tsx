// 管理端路由（admin.boyuan.club）
// 用户端路由在 ./user.tsx；构建时由 craco 的 @routes 别名按 REACT_APP_MODE 二选一。
import React, { Suspense, lazy } from "react";
import { Navigate, createBrowserRouter } from "react-router-dom";
import { Spin } from "antd";

import AdminLayout from "../pages/AdminLayout";
import { AuthRoute } from "@/components/AuthRoute";
import RouteErrorBoundary from "@/components/RouteErrorBoundary";
import { AdminGuard } from "@/components/AdminGuard";
import { buildUnifiedLoginUrl, exchangeSsoSession, resolveSafeRedirect } from "@/utils/sso";
import { hasConsoleAccess } from "@/utils/jwt";

/**
 * 兼容旧管理端登录地址（admin.boyuan.club/login）：
 * 自动承接并转入统一登录流程；若已有有效 SSO 会话则直接进入目标管理页。
 */
const AdminLegacyLoginRedirect: React.FC = () => {
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawRedirect = params.get("redirect");
    const safe = resolveSafeRedirect(rawRedirect, "/manage", window.location.origin);
    const targetUrl = safe.external
      ? safe.url
      : `${window.location.origin}${safe.url}`;

    exchangeSsoSession().then((res) => {
      if (res.ok && res.token && hasConsoleAccess(res.token)) {
        window.location.replace(targetUrl);
      } else {
        window.location.replace(buildUnifiedLoginUrl(targetUrl));
      }
    });
  }, []);

  return (
    <div style={{ display: "flex", justifyContent: "center", alignItems: "center", height: "60vh" }}>
      <Spin size="large" tip="正在跳转至统一登录..." />
    </div>
  );
};

// 管理页面全部懒加载
const Management = lazy(() => import("@/pages/Management"));
const Resume = lazy(() => import("@/pages/Resume"));
const CycleManage = lazy(() => import("@/pages/CycleManage"));
const InterviewManage = lazy(() => import("@/pages/InterviewManage"));
const EvaluationBoard = lazy(() => import("@/pages/EvaluationBoard"));
const EvaluationWorkspace = lazy(() => import("@/pages/EvaluationWorkspace"));
const ActivityManage = lazy(() => import("@/pages/ActivityManage"));
const EvaluationManage = lazy(() => import("@/pages/EvaluationManage"));
// 客服 Agent 管理(M6 #115, agent:monitor; 三块合并为单页内 Tabs)
const AgentAdmin = lazy(() => import("@/pages/AgentAdmin"));
const FeedbackManage = lazy(() => import("@/pages/FeedbackManage"));
// 周期复盘 · 指标快照(查看 resume:audit / evaluation:run,采集 evaluation:run)
const Retrospective = lazy(() => import("@/pages/Retrospective"));

const LazyLoad: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 200 }}><Spin size="large" /></div>}>
    {children}
  </Suspense>
);

const router = createBrowserRouter([
  {
    path: "/",
    element: (
      <AuthRoute>
        <AdminGuard>
          <AdminLayout />
        </AdminGuard>
      </AuthRoute>
    ),
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        index: true,
        element: <Navigate to="/manage" replace />,
      },
      {
        path: "manage",
        element: <LazyLoad><Management /></LazyLoad>,
      },
      {
        path: "resumes",
        element: <LazyLoad><Resume /></LazyLoad>,
      },
      {
        path: "cycles",
        element: <LazyLoad><CycleManage /></LazyLoad>,
      },
      {
        path: "interviews",
        element: <LazyLoad><InterviewManage /></LazyLoad>,
      },
      {
        path: "evaluation",
        element: <LazyLoad><EvaluationBoard /></LazyLoad>,
      },
      {
        // 评价工作台：左简历右逐维度评价。独立 URL 是刻意的——
        // 同场的另一位面试官可以直接收链接进来，抽屉做不到这点
        path: "evaluation/:cycleId/:scheduleId",
        element: <LazyLoad><EvaluationWorkspace /></LazyLoad>,
      },
      {
        path: "activities",
        element: <LazyLoad><ActivityManage /></LazyLoad>,
      },
      {
        path: "evaluations",
        element: <LazyLoad><EvaluationManage /></LazyLoad>,
      },
      {
        path: "retrospective",
        element: <LazyLoad><Retrospective /></LazyLoad>,
      },
      {
        path: "agent-admin",
        element: <LazyLoad><AgentAdmin /></LazyLoad>,
      },
      {
        path: "feedback",
        element: <LazyLoad><FeedbackManage /></LazyLoad>,
      },
    ],
  },
  {
    path: "/login",
    element: <AdminLegacyLoginRedirect />,
  },
  {
    path: "*",
    element: <Navigate to="/" replace />,
  },
]);

export default router;
