import { request } from '@/utils';
import { fetchAllPages } from '@/utils/fetchAllPages';

/** 面试管理（对应后端 /api/interview/admin，方案B：时间段/场次维护 + 一键分配 + 人工调剂） */

export interface InterviewTimeSlot {
  timeSlotId: number;
  cycleId: number;
  slotName: string;
  interviewDate: string; // yyyy-MM-dd
  startTime: string;     // HH:mm:ss
  endTime: string;
  status: number;
}

export interface InterviewSession {
  sessionId: number;
  cycleId: number;
  timeSlotId: number;
  slotName?: string;
  interviewDate?: string;
  startTime?: string;
  endTime?: string;
  /** 主部门。多部门场次下只是其中之一，判定用 deptIds */
  deptId: number;
  /** 本场次覆盖的全部部门（V36）。单部门场次里就一个元素 */
  deptIds?: number[];
  deptNames?: string[];
  deptName?: string;
  location: string;
  capacity: number;
  currentOccupied?: number;
  remaining?: number;
  interviewDurationMinutes?: number;
  status: number;
}

export interface AssignedItem {
  /** 面试安排 ID；V34 起可为空 —— 不能线下参加或未被排上场次的人没有安排 */
  scheduleId: number | null;
  resumeId: number;
  userId: number;
  name: string;
  matchedChoice: number;
  sessionId: number;
  deptId: number;
  deptName: string;
  location: string;
  interviewStartTime: string;
  interviewEndTime: string;
}

export interface UnassignedItem {
  resumeId: number;
  userId: number;
  name: string;
  reason?: string;
  firstChoiceDeptId?: number;
  secondChoiceDeptId?: number;
}

export interface SessionAssignmentResult {
  cycleId: number;
  assignedAt: string;
  assignedCount: number;
  unassignedCount: number;
  assigned: AssignedItem[];
  unassigned: UnassignedItem[];
}

// ---- 时间段 ----
export function listTimeSlots(cycleId: number) {
  return request({ url: `/api/interview/admin/cycles/${cycleId}/time-slots`, method: 'get' });
}
export function createTimeSlot(data: Partial<InterviewTimeSlot>) {
  return request({ url: '/api/interview/admin/time-slots', method: 'post', data });
}
export function updateTimeSlot(timeSlotId: number, data: Partial<InterviewTimeSlot>) {
  return request({ url: `/api/interview/admin/time-slots/${timeSlotId}`, method: 'put', data });
}
export function deleteTimeSlot(timeSlotId: number) {
  return request({ url: `/api/interview/admin/time-slots/${timeSlotId}`, method: 'delete' });
}

// ---- 场次 ----
export function listSessions(cycleId: number, deptId?: number) {
  return request({
    url: `/api/interview/admin/cycles/${cycleId}/sessions`,
    method: 'get',
    params: deptId ? { deptId } : undefined,
  });
}
export function createSession(data: Partial<InterviewSession>) {
  return request({ url: '/api/interview/admin/sessions', method: 'post', data });
}
export function updateSession(sessionId: number, data: Partial<InterviewSession>) {
  return request({ url: `/api/interview/admin/sessions/${sessionId}`, method: 'put', data });
}
export function deleteSession(sessionId: number) {
  return request({ url: `/api/interview/admin/sessions/${sessionId}`, method: 'delete' });
}

// ---- 分配 ----
/** 一键分配（幂等，只处理未分配的候选人） */
export function assignSessions(cycleId: number) {
  return request({ url: `/api/interview/admin/cycles/${cycleId}/assign`, method: 'post' });
}
/** 待人工调剂名单 */
export function listUnassigned(cycleId: number) {
  return request({ url: `/api/interview/admin/cycles/${cycleId}/unassigned`, method: 'get' });
}
/** 有余量的场次（人工调剂的目标，可按部门过滤） */
export function listAvailableSessions(cycleId: number, deptId?: number) {
  return request({
    url: `/api/interview/admin/cycles/${cycleId}/available-sessions`,
    method: 'get',
    params: deptId ? { deptId } : undefined,
  });
}
/** 人工调剂：把候选人（按简历ID）分配/重分配到目标场次 */
/**
 * 安排线上面试 / 把已排好的人转成线上。
 * interviewTime 不传时沿用这条安排上已有的时间（「原地转线上」最常见，时间不用动）。
 */
export function assignOnline(resumeId: number, interviewTime?: string) {
  return request({
    url: `/api/interview/admin/resumes/${resumeId}/online`,
    method: 'post',
    data: interviewTime ? { interviewTime } : {},
  });
}

