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

// v1.1 templates
ok(A.TEMPLATES.length === 7, 'seven templates');
ok(A.sanitizeEntry({type:'night',elder:'x'}).type === 'night', 'night template kept');
ok(A.sanitizeEntry({type:'helper',elder:'x'}).type === 'helper', 'helper template kept');
ok(A.sheetLines(A.sanitizeEntry({type:'discharge',elder:'陳婆婆'}),'zh-HK').join(' ').includes('出院'), 'discharge sheet label');

// v1.1 weekly summary
const wk = A.weeklySummary(demo.entries);
ok(wk.count === 2, 'weekly count');
ok(wk.rate === 67, 'weekly med rate 67%');
ok(wk.todos.length === 2 && wk.todos[0].text.includes('紙巾'), 'weekly open todos');
ok(A.weeklySummary([], undefined).count === 0, 'weekly empty safe');
ok(A.weeklySummary(demo.entries, '2030-01-01').count === 0, 'weekly excludes old entries');

// v1.1 QR relay
const short = A.blankEntry('daily'); short.elder='陳婆婆'; short.from='大女'; short.to='細仔'; short.watch='夜晚陪去廁所'; short.todos='買紙巾|尿片';
const payload = A.encodeEntryForQr(short);
const dec = A.decodeEntryFromQr(payload);
ok(dec && dec.elder === '陳婆婆' && dec.watch.includes('夜晚'), 'qr payload roundtrip');
ok(dec && dec.todos.includes('買紙巾|尿片'), 'qr pipe escaping roundtrip');
ok(!!A.qrEncode(A.qrUrlForEntry(short)), 'qr short sheet encodes');
ok(A.qrEncode('A'.repeat(400)) === null, 'qr oversize returns null (honest too-long)');
ok(A.decodeEntryFromQr('!!!not-base64!!!') === null, 'qr garbage rejected');
const longE = A.blankEntry('daily'); longE.elder='陳婆婆'; longE.watch='長'.repeat(300);
ok(A.qrEncode(A.qrUrlForEntry(longE)) === null, 'qr long sheet too long detected');

// v1.1 roster roundtrip
const withRoster = A.defaultState(); withRoster.roster.mon.morning='大女'; withRoster.roster.sun.evening='細仔';
const rtRoster = A.validateImport(A.exportData(withRoster));
ok(rtRoster.roster.mon.morning === '大女' && rtRoster.roster.sun.evening === '細仔', 'roster backup roundtrip');


// v1.2 compact QR
const comp = A.compactQrForEntry(demo.entries[0]);
ok(!!comp && !!A.qrEncode(comp.url), 'compact QR fits capacity for demo sheet');
ok(comp.url.length < A.qrUrlForEntry(demo.entries[0]).length, 'compact QR shorter than full');
const cdec = A.decodeEntryFromQr(comp.url.split('#s=')[1]);
ok(cdec && cdec.compactPreview === true, 'compact preview flagged');
ok(cdec && cdec.elder === demo.entries[0].elder && cdec.from === demo.entries[0].from, 'compact core fields roundtrip');
ok(cdec && cdec.meds.morning === 'taken' && cdec.spirit === 'good', 'compact status/meds roundtrip');
ok(cdec && cdec.watch.length > 0 && demo.entries[0].watch.startsWith(cdec.watch), 'compact watch carried (maybe shortened)');
ok(comp.omitted.includes('food') && comp.omitted.includes('todos'), 'compact omitted fields reported');
const typical = A.blankEntry('daily'); typical.elder='陳婆婆'; typical.from='大女'; typical.to='細仔';
typical.spirit='good'; typical.meds.morning='taken'; typical.watch='夜晚起身去廁所要陪';
const comp2 = A.compactQrForEntry(typical);
ok(!!comp2 && !!A.qrEncode(comp2.url) && comp2.omitted.length === 0, 'typical sheet compact QR fits, nothing omitted');
const huge = A.blankEntry('daily'); huge.elder='陳'.repeat(30); huge.from='大'.repeat(20); huge.to='細'.repeat(20); huge.watch='長'.repeat(200);
const comp3 = A.compactQrForEntry(huge);
ok(!!comp3 && !!A.qrEncode(comp3.url), 'compact QR adapts watch length to fit');
ok(comp3.omitted.includes('watch'), 'watch truncation reported in omitted');
ok(A.decodeEntryFromQr(A.encodeEntryForQr(demo.entries[0])).id === demo.entries[0].id, 'full QR carries entry id');

