'use strict';
/** Lightweight readers / patchers for GTA V .meta XML.
 *  These files are machine-generated and flat enough that targeted
 *  regex + adjacency lookups are safer than a full DOM round-trip
 *  (which would reformat and risk changing semantics). */

const BOM = '\uFEFF';

function stripBom(s) {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

function read(buf) {
  const s = buf.toString('utf8');
  return { text: stripBom(s), hadBom: s.charCodeAt(0) === 0xfeff };
}

function write(text, hadBom) {
  return Buffer.from((hadBom ? BOM : '') + text, 'utf8');
}

function vehicles(text) {
  const out = [];
  const re = /<modelName>([^<]+)<\/modelName>/g;
  let m;
  while ((m = re.exec(text))) {
    const start = Math.max(0, m.index - 1200);
    const seg = text.slice(start, m.index + 1400);
    const pick = (tag) => {
      const r = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(seg);
      return r ? r[1].trim() : null;
    };
    out.push({
      modelName: m[1].trim(),
      txdName: pick('txdName'),
      handlingId: pick('handlingId'),
      audioNameHash: pick('audioNameHash'),
      layout: pick('layout'),
      gameName: pick('gameName'),
      make: pick('vehicleMakeName'),
    });
  }
  return out;
}

function handling(text) {
  const out = [];
  const re = /<handlingName>([^<]+)<\/handlingName>/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1].trim());
  return out;
}

function carvariations(text) {
  const out = [];
  const re = /<modelName>([^<]+)<\/modelName>/g;
  let m;
  while ((m = re.exec(text))) {
    const seg = text.slice(m.index, m.index + 2500);
    const kitsBlock = /<kits>([\s\S]*?)<\/kits>/.exec(seg);
    const kits = kitsBlock
      ? Array.from(kitsBlock[1].matchAll(/<Item>([^<]+)<\/Item>/g)).map((x) => x[1].trim())
      : [];
    const light = /<lightSettings value="(\d+)"/.exec(seg);
    const siren = /<sirenSettings value="(\d+)"/.exec(seg);
    out.push({
      modelName: m[1].trim(),
      kits,
      lightSettings: light ? Number(light[1]) : null,
      sirenSettings: siren ? Number(siren[1]) : null,
    });
  }
  return out;
}

function carcols(text) {
  const kits = [];
  const kitRe = /<kitName>([^<]+)<\/kitName>/g;
  let m;
  while ((m = kitRe.exec(text))) {
    const after = text.slice(m.index, m.index + 300);
    const id = /<id value="(\d+)"/.exec(after);
    if (id) kits.push({ name: m[1].trim(), id: Number(id[1]) });
  }
  const lights = [];
  const lightsStart = text.indexOf('<Lights>');
  if (lightsStart >= 0) {
    const lightsEnd = text.indexOf('</Lights>', lightsStart);
    const seg = text.slice(lightsStart, lightsEnd > 0 ? lightsEnd : text.length);
    for (const mm of seg.matchAll(/<id value="(\d+)"/g)) {
      const after = seg.slice(mm.index, mm.index + 220);
      const name = /<name>([^<]*)<\/name>/.exec(after);
      lights.push({ id: Number(mm[1]), name: name ? name[1].trim() : null });
    }
  }
  return { kits, lights };
}

/** Re-number a kit: rewrites the numeric prefix in kitName and the very
 *  next <id value> after it. Returns { text, oldName, newName }. */
function renumberKit(text, oldId, newId) {
  const re = new RegExp(`<kitName>(\\d+)_([^<]+)</kitName>`, 'g');
  let m;
  while ((m = re.exec(text))) {
    if (Number(m[1]) !== oldId) continue;
    const oldName = `${m[1]}_${m[2]}`;
    const newName = `${newId}_${m[2]}`;
    const afterIdx = m.index + m[0].length;
    const tail = text.slice(afterIdx, afterIdx + 300);
    const idMatch = /<id value="(\d+)"/.exec(tail);
    if (!idMatch) continue;
    const newTail = tail.replace(/<id value="\d+"/, `<id value="${newId}"`);
    let out = text.slice(0, m.index) + `<kitName>${newName}</kitName>` + newTail + text.slice(afterIdx + 300);
    return { text: out, oldName, newName };
  }
  return { text, oldName: null, newName: null };
}

/** Point a vehicle's <kits> block at a specific kit name. */
function setKitRef(text, kitName) {
  const re = /<kits>([\s\S]*?)<\/kits>/;
  if (!re.test(text)) return text;
  return text.replace(re, `<kits>\n        <Item>${kitName}</Item>\n      </kits>`);
}

/** Set <sirenSettings value="0"/> for the given models. ELS cars get their
 *  lights from extras driven by the script; a leftover native siren setting
 *  makes the game flash them too, which shows as doubled or stuck lights. */
function zeroSiren(text, modelNames) {
  const want = new Set((modelNames || []).map((m) => String(m).toLowerCase()));
  // A plain lazy match dies on the first nested </Item> (<colors><Item>…), so
  // walk the depth ourselves: a model's block ends at the </Item> that brings
  // the depth back to zero. Patches are applied in place — rebuilding a block
  // would re-serialise <indices> content and mangle it.
  const patches = [];
  const token = /<Item>|<\/Item>/g;
  let depth = 0;
  let blockStart = -1;
  let t;
  while ((t = token.exec(text))) {
    if (t[0] === '<Item>') {
      if (depth === 0) blockStart = t.index;
      depth++;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth !== 0) continue;
      const blockEnd = t.index;
      const body = text.slice(blockStart + '<Item>'.length, blockEnd);
      const nameMatch = /<modelName>([^<]+)<\/modelName>/.exec(body);
      if (nameMatch && want.has(nameMatch[1].trim().toLowerCase())) {
        const sirenRe = /<sirenSettings\s+value="([^"]*)"\s*\/>/g;
        let s;
        while ((s = sirenRe.exec(body))) {
          if (s[1].trim() === '0') continue;
          const from = blockStart + '<Item>'.length + s.index;
          patches.push([from, from + s[0].length]);
        }
      }
      blockStart = -1;
    }
  }
  if (!patches.length) return { text, changed: false, count: 0 };
  let out = '';
  let i = 0;
  for (const [from, to] of patches.sort((a, b) => a[0] - b[0])) {
    out += text.slice(i, from) + '<sirenSettings value="0"/>';
    i = to;
  }
  out += text.slice(i);
  return { text: out, changed: true, count: patches.length };
}

module.exports = { read, write, vehicles, handling, carvariations, carcols, renumberKit, setKitRef, zeroSiren };
