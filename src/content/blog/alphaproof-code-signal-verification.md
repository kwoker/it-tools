---
title: 'AlphaProof Code 给 Signal 的加密代码证明了什么？'
description: '从 DeepMind 的研究拆解形式化验证的三个环节，理解人审规范、AI 写证明和 Lean 检查之间的分工。'
pubDate: 2026-11-30
tags: ['AI', '形式化验证', '软件工程']
---

Google DeepMind 在 2026 年 11 月 10 日公布了 AlphaProof Code。研究团队用多个 AI 代理生成形式化证明，证明由 Signal 协议参考实现 `libsignal` v0.105.4 构建的 AArch64 可执行文件，在给定假设下满足指定的加密安全属性。项目公开了 Lean 规范和证明，可以从技术报告里直接核对研究范围。[DeepMind 发布文章](https://deepmind.google/blog/introducing-alphaproof-code/) · [技术报告与证明](https://google-deepmind.github.io/code-verification/)

## 人写清目标，AI 找证明，Lean 复核

1. **确定规范。** 人类专家选定要证明的安全属性，指导 AI 把它写成 Lean 可以表达的规范，再审核规范和依赖的假设。[技术报告](https://google-deepmind.github.io/code-verification/)
2. **描述机器码怎么运行。** 团队用 Lean 建模 AArch64 指令及相关运行环境。这样，证明可以落到被选定的二进制及其行为上。[技术报告](https://google-deepmind.github.io/code-verification/)
3. **生成并检查证明。** 代理把大问题拆成一系列可证明的小结论。Lean 内核检查提交的证明，每一步都要符合它的数学规则。最终结论对应的是获批的规范和假设。[DeepMind 对验证流程的说明](https://deepmind.google/blog/introducing-alphaproof-code/)

## 读结论时先找范围

报告覆盖一对一会话的 PQXDH 握手和 Triple Ratchet，证明涉及前向保密、身份认证等属性。以消息密钥的前向保密为例，报告会界定哪些密钥泄露的情况下，旧消息仍然受到保护。团队把群聊和服务器端协议列在后续扩展范围里。读到「AI 验证了 Signal」时，可以查清验证的是哪个二进制、证明了哪些性质、结论依赖哪些假设。[技术报告的摘要与讨论](https://google-deepmind.github.io/code-verification/)

日常开发可以借鉴这种分工。比如给一个重试接口写验收条件时，先把「重复收到同一个业务请求，只产生一条记录」写清楚，再让 AI 补上并发到达、写入后超时、服务重启等测试。用测试覆盖能想到的情况，同时把并发范围和数据存储的假设留在需求里，下一位审查代码的人就有据可查。
