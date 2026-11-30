---
title: 'Rust 1.100 的依赖冷却期怎么用？让 Cargo 晚几天选中新版本'
description: 'Cargo 现在可以在解析依赖时跳过刚发布的版本。用一个配置示例讲清冷却期、Cargo.lock 和团队的依赖更新流程。'
pubDate: 2026-11-30
tags: ['Rust', 'Cargo', '开发工具']
---

Rust 团队在 2026 年 11 月 12 日发布的 1.100.0 中稳定了 Cargo 的依赖冷却期配置。11 月 27 日发布的 1.100.1 又修复了一处 `Iterator` 类型推断回归。从 1.100 起，团队可以规定注册表里的新版本发布多久之后才参与依赖解析。[Rust 1.100.0 发布公告](https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/) · [Rust 1.100.1 发布公告](https://blog.rust-lang.org/2026/11/27/Rust-1.100.1/)

## 给依赖更新留三天观察期

假设应用允许使用某个库的 `1.x` 版本，符合条件的版本里有上周发布的 `1.4.0` 和今天发布的 `1.4.1`。设了三天冷却期后，Cargo 在重新解析依赖时会跳过刚发布的 `1.4.1`，当前已有锁定版本时则按锁文件处理。项目根目录的 `.cargo/config.toml` 可以这样写。[Cargo 配置文档](https://doc.rust-lang.org/cargo/reference/config.html#registryglobal-min-publish-age)

```toml
[registry]
global-min-publish-age = "3 days"
```

三天可以作为团队讨论的起点。这个窗口给社区和维护者留出发现问题的时间，团队仍要看版本说明和锁文件差异。Cargo 根据注册表记录的发布时间执行规则，缺少发布时间的版本会照常参与解析。`cargo install` 会忽略冷却期，部署工具时可以用 `cargo install 工具名@版本号` 显式选择版本。[Rust 发布公告中的冷却期说明](https://blog.rust-lang.org/2026/11/12/Rust-1.100.0/#cargo-min-publish-age-a-k-a-dependency-cooldowns)

## 把冷却期放在更新依赖的那一步

1. 给应用提交 `Cargo.lock`，让 CI 用 `cargo check --locked` 检查构建。锁文件仍能使用时，同一份代码按锁定版本检查。[Cargo check 文档](https://doc.rust-lang.org/cargo/commands/cargo-check.html)
2. 把 `cargo update` 放在独立的更新分支或 PR 里。冷却期在 Cargo 选版本时发挥作用，评审时可以直接查看 `Cargo.lock` 的变更，连间接依赖也一起看。[Cargo update 文档](https://doc.rust-lang.org/cargo/commands/cargo-update.html)
3. 遇到必须尽快合入的修复，可以为这次命令设置 `CARGO_RESOLVER_INCOMPATIBLE_PUBLISH_AGE=allow`，再用 `cargo update -p <包名> --precise <版本>` 指定目标包和版本。检查锁文件中为满足新版要求而一同更新的间接依赖，合入前照常跑测试。[Cargo 解析配置](https://doc.rust-lang.org/cargo/reference/config.html#resolverincompatible-publish-age)

配置合入前，先让开发机和负责更新依赖的 CI 使用同一代 Cargo。最低发布时间从 1.100 起才生效，统一工具链后，团队成员看到的版本选择才有可比性。[Cargo 配置的版本要求](https://doc.rust-lang.org/cargo/reference/config.html#registryglobal-min-publish-age)
