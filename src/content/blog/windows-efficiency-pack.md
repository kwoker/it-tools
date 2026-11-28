---
title: 'Windows 效率外挂全攻略：装这 8 个，鼠标可以退休一半'
description: 'Everything、PowerToys、Flow Launcher、Ditto、ShareX……8 个免费 Windows 效率工具的深度玩法，附快捷键配置建议和「装了不用等于没装」的应对方法。'
pubDate: 2026-11-23
tags: ['Windows', '效率', '装机清单']
---

Windows 的问题从来不是「功能没有」，是「入口太深」。剪切板历史藏在 Win+V、批命名要靠命令行、长截图没有原生方案……这篇把 8 个免费工具按「解决的痛点」串起来，每个都给出「装完第一天就该改的设置」。

（如果只想要装机清单不想要讲解，直接看[换新电脑必装清单](/blog/new-pc-checklist/)；这篇是进阶玩法。）

## 找东西：[Everything](/tool/everything/)

**第一天就该改的设置**：把快捷键改成 `Alt+Q`（或任何单手能按的组合），并勾选「随系统启动」。

进阶玩法：搜索框支持正则和路径过滤，比如 `ext:pdf datemodified:today` 找今天改过的 PDF。配合 Everything 自带的 HTTP 服务器功能，还能在手机浏览器里搜家里的文件。

## 全能外挂：[PowerToys](/tool/powertoys/)

微软官方工具包，但很多人装完只用了 FancyZones。值得单独开的模块：

- **PowerRename**：批量重命名支持正则，「IMG_2026(1).jpg」家族的克星。
- **PowerToys Run**：Alt+空格调出搜索框，先试试，不够用再升级到 [Flow Launcher](/tool/flowlauncher/)。
- **Color Picker**：取色器，前端和 PPT 党刚需。
- **Text Extractor**：Win+Shift+T 圈一块区域直接提取文字，截图里的文字不用再手打。

## 剪贴板升级：[Ditto](/tool/ditto/) 或 Win+V

Windows 自带的 Win+V 已经能用，但历史条数有限、搜索弱。[Ditto](/tool/ditto/) 的玩法是把常用话术「置顶」：客服的回复模板、程序员的 SQL 片段、运营的推广文案，置顶后随时粘贴。

**安全提醒**：密码复制也会进剪贴板历史，去设置里加排除规则（比如排除密码管理器的窗口）。

## 截图天花板：[ShareX](/tool/sharex/)

轻量派用 [Snipaste](/tool/snipaste/)（截图+贴图）就够了；要长截图、OCR、GIF 录制、自动传图床，上 [ShareX](/tool/sharex/)。

**必配的一条工作流**：「截图 → 保存到指定文件夹 → 复制文件路径」。写文档贴图时，路径直接粘进 Markdown，一气呵成。

## 键盘流灵魂：[Flow Launcher](/tool/flowlauncher/)

[PowerToys Run](/tool/powertoys/) 用顺了之后的升级款：开源、插件生态大。装完这三个插件体验翻倍——「窗口切换」（模糊搜窗口标题）、「进程杀手」（`kill chrome` 直接杀进程）、「浏览器书签搜索」。

## 磁盘急救：[WizTree](/tool/wiztree/)

C 盘红了的当晚装它，几秒扫完，treemap 图上谁占地方一目了然。**警告**：扫出来的「大文件」先想清楚再删，`hiberfil.sys` 和系统目录的东西不是给你删的。

## 解压：[7-Zip](/tool/7zip/)

没什么好讲的：免费、无广告、压缩率最高。把它设为系统默认解压工具，顺便对国产压缩软件的「高速下载」弹窗说永别。

## 自动化：[AutoHotkey](/tool/autohotkey/)

进阶选项。三个最实用的入门脚本：

1. **文本展开**：输入 `;addr` 自动展开成完整地址。
2. **一键静音**：`Ctrl+Alt+M` 切换系统静音。
3. **窗口置顶**：`Ctrl+Space` 让任意窗口钉在最前（对照着抄东西时神器）。

社区脚本库（官网论坛）里有海量现成的，抄回来改改就能用。

## 「装了不用」的应对方法

效率工具最大的敌人是「装完三天就忘了」。应对方法就一条：**每次装新工具，强制自己用一周，把它的快捷键写在便利贴上贴显示器边框**。一周后肌肉记忆形成，它才真正属于你；一周后还想不起来的，卸载——它不属于你的工作流。

以上全部工具都是免费的，在本站都有收录详情页（点标题进入），每条写清了适合谁、缺点是什么。选得清，才装得值。