export function manualAssign(resumeId: number, targetSessionId: number) {
  return request({
    url: `/api/interview/admin/preferences/${resumeId}/assign`,
    method: 'post',
    data: { targetSessionId },
  });
}

// ---- 改期申请（管理员） ----
/** 期望时间窗，后端已解析成人话（如「10-11 周六上午 09:00-11:00」） */
export interface PreferredSlot {
  timeSlotId: number;
  label: string;
}

export interface AdminRescheduleRequest {
  requestId: number;
  /** 0=改时间 1=改为线上 */
  requestType?: number;
  /** 学生姓名 */
  name?: string;
  /** 学号 */
  studentId?: string;
  reason: string;
  /** 当前被排在什么时候；还没排或已取消时为空 */
  currentInterviewTime?: string;
  /** 当前面试教室 */
  currentLocation?: string;
  preferredSlots?: PreferredSlot[];
  submittedAt?: string;
  status: number; // 0待处理 1已同意 2已拒绝
  adminNote?: string;
  handledAt?: string;
  /** 已同意但原安排还停在「已取消」——还等着去「分配与调剂」重排 */
  awaitingReassign?: boolean;
}

export function listReschedules(cycleId: number, status?: number) {
  return request({
    url: '/api/interview/reschedule/admin/list',
    method: 'get',
    params: status != null ? { cycleId, status } : { cycleId },
  });
}

/** status: 1同意（随后在「分配与调剂」人工重排）/ 2拒绝 */
export function handleReschedule(requestId: number, status: 1 | 2, adminNote?: string) {
  return request({
    url: `/api/interview/reschedule/admin/${requestId}/handle`,
    method: 'put',
    data: { status, adminNote },
  });
}

// ---- 分配名单 ----
export interface ScheduleRosterItem {
  scheduleId: number;
  resumeId: number;
  userId?: number;
  sessionId?: number;
  interviewTime?: string;
  status?: number;
  notes?: string;
  name?: string;
  username?: string;
  deptName?: string;
  /** 简历里填的学号；本届没有学号字段时为空。别拿 username 顶替 */
  studentId?: string | null;
  /** 场次地点 */
  location?: string | null;
  firstDeptName?: string | null;
  secondDeptName?: string | null;
  /**
   * 三类面试通知各自发到没发到（后端查通知日志得出）。
   *
   * 别再用 notifStatus 判断：那个字段只在发「面试安排通知」时置 1，
   * 别的通知发出去它一动不动，列名叫「通知」却只代表一类。
   */
  notifiedArranged?: boolean;
  notifiedEve?: boolean;
  notifiedDay?: boolean;
  /** 简历状态；5 = 未通过初筛，这类人不该还占着场次 */
  resumeStatus?: number | null;
  /** @deprecated 只反映「面试安排通知」，展示一律用 notifiedArranged */
  notifStatus?: number | null;
  syncStatus?: number | null;
  /** 1 = 时间被管理员手动调整过，自动分配/换场不会再覆盖 */
  timeOverridden?: number;
}

export interface OfflineUnavailableItem {
  userId: number;
  resumeId: number;
  name?: string | null;
  /** 登录用户名。多数同学等于学号，但早期账号是名字拼音，别拿它当学号显示 */
  username?: string | null;
  /** 简历里填的学号。这才是「学号」该显示的值 */
  studentId?: string | null;
  email?: string | null;
  phone?: string | null;
  /** 学生自己填的说明，可能为空 */
  note?: string | null;
  resumeStatus?: number | null;
  /** declared=学生简历里声明不能线下；assigned=管理员标为线上；both=两者都有 */
  source?: 'declared' | 'assigned' | 'both';
  /** 已标为线上的那条安排；declared 且未标记时没有 */
  scheduleId?: number;
  /** 约好的线上面试时间；为空表示还没约 */
  interviewTime?: string;
}

/**
 * 无法参加线下面试的同学名单。
 *
 * 这批人不会被自动排进场次，管理员得单独约线上面试——在此之前他们在
 * 管理端是「看不见」的：既不在已分配名单里，也不在任何场次下。
 */
export function listOfflineUnavailable(cycleId: number) {
  return request({ url: `/api/interview/admin/cycles/${cycleId}/offline-unavailable`, method: 'get' });
}

/** 查询某周期已分配名单（可按场次过滤），按面试时间排序 */
export function listSchedulesRoster(cycleId: number, sessionId?: number) {
  return request({
    url: `/api/interview/admin/cycles/${cycleId}/schedules`,
    method: 'get',
    params: sessionId != null ? { sessionId } : undefined,
  });
}

