# ELS：包里带 VCF 时，Forge 做了什么

结论：**不改 carcols，只做三件事**——把 VCF 留下来并改成 ELS 要的名字、
在 manifest 里声明 `is_els 'true'`、把 `sirenSettings` 断成 0。
这三件事少一件，进游戏就是"灯不亮"或"灯一直亮"。

---

## 1. ELS 和原生警灯是两套东西

| | 原生警灯（非 ELS） | ELS |
| --- | --- | --- |
| 灯在哪 | 模型里的骨骼 `siren1`…`siren20` | 模型的 **extras**（`extra_1`…`extra_12`、misc `a`…`z`） |
| 谁让它闪 | 游戏引擎，读 `carcols.meta` 的 `<Sirens>` | ELS 脚本，按 VCF 里的模式逐个开关 extra |
| 车怎么知道用哪套 | `carvariations.meta` 的 `<sirenSettings value>` 指向 carcols 的 id | 脚本按**模型名**找 `vcf/<模型名>.xml` |
| 上限 | 20 个灯 | 12 extras + 26 miscs = 38 个 |

一个模型如果两套同时生效，就会出现经典的
"灯全亮 / 疯狂双闪 / 只闪一部分"，原因是 extras 被脚本按 60fps 开关，
同时引擎又想按 carcols 的 sequencer 闪一遍。

---

## 2. 三件事，以及为什么

### 2.1 VCF 用模型名命名

ELS-FiveM 的查找逻辑是 `vcf_files` 里列出的文件名 → 去掉扩展名 → 当作 spawn name
去匹配车辆。所以：

- `els/mycar.xml` 只对 `mycar` 生效；
- 包里的 VCF 叫 `ELS_VCF.xml` / `police.xml`（而车是 `mycar`）时，
  **必须改名**，否则车能刷出来但永远没有灯。

Forge 用 `vehicles.meta` 里的第一个 `modelName` 作为目标名，
文件名变成 `<模型名>.xml`，并在转换记录里写明改了什么。

改名之外**一个字都不动**：模式、灯光组、警笛音、扫描模式全部属于脚本，
改写只会让灯不对。

### 2.2 `is_els 'true'`

ELS-FiveM 的 manifest 没带这个标记，但 ELS+ / MISS-ELS 一系的 fork 会读它来决定
"这辆车归我管"。Forge 在 `fxmanifest.lua` 里加一行：

```lua
is_els 'true'
```

### 2.3 `sirenSettings` → 0

有些 ELS 包是从非 ELS 包改出来的，`carvariations.meta` 里还留着
`sirenSettings value="2121"`，carcols 里也还留着 `<Sirens>`。这时车会：

1. 脚本把 extras 点亮；
2. 引擎又按 siren 骨骼闪一遍 —— 骨骼上没有灯罩，于是看到"灯一直亮"或
   "灯闪得像抽风"。

Forge 只改**这一个数值**（`<sirenSettings value="0"/>`），carcols 里那段
`<Sirens>` **原样保留**——因为同一个 carcols 可能被别处引用，删了会牵连。

---

## 3. 服务器侧还差什么

Forge 输出的是车资源本身，不是 ELS 脚本。标准三步（`els/INSTALL.md` 里也写了）：

```
1. 把 els/<模型名>.xml 复制到 ELS-FiveM/vcf/
2. 打开 ELS-FiveM/vcf.lua，把 els/vcf.lua 里的条目贴进 vcf_files = { ... }
3. server.cfg 里 ensure ELS-FiveM、ensure 本资源
```

`vcf.default.lua` 不要删——它是模板，ELS 启动时会读。
改完记得**完全退出 FiveM 再进**，客户端会缓存第一次加载的 siren 定义。

---

## 4. ELS → 非 ELS（反方向）不在本期范围

有人会问"能不能反过来，把 ELS 车做成非 ELS"。技术上可行，但不是改配置文件能完成的：

1. 每个灯光 extra 的几何要**绑到 `siren1`…`siren20` 骨骼**上（改 `.yft`，需要
   ZModeler / Blender + Sollumz）；
2. 写一份 `carcols.meta` 的 `<Sirens>`（sequencer、颜色、corona、旋转）；
3. `carvariations.meta` 指向那个 siren id；
4. `vehicles.meta` 里补 `VC_EMERGENCY` + `FLAG_EMERGENCY_SERVICE`。

第 1 步是模型编辑，纯文本工具做不了，所以 Forge 不做这个方向，
只会告诉你"这台车是 ELS 的"。

---

## 5. 相关源码

- `src/els.js` — VCF 解析（extras、LightGroup、颜色）、灯光摘要、`vcf.lua` 片段
- `src/meta.js` → `zeroSiren()` — 只把目标车的 `sirenSettings` 置 0
- `src/convert.js` — 判定、改名、写 `els/` 目录与 `INSTALL.md`

参考：MrDaGree/ELS-FiveM 的 VCF 样例与 README、MISS-ELS 的 vcf.md、
Dawnstar Docs 的 carcols / carvariations 说明、FiveMRides 的警灯指南。
