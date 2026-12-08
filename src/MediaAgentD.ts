/** D 模块纯业务逻辑；不依赖 ArkUI 或 B 模块实现。 */
export class ProcessingMode {
  static readonly QUICK_PREVIEW: string = 'quick_preview';
  static readonly VIDEO_PROCESSING: string = 'video_processing';
  static readonly AUDIO_PROCESSING: string = 'audio_processing';
  static readonly FULL_MEDIA_PROCESSING: string = 'full_media_processing';
}

export interface MediaInput {
  uri: string;
  hasVideo: boolean;
  hasAudio: boolean;
}

export interface Task {
  id: string;
  type: string;
  title: string;
  mediaUri: string;
  dependsOn: string[];
}

export interface TaskPlan {
  id: string;
  mode: string;
  media: MediaInput;
  status: string;
  tasks: Task[];
}

export interface PlanDisplayItem {
  id: string;
  title: string;
  type: string;
  dependsOn: string[];
}

/** 暂定 B 接口。B 负责 DAG 构建、排序和执行状态。 */
export interface DagSubmitter {
  submit(planId: string, tasks: Task[]): Promise<void>;
}

interface TaskSpec {
  key: string;
  type: string;
  title: string;
  dependencies: string[];
}

const QUICK: TaskSpec[] = [
  { key: 'read_media', type: 'read_media', title: '读取媒体信息', dependencies: [] },
  { key: 'preview', type: 'generate_preview', title: '生成预览', dependencies: ['read_media'] },
  { key: 'report', type: 'report', title: '输出报告', dependencies: ['preview'] }
];
const VIDEO: TaskSpec[] = [
  { key: 'read_media', type: 'read_media', title: '读取媒体信息', dependencies: [] },
  { key: 'video_track', type: 'parse_video_track', title: '解析视频轨道', dependencies: ['read_media'] },
  { key: 'video', type: 'process_video', title: '视频处理', dependencies: ['video_track'] },
  { key: 'report', type: 'report', title: '输出报告', dependencies: ['video'] }
];
const AUDIO: TaskSpec[] = [
  { key: 'read_media', type: 'read_media', title: '读取媒体信息', dependencies: [] },
  { key: 'audio_track', type: 'parse_audio_track', title: '解析音频轨道', dependencies: ['read_media'] },
  { key: 'audio', type: 'process_audio', title: '音频处理', dependencies: ['audio_track'] },
  { key: 'report', type: 'report', title: '输出报告', dependencies: ['audio'] }
];
const FULL: TaskSpec[] = [
  { key: 'read_media', type: 'read_media', title: '读取媒体信息', dependencies: [] },
  { key: 'tracks', type: 'parse_tracks', title: '解析媒体轨道', dependencies: ['read_media'] },
  { key: 'video', type: 'process_video', title: '视频处理', dependencies: ['tracks'] },
  { key: 'audio', type: 'process_audio', title: '音频处理', dependencies: ['tracks'] },
  { key: 'report', type: 'report', title: '综合处理报告', dependencies: ['video', 'audio'] }
];

function isMode(value: string): boolean {
  return value === ProcessingMode.QUICK_PREVIEW ||
    value === ProcessingMode.VIDEO_PROCESSING ||
    value === ProcessingMode.AUDIO_PROCESSING ||
    value === ProcessingMode.FULL_MEDIA_PROCESSING;
}

/** 规则式解析；多个模式同时命中时要求用户明确选择。 */
export function parseIntent(input: string): string {
  const value: string = input.trim().toLowerCase();
  if (isMode(value)) {
    return value;
  }
  const quick: boolean = value.includes('预览') || value.includes('preview');
  const video: boolean = value.includes('视频') || value.includes('video');
  const audio: boolean = value.includes('音频') || value.includes('audio');
  const full: boolean = value.includes('完整') || value.includes('全部') || value.includes('full');
  let count: number = 0;
  if (quick) count++;
  if (video) count++;
  if (audio) count++;
  if (full) count++;
  if (count !== 1) {
    throw new Error(count === 0 ? '无法识别处理模式' : '处理模式不明确，请明确选择一种模式');
  }
  if (quick) return ProcessingMode.QUICK_PREVIEW;
  if (video) return ProcessingMode.VIDEO_PROCESSING;
  if (audio) return ProcessingMode.AUDIO_PROCESSING;
  return ProcessingMode.FULL_MEDIA_PROCESSING;
}

