'use strict';
/* UI strings. Loaded by the renderer as a plain script (defines window.ForgeI18n). */
(function (root) {
  const DICT = {
    zh: {
      'app.subtitle': 'GTA V 车包 → FiveM 资源',
      'hero.line1': '把车包',
      'hero.line2': '变成资源。',
      'hero.lede': '拖入 <code>.7z</code> <code>.zip</code> <code>dlc.rpf</code> —— 自动拆 RPF、分流模型、生成 fxmanifest。',
      'drop.title': '拖入车包',
      'drop.sub': '或点击选择文件 · 也支持整个文件夹',
      'drop.hint': '.7z · .zip · .rar · dlc.rpf',
      'drop.release': '松手加入队列',
      'drop.releaseSub': '只支持车包与文件夹',
      'queue.title': '队列',
      'queue.count': '{n} 个任务',
      'queue.placeholder': '自动命名',
      'status.ready': '待转换',
      'status.running': '处理中',
      'status.done': '完成',
      'status.error': '失败',
      'opt.kits': '启用自带改装套件',
      'opt.zip': '同时输出 zip',
      'btn.pick': '选择文件',
      'btn.run': '开始转换',
      'btn.running': '转换中…',
      'btn.back': '← 返回',
      'btn.open': '打开文件夹',
      'btn.openZip': '打开 zip',
      'btn.again': '再转一个',
      'btn.copy': '复制',
      'btn.github': 'GitHub 仓库',
      'btn.copyInfo': '复制版本信息',
      'settings.title': '设置',
      'settings.out': '输出目录',
      'settings.theme': '外观',
      'settings.dark': '深色',
      'settings.light': '浅色',
      'settings.motion': '动效',
      'settings.motionSwitch': '界面动效',
      'settings.lang': '语言',
      'settings.help': '帮助',
      'settings.guide': '重新查看新手引导',
      'settings.change': '更换',
      'about.author': '作者',
      'about.license': '许可',
      'about.engine': '引擎',
      'about.engineValue': 'RPF7 · 全部本地处理',
      'result.vehicles': '车辆',
      'result.notes': '转换记录',
      'result.count': '{n} 台',
      'result.sub': '{s}s · {u} 个车包 · {size}',
      'stat.models': '模型',
      'stat.metas': 'meta',
      'stat.vehicles': '车辆',
      'veh.noMeta': '无 vehicles.meta',
      'veh.empty': '没有识别到车辆',
      'toast.added': '已加入 {n} 个',
      'toast.copied': '已复制 {x}',
      'toast.ensure': '已复制 ensure 行',
      'toast.lang': '界面语言：简体中文',
      'out.pick': '选择输出目录',
      'out.label': '输出目录',
      'ob.skip': '跳过',
      'ob.prev': '上一步',
      'ob.next': '下一步',
      'ob.start': '开始使用',
      'ob.counter': '{i} / {n}',
      'ob.1.kicker': '01 — 输入',
      'ob.1.title': '把车包拖进来',
      'ob.1.desc': '支持 .7z / .zip / .rar / dlc.rpf，也可以直接拖文件夹。包里嵌套几层 RPF 都会递归拆开。',
      'ob.2.kicker': '02 — 转换',
      'ob.2.title': '模型与配置自动分流',
      'ob.2.desc': 'yft / ytd / yld 进 stream/，vehicles、carvariations、carcols、handling 变成 data_file。content.xml、lang 语言包这类单机专用文件会被丢掉。',
      'ob.3.kicker': '03 — 安装',
      'ob.3.title': '丢进 resources，加一行 ensure',
      'ob.3.desc': '结果页会直接给出可复制的 ensure 行。资源名可以在队列里改，留空则按车包名自动生成。',
      'ob.4.kicker': '04 — 细节',
      'ob.4.title': '两个开关，少走弯路',
      'ob.4.desc': '「启用自带改装套件」会把 carvariations 的默认套件接回车包自带套件；「同时输出 zip」方便直接上传。加密 RPF 会明确报错，不会静默产出空资源。',
    },
    en: {
      'app.subtitle': 'GTA V vehicle packs → FiveM resources',
      'hero.line1': 'Turn packs',
      'hero.line2': 'into resources.',
      'hero.lede': 'Drop <code>.7z</code> <code>.zip</code> <code>dlc.rpf</code> — unwrap RPF, sort models, write fxmanifest.',
      'drop.title': 'Drop a vehicle pack',
      'drop.sub': 'or click to browse · folders work too',
      'drop.hint': '.7z · .zip · .rar · dlc.rpf',
      'drop.release': 'Release to queue',
      'drop.releaseSub': 'packs and folders only',
      'queue.title': 'Queue',
      'queue.count': '{n} task(s)',
      'queue.placeholder': 'auto name',
      'status.ready': 'ready',
      'status.running': 'working',
      'status.done': 'done',
      'status.error': 'failed',
      'opt.kits': 'Enable bundled mod kit',
      'opt.zip': 'Also write a zip',
      'btn.pick': 'Choose files',
      'btn.run': 'Convert',
      'btn.running': 'Converting…',
      'btn.back': '← Back',
      'btn.open': 'Open folder',
      'btn.openZip': 'Open zip',
      'btn.again': 'Convert another',
      'btn.copy': 'Copy',
      'btn.github': 'GitHub',
      'btn.copyInfo': 'Copy version info',
      'settings.title': 'Settings',
      'settings.out': 'Output folder',
      'settings.theme': 'Appearance',
      'settings.dark': 'Dark',
      'settings.light': 'Light',
      'settings.motion': 'Motion',
      'settings.motionSwitch': 'Interface motion',
      'settings.lang': 'Language',
      'settings.help': 'Help',
      'settings.guide': 'Show the intro again',
      'settings.change': 'Change',
      'about.author': 'Author',
      'about.license': 'License',
      'about.engine': 'Engine',
      'about.engineValue': 'RPF7 · fully local',
      'result.vehicles': 'Vehicles',
      'result.notes': 'Conversion log',
      'result.count': '{n}',
      'result.sub': '{s}s · {u} pack(s) · {size}',
      'stat.models': 'models',
      'stat.metas': 'meta files',
      'stat.vehicles': 'vehicles',
      'veh.noMeta': 'no vehicles.meta',
      'veh.empty': 'no vehicle detected',
      'toast.added': 'Added {n}',
      'toast.copied': 'Copied {x}',
      'toast.ensure': 'Copied the ensure line',
      'toast.lang': 'Language: English',
      'out.pick': 'Choose output folder',
      'out.label': 'Output folder',
      'ob.skip': 'Skip',
      'ob.prev': 'Back',
      'ob.next': 'Next',
      'ob.start': 'Get started',
      'ob.counter': '{i} / {n}',
      'ob.1.kicker': '01 — Input',
      'ob.1.title': 'Drop the pack in',
      'ob.1.desc': 'Accepts .7z / .zip / .rar / dlc.rpf, or a folder. Nested RPF containers are unwrapped recursively.',
      'ob.2.kicker': '02 — Convert',
      'ob.2.title': 'Models and config, sorted',
      'ob.2.desc': 'yft / ytd / yld go to stream/; vehicles, carvariations, carcols and handling become data_file entries. SP-only files such as content.xml and the lang packs are dropped.',
      'ob.3.kicker': '03 — Install',
      'ob.3.title': 'Drop into resources, add one ensure',
      'ob.3.desc': 'The result page hands you a copy-ready ensure line. You can rename the resource in the queue; leave it empty to auto-name after the pack.',
      'ob.4.kicker': '04 — Details',
      'ob.4.title': 'Two switches that save trouble',
      'ob.4.desc': '"Enable bundled mod kit" points carvariations back at the pack\'s own kit. "Also write a zip" is handy for uploads. Encrypted RPFs fail loudly instead of producing an empty resource.',
    },
  };

  function make(lang) {
    const table = DICT[lang] || DICT.zh;
    return function t(key, vars) {
      let s = table[key];
      if (s === undefined) s = DICT.zh[key] !== undefined ? DICT.zh[key] : key;
      if (vars) {
        for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
      }
      return s;
    };
  }

  /** Apply data-i18n / data-i18n-title / data-i18n-placeholder to the DOM. */
  function apply(rootEl, t) {
    const scope = rootEl || document;
    for (const el of scope.querySelectorAll('[data-i18n]')) {
      el.textContent = t(el.dataset.i18n);
    }
    for (const el of scope.querySelectorAll('[data-i18n-title]')) {
      el.title = t(el.dataset.i18nTitle);
    }
    for (const el of scope.querySelectorAll('[data-i18n-html]')) {
      el.innerHTML = t(el.dataset.i18nHtml);
    }
    for (const el of scope.querySelectorAll('[data-i18n-ph]')) {
      el.placeholder = t(el.dataset.i18nPh);
    }
  }

  const api = { DICT, make, apply, langs: ['zh', 'en'] };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ForgeI18n = api;
})(typeof self !== 'undefined' ? self : this);
