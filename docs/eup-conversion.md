# EUP：单机 → FiveM 的转换，到底在转什么

调研结论写在前面：**EUP 的"转换"几乎没有格式转换的成分**，它本质是一次
**重新打包 + 丢掉单机元数据 + 对上文件名**。真正难的不是算法，而是三个坑：
`.ymt` 能不能带、16 MiB 的贴图上限、以及 `presetoutfits.ini` 里的槽位编号会漂。
Forge 的服装管线就是围绕这三条写的。

---

## 1. 两套东西长得像，但不是一回事

| | 单机 EUP | FiveM 服装资源 |
| --- | --- | --- |
| 载体 | `mods/update/x64/dlcpacks/<pack>/dlc.rpf` 或 `eup/` 文件夹 | 普通资源目录 + `stream/` |
| 装法 | OpenIV 拖进 RPF，改 `dlclist.xml` | 放 `resources/`，`ensure` |
| 元数据 | `shop_ped_apparel.meta`、`pedalternatevariations.meta`、`presetoutfits.ini`、`mp_*_freemode_01.ymt` | 只有 add-on 集合才需要 `.ymt` |
| 菜单 | EUP Menu（.asi） | 服装菜单 / EUP 菜单 / 框架的衣柜 |
| 生效方式 | 改单机存档的角色外观 | 客户端流式下发，`SetPedComponentVariation` 切槽位 |

共同点只有一个：**衣服本体就是 `mp_m_freemode_01` / `mp_f_freemode_01` 的
`.ydd` 模型 + `.ytd` 贴图**。FiveM 也读同样的文件，只是换了个方式送过去。
所以转换器的核心工作是"把这堆文件按 FiveM 的规矩摆好"，而不是"把格式转掉"。

---

## 2. 文件与槽位

部件编号（component id）是硬约定，改不了：

| id | 代码 | 部位 | id | 代码 | 部位 |
| --- | --- | --- | --- | --- | --- |
| 1 | `berd` | 面罩 | 7 | `teef` | 项链 / 围巾 |
| 2 | `hair` | 头发 | 8 | `accs` | 内搭 |
| 3 | `uppr` | 手臂 / 上身 | 9 | `task` | 防弹衣 |
| 4 | `lowr` | 裤子 | 10 | `decl` | 徽章 / 贴花 |
| 5 | `hand` | 包 / 背带 | 11 | `jbib` | 上衣 |
| 6 | `feet` | 鞋 | — | `p_*` | 道具（帽 / 眼镜 / 耳饰） |

命名规则是**文件名即编号**：

```
mp_m_freemode_01_mp_m_eup_^jbib_000_u.ydd     ← 模型：drawable 000
mp_m_freemode_01_mp_m_eup_^jbib_000_a_uni.ytd  ← 贴图：变体 a
prop_mp_hat_m_002.ydr                          ← 道具
```

几个容易踩的点：

- `^` 是单机 EUP 给"资源后缀"打的标记，FiveM 侧不影响加载，但**不能改名**，
  名字里的每个片段都可能被 `.ymt` 引用。
- `_u` / `_uni` 表示通用贴图；`a`…`z` 是变体，**一个 drawable 最多 26 个**。
- 同一个代码下的 drawable 编号必须**从 000 连续**，中间缺号会让后面的整体错位。
- 每个性别、每个部件、每个集合最多 255 个 drawable。

---

## 3. 哪些必须丢，为什么

| 文件 | 处理 | 原因 |
| --- | --- | --- |
| `shop_ped_apparel.meta` | 丢 | 单机服装商店的商品表。服务器没有商店读它；带着只会和别人的表打架 |
| `pedalternatevariations.meta` | 丢 | 单机"换装"分组，服务器用不到 |
| `presetoutfits.ini` | 丢 | EUP Menu 的预设。里面写死了 `component/drawable/texture` 三元组，编号一变就全错 |
| `mp_*_freemode_01.ymt` | **看情况** | 如果包自己是 add-on 集合（文件名带自己的集合名），它是必需的；如果只是往原版集合里塞（如 `mp_m_gunrunning_01`），就必须丢——它会整个覆盖原版集合 |
| `content.xml` / `setup2.xml` / `dlctext.meta` | 丢 | 单机 DLC 装载用的 |
| `dlc.rpf` 本身 | 解开 | FiveM 不读 RPF，只读散文件 |

