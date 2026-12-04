# D 模块架构与接口（暂定）

## 边界

单个纯 ArkTS 核心文件 `src/MediaAgentD.ts`，不依赖 ArkUI、媒体解码器或 B 模块实现。A 调用 `MediaAgentD`；D 生成计划和展示数据；B 通过 `DagSubmitter` 接收任务及依赖。B 负责 DAG 构建、排序、执行状态。

## 输入与模式

- `MediaInput`：媒体 URI、是否有视频/音频轨道。轨道信息由 A 或媒体信息模块提供，D 不读取文件。
- 模式：`quick_preview`、`video_processing`、`audio_processing`、`full_media_processing`。
- `parseIntent` 接受上述模式值，或中英文规则词。若无匹配或同时匹配多个模式则返回明确错误，避免猜测。

## 计划生命周期

`createPlan` 校验输入、匹配模板并生成任务；`changeMode` 只允许修改未提交的计划，生成新计划；`cancelPlan` 只允许取消未提交计划；`submitPlan` 向 B 的 `DagSubmitter.submit` 传递副本并标记为已提交。计划 ID 由调用方传入，便于 A/B 关联。任务 ID 为 `<planId>:<taskKey>`，模板内固定且唯一。依赖用任务 ID 数组表示。

## 暂定任务模板

| 模式 | 任务链 |
| --- | --- |
| 快速预览 | 读取媒体信息 → 生成预览 → 输出报告 |
| 视频处理 | 读取媒体信息 → 解析视频轨道 → 视频处理 → 输出报告 |
| 音频处理 | 读取媒体信息 → 解析音频轨道 → 音频处理 → 输出报告 |
| 完整媒体处理 | 读取媒体信息 → 解析轨道 → 视频处理、音频处理（并行依赖）→ 综合报告 |

## A/B 协商事项

以上 Task 类型、任务 ID、任务参数、错误处理和 `DagSubmitter` 签名均为 D 模块暂定契约。与 A 确认媒体 URI 与轨道元数据来源；与 B 确认 Task 数据结构、任务类型枚举、依赖表示及提交后失败反馈。若 B 的接口不同，仅调整提交适配层。

## 验证

使用 Node.js 的 TypeScript 类型剥离功能运行纯逻辑测试。它验证规则和计划行为，不等同于在 OpenHarmony 7/QEMU 上编译或运行。
