'use strict';
/** Engine-side strings (logs, notes, generated README). */
const TABLE = {
  'stage.read': ['读取输入…', 'Reading input…'],
  'stage.extracted': ['解压完成', 'Extracted'],
  'stage.parse': ['解析 {name}', 'Parsing {name}'],
  'stage.conflicts': ['检查冲突…', 'Checking conflicts…'],
  'stage.write': ['写入资源…', 'Writing resource…'],
  'stage.zip': ['打包 zip…', 'Writing zip…'],
  'stage.done': ['完成', 'Done'],
  'stage.clothing': ['读取服装文件…', 'Reading clothing files…'],

  'log.extract': ['解压 {name}', 'Extracting {name}'],
  'log.found': ['发现 {n} 个 RPF，识别出 {m} 个车包', 'Found {n} RPF file(s), {m} pack(s) detected'],
  'log.gen9skip': ['跳过 {n} 个 Enhanced 车包（Gen9 无法在 FiveM 加载）', 'Skipped {n} Enhanced pack(s) — Gen9 assets cannot load in FiveM'],
  'log.gen9only': ['只有 Enhanced 资源，FiveM 可能无法加载', 'Enhanced assets only — FiveM will likely refuse them'],
  'log.unit': ['{unit}：{models} 个模型、{metas} 份 meta、{veh} 台车', '{unit}: {models} model(s), {metas} meta(s), {veh} vehicle(s)'],
  'log.emptyUnit': ['{unit}：空占位包，跳过', '{unit}: empty placeholder, skipped'],
  'log.kitConflict': ['套件 id {id} 冲突，{unit} 改为 {next}', 'Kit id {id} collides — {unit} renumbered to {next}'],
  'log.skipMeta': ['跳过 {name}（FiveM 无对应 data_file 类型）', 'Skipping {name} (no matching FiveM data_file type)'],
  'log.skipLayout': ['跳过 vehiclelayouts.meta（{n} 个布局，原版副本）', 'Skipping vehiclelayouts.meta ({n} layouts, stock copy)'],
  'log.zipDone': ['zip 已生成：{name}', 'zip written: {name}'],
  'log.elsFound': ['{unit}：ELS 车（{model}），{lights}', '{unit}: ELS vehicle ({model}), {lights}'],
  'log.elsOn': ['{n} 台车按 ELS 打包：VCF 已放进 els/，未改动 carcols', '{n} vehicle(s) packaged for ELS — VCF kept in els/, carcols untouched'],
  'log.clothOversized': ['{name}：{size}，单张贴图超 16 MiB 会被客户端跳过', '{name}: {size} — a single texture over 16 MiB is skipped by the client'],
  'log.clothSpDropped': ['丢弃 {n} 份单机服装元数据（shop / outfit / ymt 副本）', 'Dropped {n} single-player clothing metadata file(s)'],
  'log.clothUnknown': ['未处理的其他文件：{list}', 'Other files left alone: {list}'],

  'note.gen9mixed': [
    '检测到增强版（Gen9/E&E）与 Legacy（Gen8）双份，已只用 Legacy——FiveM 跑的是原版引擎，Gen9 资源会报 Invalid fixup',
    'Both Enhanced (Gen9/E&E) and Legacy (Gen8) packs present — Legacy used only. FiveM runs the original engine; Gen9 assets fail with "Invalid fixup".',
  ],
  'note.gen9only': [
    '⚠ 只有增强版（Gen9/E&E）资源：FiveM 基于原版引擎，这些模型会被拒绝加载（Invalid fixup）。请改用包内的 Legacy 版本',
    '⚠ Enhanced (Gen9/E&E) assets only: FiveM runs the original engine and will reject these models (Invalid fixup). Use the Legacy copy from the same pack.',
  ],
  'note.emptyUnit': ['`{unit}` 是空占位包（无模型、无 meta），已跳过', '`{unit}` is an empty placeholder (no models, no metas) — skipped'],
  'note.renamed': ['两个车包同名，后者改名为 `{name}`', 'Two packs share a name — the latter is now `{name}`'],
  'note.kitConflict': ['套件 id 撞号：`{unit}` 的 {from} → {to}（自动让号）', 'Kit id collision: `{unit}` {from} → {to} (auto-renumbered)'],
  'note.modelDup': ['模型名重复：`{model}` 同时出现在 {a} 与 {b}', 'Duplicate model name `{model}` in both {a} and {b}'],
  'note.noVehicles': ['`{unit}` 没有 vehicles.meta，模型不会被注册成车', '`{unit}` has no vehicles.meta — its models will not register as vehicles'],
  'note.kitsEnabled': ['已把 `{unit}` 的改装套件接到 {kit}', 'Wired `{unit}` to its bundled kit {kit}'],
  'note.modelFileDup': ['模型文件重名：保留 {a}，忽略 {b}', 'Duplicate model file: kept {a}, ignored {b}'],
  'note.layoutSkip': [
    '跳过 `{unit}` 的 vehiclelayouts.meta：它是原版完整副本（{n} 个布局），加载会覆盖游戏基础布局',
    'Skipped `{unit}` vehiclelayouts.meta: it is a full stock copy ({n} layouts) and would override the base game layouts',
  ],

  'err.noInput': ['输入不存在：{p}', 'Input not found: {p}'],
  'err.noRpf': ['没有找到任何 .rpf 文件', 'No .rpf file found'],
  'err.nothing': ['车包里没有任何可转换内容', 'The pack contains nothing convertible'],
  'err.zip': ['zip 打包失败：{e}', 'zip failed: {e}'],
  'err.noClothing': ['没有找到任何服装文件（.ydd / .ytd）', 'No clothing file found (.ydd / .ytd)'],
  'err.clothingMode': ['这是服装包，请切到「服装」页签再转换', 'This is a clothing pack — switch to the Clothing tab and convert again'],

  // ---- ELS ----
  'note.elsMultiVcf': ['`{unit}` 里找到 {n} 份 VCF，用了 {pick}', '`{unit}` ships {n} VCFs — used {pick}'],
  'note.elsRenamedVcf': ['VCF 由 `{from}` 改名为 `{to}`，与模型名 {model} 对齐（ELS 靠文件名找车）', 'Renamed VCF `{from}` → `{to}` so it matches model {model} (ELS looks cars up by file name)'],
  'note.elsSirenOff': ['`{unit}`：{n} 台车的 sirenSettings 置 0 —— ELS 用 extras 点灯，原生警灯再闪一次会变成双闪', '`{unit}`: sirenSettings set to 0 on {n} vehicle(s) — ELS drives extras, native sirens would flash on top and double up'],
  'note.elsCarcolsSirens': ['`{unit}` 的 carcols 里仍有 {n} 段 Sirens 定义，未删除（可能被原版车引用），sirenSettings 已断开', '`{unit}` carcols still carries {n} Sirens block(s); left in place (stock cars may reference them), sirenSettings detached'],
  'note.elsBundled': ['包内带有 ELS-FiveM 资源本体，没有装进车资源；服务器需自行 `ensure ELS-FiveM`', 'The pack bundles the ELS-FiveM resource itself; it was not shipped inside the car — `ensure ELS-FiveM` on the server'],

  'elsdoc.title': ['ELS 安装说明', 'ELS install notes'],
  'elsdoc.intro': [
    '这台车是按 ELS（Emergency Lighting System）做的：灯是模型的 extras，由 ELS 脚本开关。资源本身已经配好，只差把 VCF 交给 ELS 资源。',
    'This car was built for ELS (Emergency Lighting System): its light heads are model extras switched by the script. The resource is already wired — the VCF just has to reach the ELS resource.',
  ],
  'elsdoc.step1': ['1. 这份资源里的 VCF', '1. The VCF in this resource'],
  'elsdoc.step2': ['2. 把 VCF 放进 ELS 资源', '2. Put the VCF where ELS reads it'],
  'elsdoc.step2note': ['把 els/ 下的 xml 复制到 ELS-FiveM/vcf/，文件名保持不变（ELS 按模型名找文件）', 'copy the xml from els/ into ELS-FiveM/vcf/ — keep the name, ELS matches it against the spawn name'],
  'elsdoc.step3': ['3. 注册并启动', '3. Register and start'],
  'elsdoc.step3text': [
    '把上面的条目贴进 `ELS-FiveM/vcf.lua` 的 `vcf_files = { ... }`，然后 `ensure ELS-FiveM`，再 `ensure` 本资源。两者顺序无所谓，但 ELS 必须在服务器启动时就跑起来。',
    'Paste the entries above into `vcf_files = { ... }` in `ELS-FiveM/vcf.lua`, then `ensure ELS-FiveM` and `ensure` this resource. Order between the two does not matter, but ELS has to be running when the server starts.',
  ],
  'elsdoc.why': ['为什么没有改 carcols', 'Why carcols was left alone'],
  'elsdoc.why1': [
    'ELS 车的灯是 extras（extra_1…），不是 siren1…siren20 骨骼，carcols 的 Sirens 对它不起作用。',
    'An ELS car lights through extras (extra_1…), not siren1…siren20 bones, so a carcols Sirens entry does nothing for it.',
  ],
  'elsdoc.why2': [
    '反过来，如果 carvariations 里还留着 sirenSettings，游戏会再按原生警灯闪一遍，表现为灯一直亮或双闪。已经把该值置 0。',
    'The other way round, a leftover sirenSettings makes the game flash the car natively on top, which shows as lights stuck on or doubled. That value has been set to 0.',
  ],
  'elsdoc.why3': [
    'VCF 里的模式、灯光组、警笛音都没动过 —— 这些属于脚本，改写只会让灯不对。',
    'Patterns, light groups and siren tones in the VCF are untouched — they belong to the script, and rewriting them only makes the lights wrong.',
  ],

  // ---- clothing ----
  'note.clothDup': ['服装文件重名，保留第一份：{name}', 'Duplicate clothing file — kept the first: {name}'],
  'note.clothOversized': ['`{name}` 有 {size}，其中单张贴图超过 16 MiB 时客户端会整张跳过，游戏里会缺材质；请用 DDS 压缩或拆分成多个 ytd', '`{name}` is {size}; any single texture over 16 MiB is skipped by the client and shows up missing — recompress to DXT/BC or split the dictionary'],
  'cr.by': ['由 Forge 从单机服装 / EUP 包转换，直接可流式。', 'Converted by Forge from a single-player clothing / EUP pack, ready to stream.'],
  'cr.install': ['安装', 'Install'],
  'cr.contents': ['内容', 'Contents'],
  'cr.drawables': ['模型 {n} 个（.ydd / .ydr）', '{n} drawable(s) (.ydd / .ydr)'],
  'cr.textures': ['贴图 {n} 个（.ytd）', '{n} texture file(s) (.ytd)'],
  'cr.collection': ['集合', 'Collection'],
  'cr.gender': ['性别', 'Gender'],
  'cr.files': ['文件数', 'Files'],
  'cr.slot': ['部件', 'Slot'],
  'cr.count': ['文件数', 'Files'],
  'cr.caveats': ['注意', 'Notes'],
  'cr.caveat1': ['单机的 shop_ped_apparel.meta、pedalternatevariations、presetoutfits.ini 都没有带进来：它们是单机菜单用的，服务器上用不到，还会和已有集合打架。', 'shop_ped_apparel.meta, pedalternatevariations and presetoutfits.ini are not shipped: they are single-player menu data and would clash with collections the server already has.'],
  'cr.caveat2': ['文件名就是槽位编号，不要改名；要换颜色只换 ytd 的内容，不要换名字。', 'File names are slot numbers — do not rename them. To change a look, replace the texture data, not the name.'],
  'cr.caveat3': ['EUP 官方素材在 FiveM 上需要有效的 Element Club 订阅；自建服装包不受此限制。', 'The official EUP assets require an active Element Club tier on FiveM; your own clothing packs do not.'],

  'readme.by': ['由 Forge 从 GTA V 单机 add-on 车包自动转换。', 'Generated by Forge from a GTA V add-on vehicle pack.'],
  'readme.install': ['安装', 'Install'],
  'readme.step1': ['1. 整个文件夹放进 `resources/`（建议 `resources/[vehicles]/`）。', '1. Drop this folder into `resources/` (e.g. `resources/[vehicles]/`).'],
  'readme.step2': ['2. `server.cfg` 加一行：', '2. Add one line to `server.cfg`:'],
  'readme.vehicles': ['车辆', 'Vehicles'],
  'readme.name': ['模型名', 'Model'],
  'readme.source': ['来源', 'Source'],
  'readme.audio': ['音频', 'Audio'],
  'readme.layout': ['布局', 'Layout'],
  'readme.contents': ['内容', 'Contents'],
  'readme.models': ['模型 {n} 个：{size}', '{n} model(s): {size}'],
  'readme.metas': ['meta {n} 份', '{n} meta file(s)'],
  'readme.dropped': ['已丢弃单机专用文件：content.xml、setup2.xml、lang 语言占位包、dlctext.meta', 'Single-player only files dropped: content.xml, setup2.xml, lang packs, dlctext.meta'],
  'readme.notes': ['转换记录', 'Conversion log'],
  'readme.caveats': ['注意', 'Notes'],
  'readme.caveat1': ['车名以数字开头时多数框架可正常刷出；个别脚本的 `/car` 前缀匹配会失灵，用哈希或改名。', 'Model names starting with a digit work in most frameworks; a few `/car` prefix matchers fail — use the hash or rename.'],
  'readme.caveat2': ['若原包声明禁止二次分发，模型仅限本服使用。', 'If the original pack forbids redistribution, keep these models on your own server only.'],
};

const LANGS = ['zh', 'en'];

function t(lang, key, vars) {
  const row = TABLE[key];
  if (!row) return key;
  // A key added as a bare string (not a [zh, en] pair) still has to work:
  // picking row[1] off a string returns a single character.
  const text = Array.isArray(row) ? ((lang === 'en' ? row[1] : row[0]) || row[0]) : row;
  let s = String(text);
  if (vars) {
    for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
  }
  return s;
}

function make(lang) {
  const l = lang === 'en' ? 'en' : 'zh';
  return (key, vars) => t(l, key, vars);
}

module.exports = { t, make, TABLE, LANGS };