所以"转换"在处理元数据时的动作恰恰是**删**，而不是生成。Forge 的
`writeClothing` 对这三类文件只记一条转换记录，不写进 `stream/`。

---

## 4. 三个必修的坑

### 4.1 16 MiB 是"单张贴图"的上限

不是 `.ytd` 文件大小，是**文件里每张 texture 的解压后尺寸**。一张
4096×4096 的 DXT5 带 mipmap ≈ 21.3 MiB，直接超；同尺寸 DXT1 ≈ 11 MiB，能过。
Four 的客户端在超限时**静默跳过**那张贴图，玩家看到的是白模或缺材质，控制台
只有一行 oversized asset 警告。

Forge 的做法：超过 16 MiB 的 `.ytd` 照常输出（删掉更糟），但在转换记录里点名，
并建议用 DXT/BC 压缩或拆成多个字典。真要处理，只能上 DDS 工具链重压——
这超出"转换"的范畴，属于"优化"。

### 4.2 `.ymt` 分不清就出事

`.ymt` 是二进制集合描述（drawable 数、变体数、道具表）。它有两种身份：

- **add-on 集合**：集合名是包自己的（`mp_m_eup`），别人的服务器上没有，
  只有它能描述这套衣服 → **必须带**。
- **覆盖原版集合**：往 `mp_m_freemode_01_mp_m_gunrunning_01` 这类原版集合里塞，
  两个包都带就互相覆盖，谁后加载谁赢 → **必须丢**。

判据是文件名/集合名：带 `mp_m_` / `mp_f_` 前缀且后面跟着包自己的名字 → add-on。
名称完全落在原版 DLC 集合里 → 覆盖。Forge 目前用的是"名字里带 eup /
自定义集合名"的启发式，**复杂包仍建议人工核对一遍**，这点在 README 里写明了。

### 4.3 `.ymt` 与文件必须对齐

`.ymt` 里写着"这个部件有 4 个 drawable、每个 3 个变体"。删文件、加文件、
改编号都会让描述与实际不符，表现是：衣服显示错位、变体对不上、甚至崩溃。
所以管线**不做去重重命名**（重名只保留第一份并记录），也不重排编号。

---

## 5. 那"SP → FiveM"和"FiveM → SP"反过来呢

反过来（FiveM 资源 → 单机可用）比正向难，因为需要**生成**部分：

1. 把 `stream/` 里的散文件重新打进 `dlc.rpf`（RPF7 写入，Forge 现在只读）；
2. 生成/修正 `shop_ped_apparel.meta`（商品条目）与 `content.xml`；
3. 在 `dlclist.xml` 里注册；
4. 如果是 add-on 集合，`.ymt` 直接复用；否则要重写集合描述。

第 2、4 步是真正的"生成元数据"，纯脚本很难保证正确，一般仍要
YMTEditor / CodeWalker 收尾。这是 v1.3 之后才考虑的方向，本期没做。

---

## 6. 许可（别忽略这条）

- **官方 EUP 素材**在 FiveM 上需要有效的 **Element Club** 订阅（Cfx.re 的政策），
  自建/原创服装包不受此限。
- 单机 EUP 的授权通常只允许单机使用，**二次分发要作者同意**。
  转成本服资源自己用一般没问题，公开分享前先看清楚原包许可。

---

## 7. Forge 的服装管线做了什么

```
EUP 文件夹 / .zip / .rar
      │  枚举 .ydd .ydr .ytd .ymt .meta .ini
      ▼
  分流：stream 文件 / 丢弃的单机元数据 / 超限贴图 / 未知扩展名
      │
      ▼
  stream/  （原样、原名，绝不重命名）
  fxmanifest.lua
  README.md（槽位表、集合表、注意事项）
      │
      ▼
  可选 zip
```

对应实现：`src/clothing.js`（扫描、槽位识别、集合统计）+ `src/convert.js`
里的 `writeClothing`。

参考来源：Dawnstar Docs（carcols / carvariations）、FiveMRides 的 YTD 与
add-on clothing 指南、ELS-FiveM / MISS-ELS 的 VCF 文档、Cfx.re 论坛与各服务器
托管商的 EUP 安装说明。