// ---- 飞书同步 ----
export interface FeishuTaskStatus {
  taskId: number;
  taskType?: string;
  status: string; // PENDING/RUNNING/SUCCESS/PARTIAL_SUCCESS/FAILED
  importedCount?: number;
  failedCount?: number;
  skippedCount?: number;
  progressPercent?: number;
  errorMessage?: string;
  finishedAt?: string;
}

/** 平台 → 飞书：把面试安排推送到多维表格（异步，返回 taskId） */
export function pushToFeishu(data: { cycleId: number; slotId?: number; feishuTableUrl?: string; forceUpdate?: boolean }) {
  return request({ url: '/api/interview/feishu/import', method: 'post', data });
}

/** 飞书 → 平台：从多维表格拉回录取结果（异步，返回 taskId） */
export function pullFromFeishu(data: { cycleId: number; feishuTableUrl: string; updateUserDept?: boolean }) {
  return request({ url: '/api/interview/feishu/import-from-table', method: 'post', data });
}

export interface LocationTableConfig {
  location: string;
  /** null 表示该地点尚未配置链接，推送时会被跳过 */
  feishuTableUrl?: string | null;
  remark?: string | null;
  sessionCount: number;
  scheduleCount: number;
  /** 尚未同步到飞书的人数 */
  pendingCount: number;
}

/** 该周期的面试地点及各自的飞书表格链接配置（推送按地点分桶） */
export function listFeishuLocations(cycleId: number) {
  return request({ url: `/api/interview/feishu/cycles/${cycleId}/locations`, method: 'get' });
}

/** 保存某地点的表格链接；feishuTableUrl 留空表示清除该地点的配置 */
export function saveFeishuLocation(cycleId: number, data: { location: string; feishuTableUrl?: string; remark?: string }) {
  return request({ url: `/api/interview/feishu/cycles/${cycleId}/locations`, method: 'put', data });
}

export interface PullAllResult {
  tasks: { location: string; taskId: number }[];
  skippedLocations: string[];
}

/** 一键从所有已配链接的地点拉回：每个地点一个独立任务 */
export function pullAllLocations(cycleId: number, updateUserDept = true) {
  return request({
    url: `/api/interview/feishu/cycles/${cycleId}/pull-all`,
    method: 'post',
    params: { updateUserDept },
  });
}

/** 查询飞书任务进度 */
export function getFeishuTask(taskId: number) {
  return request({ url: `/api/interview/feishu/import/tasks/${taskId}`, method: 'get' });
}

/** 手动把某条面试安排的时间调到精确钟点；会触发飞书重同步与重新通知标记 */
/**
 * 调整某条安排的面试时间，并可一并换场次。
 *
 * 面试地点属于场次（安排本身不存地点），所以「改地点」= 传 sessionId 换场；
 * 不传则只改时间。目标场次已满或跨周期后端会拒绝。
 */
export const updateScheduleInterviewTime = (
  scheduleId: number, interviewTime: string, sessionId?: number,
) =>
  request({
    url: `/api/interview/admin/schedules/${scheduleId}/interview-time`,
    method: 'put',
    data: sessionId == null ? { interviewTime } : { interviewTime, sessionId },
  });

// ---- 预录取名单（录取决策草稿，学生端不可见） ----

export interface PreAdmissionDraftItem {
  draftId: number;
  cycleId: number;
  resultId: number;
  assignedDeptId: number;
  userId?: number;
  userName?: string;
  departmentName?: string;
  /**
   * 这个人当前的正式结果（0 待定 1 通过 2 未通过 3 待调剂）。
   * 不是待定的草稿是冲突：人已经有结果了，转正不了，要先移出名单。
   */
  decision?: number;
  updatedAt?: string;
}

export interface PreAdmissionDeptStat {
  deptId: number;
  departmentName: string;
  candidateCount: number;
}

export interface PreAdmissionList {
  total: number;
  candidates: PreAdmissionDraftItem[];
  departmentStats: PreAdmissionDeptStat[];
}

export const listPreAdmission = (params: { cycleId: number; name?: string; department?: string; page?: number; size?: number }) =>
  request({ url: '/api/interview/result/pre-admission', method: 'get', params });

/** 把选中的结果行加入/改到某部门的预录取名单；已定稿的行会被跳过并返回在 skipped 里 */
export const savePreAdmission = (data: { cycleId: number; resultIds: number[]; assignedDeptId: number }) =>
  request({ url: '/api/interview/result/pre-admission/batch', method: 'post', data });

