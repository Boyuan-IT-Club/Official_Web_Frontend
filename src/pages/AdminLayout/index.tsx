import React, { useEffect, useMemo, useState } from "react";
import GlobalSearch from '@/components/GlobalSearch';
import {
  Layout as AntdLayout,
  Menu,
  Avatar,
  Typography,
  Dropdown,
  Badge,
  message,
} from "antd";
import {
  UserOutlined,
  TeamOutlined,
  FolderOpenOutlined,
  CalendarOutlined,
  ScheduleOutlined,
  FormOutlined,
  FlagOutlined,
  CodeOutlined,
  ControlOutlined,
  FundOutlined,
  LogoutOutlined,
  ExportOutlined,
  BgColorsOutlined,
  CheckOutlined,
  SearchOutlined,
  QuestionCircleOutlined,
  MessageOutlined,
  MenuOutlined,
} from "@ant-design/icons";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { fetchUserInfo, logout } from "@/store/modules/user";
import { buildUnifiedLoginUrl, getUnifiedLoginOrigin } from "@/utils/sso";
import { fetchUnhandledCount } from "@/api/feedback";
import { useAppDispatch } from "@/store/hooks";
import { getToken } from "@/utils";
import { getJwtPermissionCodes } from "@/utils/jwt";
import { useSkin } from "@/theme/SkinProvider";
import { useOnboardingTour, IntroList, type OnboardingStep } from "@/components/OnboardingTour";
import logo from "../../assets/SingleLogo.png";
import "./index.scss";

const { Header, Sider, Content } = AntdLayout;
const { Text } = Typography;

/** 菜单项与所需权限码（任一满足即显示；undefined 表示登录即可见） */
const MENU_DEFS: Array<{
  key: string;
  icon: React.ReactNode;
  label: string;
  anyOf?: string[];
}> = [
  { key: "/manage", icon: <TeamOutlined />, label: "用户与角色", anyOf: ["admin:manage", "role:assign", "dept:manage", "resume:audit"] },
  { key: "/resumes", icon: <FolderOpenOutlined />, label: "简历审核", anyOf: ["resume:view", "resume:audit"] },
  { key: "/cycles", icon: <CalendarOutlined />, label: "招募周期", anyOf: ["cycle:manage"] },
  { key: "/interviews", icon: <ScheduleOutlined />, label: "面试管理", anyOf: ["resume:audit", "resume:view"] },
  { key: "/evaluation", icon: <FormOutlined />, label: "面试评价表", anyOf: ["resume:audit", "interview:evaluate"] },
  { key: "/activities", icon: <FlagOutlined />, label: "活动管理", anyOf: ["activity:manage"] },
  { key: "/evaluations", icon: <CodeOutlined />, label: "autograding", anyOf: ["evaluation:view"] },
  { key: "/retrospective", icon: <FundOutlined />, label: "周期复盘", anyOf: ["resume:audit", "evaluation:run"] }, // 与 Agent 侧读取快照的权限一致
  { key: "/agent-admin", icon: <ControlOutlined />, label: "Agent 管理", anyOf: ["agent:monitor", "kb:manage"] }, // RAG #134:kb:manage 单独授权也能见知识库 Tab
];

// 首次进管理端的欢迎说明：按一轮招新的先后顺序讲每个模块干什么。
// 菜单按权限过滤，说明里也注明——面试官看不到「招募周期」不是坏了
const TOUR_INTRO = (
  <IntroList
    items={[
      { label: "招募周期", text: "一轮招新从开周期开始：设定时间、配置简历字段" },
      { label: "简历审核", text: "查看与审核学生投递，通过后进入面试环节" },
      { label: "面试管理", text: "维护场次与时间槽、绑定面试官、处理改期，系统自动分配面试" },
      { label: "面试评价表", text: "面试现场同场面试官实时共同打分与记录，光标与改动互相可见" },
      { label: "用户与角色", text: "给社员分配角色与权限，决定左侧菜单谁能看到什么" },
      { label: "活动管理 / autograding", text: "维护社团活动；查看候选人编程作业的自动评测成绩" },
    ]}
    footnote="左侧菜单按你的权限显示，看不到的模块表示无需由你操作。顶栏「指引」可随时重看。"
  />
);

/** 每个菜单模块的导览词。按当前账号可见的菜单动态取用，不引导去无权限的页面 */
const MENU_TOUR_COPY: Record<string, { title: string; description: string }> = {
  "/manage": { title: "用户与角色", description: "管理社员账号、分配角色与权限，还有整体数据统计。" },
  "/resumes": { title: "简历审核", description: "集中查看与审核本周期投递的简历。" },
  "/cycles": { title: "招募周期", description: "开启新一轮招新、设定时间与简历字段——一切从这里开始。" },
  "/interviews": { title: "面试管理", description: "维护面试场次与时间槽、绑定面试官、处理学生的改期申请。" },
  "/evaluation": { title: "面试评价表", description: "面试现场的协同打分工作台，同场面试官的输入实时互见。" },
  "/activities": { title: "活动管理", description: "发布和维护社团活动。" },
  "/evaluations": { title: "autograding", description: "查看候选人编程作业的自动评测成绩与报告。" },
};