// v1.2 ack confirmation
const ack = A.decodeAck('已確認接手 ACK:' + A.encodeAck(demo.entries[0], '細仔', '2026-12-20T18:00'));
ok(!!ack && ack.by === '細仔' && ack.elder === demo.entries[0].elder, 'ack text roundtrip');
const ackLink = A.decodeAck('https://example.invalid/#a=' + A.encodeAck(demo.entries[0], '細仔', '2026-12-20T18:00'));
ok(!!ackLink && ackLink.by === '細仔', 'ack link roundtrip');
const ackEntries = JSON.parse(JSON.stringify(demo.entries));
ok(!!A.applyAck(ackEntries, ack) && ackEntries[0].ackBy === '細仔', 'ack applied by id');
const suffixAck = A.decodeAck('ACK:' + A.encodeAck(cdec, '細仔', '2026-12-20T18:00'));
const suffixEntries = JSON.parse(JSON.stringify(demo.entries));
ok(!!A.applyAck(suffixEntries, suffixAck), 'ack from compact QR matches by id suffix');
ok(A.applyAck(JSON.parse(JSON.stringify(demo.entries)), {id:'nope',elder:'不存在',datetime:'2020-01-01T00:00',by:'x',at:''}) === null, 'ack unknown entry not applied');
ok(A.decodeAck('hello world') === null, 'ack garbage rejected');
const ackRt = A.validateImport(A.exportData({entries: ackEntries, card:{}, customFields:[], roster:A.blankRoster()}));
ok(ackRt.entries[0].ackBy === '細仔', 'ack survives backup roundtrip');

// v1.2 ICS export
const roster2 = A.blankRoster(); roster2.mon.morning='大女'; roster2.sun.evening='細仔';
const labels = {roster:'輪值班表', morning:'早班', noon:'午班', evening:'晚班'};
const ics = A.buildRosterIcs(roster2, labels, '2026-12-21', 4);
ok(ics.startsWith('BEGIN:VCALENDAR') && ics.includes('END:VCALENDAR'), 'roster ICS wrapper');
ok((ics.match(/BEGIN:VEVENT/g)||[]).length === 8, 'roster ICS 2 shifts x 4 weeks');
ok(ics.includes('TRIGGER:-PT15M'), 'roster ICS 15-min reminder');
ok(ics.includes('SUMMARY:輪值班表（早班）'), 'roster ICS generic title, no health data');
ok(!ics.includes('陳婆婆'), 'roster ICS contains no elder name');
ok(ics.includes('\r\n'), 'roster ICS CRLF line endings');
ok(A.buildRosterIcs(A.blankRoster(), labels) === null, 'empty roster ICS null (honest)');
const apptIcs = A.buildApptIcs('覆診安排', '2026-12-29', '10:00', '陳婆婆');
ok(!!apptIcs && apptIcs.includes('DTSTART:20261229T100000') && apptIcs.includes('TRIGGER:-PT15M'), 'appointment ICS format');
ok(A.buildApptIcs('x', '29/12/2026', '10:00', '') === null, 'appointment ICS bad date rejected');
const parsedAppt = A.parseApptDate('2026-12-29 上午 10:00 示範醫院');
ok(parsedAppt.date === '2026-12-29' && parsedAppt.time === '10:00', 'appointment date parsed from text');

// v1.2 tutorial i18n present in all languages
['tabLearn','learnStep1','faq1q','faq5a','qrCompactBtn','ackBtn','rosterIcsBtn','printFooter'].forEach(k=>{
  ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v1.2 string present all langs: '+k);
});


// v1.3 multi-elder migration + filtering
const legacy = {entries:[
  {id:'a1',type:'daily',datetime:'2026-12-20T09:00',elder:'陳婆婆',from:'大女',to:'細仔'},
  {id:'a2',type:'daily',datetime:'2026-12-20T10:00',elder:'李伯伯',from:'大女',to:'細仔'}],
  card:{},customFields:[],roster:A.blankRoster()};
legacy.roster.mon.morning='大女';
const migrated = A.validateImport(JSON.parse(JSON.stringify(legacy)));
ok(migrated.elders.length === 2, 'legacy migration creates elder profiles');
ok(migrated.entries.every(e=>e.elderId), 'legacy entries get elderId, none lost');
ok(A.entriesForElder(migrated, migrated.elders[0].id).length === 1, 'entries filtered per elder');
ok(migrated.rosters[migrated.elders[0].id].mon.morning === '大女', 'legacy roster kept for first elder');
const multiRt = A.validateImport(A.exportData(migrated));
ok(multiRt.elders.length === 2 && multiRt.entries.length === 2, 'multi-elder backup roundtrip');
ok(A.demoState('zh-HK').elders[0].name.includes('陳婆婆'), 'demo elder profile');
ok(A.entriesForElder(A.demoState('zh-HK'),'elder1').length === 2, 'demo entries belong to elder1');

