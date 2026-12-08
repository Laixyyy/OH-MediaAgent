import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlan, submitPlan, changeMode, cancelPlan } from '../src/MediaAgentD.ts';
const media = { uri: 'file://sample.mp4', hasVideo: true, hasAudio: true };

test('同 ID 草稿及其副本并发提交只调用 B 一次', async () => {
  const plan = createPlan('pending', '预览', media);
  const copy = structuredClone(plan);
  let release;
  let calls = 0;
  const pending = submitPlan(plan, { submit() {
    calls++;
    return new Promise(resolve => { release = resolve; });
  } });
  try {
    const other = { async submit() { calls++; } };
    await assert.rejects(submitPlan(plan, other), /正在提交/);
    await assert.rejects(submitPlan(copy, other), /正在提交/);
    assert.throws(() => changeMode(copy, '视频'), /正在提交/);
    assert.throws(() => cancelPlan(plan), /正在提交/);
    assert.equal(calls, 1);
  } finally { release(); await pending; }
});

test('提交成功后旧草稿和同 ID 新计划均不能再次提交', async () => {
  const plan = createPlan('success', '预览', media);
  let calls = 0;
  const submitter = { async submit() { calls++; } };
  await submitPlan(plan, submitter);
  await assert.rejects(submitPlan(plan, submitter), /已提交/);
  await assert.rejects(submitPlan(createPlan(plan.id, '视频', media), submitter), /已提交/);
  assert.throws(() => changeMode(plan, '视频'), /已提交/);
  assert.throws(() => cancelPlan(plan), /已提交/);
  assert.equal(calls, 1);
});

test('异步失败释放锁，允许修改、取消及重试', async () => {
  const plan = createPlan('retry_async', '预览', media);
  let fail;
  let calls = 0;
  const pending = submitPlan(plan, { submit() {
    calls++;
    return new Promise((resolve, reject) => { fail = reject; });
  } });
  const rejected = assert.rejects(pending, /B unavailable/);
  fail(new Error('B unavailable'));
  await rejected;
  const revised = changeMode(plan, '视频');
  assert.equal(cancelPlan(revised).status, 'cancelled');
  assert.equal(plan.status, 'draft');
  const result = await submitPlan(revised, { async submit() { calls++; } });
  assert.equal(result.status, 'submitted');
  assert.equal(calls, 2);
});

test('B 同步抛错后也可重试', async () => {
  const plan = createPlan('retry_sync', '预览', media);
  await assert.rejects(submitPlan(plan, { submit() { throw new Error('sync failure'); } }), /sync failure/);
  assert.equal((await submitPlan(plan, { async submit() {} })).status, 'submitted');
});

test('不同计划仍可并发提交', async () => {
  let release;
  const pending = submitPlan(createPlan('independent_a', '预览', media), {
    submit() { return new Promise(resolve => { release = resolve; }); }
  });
  try {
    const result = await submitPlan(createPlan('independent_b', '音频', media), { async submit() {} });
    assert.equal(result.status, 'submitted');
  } finally { release(); await pending; }
});

test('提交结果使用开始提交时的快照，不受等待期间外部修改影响', async () => {
  const plan = createPlan('snapshot', '预览', media);
  const expected = structuredClone(plan);
  let release;
  const pending = submitPlan(plan, { submit(id, tasks) {
    assert.equal(id, expected.id);
    assert.deepEqual(tasks, expected.tasks);
    tasks[0].title = 'B changed';
    return new Promise(resolve => { release = resolve; });
  } });
  plan.id = 'changed_id';
  plan.mode = 'changed_mode';
  plan.media.uri = 'changed_uri';
  plan.tasks[0].title = 'caller changed';
  release();
  assert.deepEqual(await pending, { ...expected, status: 'submitted' });
  await assert.rejects(submitPlan(expected, { async submit() {} }), /已提交/);
});
