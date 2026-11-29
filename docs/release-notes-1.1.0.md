Forge v1.1.0 —— 第一个公开版本

把 GTA V 单机 add-on 车包拖进来，直接产出能 `ensure` 的 FiveM 资源。
Drop a GTA V add-on vehicle pack in, get a ready-to-stream FiveM resource.

---

## 下载 / Download

| | 文件 | 大小 |
| --- | --- | --- |
| 安装版 | `Forge-Setup-1.1.0.exe` | 78 MB |
| 免安装版 | `Forge-Portable-1.1.0.exe` | 72 MB |

安装版在向导里可以选盘符和目录，会建桌面与开始菜单快捷方式。
免安装版是单文件，双击即用，不写注册表。

The setup wizard lets you pick the install drive and folder and creates shortcuts.
The portable build is a single executable — no install, no registry.

---

## 这一版做了什么 / What's in it

**首次引导**：四步讲清「输入 → 转换 → 安装 → 开关」，可跳过，设置里能重看。
**A four-step first-run guide** — skippable, re-openable from Settings.

**中英双语**：界面、转换日志、生成的 `README.md` 都跟随语言设置。
**Chinese + English** across the UI, the conversion log and the generated README.

**关于面板**：作者、版本、许可、仓库入口，附一键复制版本信息。
**About panel** with author, version, license and a repo link.

**体积砍半**：只带 `en-US` / `zh-CN` 两个 Electron 语言包，安装包走 LZMA。
原来 114 MB 的裸目录 zip 不再提供。
**Half the size**: only the `en-US` / `zh-CN` Electron locales ship, installer uses LZMA.

---

## 顺手修掉的三个真问题 / Three real fixes

**1. `Invalid fixup, address is neither virtual or physical`**
包里同时带 `Legacy/`（Gen8）和 `Enhanced/`（Gen9）时，旧逻辑按文件名去重、先到先得，
把 Gen9 的 `ytd` 塞进了 `stream/`。FiveM 跑的是原版引擎，页标志和 fixup 布局对不上。
现在按路径段识别代际，强制取 Legacy。

Old builds deduped by filename and could ship Gen9 assets; FiveM runs the Gen8
engine, so page flags and fixup layout don't match. Forge now detects the
generation and always takes Legacy.

**2. meta 躲在 `common/data/` 里**
Legacy 包把 meta 放在 `common/data/`，`vehicles.meta` 更在 `common/data/levels/gta5/` 下。
旧逻辑只认 `data/*.meta`，导致车根本没注册。现在按扩展名收集、按 basename 归类。

Legacy packs keep metas under `common/data/` — `vehicles.meta` even lives in
`common/data/levels/gta5/`. Matching only `data/*.meta` meant vehicles were never
registered. Metas are now discovered by extension and classified by basename.

**3. 原版 `vehiclelayouts.meta` 被整份带进资源**
有个包附了 1.9 MB / 2514 条的原版布局表，加载会覆盖游戏基础布局，
把别的车的动画一起带歪。现在超过 200 条就判定为原版副本并跳过。

One pack shipped a 1.9 MB / 2514-entry stock layout table; loading it overrides
base-game layouts for every other vehicle. Copies with > 200 layouts are skipped.

---

## 已知边界 / Known limits

- 加密 RPF（`AES` / `NG`）需要密钥，工具会明确报错并跳过，不会产出空资源。
- 只有贴图、没有 `vehicles.meta` 的散包会生成 `stream/`，但不会注册成车。
- 只有 `Enhanced`（Gen9）的包会照常转换，但 FiveM 加载不了——转换记录里会写清楚。
- 安装包未做代码签名，Windows SmartScreen 首次会提示「更多信息 → 仍要运行」。

- Encrypted RPFs (`AES` / `NG`) fail loudly instead of producing an empty resource.
- Model-only packs produce `stream/` but no vehicle registration.
- Enhanced-only (Gen9) packs convert but cannot load in FiveM — the log says so.
- The installer is unsigned; SmartScreen will ask for "More info → Run anyway" once.

---

## 校验 / Checksums

```
Forge-Setup-1.1.0.exe            77.3 MB  sha256 7e6940e39911da3e2e8550b9748e72ac1a2d1e98d736ae92c5865c657f5b02a0
Forge-Portable-1.1.0.exe         71.1 MB  sha256 16757201addc13bd132b17f6d0f6783d9fb4cfe8bcfdcc0c1da7b5124c7ac70e
```

完整变更见 [CHANGELOG.md](CHANGELOG.md)。
