'use strict';
/** Engine regression test. `node scripts/selftest.js` */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { build } = require('./mkrpf');
const rpf = require('../src/rpf');
const meta = require('../src/meta');
const { convert, suggestName } = require('../src/convert');

let pass = 0;
function ok(name, fn) {
  try {
    fn();
    console.log('  ok   ' + name);
    pass++;
  } catch (e) {
    console.log('  FAIL ' + name + ' :: ' + e.message);
    process.exitCode = 1;
  }
}
async function okAsync(name, fn) {
  try {
    await fn();
    console.log('  ok   ' + name);
    pass++;
  } catch (e) {
    console.log('  FAIL ' + name + ' :: ' + e.message);
    process.exitCode = 1;
  }
}

const VM = (model) => `<CVehicleModelInfo__InitDataList><InitDatas><Item>
  <modelName>${model}</modelName><txdName>${model}</txdName>
  <handlingId>${model.toUpperCase()}</handlingId><audioNameHash>SADLER</audioNameHash>
  <layout>LAYOUT_STANDARD</layout></Item></InitDatas></CVehicleModelInfo__InitDataList>`;

function rsc7(version, payload) {
  const head = Buffer.alloc(16);
  head.write('RSC7', 0, 'latin1');
  head.writeUInt32LE(version, 4);
  head.writeUInt32LE(0x20000, 8);
  head.writeUInt32LE(0xd00e000a, 12);
  return Buffer.concat([head, Buffer.from(payload)]);
}

