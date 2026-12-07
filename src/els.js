'use strict';
/**
 * ELS (Emergency Lighting System) support.
 *
 * An ELS vehicle is not lit by carcols.meta at all: its light heads are model
 * extras, and an ELS script switches those extras on and off. The script finds
 * a car by looking for a VCF (Vehicle Configuration File) named after the spawn
 * name, so "install and it works" means exactly two things for us:
 *
 *   1. keep the pack's VCF and put it where the ELS script reads it;
 *   2. make sure the model doesn't get native siren lighting on top of the
 *      script's extras (that combination gives doubled / flickering lights).
 *
 * Everything else in a VCF (patterns, stages, siren tones) belongs to the
 * script, so we never rewrite it — a mangled VCF is worse than none.
 */

/** ELS groups, in the order ELS-FiveM drives them. `head`/`tail`/`warn` are
 *  the light stages; the rest are separate banks the player toggles. */
const GROUP_LABEL = {
  PRML: { stage: 'primary', side: null },
  SECL: { stage: 'secondary', side: null },
  WRNL: { stage: 'warning', side: 'left' },
  WRNR: { stage: 'warning', side: 'right' },
  WLL: { stage: 'alley', side: 'left' },
  WLR: { stage: 'alley', side: 'right' },
  TADF: { stage: 'takedown', side: 'front' },
  TDPL: { stage: 'turn', side: 'left' },
  TDPR: { stage: 'turn', side: 'right' },
  TRPL: { stage: 'trafficAdvisor', side: 'left' },
  TRPR: { stage: 'trafficAdvisor', side: 'right' },
};

const ELS_COLORS = new Set(['red', 'blue', 'amber', 'white', 'green']);

function unescapeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Pull every <ExtraXX .../> outside of <LightGroup> blocks. */
function readExtras(xml) {
  const extras = [];
  // cut the light groups out so ExtraNNN child tags aren't counted twice
  const stripped = xml.replace(/<LightGroup\b[\s\S]*?<\/LightGroup>/gi, '');
  const re = /<Extra(\d{1,2})\b([^>]*)\/?>/gi;
  let m;
  while ((m = re.exec(stripped))) {
    const id = Number(m[1]);
    if (!(id >= 1 && id <= 16)) continue;
    const attrs = m[2] || '';
    const attr = (k) => {
      const r = new RegExp(`${k}\\s*=\\s*"([^"]*)"`, 'i').exec(attrs);
      return r ? unescapeXml(r[1]).trim() : null;
    };
    const color = (attr('Color') || '').toLowerCase();
    extras.push({
      id,
      color: ELS_COLORS.has(color) ? color : null,
    });
  }
  return extras;
}

/** Read <LightGroup LightGroupType="..." ...> children. */
function readGroups(xml) {
  const groups = new Map();
  const re = /<LightGroup\b([^>]*)>([\s\S]*?)<\/LightGroup>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const head = m[1] || '';
    const typeRaw = /LightGroupType\s*=\s*"([^"]*)"/i.exec(head);
    if (!typeRaw) continue;
    const type = typeRaw[1].trim().toUpperCase();
    const extraRaw = /Extra\s*=\s*"([^"]*)"/i.exec(head);
    const headColor = (/Color\s*=\s*"([^"]*)"/i.exec(head) || [])[1] || '';
    const nums = [];
    if (extraRaw) {
      for (const n of extraRaw[1].split(/[,\s]+/)) {
        const v = Number(n);
        if (v >= 1 && v <= 16) nums.push(v);
      }
    }
    const items = [];
    const itemRe = /<Item\b([^>]*?)\/?>/gi;
    let im;
    while ((im = itemRe.exec(m[2]))) {
      const attrs = im[1] || '';
      const ex = /(?:Extra|ExtraId|ExtraID)\s*=\s*"(\d{1,2})"/i.exec(attrs);
      const col = (/Color\s*=\s*"([^"]*)"/i.exec(attrs) || [])[1] || '';
      const color = (/^#[0-9a-f]{6}$/i.test(col.trim()) ? col.trim() : col.toLowerCase());
      items.push({ extra: ex ? Number(ex[1]) : null, color: ELS_COLORS.has(color) ? color : null });
    }
    // Some VCFs list extras as bare numbers on separate lines
    if (!nums.length && !items.length) {
      const flat = (m[2].match(/\b(\d{1,2})\b/g) || []).map(Number).filter((v) => v >= 1 && v <= 16);
      nums.push(...flat.slice(0, 16));
    }
    keysOf(type).forEach((k) => {
      const prev = groups.get(k) || { extras: [], colors: [] };
      const fromItems = items.filter((i) => i.extra).map((i) => i.extra);
      const all = [...prev.extras, ...nums, ...fromItems].filter((v, i, a) => a.indexOf(v) === i);
      const cols = [...prev.colors];
      for (const it of items) if (it.color && !cols.includes(it.color)) cols.push(it.color);
      if (ELS_COLORS.has(String(headColor).toLowerCase()) && !cols.includes(headColor.toLowerCase())) {
        cols.push(headColor.toLowerCase());
      }
      groups.set(k, { extras: all, colors: cols });
    });
  }
  return groups;
}