export const removePreAdmission = (data: { cycleId: number; resultIds: number[] }) =>
  request({ url: '/api/interview/result/pre-admission/remove', method: 'post', data });

/** 整份名单原子转正（写 decision=通过，不发邮件）；有人被别处抢先定稿则整批失败 */
export const finalizePreAdmission = (data: { cycleId: number }) =>
  request({ url: '/api/interview/result/pre-admission/finalize', method: 'post', data });

// ---- 面试结果与通知 ----
export interface InterviewResultItem {
  resultId: number;
  scheduleId: number;
  userId: number;
  decision?: number; // 1通过 2未通过
  assignedDeptId?: number;
  decisionAt?: string;
  resumeId?: number | null;
  /** 最近一次结果通知的发送时间；空 = 从未通知（V27 起后端返回） */
  notifiedAt?: string;
  mailState?: string;
  /**
   * 联表查出来的展示字段。优先用它，别再去「面试安排名册」里凑名字——
   * 没有面试安排的同学不在那份名册里，姓名会退化成「未填姓名(#14)」。
   */
  userName?: string;
  departmentName?: string;
  /** 生效面试安排的时间；后端按简历+周期实时回退取得，先生成名单后排面试也有值 */
  interviewTime?: string | null;
  /** 简历平均分；null = 没打过分（列默认 0 不代表打过 0 分） */
  resumeScore?: number | null;
  /** 面试评价加权总分；null = 无评价（如未面试/未定稿） */
  evalTotalScore?: number | null;
  /** 面试官共同结论：1 倾向通过 2 待定 3 不倾向 */
  evalRecommendation?: number | null;
  firstDeptName?: string | null;
  secondDeptName?: string | null;
  /**
   * 是否线上面试（后端派生）：有生效安排看安排的线上/线下，没有安排看简历里
   * 是否选了「不能参加线下面试」。结果列表把线上排在最后。
   */
  onlineInterview?: boolean | null;
}

export function listResults(params: { cycleId: number; name?: string; decision?: string; department?: string; page?: number; size?: number }) {
  return request({ url: '/api/interview/result/list', method: 'get', params });
}

/**
 * 本周期全部结果行（自动翻页取齐）。返回体形状与 listResults 相同，调用方无需改解析。
 * 不要再写 listResults({ page: 1, size: N }) 去「拉全」——超过 N 的人会静默消失。
 */
export async function listAllResults(cycleId: number) {
  const { rows, total } = await fetchAllPages<InterviewResultItem>(async (page, size) => {
    const res: any = await listResults({ cycleId, page, size });
    return { rows: res?.data?.interviewResults ?? [], total: Number(res?.data?.total ?? 0) };
  }, (r) => r.resultId);
  return { data: { interviewResults: rows, total } };
}

/** 结果写入相关的业务码（后端 BusinessExceptionEnum） */
export const RESULT_ERROR = {
  /** 已有正式结果：更正必须填原因 */
  DECIDED: 3615,
  /** 在预录取名单里：要到预录取页处理 */
  IN_PRE_ADMISSION: 3616,
  /** 数据刚被别人改过 */
  CONFLICT: 5006,
} as const;

/**
 * 录入 / 更正一个人的结果。名单由后端自动补齐，不再需要「从面试安排生成名单」。
 * 已有正式结果（通过/未通过）的人再改就是「更正」：reason 必填，学生刷新即见，改动留痕。
 * decision=2 时服务端清空录取部门。
 */
export function updateResult(resultId: number, data: { decision: 1 | 2; assignedDeptId?: number; reason?: string }) {
  return request({ url: `/api/interview/result/update/${resultId}`, method: 'put', data });
}

export interface BatchDecisionResult {
  updated: number;
  /** 没改的 resultId：不属于该周期、已有正式结果、或在预录取名单里 */
  skipped: number[];
  /** 其中因已有正式结果而跳过的人数（已定的结果只能逐个更正） */
  skippedDecided?: number;
  /** 其中因在预录取名单里而跳过的人数 */
  skippedInPreAdmission?: number;
}

/**
 * 批量标记未通过（也可批量通过，但页面上已不提供：录取统一走预录取转正）。
 * 服务端只改执行这一刻仍未决定、且不在预录取名单里的人，其余计入 skipped。
 * decision=2 时服务端会清空录取部门。
 */
