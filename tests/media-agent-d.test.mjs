import test from 'node:test';
import assert from 'node:assert/strict';
import { ProcessingMode, parseIntent, createPlan, changeMode, cancelPlan, submitPlan,
  toDisplayItems } from '../src/MediaAgentD.ts';

const media = { uri: 'file://sample.mp4', hasVideo: true, hasAudio: true };

test('四种模式可生成结构化计划，依赖均指向已有任务', () => {
  const modes = [ProcessingMode.QUICK_PREVIEW, ProcessingMode.VIDEO_PROCESSING,
    ProcessingMode.AUDIO_PROCESSING, ProcessingMode.FULL_MEDIA_PROCESSING];
  for (const mode of modes) {
    const plan = createPlan('p1', mode, media);
    assert.equal(plan.mode, mode);
    assert.equal(plan.status, 'draft');
    const ids = new Set(plan.tasks.map(task => task.id));
    assert.equal(ids.size, plan.tasks.length);
    for (const task of plan.tasks) {
      for (const dependency of task.dependsOn) assert.ok(ids.has(dependency));
    }
    assert.equal(toDisplayItems(plan).length, plan.tasks.length);
  }
  const full = createPlan('p2', '完整', media);
  assert.deepEqual(full.tasks.at(-1).dependsOn, ['p2:video', 'p2:audio']);
});

test('规则解析拒绝歧义与未知模式', () => {
  assert.equal(parseIntent('快速预览'), ProcessingMode.QUICK_PREVIEW);
  assert.equal(parseIntent('video'), ProcessingMode.VIDEO_PROCESSING);
  assert.throws(() => parseIntent('视频和音频'), /不明确/);
  assert.throws(() => parseIntent('处理一下'), /无法识别/);
});

test('校验媒体轨道和 ID', () => {
  assert.throws(() => createPlan('bad:id', '预览', media), /ID/);
  assert.throws(() => createPlan('p', '视频', { uri: 'x', hasVideo: false, hasAudio: true }), /视频轨道/);
  assert.throws(() => createPlan('p', '完整', { uri: 'x', hasVideo: true, hasAudio: false }), /音频和视频/);
});

test('修改、取消和提交生命周期；B 收到独立副本', async () => {
  const original = createPlan('p3', '预览', media);
  const revised = changeMode(original, '视频');
  assert.equal(original.mode, ProcessingMode.QUICK_PREVIEW);
  assert.equal(revised.mode, ProcessingMode.VIDEO_PROCESSING);
  const cancelled = cancelPlan(revised);
  assert.equal(cancelled.status, 'cancelled');
  assert.throws(() => changeMode(cancelled, '音频'), /未提交/);
  let received;
  const submitted = await submitPlan(original, { async submit(id, tasks) {
    assert.equal(id, 'p3');
    received = tasks;
    tasks[0].dependsOn.push('external');
  } });
  assert.equal(submitted.status, 'submitted');
  assert.equal(original.tasks[0].dependsOn.length, 0);
  assert.equal(submitted.tasks[0].dependsOn.length, 0);
  assert.ok(received);
  await assert.rejects(() => submitPlan(submitted, { async submit() {} }), /草稿/);
  await assert.rejects(() => submitPlan(original, { async submit() {} }), /已提交/);
  const retryDraft = createPlan('p3_retry', '预览', media);
  await assert.rejects(() => submitPlan(retryDraft, { async submit() { throw new Error('B unavailable'); } }), /B unavailable/);
  assert.equal(retryDraft.status, 'draft');
  assert.equal(original.status, 'draft');
});