// v1.3 shift swaps
const swapRoster = A.blankRoster(); swapRoster.mon.morning='大女';
const swapLabels = {roster:'輪值班表', morning:'早班', noon:'午班', evening:'晚班', swap:'換班'};
const swaps = [{id:'s1',elderId:'elder1',date:'2026-12-21',shift:'morning',from:'大女',to:'細仔',reason:'返工'}];
const swapIcs = A.buildRosterIcs(swapRoster, swapLabels, '2026-12-21', 1, swaps);
ok(swapIcs.includes('細仔') && swapIcs.includes('換班'), 'roster ICS uses swapped carer');
ok(!swapIcs.includes('DESCRIPTION:大女'), 'roster ICS swapped-out carer replaced');
ok(A.sanitizeSwap({date:'21/12',shift:'morning',to:'x'}) === null, 'swap bad date rejected');
ok(A.sanitizeSwap({date:'2026-12-21',shift:'bogus',to:'細仔'}).shift === 'morning', 'swap shift whitelisted');
ok(A.weeklySummary([], undefined, swaps).swapCount === 0, 'weekly swap count excludes out-of-week');
const todaySwap = [{id:'s2',elderId:'elder1',date:new Date().toISOString().slice(0,10),shift:'noon',from:'a',to:'b'}];
ok(A.weeklySummary([], undefined, todaySwap).swapCount === 1, 'weekly swap count in week');
const swapRt = A.validateImport(A.exportData(Object.assign(A.defaultState(),{entries:[],swaps:swaps})));
ok(swapRt.swaps.length === 1 && swapRt.swaps[0].to === '細仔', 'swaps backup roundtrip');

// v1.3 strings
['elderManage','pinTitle','pinWrong','swapTitle','faq6q','faq7a'].forEach(k=>{
  ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v1.3 string present all langs: '+k);
});
ok(A.validPin('1234') && A.validPin('123456') && !A.validPin('123') && !A.validPin('12a4'), 'PIN format validation');

// v1.1 encrypted backup (async)
(async () => {
  const enc = await A.encryptBackup(A.exportData(demo), 'correct-horse-1');
  ok(enc.encrypted === true && enc.kdf === 'PBKDF2-SHA256', 'encrypted backup format');
  ok(!JSON.stringify(enc).includes('陳婆婆'), 'ciphertext hides elder name');
  const back = await A.decryptBackup(enc, 'correct-horse-1');
  ok(A.validateImport(back).entries.length === demo.entries.length, 'encrypted roundtrip');
  let wrongCaught = false;
  try { await A.decryptBackup(enc, 'wrong-password'); } catch (e) { wrongCaught = true; }
  ok(wrongCaught, 'wrong password rejected');
  let plainCaught = false;
  try { await A.decryptBackup({hello:1}, 'whatever1'); } catch (e) { plainCaught = true; }
  ok(plainCaught, 'non-encrypted file rejected by decrypt');
  // v1.3 PIN QR
  const pinPayload = A.encodeCompactForQr(demo.entries[0]);
  const protectedPayload = await A.pinProtectPayload(pinPayload, '2468');
  ok(!protectedPayload.includes('陳婆婆'), 'PIN ciphertext hides elder name');
  ok(await A.pinUnprotectPayload(protectedPayload, '2468') === pinPayload, 'PIN roundtrip');
  let pinWrongCaught = false;
  try { await A.pinUnprotectPayload(protectedPayload, '9999'); } catch (e) { pinWrongCaught = true; }
  ok(pinWrongCaught, 'wrong PIN rejected, no content');
  const pinQr = await A.pinQrUrlForEntry(demo.entries[0], undefined, '2468', true);
  ok(!!pinQr && !!A.qrEncode(pinQr.url), 'PIN compact QR fits capacity for demo sheet');
  ok(pinQr.url.includes('#p='), 'PIN QR uses protected hash');
  const pinPlain = await A.pinUnprotectPayload(pinQr.url.split('#p=')[1], '2468');
  const pinDec = A.decodeEntryFromQr(pinPlain);
  ok(!!pinDec && pinDec.elder === demo.entries[0].elder, 'PIN QR decodes after unlock');
  const mini = A.blankEntry('daily'); mini.elder='陳婆婆'; mini.to='細仔';
  const pinFull = await A.pinQrUrlForEntry(mini, undefined, '2468', false);
  ok(!!pinFull && !!A.qrEncode(pinFull.url), 'PIN full QR fits for minimal sheet');
  ok(await A.pinQrUrlForEntry(demo.entries[0], undefined, '2468', false) === null, 'PIN full QR too long returns null (honest)');
  let badPinCaught = false;
  try { await A.pinProtectPayload(pinPayload, '12'); } catch (e) { badPinCaught = true; }
  ok(badPinCaught, 'short PIN rejected');
  console.log(`\n${pass}/${pass + fail} unit tests passed`);
  process.exit(fail ? 1 : 0);
})();