export function batchDecision(data: {
  cycleId: number;
  resultIds: number[];
  decision: 1 | 2;
  assignedDeptId?: number;
}) {
  return request({ url: '/api/interview/result/batch-decision', method: 'post', data });
}

/** 录取统计（服务端算，口径与结果列表一致） */
export interface ResultSummary {
  totals: {
    candidates: number;
    pending: number;
    /** 待调剂：历史取值，按未决定处理 */
    adjusting: number;
    admitted: number;
    rejected: number;
    /** 在预录取名单里、尚未转正 */
    inPreAdmission: number;
    notified: number;
  };
  departments: Array<{
    deptId: number;
    deptName: string;
    firstChoice: number;
    secondChoice: number;
    /** 预录取到本部门、尚未转正 */
    preAdmitted: number;
    admitted: number;
    admittedFirstChoice: number;
    admittedSecondChoice: number;
    /** 调剂：两个志愿都不是本部门 */
    admittedOther: number;
    admittedNotified: number;
  }>;
}

export function getResultSummary(cycleId: number) {
  return request({ url: '/api/interview/result/summary', method: 'get', params: { cycleId } });
}

/** 批量发送结果通知邮件 */
export function sendResultNotifications(data: { resultIds: number[]; notificationType: string; customMessage?: string; actionId?: string }) {
  return request({ url: '/api/interview/result/send-notifications', method: 'post', data });
}

/** 招新流程各环节的产出量，管理端「流程指引」据此判断当前该做哪一步 */
export interface RecruitFlowProgress {
  fieldCount: number;
  submittedResumes: number;
  screenedResumes: number;
  schedules: number;
  finalizedEvaluations: number;
  preAdmitted: number;
  decided: number;
  notified: number;
}

export function getFlowProgress(cycleId: number) {
  return request({ url: '/api/interview/flow/progress', method: 'get', params: { cycleId } });
}

/** 通知中心：某类通知的进度 */
export interface NotificationBucket {
  total: number;
  sent: number;
  pending: number;
}

export interface ScreenedOutItem {
  resumeId: number;
  userId?: number | null;
  name?: string | null;
  studentId?: string | null;
  email?: string | null;
  /** 简历平均分；null = 没打过分（与打 0 分区分） */
  resumeScore?: number | null;
  /** 最近一次初筛未通过通知的发送时间；null = 还没通知 */
  notifiedAt?: string | null;
  mailState?: string;
}

/** 面试安排名单里的一行，附三类通知各自发没发 */
export interface ScheduleNoticeItem {
  scheduleId: number;
  userId?: number | null;
  name?: string | null;
  studentId?: string | null;
  interviewTime?: string | null;
  deptName?: string | null;
  location?: string | null;
  /** 面试安排通知已发 */
  arranged: boolean;
  arrangedState?: string;
  eveState?: string;
  dayState?: string;
  /** 收到过安排通知，但那封发出去之后安排又被改过——他手上拿的是旧时间 */
  noticeStale?: boolean;
  /** 最后一封安排通知的发送时间 */
  noticeSentAt?: string;
  /** 那封通知里写的面试时间；和当前 interviewTime 不同即为过期 */
  notifiedInterviewTime?: string;
  /** 前一天提醒已发 */
  eve: boolean;
  /** 当天提醒已发 */
  day: boolean;
}

export interface NotificationOverview {
  resumeRejected: NotificationBucket;
  interviewArranged: NotificationBucket;
  eveReminder: NotificationBucket;
  dayReminder: NotificationBucket;
  result: NotificationBucket;
  screenedOut: ScreenedOutItem[];
  schedules: ScheduleNoticeItem[];
}

/** 通知中心总览：四类对外邮件各发了多少、还差谁 */
export function getNotificationOverview(cycleId: number) {
  return request({ url: '/api/interview/notifications/overview', method: 'get', params: { cycleId } });
}

/** 手动补发挂在面试安排上的通知；只发没发过的，返回入队数与跳过的 id */
export function sendScheduleNotices(
  cycleId: number,
  type: 'BOOKING_SUCCESS' | 'EVE_REMINDER' | 'DAY_REMINDER',
  scheduleIds: number[],
) {
  return request({
    url: '/api/interview/notifications/send',
    method: 'post',
    data: { cycleId, type, scheduleIds },
  });
}

/** 取消若干条面试安排：置为已取消、清空时间、归还场次名额 */
export function cancelSchedules(cycleId: number, scheduleIds: number[]) {
  return request({
    url: `/api/interview/admin/cycles/${cycleId}/schedules/cancel`,
    method: 'post',
    data: { scheduleIds },
  });
}
