#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*)<\/script>/);
if (!m) { console.error('FAIL - no script found'); process.exit(1); }
// Extract only the pure-logic part (before UI) and evaluate with module shim
const logic = m[1].split('/* ---------- UI ---------- */')[0];
const mod = { exports: {} };
new Function('module', 'exports', logic)(mod, mod.exports);
const A = mod.exports;
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  ok - ' + name); } else { fail++; console.log('  FAIL - ' + name); } }

// i18n alignment
const langs = Object.keys(A.I18N);
const base = Object.keys(A.I18N['zh-HK']).sort().join(',');
ok(langs.length === 3, 'three languages present');
langs.forEach(l => ok(Object.keys(A.I18N[l]).sort().join(',') === base, 'i18n keys aligned: ' + l));
langs.forEach(l => ok(Object.values(A.I18N[l]).every(v => typeof v === 'string' && v.length > 0), 'no empty strings: ' + l));

// sheet generation
const demo = A.demoState('zh-HK');
const lines = A.sheetLines(demo.entries[0], 'zh-HK');
ok(lines.join(' ').includes('陳婆婆'), 'sheet includes elder name');
ok(lines.join(' ').includes('182183') === false, 'sheet does not invent hotline');
ok(A.sheetLines(demo.entries[1], 'en').join(' ').includes('Bring'), 'clinic sheet in English');
ok(A.sheetLines(demo.entries[0], 'zh-CN').join(' ').includes('服药'), 'sheet in Simplified Chinese');

// backup roundtrip
const rt = A.validateImport(A.exportData(demo));
ok(rt && rt.entries.length === demo.entries.length, 'backup roundtrip entries');
ok(rt && rt.card.familyName === demo.card.familyName, 'backup roundtrip card');
ok(A.validateImport({ nope: 1 }) === null, 'invalid import rejected');
ok(A.validateImport(null) === null, 'null import rejected');

// sanitize
const dirty = A.sanitizeEntry({ type: 'hacked', elder: 'x'.repeat(9999), meds: { morning: 'taken', noon: 'evil' }, spirit: 'diagnosed' });
ok(dirty.type === 'daily', 'unknown template falls back to daily');
ok(dirty.elder.length <= 4000, 'long fields truncated');
ok(dirty.meds.morning === 'taken' && dirty.meds.noon === '', 'med values whitelisted');
ok(dirty.spirit === '', 'status values whitelisted');

// partner backup parsing (CareMate / Elder Med Card shapes)
const p = A.parsePartnerBackup({ app: 'CareMateHK', elders: [{ name: '測試婆婆' }], appointments: [{ date: '2099-01-01', hospital: '示範醫院', dept: '內科' }], meds: [{ name: '示範藥甲' }, { name: '示範藥乙' }] });
ok(p.elder === '測試婆婆', 'partner elder parsed');
ok(p.nextAppt.includes('2099-01-01') && p.nextAppt.includes('示範醫院'), 'partner appointment parsed');
ok(p.medNote.includes('示範藥甲'), 'partner meds parsed');
const p2 = A.parsePartnerBackup({ random: true });
ok(!p2.elder && !p2.nextAppt && !p2.medNote, 'unknown partner file yields empty');
ok(!A.parsePartnerBackup(null).elder, 'null partner file safe');

// integrity
ok(A.integrityCheck(demo) === 0, 'demo integrity ok');
ok(A.integrityCheck({ entries: [{ id: 'x' }] }) === 1, 'malformed entry detected');

// no ads / no tracking / no external calls in app code
ok(!/adsbygoogle|googletagmanager|google-analytics|facebook\.net|doubleclick/i.test(html), 'no ad/tracker code');
ok(!/fetch\(\s*['"]https?:/i.test(html), 'no external fetch calls');
ok(html.includes('182183'), 'carer hotline present');
ok(html.includes('tel:999'), '999 link present');
ok(!/api[_-]?key\s*[:=]\s*['"][A-Za-z0-9]/i.test(html), 'no embedded API key');

// version consistency
const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
ok(v.version === A.APP_VERSION, 'version.json matches APP_VERSION');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
ok(manifest.icons.length >= 3, 'manifest icons present');
manifest.icons.forEach(i => ok(fs.existsSync(path.join(ROOT, i.src)), 'icon exists: ' + i.src));
ok(fs.existsSync(path.join(ROOT, 'LICENSE')), 'LICENSE exists');
ok(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8').includes('MIT License'), 'MIT license text');

console.log(`\n${pass}/${pass + fail} unit tests passed`);
process.exit(fail ? 1 : 0);