const menuStepSelector = (key: string) => `li.ant-menu-item[data-menu-id$="-${key}"]`;

/** 侧边栏从「固定占位」切成「浮层抽屉」的分界。与 SCSS 里的断点保持一致 */
const MOBILE_BREAKPOINT = 768;

const AdminLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  /*
    窄屏把侧边栏改成浮层抽屉。

    原来侧边栏是 position:fixed 固定 220px、内容 marginLeft:220 —— 手机上
    390px 的屏被它吃掉 220，正文只剩 170px，等于不能用。
    窄屏下改成：默认收起（宽度 0）、内容占满，点顶栏按钮浮出来盖在上面。
  */
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT,
  );
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const apply = (matches: boolean) => {
      setIsMobile(matches);
      // 进窄屏先收起，免得一上来就被盖住；回宽屏再展开
      setCollapsed(matches);
    };
    apply(mq.matches);
    const onChange = (e: MediaQueryListEvent) => apply(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const dispatch = useAppDispatch();
  const { userInfo } = useSelector((state: any) => state.user);
  const location = useLocation();
  const navigate = useNavigate();

  // 窄屏下换页自动收起抽屉，否则点完菜单它会一直盖着内容
  useEffect(() => {
    if (isMobile) setCollapsed(true);
  }, [location.pathname, isMobile]);

  const permCodes = useMemo(() => getJwtPermissionCodes(getToken()), []);
  const { skin, skins, setSkinKey } = useSkin();

  useEffect(() => {
    if (userInfo?.username) return;
    dispatch(fetchUserInfo());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  /*
   * 问题反馈：顶栏入口 + 未处理角标。
   *
   * 能不能看，以接口的实际回应为准，不看 JWT 里的权限码——权限码是登录那一刻
   * 快照进令牌的，而 feedback:view 是后来随迁移新增的，老令牌里没有。
   * 按令牌判断的话，所有在线管理员都得退出重登才看得见这个按钮
   * （线上真发生了，用户连问两次「怎么没有」）。
   * 改成探一次接口：通了就显示，403 就不显示。以后任何新授予的权限都能自愈。
   */
  const [canViewFeedback, setCanViewFeedback] = useState(false);
  const [unhandled, setUnhandled] = useState(0);

  useEffect(() => {
    fetchUnhandledCount()
      .then((res: any) => {
        setCanViewFeedback(true);
        setUnhandled(Number(res?.data?.count ?? 0));
      })
      // 403（无权限）与网络故障都走这里：拿不准就不显示，
      // 总好过摆一个点了报错的按钮
      .catch(() => setCanViewFeedback(false));
    // 切页面时重拉一次，标完「已处理」回到别的页角标就更新了
  }, [location.pathname]);

  const menuItems = useMemo(
    () =>
      MENU_DEFS.filter(
        (m) => !m.anyOf || m.anyOf.some((code) => permCodes.includes(code))
      ).map(({ key, icon, label }) => ({ key, icon, label })),
    [permCodes]
  );

  // 导览步骤 = 当前账号可见的菜单 + 顶栏三件套（搜索/账号/指引）
  const tourSteps = useMemo<OnboardingStep[]>(
    () => [
      ...menuItems
        .map((m): OnboardingStep | null => {
          const copy = MENU_TOUR_COPY[m.key];
          return copy ? { selector: menuStepSelector(m.key), ...copy } : null;
        })
        .filter((s): s is OnboardingStep => s !== null),
      {
        selector: '[data-tour="admin-search"]',
        title: "全局搜索",
        description: "⌘K / Ctrl+K 随时唤起，输入几个字直达任何你有权限的页面。",
      },
      {
        selector: '[data-tour="admin-user"]',
        title: "账号菜单",
        description: "切换界面皮肤、返回官网或退出登录。",
      },
      {
        selector: '[data-tour="admin-help"]',
        title: "使用指引",
        description: "以后想重看这份说明或导览，点这里就行。",
      },
    ],
    [menuItems]
  );

  // 新管理员首次进来自动弹使用说明；顶栏「指引」可随时重看
  const tour = useOnboardingTour({
    mode: "admin",
    userId: userInfo?.userId,
    title: "欢迎使用管理后台",
    intro: TOUR_INTRO,
    steps: tourSteps,
  });

  // 全局搜索：⌘K / Ctrl+K 打开。
  // 只把当前账号有权进的页面喂给它 —— 搜出一个点进去 403 的页面毫无意义。
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    try {
      await dispatch(logout() as any);
    } finally {
      message.success("已退出登录");
      window.location.replace(buildUnifiedLoginUrl(`${window.location.origin}/manage`));
    }
  };

  const userMenuItems = [
    // 皮肤切换：只有一套皮肤时不出现这一项，免得点开是个只有一个选项的菜单
    ...(skins.length > 1
      ? [
        {
          key: "skin",
          icon: <BgColorsOutlined />,
          label: "界面皮肤",
          children: skins.map((s) => ({
            key: `skin:${s.key}`,
            label: s.name,
            // 当前选中项打勾，而不是靠高亮——下拉子菜单里高亮容易和 hover 混淆
            icon: s.key === skin.key ? <CheckOutlined /> : <span style={{ width: 14 }} />,
            onClick: () => setSkinKey(s.key),
          })),
        },
        { type: "divider" as const },
      ]
      : []),
    {
      key: "user-site",
      icon: <ExportOutlined />,
      label: "返回官网",
      onClick: () => {
        window.location.href = getUnifiedLoginOrigin();
      },
    },
    { type: "divider" as const },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      label: "退出登录",
      onClick: handleLogout,
      danger: true,
    },
  ];

  // 选中当前一级路径
  const selectedKeys = ["/" + (location.pathname.split("/")[1] || "manage")];

  // 头部左侧显示当前页面名——原先放的是一个「管理端」标签，占位却不提供信息
  const currentTitle =
    MENU_DEFS.find((m) => m.key === selectedKeys[0])?.label ?? "管理后台";

  return (
    <AntdLayout className="admin-layout" style={{ minHeight: "100vh" }}>
      {/* 窄屏抽屉展开时的背景遮罩：点一下收起，也挡住误触下面的内容 */}
      {isMobile && !collapsed && (
        <div className="admin-sider-mask" onClick={() => setCollapsed(true)} />
      )}
      <Sider
        collapsible={!isMobile}
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={220}
        // 窄屏收起时宽度归零（整个移出视野），宽屏仍保留 80px 的图标条
        collapsedWidth={isMobile ? 0 : 80}
        theme="light"
        style={{
          position: "fixed",
          height: "100vh",
          left: 0,
          top: 0,
          bottom: 0,
          zIndex: 100,
          borderRight: "1px solid #e8e8ed",
        }}
      >
        <div className="admin-sider-logo" onClick={() => navigate("/manage")} style={{ cursor: "pointer" }}>
          <img src={logo} alt="博远信息技术社" className="logo-image" />
          {!collapsed && <span className="logo-text">管理后台</span>}
        </div>
        <Menu
          theme="light"
          mode="inline"
          selectedKeys={selectedKeys}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      {/* 窄屏侧边栏是浮层，不占位，所以内容不留左边距 */}
      <AntdLayout
        style={{
          marginLeft: isMobile ? 0 : (collapsed ? 80 : 220),
          transition: "margin-left 0.2s",
          minWidth: 0,   // 否则内部超宽的表格会把整个布局撑开
        }}
      >
        <Header className="admin-header">
          {/* 窄屏唯一的菜单入口：侧边栏自带的折叠条在宽度归零后也跟着没了 */}
          {isMobile && (
            <button
              type="button"
              className="admin-sider-toggle"
              aria-label="菜单"
              onClick={() => setCollapsed((v) => !v)}
            >
              <MenuOutlined />
            </button>
          )}
          <span className="admin-page-title">{currentTitle}</span>
          <button
            type="button"
            className="admin-search-trigger"
            data-tour="admin-search"
            onClick={() => setSearchOpen(true)}
          >
            <SearchOutlined />
            <span className="admin-search-trigger__text">搜索</span>
            <kbd>⌘K</kbd>
          </button>
          <button
            type="button"
            className="admin-search-trigger"
            data-tour="admin-help"
            onClick={tour.open}
          >
            <QuestionCircleOutlined />
            <span className="admin-search-trigger__text">指引</span>
          </button>
          {/*
            问题反馈不进左侧主菜单：那一列是招新流程的骨架（周期、简历、面试），
            反馈是旁路工具，混进去会让主线看着多一环。放顶栏和搜索、指引一起，
            角标只在有未处理时出现——没有待办时它就该是安静的。
          */}
          {canViewFeedback && (
            <button
              type="button"
              className="admin-search-trigger"
              onClick={() => navigate("/feedback")}
              title="问题反馈"
            >
              <Badge count={unhandled} size="small" offset={[2, -2]}>
                <MessageOutlined />
              </Badge>
              <span className="admin-search-trigger__text">反馈</span>
            </button>
          )}
          <Dropdown menu={{ items: userMenuItems as any }} placement="bottomRight">
            <div className="admin-user" data-tour="admin-user">
              <Avatar size="small" icon={<UserOutlined />} src={userInfo?.avatar || undefined} />
              <Text className="admin-user-name">
                {userInfo?.name || userInfo?.username || "管理员"}
              </Text>
            </div>
          </Dropdown>
        </Header>
        <Content style={{ margin: 16, minHeight: "calc(100vh - 96px)" }}>
          <Outlet />
        </Content>
        <GlobalSearch
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          pages={menuItems.map((m) => ({ key: String(m.key), label: String(m.label) }))}
        />
        {tour.node}
      </AntdLayout>
    </AntdLayout>
  );
};

export default AdminLayout;
