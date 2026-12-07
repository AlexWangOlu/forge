<div align="center">

<img src="docs/icon.png" width="96" alt="Forge" />

# Forge

**把 GTA V 车包，变成 FiveM 资源。**
*Turn GTA V vehicle packs into ready-to-stream FiveM resources.*

[![release](https://img.shields.io/badge/release-v1.3.0-000000?style=flat-square)](../../releases)
[![license](https://img.shields.io/badge/license-MIT-000000?style=flat-square)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%20x64-000000?style=flat-square)](#)

</div>

![Forge 主界面](docs/screenshot-home-zh.png)

<table>
<tr>
<td width="50%"><img src="docs/screenshot-result-en.png" alt="结果页" /></td>
<td width="50%"><img src="docs/screenshot-running-zh.png" alt="转换中" /></td>
</tr>
<tr>
<td><img src="docs/screenshot-clothing-zh.png" alt="服装 / EUP 结果" /></td>
<td><img src="docs/screenshot-light-zh.png" alt="浅色主题" /></td>
</tr>
</table>

## 为什么写这个

给服务器上新车，流程永远是：开 OpenIV → 翻三层 RPF → 把 `yft` / `ytd` 一个个导出来 →
再手写一份 `fxmanifest.lua`，`data_file` 类型写错一个就进游戏看黑车。
一台车二十分钟，十台车一晚上。

做烦了，就把这套流程写成了工具。拖进去，出来就是能 `ensure` 的目录。

第二个触发点更疼。有个包同时带 `Legacy/` 和 `Enhanced/` 两份 `dlc.rpf`，
我按文件名去重、先到先得，把 **Enhanced（Gen9）** 的 `ytd` 塞进了 `stream/`——
进游戏直接 `Invalid fixup, address is neither virtual nor physical`。
翻进去才发现 FiveM 跑的是原版引擎，Gen9 的页标志和 fixup 布局根本不是一套东西。
现在工具会按路径段识别代际，强制取 Legacy，并在转换记录里写清楚为什么。

**Why.** Every vehicle added to a server meant OpenIV, three nested RPFs, manually
exported `yft`/`ytd` files, and a hand-written `fxmanifest.lua` — one wrong
`data_file` type and you restart to find a black car. Twenty minutes per vehicle.
Forge is that pipeline as a tool. The second push was a pack shipping both
`Legacy/` and `Enhanced/` DLCs: picking the Gen9 copy produced
`Invalid fixup, address is neither virtual nor physical`, because FiveM runs the
Gen8 engine. Forge now detects the generation, always takes Legacy, and says so
in the conversion log.

## 它能做什么

```
25silverado_pack.zip
      │  解压 → 递归拆 RPF（嵌套 RPF / 裸 deflate / 资源条目）
      ▼
  yft · ytd · yld      →  stream/
  vehicles · carvariations · carcols · handling · vehiclelayouts
                       →  data/ + fxmanifest 里的 data_file 声明
  content.xml · setup2.xml · lang 语言包 · dlctext.meta
                       →  丢弃（单机专用）
      ▼
25silver_pack/  +  README.md  +  （可选）zip
```

换成服装包：

```
eup/ 或 EUP.zip
      │  枚举 .ydd .ydr .ytd .ymt .meta .ini
      ▼
  ydd · ydr · ytd          →  stream/（原名，不改名）
  shop_ped_apparel.meta
  pedalternatevariations.meta
  presetoutfits.ini        →  丢弃（单机菜单专用）
      ▼
mp_m_eup_cloth/  +  fxmanifest.lua  +  README.md（槽位表 / 集合表）
```

生成结果自带 `README.md`（安装步骤、车辆表、转换记录），结果页直接给出可复制的 `ensure` 行。

## 特性

- **递归拆包**：`dlc.rpf` 里套 `x64/vehicles.rpf` 也拆到底；支持明文 TOC、裸 deflate、二进制与资源两种条目。
- **Gen8 / Gen9 判别**：`Legacy/` 与 `Enhanced/` 并存时强制取 Legacy，避免 `Invalid fixup`。
- **meta 不挑路径**：`data/`、`common/data/`、`common/data/levels/gta5/` 都能认。
- **冲突自愈**：多个包抢同一个套件 id 时自动让号，并同步改 `carvariations` 的引用。
- **ELS 感知**：包里带 VCF 时按 ELS 打包——VCF 保留到 `els/` 并改成 spawn name、
  manifest 写 `is_els 'true'`、`sirenSettings` 断成 0，另附 `vcf.lua` 片段与安装说明。
- **服装 / EUP**：`.ydd` / `.ydr` / `.ytd` 原名进 `stream/`，单机 shop / outfit 元数据丢弃，
  README 列出每个部件、每个性别、每个集合的文件数。
- **避坑**：原版 `vehiclelayouts.meta` 完整副本（>200 条布局）跳过，不覆盖基础布局；空壳 `*_mods.rpf` 直接忽略。
- **可选开关**：把 `0_default_modkit` 接回车包自带套件；同时输出 zip。
- **转换看得见**：运行时底部常驻一条状态条——点阵加载、当前阶段、百分比、耗时、进度条，随时可取消（会清掉半成品）。
- **队列顺手**：拖动行排序、一键清空待转换、资源名边输边校验（大写/非法字符/保留名都会拦住）。
- **结果页**：一键复制全部车型名，ELS / 服装区块可折叠。
- **玻璃界面**：环境光打底 + 磨砂玻璃面板 + 单一强调色，深浅两套主题共用一套表面参数。
- **中英双语**：界面、转换日志、生成的 README 跟随语言设置。
- **纯本地**：不联网、不上传，解析全在本机。

## 下载

| 版本 | 文件 | 说明 |
| --- | --- | --- |
| 安装版 | `Forge-Setup-1.3.0.exe` | 78 MB。向导可选安装盘符与目录，建桌面 / 开始菜单快捷方式 |
| 免安装版 | `Forge-Portable-1.3.0.exe` | 72 MB。单文件，双击即用，不写注册表 |

去 [Releases](../../releases) 下载。安装版默认装到 `%LOCALAPPDATA%\Programs\Forge`，在向导里可以改成 `D:\Tools\Forge` 之类。

## 使用

1. 顶部选「车辆」或「服装 / EUP」。
2. 拖入 `.7z` / `.zip` / `.rar` / `dlc.rpf`（车辆）或 EUP / 服装包文件夹（服装），也可以直接拖文件夹。
3. 队列里可改资源名，留空则按车包名 / 集合名自动生成。
4. 点「开始转换」，完成后结果页给车辆列表（服装则是部件表）、`ensure` 行、转换记录。
5. 「打开文件夹」→ 把资源目录放进服务器 `resources/` → `ensure` 行写进 `server.cfg`。

首次启动有四步引导；想重看：设置 → 帮助 → 重新查看新手引导。

## ELS 车包

包里带 VCF 时，Forge 按 ELS 打包，不改任何 carcols：

- VCF 保留到 `els/`，**改名成 spawn name**（ELS 靠文件名找车）；
- `fxmanifest.lua` 加 `is_els 'true'`；
- `carvariations.meta` 里该车的 `sirenSettings` 置 `0`——否则脚本点的 extras 和原生警灯会叠在一起闪；
- 附带 `els/vcf.lua`（贴进 `ELS-FiveM/vcf.lua` 即可）和 `els/INSTALL.md`。

服务端还需要 `ensure ELS-FiveM`。详见 [docs/els.md](docs/els.md)。

> 反方向（ELS → 非 ELS）需要把灯光 extra 的几何绑到 `siren1…siren20` 骨骼，
> 属于模型编辑，不在工具范围内。

## 服装 / EUP

把单机 EUP 包或普通服装包拖进「服装」模式：

- `.ydd` / `.ydr` / `.ytd` **原名**进 `stream/`（名字就是槽位，不能改）；
- `shop_ped_apparel.meta`、`pedalternatevariations.meta`、`presetoutfits.ini` 丢弃；
- 覆盖原版集合的 `.ymt` 副本丢弃，add-on 集合的 `.ymt` 保留（见下）；
- 单张贴图超 16 MiB 会在转换记录里点名（客户端会静默跳过）。

调研与细节：[docs/eup-conversion.md](docs/eup-conversion.md)。

> `.ymt` 目前用名字启发式判断 add-on / 覆盖原版集合。复杂的商业包建议人工核对一次。

<table>
<tr>
<td width="50%"><img src="docs/screenshot-guide-zh.png" alt="首次引导" /></td>
<td width="50%"><img src="docs/screenshot-home-en.png" alt="English UI" /></td>
</tr>
</table>

## 引擎细节

RPF7 容器全部在 `src/rpf.js`，零依赖：

| 结构 | 布局 |
| --- | --- |
| 头部 16B | magic `0x52504637` · entryCount · namesLen（低 28 位） · encryption（`OPEN` / `AES` / `NG`） |
| 目录项 16B | `u32 nameOff` · `0x7FFFFF00` · `u32 index` · `u32 count` |
| 二进制项 16B | `u16 nameOff` · `u24 size` · `u24 offset` · `u32 uncompressed` · `u32 enc` |
| 资源项 16B | `u16 nameOff` · `u24 size` · `u24 offset` · `u32 sysFlags` · `u32 gfxFlags` |

三个容易踩的点：

1. **资源条目偏移要 `& 0x7FFFFF`**：第 23 位是条目类型标签，单位 512 字节。
2. **`size == 0` 表示不压缩**，否则是**裸 deflate**（无 zlib 头），得用 `inflateRaw`。
3. **名字堆基准可能有 1 字节偏移**，取名时回退到上一个 `\0` 起点最稳。

## 从源码跑

```bash
npm install

npm start        # 开发运行
npm run selftest # 引擎回归（合成 RPF + 真实车包）
npm run smoke    # 渲染进程冒烟：exit=0 且 problems 为空
npm run dist     # 出安装版 + 免安装版 → dist/
```

环境 Node 18+ / Windows x64。首次 `npm run dist` 会拉 NSIS 与 winCodeSign，国内网络：

```bash
export ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
export ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
```

测试分两层：`selftest` 用手写的 RPF7 构造器造样例，再拿真实车包做回归（模型数、meta 数、
套件让号、`stream/` 全是 `RSC7`；ELS 的 VCF 改名 / `is_els` / `sirenSettings` 归零；
服装的槽位识别与单机元数据丢弃）；`smoke` 在真窗口里跑一遍引导、语言切换、模式切换、
队列、车辆 / ELS / 服装三种结果页、设置抽屉，抛出 `problems` 数组，非空即失败。

发布到 GitHub（建仓库、推源码、建 Release、传两个 exe，一条命令）：

```bash
GITHUB_TOKEN=ghp_xxx node scripts/publish.js
```

## FAQ

**进游戏报 `Invalid fixup, address is neither virtual nor physical`？**
拿错了代际资产。1.0.2 之前会误取 `Enhanced/`；升级后重转即可。

**车刷不出来 / 没有改装项？**
看结果页转换记录：没有 `vehicles.meta` 的包不会注册成车；`*_mods.rpf` 是空壳时本来就没有外观件。

**加密 RPF？**
`AES` / `NG` 需要密钥，工具会明确报错并跳过，不会产出空资源。

**ELS 车进游戏没灯？**
先看 `ensure ELS-FiveM` 有没有起，再把 `els/<模型名>.xml` 放进 `ELS-FiveM/vcf/`、
在 `vcf.lua` 的 `vcf_files` 里登记。改完要**完全退出 FiveM 再进**。详见 [docs/els.md](docs/els.md)。

**衣服穿上了但没材质？**
多半是单张贴图超 16 MiB 被客户端跳过。看结果页转换记录里点名的那张 `.ytd`，
用 DXT/BC 重压或拆成多个字典。

**拖服装包被提示切到「服装」页签？**
车辆模式遇到没有 `dlc.rpf` 的服装包会拦下，避免产出空资源。切过去再转即可。

**日志？**
`%APPDATA%\Forge\forge.log`。

## 许可

MIT © 2026 oulu

随包分发：Electron（MIT）、7-Zip（LGPL，见 `bin/7-Zip-License.txt`）。

---

## English

**Forge** converts GTA V add-on vehicle packs into FiveM resources. Drop a
`.7z` / `.zip` / `.rar` / `dlc.rpf` in, get `stream/`, `data/`, a generated
`fxmanifest.lua` and a `README.md` you can ship. The Clothing tab does the same
for EUP / clothing packs.

- Recursive RPF7 extraction — nested containers, raw deflate, binary and resource entries.
- Picks `Legacy/` over `Enhanced/` automatically; Gen9 assets make FiveM throw `Invalid fixup`.
- Finds metas anywhere (`data/`, `common/data/`, `common/data/levels/gta5/`).
- Renumbers colliding mod-kit ids and keeps `carvariations` in sync.
- Skips stock `vehiclelayouts.meta` copies so base layouts stay intact.
- **ELS aware:** a pack with a VCF keeps it in `els/` under the spawn name, declares
  `is_els 'true'`, zeroes `sirenSettings` (so native sirens don't flash on top of the
  script's extras) and ships a paste-ready `vcf.lua` plus `INSTALL.md`.
- **Clothing / EUP:** `.ydd` / `.ydr` / `.ytd` streamed under their original names,
  single-player shop meta and outfit presets dropped, slots and collections listed.
- **Live feedback:** a docked strip with a dot-field loader, stage, percentage,
  elapsed time and Cancel (cancelling removes the half-written resource).
- **Queue:** drag to reorder, clear unfinished jobs, resource names validated as
  you type.
- **Frosted glass UI** with light and dark themes sharing one surface stack.
- Chinese + English UI, logs and generated README. Everything local.

**Install:** `Forge-Setup-1.3.0.exe` (78 MB, wizard lets you pick the drive and folder,
creates shortcuts) or `Forge-Portable-1.3.0.exe` (72 MB, single file, no install).

**Build:** `npm install && npm run dist`. Tests: `npm run selftest`, `npm run smoke`.

MIT © 2026 oulu.
