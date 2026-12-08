# OH-MediaAgent-D

OpenHarmony 端侧智能媒体任务编排系统的 D 模块：Agent 意图解析与任务编排。

## 目标与边界

计划使用 ArkTS 实现规则式意图解析、四种处理模式的任务模板、任务计划生成、计划修改与取消，以及面向 A 模块的展示数据和面向 B 模块的 DAG 输入。D 模块不负责媒体解码、DAG 拓扑排序、资源监测或调度，也不单独交付完整 HAP。

支持的处理模式：快速预览、视频处理、音频处理、完整媒体处理。

## 当前状态

本仓库为 GitHub Private Repository。D 模块纯业务逻辑已实现于 `src/MediaAgentD.ts`，可独立测试；尚未与 A/B 模块集成，也未在 OpenHarmony/QEMU 上编译运行。

## 快速使用

```ts
import { createPlan, changeMode, cancelPlan, submitPlan, toDisplayItems } from './src/MediaAgentD';

const media = { uri: 'file://example.mp4', hasVideo: true, hasAudio: true };
const plan = createPlan('plan_1', 'full_media_processing', media);
const items = toDisplayItems(plan); // A 模块用于 ArkUI 展示
const revised = changeMode(plan, 'quick_preview');
const cancelled = cancelPlan(revised); // 仅未提交计划可取消

// B 模块接口目前为暂定方案，提交成功后返回 status 为 submitted 的新计划。
// const submitted = await submitPlan(plan, dagSubmitter);
```

`createPlan`、`changeMode` 和 `cancelPlan` 返回新计划，不修改传入对象。`submitPlan` 按计划 ID 阻止正在提交及已提交计划的重复请求，等待 B 成功后返回 `submitted` 快照；失败时释放提交锁，原草稿仍可修改或重试。原对象不被修改，但旧草稿的同 ID 提交、修改和取消操作会被提交记录拦截。完整接口及协商事项见 `docs/architecture.md`。

## 本地验证

使用 Node.js 24：

```sh
node --experimental-strip-types --test tests/*.test.mjs
```

该命令仅验证纯逻辑，不代替 DevEco Studio 的 ArkTS 编译和 OpenHarmony/QEMU 集成测试。

## 开发与集成约定

- 默认分支：`main`。独立功能完成后提交有意义的 Commit，并在重要节点推送。
- A 模块将提供用户处理模式及媒体文件信息；D 模块返回结构化计划、展示数据，并支持修改和取消未提交的计划。
- 与 B 模块的任务结构、ID、类型、依赖格式及传递接口需要协商确认。确认前的设计均为暂定方案。
- 不提交密钥、令牌、IDE 缓存或构建产物。

下一步：与 A/B 确认接口契约，并在可用的 OpenHarmony 工具链上做编译及集成验证。

## 待核对事项

远端仓库初始 README 备注为 "harmony 5"；项目任务书指定 OpenHarmony 7.0.0.39 ARM64。后续设计阶段确认实际集成环境。
