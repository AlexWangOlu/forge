# Changelog

All notable changes to Forge are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.0] — 2026-12-07

界面重做 + 交互补全。转换逻辑没动，ELS / 服装两条管线保持原样。

### Changed
- **新的视觉基底：磨砂玻璃。** 深色与浅色不再是两套配色，而是同一套表面参数的两组
  取值——最底层是环境光（三团柔光和细网格），之上的玻璃面板把它模糊掉，强调色只留给
  "状态"（进度、主按钮、选中项）。拖拽区、卡片、按钮、开关、设置抽屉、引导卡、toast
  全部换皮。**版式和文案没变**，只换了观感，所以之前认识界面的人不用重新学。
- 分段控件（车辆/服装、语言、主题）改成 JS 定位的滑动指示器，选中态平滑滑过去，
  不再硬切。
- 开关是胶囊轨道 + 玻璃滑块；主按钮是带高光的渐变胶囊；所有控件都有强调色焦点环。
- 浅色主题单独调过：白玻璃上的白边框等于没有边，改成淡色描边 + 实阴影，
  拖拽区的虚线圈也单独加深了。

### Added
- **转换看得见。** 底部常驻状态条：点阵加载动画（8×8 点阵，两个焦点漂移，跟真实
  任务状态绑定而非假进度）、当前阶段、百分比、累计耗时、进度条、取消按钮。
- **取消**。协作式：引擎会在文件之间、阶段之间检查取消标志，删掉写了一半的资源目录，
  任务退回"待转换"，不会在 `resources/` 里留半成品。
- **队列排序**。拖动行即可调整顺序（把手悬停才出现，不干扰阅读）；另有"清空待转换"，
  只清掉没跑完的，已完成的结果保留。
- **资源名即时校验**。大写字母、非法字符、超过 64 字符、`stream`/`data`/`els`/`con`
  这类保留名，边输边标红并给出原因；有非法名字时转换按钮禁用并解释为什么。
- **结果页**："复制全部车型"一键把 spawn name 复制成多行，方便贴进车库或职业配置；
  ELS 与服装区块可折叠，长结果页不再拖得老长。

### Fixed
- `messages.t()` 在表格项被写成裸字符串（而不是 `[zh, en]` 对）时会返回**第一个字符**。
  现在这类条目按原文返回。
- 运行状态条原先靠入场动画淡入，在被节流的窗口里会停在 `opacity: 0` 完全不可见。
  现在去掉入场动画、锚定到舞台底部，不再依赖滚动位置，也不受合成器影响。

### Docs
- 截图全部重拍：首页（中/英）、结果页、转换中、服装/EUP 结果、浅色主题、首次引导。
- README 补了玻璃界面、实时反馈、队列、结果页四组特性说明。

### Notes
- 升级后旧配置直接沿用；主题、语言、输出目录都在，不需要重设。
- 「减少动效」开关现在同时管点阵动画、滑动指示器和所有过渡，关掉后界面完全静止。

## [1.2.0] — 2026-12-07

### Added
- **ELS support.** A pack that ships a VCF is packaged as an ELS vehicle instead of
  being treated as a normal add-on car: the VCF is kept under `els/`, renamed to the
  spawn name (ELS looks cars up by file name), `is_els 'true'` goes into
  `fxmanifest.lua`, and a ready-to-paste `els/vcf.lua` plus `els/INSTALL.md` are
  written. The VCF itself is never rewritten.
- `sirenSettings` is set to `0` for ELS models — a leftover native siren setting
  makes the game flash the car on top of the script's extras, which shows as lights
  stuck on or doubled. The `carcols.meta` Sirens block is left alone.
- **Clothing / EUP conversion.** A new mode turns a single-player EUP or clothing
  pack into a streaming resource: `.ydd` / `.ydr` / `.ytd` go to `stream/` under
  their original names, single-player shop meta, `pedalternatevariations`,
  `presetoutfits.ini` and overriding `.ymt` copies are dropped, and the README
  lists components, collections and files per slot.
- Clothing packs are detected automatically when a folder or archive holds
  drawables and no `dlc.rpf`, so dropping one on the Vehicles tab still works.
- Textures over 16 MiB are reported by name: the client skips an oversized texture
  silently and the garment shows up untextured.

### Changed
- The window has a Vehicles / Clothing switch; the drop target, hint text and the
  result page follow it. The mod-kit switch only shows in vehicle mode.
- The result page grew an ELS block (model, VCF name, light summary) and a clothing
  block (slots per gender), and hides the vehicle list for clothing resources.

### Docs
- `docs/els.md` — how ELS and native sirens differ, what the converter changes and why.
- `docs/eup-conversion.md` — EUP file layout, component slots, what has to be
  dropped, the 16 MiB texture limit, `.ymt` handling and licensing.

## [1.1.0] — 2026-11-30

### Added
- **First-run guide** — a four-step intro (input → convert → install → options),
  skippable, re-openable from Settings.
- **English locale** with a language switch in Settings; the whole UI, the
  conversion log and the generated `README.md` follow the selected language.
- **About panel** — author, version, license, repository link, copyable build info.
- Toolchain: MIT license, GitHub-ready packaging.
- Two artifacts: NSIS installer (wizard with install-folder picker + shortcuts) and
  a single-file portable build (no install, no registry).

### Changed
- Installer now asks for the install location (any drive/folder), creates a
  desktop and Start-menu shortcut, and supports both Chinese and English UI.
- Package size reduced by shipping only the `en-US` / `zh-CN` Electron locales
  and using LZMA compression for the installer.

## [1.0.2] — 2026-11-30

### Fixed
- **`Invalid fixup, address is neither virtual nor physical`** when converting
  packs that ship both `Legacy/` and `Enhanced/` DLC folders. Enhanced (Gen9/E&E)
  assets were picked instead of Legacy (Gen8); Legacy is now always preferred.
- Metas stored under `common/data/` (including
  `common/data/levels/gta5/vehicles.meta`) were ignored, so vehicles were never
  registered. Meta discovery is now path-independent.
- A stock 1.9 MB `vehiclelayouts.meta` copy was shipped and would have overridden
  the base game layout table. Stock copies (> 200 layouts) are now skipped.

## [1.0.1] — 2026-11-30

### Fixed
- Duplicate kit ids across packs inside one archive now renumber automatically
  (and `carvariations.meta` references follow).
- Duplicate unit folder names no longer overwrite each other's metas.

## [1.0.0] — 2026-11-30

### Added
- Initial release: RPF7 reader (OPEN archives, nested containers, raw deflate,
  binary + resource entries), vehicle/vehicle-meta sorting, fxmanifest and
  README generation, conflict detection, optional mod-kit wiring, zip output.