function templateFor(mode: string): TaskSpec[] {
  if (mode === ProcessingMode.QUICK_PREVIEW) return QUICK;
  if (mode === ProcessingMode.VIDEO_PROCESSING) return VIDEO;
  if (mode === ProcessingMode.AUDIO_PROCESSING) return AUDIO;
  return FULL;
}

function copyMedia(media: MediaInput): MediaInput {
  return { uri: media.uri, hasVideo: media.hasVideo, hasAudio: media.hasAudio };
}

function copyTasks(tasks: Task[]): Task[] {
  const result: Task[] = [];
  for (const task of tasks) {
    result.push({ id: task.id, type: task.type, title: task.title,
      mediaUri: task.mediaUri, dependsOn: task.dependsOn.slice() });
  }
  return result;
}

export function createPlan(id: string, intent: string, media: MediaInput): TaskPlan {
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('计划 ID 只能包含英文字母、数字、_ 或 -');
  if (media === undefined || media === null || typeof media.uri !== 'string' ||
    media.uri.trim().length === 0 || typeof media.hasVideo !== 'boolean' ||
    typeof media.hasAudio !== 'boolean') throw new Error('媒体信息不完整');
  if (!media.hasVideo && !media.hasAudio) throw new Error('媒体至少需要一个音频或视频轨道');
  const mode: string = parseIntent(intent);
  if (mode === ProcessingMode.VIDEO_PROCESSING && !media.hasVideo) throw new Error('媒体没有视频轨道');
  if (mode === ProcessingMode.AUDIO_PROCESSING && !media.hasAudio) throw new Error('媒体没有音频轨道');
  if (mode === ProcessingMode.FULL_MEDIA_PROCESSING && (!media.hasVideo || !media.hasAudio)) {
    throw new Error('完整媒体处理需要音频和视频轨道');
  }
  const specs: TaskSpec[] = templateFor(mode);
  const tasks: Task[] = [];
  for (const spec of specs) {
    const dependencies: string[] = [];
    for (const key of spec.dependencies) dependencies.push(id + ':' + key);
    tasks.push({ id: id + ':' + spec.key, type: spec.type, title: spec.title,
      mediaUri: media.uri.trim(), dependsOn: dependencies });
  }
  return { id: id, mode: mode, media: { uri: media.uri.trim(),
    hasVideo: media.hasVideo, hasAudio: media.hasAudio }, status: 'draft', tasks: tasks };
}

// Shared by all callers in this module instance. Plan IDs must be unique per run.
// Keep successful IDs so stale draft copies cannot be submitted again.
const submissionStates: Map<string, string> = new Map<string, string>();

function requireUnsubmitted(id: string): void {
  const state: string | undefined = submissionStates.get(id);
  if (state === 'submitting') throw new Error('计划正在提交，不能重复提交、修改或取消');
  if (state === 'submitted') throw new Error('计划已提交，不能重复提交、修改或取消');
}

export function changeMode(plan: TaskPlan, intent: string): TaskPlan {
  if (plan.status !== 'draft') throw new Error('只能修改未提交的计划');
  requireUnsubmitted(plan.id);
  return createPlan(plan.id, intent, copyMedia(plan.media));
}

export function cancelPlan(plan: TaskPlan): TaskPlan {
  if (plan.status !== 'draft') throw new Error('只能取消未提交的计划');
  requireUnsubmitted(plan.id);
  return { id: plan.id, mode: plan.mode, media: copyMedia(plan.media), status: 'cancelled',
    tasks: copyTasks(plan.tasks) };
}

export async function submitPlan(plan: TaskPlan, submitter: DagSubmitter): Promise<TaskPlan> {
  if (plan.status !== 'draft') throw new Error('只能提交草稿计划');
  requireUnsubmitted(plan.id);
  // Capture everything before awaiting B; callers and B each retain their own copy.
  const snapshot: TaskPlan = { id: plan.id, mode: plan.mode, media: copyMedia(plan.media),
    status: 'submitted', tasks: copyTasks(plan.tasks) };
  submissionStates.set(snapshot.id, 'submitting');
  try {
    await submitter.submit(snapshot.id, copyTasks(snapshot.tasks));
  } catch (error) {
    submissionStates.delete(snapshot.id);
    throw error;
  }
  submissionStates.set(snapshot.id, 'submitted');
  return snapshot;
}

/** 供 A 的 ArkUI 列表直接使用，不包含执行状态。 */
export function toDisplayItems(plan: TaskPlan): PlanDisplayItem[] {
  const items: PlanDisplayItem[] = [];
  for (const task of plan.tasks) {
    items.push({ id: task.id, title: task.title, type: task.type,
      dependsOn: task.dependsOn.slice() });
  }
  return items;
}