async function main() {
  console.log('\n[1] RPF7 round-trip');

  const payloadRaw = Buffer.from('hello rpf', 'utf8');
  const payloadXml = Buffer.from('<?xml version="1.0"?><root>' + 'x'.repeat(4000) + '</root>', 'utf8');
  const nested = build([{ name: 'inner.yft', data: Buffer.concat([Buffer.from('RSC7'), Buffer.alloc(2044, 7)]) }]);
  const archive = build([
    { name: 'plain.txt', data: payloadRaw },
    { name: 'big.xml', data: payloadXml, compress: true },
    { name: 'vehicles.rpf', data: nested },
  ]);

  ok('header parsed', () => {
    const p = rpf.parse(archive);
    assert.strictEqual(p.count, 4);
    assert.strictEqual(p.enc, 'OPEN');
  });

  ok('names resolved', () => {
    const p = rpf.parse(archive);
    // parse() only resolves the container it was given; nested paths come from walk()
    assert.deepStrictEqual([...p.paths.values()].sort(), ['big.xml', 'plain.txt', 'vehicles.rpf']);
  });

  ok('raw + deflate + nested content', () => {
    const got = new Map();
    rpf.walk(archive, (vpath, data) => got.set(vpath, data));
    assert.strictEqual(got.get('plain.txt').toString(), 'hello rpf');
    assert.strictEqual(got.get('big.xml').length, payloadXml.length);
    assert.strictEqual(got.get('vehicles.rpf/inner.yft').length, 2048);
  });

  console.log('\n[2] meta helpers');

  const carcols = `<CVehicleModelInfoVarGlobal>
  <Kits><Item><kitName>135_pack_modkit</kitName><id value="135" /><statMods /></Item></Kits>
  <Lights><Item><id value="928" /><name>pack</name></Item></Lights>
</CVehicleModelInfoVarGlobal>`;

  ok('carcols kits + lights', () => {
    const c = meta.carcols(carcols);
    assert.deepStrictEqual(c.kits, [{ name: '135_pack_modkit', id: 135 }]);
    assert.strictEqual(c.lights[0].id, 928);
  });

  ok('renumberKit keeps the rest of the name', () => {
    const r = meta.renumberKit(carcols, 135, 136);
    assert.strictEqual(r.newName, '136_pack_modkit');
    assert.ok(r.text.includes('<id value="136"'));
    assert.ok(!r.text.includes('<id value="135"'));
  });

  ok('setKitRef replaces the block', () => {
    const cv = '<Item><modelName>x</modelName><kits><Item>0_default_modkit</Item></kits></Item>';
    assert.ok(meta.setKitRef(cv, '136_pack_modkit').includes('<Item>136_pack_modkit</Item>'));
  });

  ok('vehicles parse', () => {
    const v = meta.vehicles(VM('foo'));
    assert.strictEqual(v[0].modelName, 'foo');
    assert.strictEqual(v[0].audioNameHash, 'SADLER');
  });

  ok('resource name suggestion', () => {
    assert.strictEqual(suggestName([{ name: '25silvercust' }, { name: '25silverppv' }], 'x.zip'), '25silver_pack');
    assert.strictEqual(suggestName([{ name: 'PM_Test' }], 'x.zip'), 'pm_test');
  });

  console.log('\n[3] Gen9 / Gen8 selection + common/data metas');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-gen-'));
  const enhanced = path.join(tmp, 'Enhanced', 'gentest');
  const legacy = path.join(tmp, 'Legacy', 'gentest');
  fs.mkdirSync(enhanced, { recursive: true });
  fs.mkdirSync(legacy, { recursive: true });

  // Enhanced: metas under data/, Gen9-looking resource
  fs.writeFileSync(
    path.join(enhanced, 'dlc.rpf'),
    build([
      { name: 'vehicles.meta', data: Buffer.from(VM('gentest'), 'utf8'), compress: true },
      { name: 'vehicles.rpf', data: build([{ name: 'gentest.ytd', data: rsc7(0x5, 'ENHANCED-ASSET') }]) },
    ]),
  );
  // Legacy: metas under common/data/levels/gta5, Gen8-looking resource
  fs.writeFileSync(
    path.join(legacy, 'dlc.rpf'),
    build([
      { name: 'vehicles.meta', data: Buffer.from(VM('gentest'), 'utf8'), compress: true },
      {
        // stock full copy of the base layout table — must NOT be shipped
        name: 'vehiclelayouts.meta',
        data: Buffer.from(
          '<CVehicleMetadataMgr><VehicleLayoutInfos>' +
            Array.from({ length: 300 }, (_, i) => `<Item><Name>LAYOUT_${i}</Name><Item/>`).join('') +
            '</VehicleLayoutInfos></CVehicleMetadataMgr>',
          'utf8',
        ),
        compress: true,
      },
      { name: 'vehicles.rpf', data: build([{ name: 'gentest.ytd', data: rsc7(0x0d, 'LEGACY-ASSET') }]) },
    ]),
  );

  const outDir = path.join(tmp, 'out');
  const sum = await convert({ inputPath: tmp, name: '' }, { outDir, makeZip: false }, () => {});

  await okAsync('only the Legacy unit survives', () => {
    assert.strictEqual(sum.units.length, 1);
    assert.strictEqual(sum.units[0].name, 'gentest');
    assert.ok(sum.notes.some((n) => n.includes('Gen9')), '缺少 Gen9 检测说明');
  });

  await okAsync('Legacy asset bytes win over Enhanced', () => {
    const ytd = fs.readFileSync(path.join(sum.outRoot, 'stream', 'gentest.ytd'));
    assert.ok(ytd.subarray(16).toString().includes('LEGACY-ASSET'), '取到了 Enhanced 的模型');
    assert.strictEqual(ytd.readUInt32LE(4), 0x0d);
  });

  await okAsync('meta found under common/data/levels/gta5', () => {
    assert.strictEqual(sum.stats.metas, 1);
    const man = fs.readFileSync(path.join(sum.outRoot, 'fxmanifest.lua'), 'utf8');
    assert.ok(man.includes("data_file 'VEHICLE_METADATA_FILE' 'data/vehicles.meta'"));
  });

  await okAsync('stock vehiclelayouts copy is skipped', () => {
    assert.strictEqual(sum.stats.metas, 1, '原版 vehiclelayouts 被写进了资源');
    assert.ok(sum.notes.some((n) => n.includes('vehiclelayouts')), '缺少 vehiclelayouts 跳过说明');
    assert.ok(!fs.existsSync(path.join(sum.outRoot, 'data', 'vehiclelayouts.meta')));
  });

  await okAsync('vehicle registered', () => {
    assert.strictEqual(sum.units[0].vehicles[0].modelName, 'gentest');
  });

  fs.rmSync(tmp, { recursive: true, force: true });

  console.log('\n[4] real pack regression');
  const REAL = 'D:\\car\\Patreon_25silveradoPack_Add-On\\Add-On';
  if (!fs.existsSync(REAL)) {
    console.log('  skip  样例包不存在（' + REAL + '）');
  } else {
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-test-'));
    const real = await convert({ inputPath: REAL, name: '' }, { outDir: out, makeZip: false }, () => {});
    ok('two units detected', () => assert.strictEqual(real.units.length, 2));
    ok('eight models', () => assert.strictEqual(real.stats.models, 8));
    ok('metas declared', () => assert.strictEqual(real.stats.metas, 8));
    ok('name from shared prefix', () => assert.strictEqual(real.resourceName, '25silver_pack'));
    ok('kit id conflict resolved', () => {
      assert.ok(real.notes.some((n) => n.includes('135') && n.includes('136')));
      const ppv = fs.readFileSync(path.join(real.outRoot, 'data', '25silverppv_carcols.meta'), 'utf8');
      assert.ok(ppv.includes('136_25silverppv_modkit'));
    });
    ok('stream files are RSC7', () => {
      const files = fs.readdirSync(path.join(real.outRoot, 'stream'));
      assert.strictEqual(files.length, 8);
      for (const f of files) {
        const head = fs.readFileSync(path.join(real.outRoot, 'stream', f)).subarray(0, 4).toString();
        assert.strictEqual(head, 'RSC7', f);
      }
    });
    ok('manifest has 8 data_file lines', () => {
      const m = fs.readFileSync(path.join(real.outRoot, 'fxmanifest.lua'), 'utf8');
      assert.strictEqual((m.match(/^data_file /gm) || []).length, 8);
    });
    fs.rmSync(out, { recursive: true, force: true });
  }

  console.log(`\n${pass} passed`);
}

main().catch((e) => {
  console.log('  FAIL fatal :: ' + (e && e.stack));
  process.exitCode = 1;
});
