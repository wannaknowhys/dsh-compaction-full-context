# dsh-compaction-full-context

[English](README.md) | [简体中文](README.zh-CN.md)

一个 DeepSeek Harness 压缩引擎：让摘要器读到**当前全部上下文**，包含检查点原样
保留的最后一条助手回复。

## 为什么

官方引擎（`@deepseek-ai/dsh-compaction-basic`）只用「即将被替换的那一段」构造摘要
输入，保留尾部——由 `retainTokens` 决定，手动 `/compact` 时就是最后一条助手回复
——**从不进入摘要器**。后果有两个：

- 检查点里的 `Current Work` / `Next Step` 描述的是「进行中」，而模型在保留尾部里
  已经能看到那件事做完了；
- 最新一条用户请求只剩下转述，而它的回答是原文。

用户读到的就是「刚压缩完，模型在说上一轮」。

## 改了什么

只改一件事：**摘要器读什么**。选段、替换事务、检查点消息、保留尾部、append-only
日志，全部保持官方行为。

「当前全部上下文」= 即将被替换的那一段 **加上保留尾部**：摘要器现在能看到检查点之后
仍原样保留的消息，包括最后一条助手回复。尾部并不会被移走、也不会被当作新历史再发一遍
——它仍然留在 surface 上，只是摘要终于覆盖到它了。

引擎用会话自己的 `deriveEventMessage` 重放当前整个 surface，所以摘要调用仍然复用上
一次请求的同一前缀：多出来的上下文是 provider 缓存命中的，新增输入只有末尾那条指令。

## 作用范围与 `widenAuto` 开关

| 路径 | 触发 | 默认是否扩上下文 |
| --- | --- | --- |
| 手动 `/compact` | 空闲、无未结束轮 | 总是扩 |
| 自动压力 | `agent/pre-step`，轮内 | 扩（`widenAuto: true`） |
| 溢出恢复 | provider 报上下文超限 | **从不扩** |

`widenAuto`（默认 `true`）控制自动压力那条路径。如果活跃上下文经常贴着窗口，把整段
再发给摘要器可能白费一次辅助调用，可以关掉：

```
presets = all; entry = id: compaction-basic; action = set(config.widenAuto, false)
```

溢出恢复永远不扩：那次上下文刚刚超窗，把整段再发一遍会让「原本要救场的那次调用」自己
失败。

读不出会话结构时也退回官方输入，不会把压缩弄坏。

## 怎么挂上

这个包是「换引擎」，不是新增一行。装了
[`dsh-preset-rules`](https://github.com/wannaknowhys/dsh-preset-rules) 后，一行规则
即可在所有预设里换掉它：

```
presets = all; entry = id: compaction-basic; action = set(name, "dsh-compaction-full-context")
```

然后 `node bin/preset-rules.js --apply`（或重启），并**开新会话**——预设对已有会话
不生效。

没装 `dsh-preset-rules` 的话，手写覆盖预设声明：把预设 `config` 里
`compaction-basic` 那一行的 `name` 改成 `dsh-compaction-full-context`。

## 要求

- dsh 0.2.2 或更新
- 无运行时依赖；引擎类直接从安装里 import

## 验证

```powershell
node --test test/                       # 扩上下文规则、轮次守卫、失败回退
node bin/preset-rules.js --check        # 写盘前先看改名后的行
```

运行时确认：新会话里跑一次 `/compact`，再用
[`tools/extract-compactions.mjs`](https://github.com/wannaknowhys/dsh-preset-rules)
生成的审阅档看摘要——它应该开始描述最后一条回复的结论，而不是把它留成「进行中」。

## 许可

MIT