/** WRNL means "warning left" only for the rear warning pair; some packs use
 *  WRNL/WRNR interchangeably. Keep the literal key, and alias the common ones
 *  so a pack that only writes WRNL still reports warning lights. */
function keysOf(type) {
  const out = [type];
  if (type === 'WRNL' || type === 'WRNR') out.push('WRN');
  if (type === 'WLL' || type === 'WLR') out.push('WL');
  if (type === 'TDPL' || type === 'TDPR') out.push('TDP');
  if (type === 'TRPL' || type === 'TRPR') out.push('TRP');
  return out.filter((v, i, a) => a.indexOf(v) === i);
}

/**
 * Parse a VCF.
 * @returns {{root:string, extras:Array, groups:Object, colors:string[], ok:boolean, error?:string}}
 */
function parse(text) {
  const xml = String(text || '');
  const rootMatch = /<([A-Za-z_][\w.-]*)[\s>]/.exec(xml);
  const root = rootMatch ? rootMatch[1] : null;
  const known = root && /^(vcfroot|vcf|VCF|ELS|els)$/i.test(root);
  const extras = readExtras(xml);
  const groups = readGroups(xml);
  const colors = [];
  for (const [k, g] of groups) {
    if (!/^(WRN|WLL|WLR|TDPL|TDPR|TRPL|TRPR)$/.test(k)) continue;
    for (const c of g.colors) if (!colors.includes(c)) colors.push(c);
  }
  for (const e of extras) if (e.color && !colors.includes(e.color)) colors.push(e.color);
  const ok = known || extras.length > 0 || groups.size > 0;
  return {
    root,
    extras,
    groups: Object.fromEntries(groups),
    colors,
    ok,
    error: ok ? undefined : 'not a VCF',
  };
}

/** Human readable light summary, e.g. "primary 4, warning 2 (red/blue)". */
function describe(parsed) {
  const parts = [];
  const order = ['PRML', 'SECL', 'WRNL', 'WRNR', 'WRN', 'WLL', 'WLR', 'WL', 'TADF', 'TDPL', 'TDPR', 'TDP', 'TRPL', 'TRPR', 'TRP'];
  const seen = new Set();
  for (const key of order) {
    const g = parsed.groups[key];
    if (!g || !g.extras.length) continue;
    const label = GROUP_LABEL[key] || GROUP_LABEL[Object.keys(GROUP_LABEL).find((k) => key.startsWith(k))] || { stage: key.toLowerCase(), side: null };
    const name = label.side ? `${label.stage}.${label.side}` : label.stage;
    if (seen.has(name)) continue;
    seen.add(name);
    parts.push(`${name} ${g.extras.length}`);
  }
  if (!parts.length && parsed.extras.length) parts.push(`extras ${parsed.extras.length}`);
  let out = parts.join(', ');
  if (parsed.colors.length) out += ` (${parsed.colors.join('/')})`;
  return out;
}

/** ELS-FiveM (and forks) read XML VCFs from <resource>/vcf/. */
function vcfLuaSnippet(fileNames) {
  const list = fileNames.map((n) => `    "${n}",`);
  return [
    '-- Paste these entries into ELS-FiveM/vcf.lua (inside vcf_files = { ... }).',
    '-- filename must match the spawn name, e.g. police3.xml -> model "police3".',
    'vcf_files = {',
    ...list,
    '}',
    '',
  ].join('\n');
}

module.exports = { parse, describe, vcfLuaSnippet, GROUP_LABEL };
