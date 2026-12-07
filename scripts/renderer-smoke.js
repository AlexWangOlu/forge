(async () => {
  const problems = [];
  const dbg = window.__dbg;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);

  if (!dbg) {
    window.__smokeResult = { problems: ['__dbg 未暴露'], views: [] };
    return;
  }
  if (!window.api) problems.push('preload 桥未注入');
  else if (!window.api.hasWebUtils()) problems.push('webUtils 不可用：拖拽会拿不到路径');

  try {
    for (const v of dbg.viewIds) {
      dbg.setView(v);
      await wait(80);
      const el = document.querySelector(`.view[data-view="${v}"]`);
      if (!el || el.hidden) problems.push('视图不可见: ' + v);
    }

    /* ---- onboarding ---- */
    dbg.setView('home');
    dbg.onboarding.start();
    await wait(120);
    if (q('#onboard').hidden) problems.push('引导未打开');
    if (!q('#ob-title').textContent.trim()) problems.push('引导标题为空');
    if (q('#ob-count').textContent.trim() !== '1 / 4') problems.push('引导计数不对：' + q('#ob-count').textContent);
    if (!q('#ob-prev').disabled) problems.push('首步「上一步」应为禁用');

    for (let i = 0; i < 3; i++) {
      q('#ob-next').click();
      await wait(90);
    }
    if (q('#ob-count').textContent.trim() !== '4 / 4') problems.push('翻页计数不对：' + q('#ob-count').textContent);
    if (q('#ob-next-label').textContent.trim() !== '开始使用') problems.push('末步按钮文案不是「开始使用」');

    q('#ob-next').click();
    await wait(120);
    if (!q('#onboard').hidden) problems.push('引导未关闭');
    if (!dbg.S.cfg.onboarded) problems.push('引导完成状态未写入');

    q('#btn-guide').click();
    await wait(160);
    if (q('#onboard').hidden) problems.push('设置里的「重新查看」无效');
    q('#ob-skip').click();
    await wait(100);
    if (!q('#onboard').hidden) problems.push('跳过未关闭引导');

    /* ---- queue ---- */
    dbg.addPaths(['D:\\demo\\Patreon_25silveradoPack.zip']);
    await wait(70);
    if (document.querySelectorAll('.q-row').length !== 1) problems.push('队列行未渲染');
    const nameInput = q('.q-name-input');
    if (!nameInput) problems.push('资源名输入框缺失');
    else {
      nameInput.value = 'my_pack';
      nameInput.dispatchEvent(new Event('input'));
      if (dbg.S.jobs[0].name !== 'my_pack') problems.push('资源名输入未写入状态');
    }

    /* ---- i18n ---- */
    dbg.applyLang('en');
    await wait(90);
    if (q('#btn-run span').textContent.trim() !== 'Convert') problems.push('英文界面未生效：' + q('#btn-run span').textContent);
    if (!q("#drop-title").textContent.includes("vehicle pack")) problems.push("英文拖拽区未生效");
    if (document.documentElement.lang !== 'en') problems.push('html lang 未切换');
    dbg.applyLang('zh');
    await wait(90);
    if (q('#btn-run span').textContent.trim() !== '开始转换') problems.push('切回中文失败：' + q('#btn-run span').textContent);

    /* ---- result ---- */
    const demo = {
      resourceName: '25silver_pack',
      mode: 'vehicle',
      elapsed: '2.4',
      outRoot: 'D:\\demo\\out\\25silver_pack',
      zipPath: null,
      units: [
        {
          name: '25silvercust',
          models: 4,
          metas: 4,
          vehicles: [{ modelName: '25silvercust', audioNameHash: 'SADLER', layout: 'LAYOUT_BISON' }],
        },
        {
          name: '25silverppv',
          models: 4,
          metas: 4,
          vehicles: [{ modelName: '25silverppv', audioNameHash: 'SADLER', layout: 'LAYOUT_BISON' }],
        },
      ],
      stats: { models: 8, metas: 8, modelSize: '40.1 MB' },
      notes: ['套件 id 撞号：`25silverppv` 的 135 → 136（自动让号）'],
      warnings: [],
    };
    dbg.showResult(demo);
    await wait(120);

    if (q('#res-name').textContent !== '25silver_pack') problems.push('结果页资源名错误');
    if (document.querySelectorAll('.veh-row').length !== 2) problems.push('车辆行数量不对');
    if (document.querySelectorAll('.stat').length !== 3) problems.push('统计卡数量不对');
    if (!q('#res-notes').textContent.includes('136')) problems.push('转换记录未渲染');
    if (q('#res-ensure').textContent.trim() !== 'ensure 25silver_pack') problems.push('ensure 行错误');

    /* ---- mode tabs ---- */
    dbg.applyMode('clothing', false);
    await wait(60);
    if (!q('#opt-kits-wrap').hidden) problems.push('服装模式下改装套件开关应隐藏');
    if (!q('#drop-hint').textContent.includes('.ydd')) problems.push('服装模式拖拽提示未切换：' + q('#drop-hint').textContent);
    dbg.applyMode('vehicle', false);
    await wait(60);
    if (q('#opt-kits-wrap').hidden) problems.push('车辆模式下改装套件开关应可见');

    /* ---- ELS result ---- */
    dbg.showResult({
      ...demo,
      mode: 'vehicle',
      els: { files: [{ model: '25silverppv', file: 'els/25silverppv.xml', lights: 'primary 4 (red/blue)' }], vcfLua: 'els/vcf.lua', install: 'els/INSTALL.md' },
    });
    await wait(100);
    if (q('#res-els-wrap').hidden) problems.push('ELS 区块未显示');
    if (!q('#res-els').textContent.includes('primary 4')) problems.push('ELS 灯光摘要未渲染');
    if (!q('#res-cloth-wrap').hidden) problems.push('车辆结果不应显示服装区块');

    /* ---- clothing result ---- */
    dbg.applyLang('en');
    await wait(60);
    dbg.showResult({
      resourceName: 'mp_m_eup_cloth',
      mode: 'clothing',
      elapsed: '1.2',
      outRoot: 'D:\\demo\\out\\mp_m_eup_cloth',
      units: [],
      clothing: {
        drawables: 5,
        textures: 7,
        droppedMeta: 2,
        collections: [{ gender: 'male', name: 'mp_m_freemode_01_mp_m_eup', count: 4 }],
        components: [
          { gender: 'male', n: 11, name: 'tops', count: 4 },
          { gender: 'male', n: 4, name: 'legs', count: 2 },
        ],
      },
      stats: { models: 12, metas: 0, modelSize: '180 MB' },
      notes: [],
      warnings: [],
    });
    await wait(100);
    if (q('#res-els-wrap').hidden !== true) problems.push('服装结果不应显示 ELS 区块');
    if (q('#res-cloth-wrap').hidden) problems.push('服装区块未显示');
    if (!q('#res-cloth').textContent.includes('tops')) problems.push('服装槽位未渲染');
    if (q('#res-vehicles-wrap').hidden !== true) problems.push('服装结果不应显示车辆列表');
    if (q('#res-ensure').textContent.trim() !== 'ensure mp_m_eup_cloth') problems.push('服装 ensure 行错误');
    dbg.applyLang('zh');
    await wait(60);

    /* ---- final state for screenshot ---- */
    dbg.applyMode('clothing', false);
    dbg.applyLang('zh');

    /* ---- settings + about ---- */
    q('#btn-settings').click();
    await wait(140);
    if (q('#sheet').hidden) problems.push('设置抽屉未打开');
    if (q('#about-ver').textContent.trim() === '—') problems.push('关于区版本未填充');
    if (!q('.about').textContent.includes('oulu')) problems.push('关于区缺少作者');
    q('#btn-sheet-close').click();
    await wait(120);
    if (!q('#sheet').hidden) problems.push('设置抽屉未关闭');

    const themeBtn = document.querySelector('#cfg-theme button[data-theme="light"]');
    q('#btn-settings').click();
    await wait(80);
    themeBtn.click();
    await wait(80);
    if (document.documentElement.dataset.theme !== 'light') problems.push('主题切换未生效');
    document.querySelector('#cfg-theme button[data-theme="dark"]').click();
    q('#btn-sheet-close').click();

    dbg.showResult(demo);
    await wait(60);
  } catch (e) {
    problems.push('driver: ' + ((e && e.stack) || e));
  }

  window.__smokeResult = { problems, views: dbg.viewIds };
})();
