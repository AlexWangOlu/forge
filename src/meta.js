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

module.exports = { read, write, vehicles, handling, carvariations, carcols, renumberKit, setKitRef };
