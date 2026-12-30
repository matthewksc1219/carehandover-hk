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


// v1.4 photo attachments (pure logic + memory store mock)
ok(A.MAX_PHOTOS_PER_ENTRY === 4, 'photo limit is 4 per entry');
ok(A.photoTargetSize(4000, 3000).w === 1280 && A.photoTargetSize(4000, 3000).h === 960, 'photo compress downscales to 1280');
ok(A.photoTargetSize(800, 600).w === 800, 'small photo not upscaled');
ok(A.photoTargetSize(600, 4000).h === 1280, 'portrait photo capped');
let photos = [];
for (let i = 0; i < 4; i++) photos = A.addPhotoMeta(photos, {id:'p'+i, entryId:'e1', name:'a.jpg', size:1000});
ok(photos.length === 4 && !A.canAddPhoto(photos, 'e1'), 'fifth photo refused');
ok(A.addPhotoMeta(photos, {id:'p9', entryId:'e1', size:10}) === null, 'add beyond limit returns null');
ok(A.canAddPhoto(photos, 'e2'), 'other entry can still add photos');
ok(A.sanitizePhotoMeta({id:'x', entryId:'e1', size:A.PHOTO_MAX_BYTES + 1}) === null, 'oversize photo meta rejected');
ok(A.sanitizePhotoMeta({entryId:'e1'}) === null, 'photo meta without id rejected');
ok(A.photoUsageBytes(photos) === 4000 && A.formatBytes(1536) === '1.5 KB', 'photo usage bytes + format');
ok(A.removePhotoMeta(photos, 'p0').length === 3, 'photo remove');
const photoEntry = A.blankEntry('daily'); photoEntry.elder = '陳婆婆'; photoEntry.photoCount = 2;
ok(A.sheetLines(photoEntry, 'zh-HK').join(' ').includes('附件相片 2 張'), 'sheet notes photo count only');
ok(!A.encodeEntryForQr(photoEntry).includes('photo') && !A.encodeEntryForQr(photoEntry).includes('data:image'), 'QR payload has no photo data');
ok(A.sanitizeEntry({elder:'x', photoCount:99, prep:{slip:true, evil:true}}).photoCount === 4, 'photoCount clamped');
ok(A.sanitizeEntry({elder:'x', prep:{slip:true}}).prep.slip === true, 'prep checklist sanitized');
ok(A.demoState('zh-HK').entries.every(e => !e.photoCount), 'demo has no real photos');

// v1.4 appointment countdown
ok(A.apptCountdown('2026-12-23 10:00 示範醫院', '2026-12-20').days === 3, 'countdown 3 days');
ok(A.apptCountdown('2026-12-20', '2026-12-20').kind === 'today', 'countdown today');
ok(A.apptCountdown('2026-12-21', '2026-12-20').kind === 'tomorrow', 'countdown tomorrow');
ok(A.apptCountdown('2026-12-18', '2026-12-20').days === -2, 'countdown past');
ok(A.apptCountdown('下星期二', '2026-12-20') === null, 'countdown needs a real date');
const apptEntries = [{nextAppt:'2026-12-25 10:00'}, {nextAppt:'2026-12-22 09:00'}, {nextAppt:'2026-12-01'}];
ok(A.nextAppointment(apptEntries, '2026-12-20').date === '2026-12-22', 'next appointment picks soonest future');
ok(A.nextAppointment([{nextAppt:'2026-12-01'}], '2026-12-20').kind === 'past', 'past appointment shown as passed');

// v1.4 copy last week swaps + roster templates
const lastWeek = [
  {id:'s1', elderId:'elder1', date:'2026-12-15', shift:'morning', from:'大女', to:'細仔', reason:'返工'},
  {id:'s2', elderId:'elder1', date:'2026-12-20', shift:'noon', from:'細仔', to:'大女'},
  {id:'s3', elderId:'other', date:'2026-12-16', shift:'evening', from:'x', to:'y'}];
const copied = A.copyLastWeekSwaps(lastWeek, 'elder1', '2026-12-23');
ok(copied.length === 2 && copied[0].date === '2026-12-22' && copied[1].date === '2026-12-27', 'copy last week swaps +7 days');
const withDup = lastWeek.concat([{id:'s4', elderId:'elder1', date:'2026-12-22', shift:'morning', from:'大女', to:'細仔'}]);
ok(A.copyLastWeekSwaps(withDup, 'elder1', '2026-12-23').length === 1, 'copy skips duplicates already this week');
ok(A.copyLastWeekSwaps([], 'elder1', '2026-12-23').length === 0, 'copy empty last week');
const tpl = A.sanitizeRosterTemplate({name:'平日組合', elderId:'elder1', roster:{mon:{morning:'大女', noon:'', evening:'細仔'}}});
ok(tpl && tpl.roster.mon.morning === '大女' && tpl.roster.tue.morning === '', 'roster template sanitized');
ok(A.sanitizeRosterTemplate({name:'  '}) === null, 'template needs a name');
const tplRt = A.validateImport(A.exportData(Object.assign(A.defaultState(), {rosterTemplates:[tpl], lastBackupAt:'2026-12-20T10:00:00.000Z'})));
ok(tplRt.rosterTemplates.length === 1 && tplRt.lastBackupAt.startsWith('2026-12-20'), 'templates + backup date roundtrip');
ok(!('photos' in A.exportData(Object.assign(A.defaultState(), {photos:[{id:'x'}]}))), 'plain export never embeds photos');

// v1.4 backup health
ok(A.backupHealth('', '2026-12-20').level === 'never', 'backup health never');
ok(A.backupHealth('2026-12-20T09:00:00Z', '2026-12-20').level === 'today', 'backup health today');
ok(A.backupHealth('2026-12-01', '2026-12-20').level === 'stale', 'backup health stale >14d');
ok(A.backupHealth('2026-12-15', '2026-12-20').level === 'ok', 'backup health ok');

// v1.4 strings
['photoTitle','photoNote','apptCountTitle','prepSlip','copyLastWeek','tplRosterTitle','backupHealth','faq8q','faq8a'].forEach(k=>{
  ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v1.4 string present all langs: '+k);
});


// v1.5 template personalisation
const pers = A.sanitizePersonalization({phrases:{todos:[' 買紙巾 ','買紙巾',''],watch:['夜晚陪去廁所']},
  status:{spirit:{show:false,label:'精神狀態'},sleep:{show:true,label:'  '}},
  defaultTo:'細仔',defaultTime:'18:30'});
ok(pers.phrases.todos.length === 2 && pers.phrases.watch[0] === '夜晚陪去廁所', 'phrases sanitized');
ok(!A.visibleStatusKeys(pers).includes('spirit') && A.visibleStatusKeys(pers).length === 4, 'hidden status item excluded');
ok(A.statusLabel(pers,'spirit','精神') === '精神狀態' && A.statusLabel(pers,'sleep','睡眠') === '睡眠', 'status rename + fallback');
ok(A.insertPhrase('', '買紙巾') === '買紙巾', 'phrase insert into empty');
ok(A.insertPhrase('買藥', '買紙巾') === '買藥\n買紙巾', 'phrase insert appends line');
ok(A.insertPhrase('買紙巾', '買紙巾') === '買紙巾', 'phrase insert no duplicate');
const draftD = A.blankEntry('daily'); draftD.datetime = '2026-12-20T09:00';
A.applyTemplateDefaults(draftD, pers);
ok(draftD.to === '細仔' && draftD.datetime === '2026-12-20T18:30', 'template defaults receiver + time');
ok(A.sanitizePersonalization({defaultTime:'99:99'}).defaultTime === '', 'bad default time rejected');
const persRt = A.validateImport(A.exportData(Object.assign(A.defaultState(), {personalization:pers, quickOrder:['learn','write']})));
ok(persRt.personalization.phrases.todos.length === 2 && persRt.personalization.defaultTo === '細仔', 'personalisation backup roundtrip');
ok(persRt.quickOrder.join(',') === 'learn,write,roster,history', 'quick order sanitized + backup roundtrip');
ok(A.moveQuick(A.QUICK_KEYS,'write',1)[0] === 'roster' && A.moveQuick(A.QUICK_KEYS,'write',-1)[0] === 'write', 'quick move up/down bounds');
ok(A.sheetLines(Object.assign(A.blankEntry('daily'),{elder:'陳婆婆',spirit:'good'}),'zh-HK',pers).join(' ').includes('精神狀態'), 'sheet uses renamed status label');

// v1.5 weekly chart data
const chartEntries = [
  {datetime:'2026-12-20T09:00', spirit:'good', meds:{morning:'taken',noon:'not'}},
  {datetime:'2026-12-20T18:00', spirit:'ok', meds:{morning:'taken'}},
  {datetime:'2026-12-14T09:00', spirit:'low', meds:{morning:'taken'}},
  {datetime:'2026-12-01T09:00', spirit:'good', meds:{morning:'taken'}}];
const chart = A.weeklyChartData(chartEntries, '2026-12-20');
ok(chart.days.length === 7 && chart.days[6].date === '2026-12-20' && chart.days[6].count === 2, 'chart daily counts last 7 days');
ok(chart.days[0].count === 1 && chart.count === 3, 'chart excludes older than 7 days');
ok(chart.days[6].rate === 67 && chart.maxCount === 2, 'chart medication tick rate + max');
ok(chart.status.spirit.good === 1 && chart.status.spirit.ok === 1 && chart.status.spirit.low === 1, 'chart status distribution');
ok(A.weeklyChartData([], '2026-12-20').rate === null, 'chart empty rate null, no fake score');

// v1.5 single-elder backup
const twoState = A.defaultState();
twoState.elders = [{id:'elderA',name:'陳婆婆',archived:false},{id:'elderB',name:'李伯伯',archived:false}];
twoState.activeElderId = 'elderA';
twoState.rosters = {elderA:A.blankRoster(), elderB:A.blankRoster()};
twoState.rosters.elderA.mon.morning = '大女'; twoState.rosters.elderB.mon.morning = '細仔';
const eA = A.blankEntry('daily'); eA.id='entryA'; eA.elder='陳婆婆'; eA.elderId='elderA'; eA.watch='A注意';
const eB = A.blankEntry('daily'); eB.id='entryB'; eB.elder='李伯伯'; eB.elderId='elderB'; eB.watch='B注意';
twoState.entries = [eA, eB];
twoState.swaps = [{id:'swapA',elderId:'elderA',date:'2026-12-21',shift:'morning',from:'大女',to:'細仔',reason:'',createdAt:''},
                 {id:'swapB',elderId:'elderB',date:'2026-12-21',shift:'noon',from:'細仔',to:'大女',reason:'',createdAt:''}];
const single = A.exportSingleElder(twoState, 'elderA');
ok(single && single.kind === 'single-elder' && single.entries.length === 1 && single.entries[0].id === 'entryA', 'single export only chosen elder entries');
ok(!JSON.stringify(single).includes('李伯伯') && !JSON.stringify(single).includes('B注意'), 'single export contains no other elder data');
ok(single.swaps.length === 1 && single.roster.mon.morning === '大女', 'single export roster + swaps');
ok(A.validateImport(single) === null, 'single file cannot overwrite-all via normal import');
ok(A.previewSingleElder(single).entries === 1 && A.previewSingleElder({kind:'x'}) === null, 'single preview counts + rejects bad');
const onlyB = A.defaultState();
onlyB.elders = [{id:'elderB',name:'李伯伯',archived:false}]; onlyB.activeElderId='elderB';
onlyB.rosters = {elderB:A.blankRoster()}; onlyB.rosters.elderB.mon.morning='細仔';
onlyB.entries = [JSON.parse(JSON.stringify(eB))];
const merged = A.mergeSingleElder(onlyB, single);
ok(merged && merged.state.elders.length === 2 && merged.state.entries.length === 2, 'single merge adds elder');
ok(merged.state.entries.find(e=>e.id==='entryB').watch === 'B注意'
   && merged.state.rosters.elderB.mon.morning === '細仔', 'single merge leaves other elder untouched');
const mergedAgain = A.mergeSingleElder(merged.state, single);
ok(mergedAgain.state.entries.length === 2 && mergedAgain.state.swaps.length === 1, 'single merge idempotent, no duplicates');
ok(A.exportSingleElder(twoState, 'nope') === null && A.mergeSingleElder(twoState, {kind:'single-elder'}) === null, 'single bad input rejected');

// v1.5 strings
['persTitle','phraseTodos','statusCustomize','defaultTo','quickTitle','chartTitle','singleTitle','singleNote','faq9q','faq9a'].forEach(k=>{
  ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v1.5 string present all langs: '+k);
});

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

  // v1.4 memory photo store (IndexedDB contract mock)
  const store = A.createMemoryPhotoStore();
  for (let i = 0; i < 4; i++) await store.put({id:'m'+i, entryId:'e1', name:'a.jpg', size:500, blob:'x'});
  ok((await store.list()).length === 4, 'memory photo store holds 4');
  let fullCaught = false;
  try { await store.put({id:'m9', entryId:'e1', size:10}); } catch (e) { fullCaught = e.message === 'photo-full'; }
  ok(fullCaught, 'memory store enforces 4-photo limit');
  await store.removeForEntry('e1');
  ok((await store.list()).length === 0, 'memory store removeForEntry');
  const encPhotos = await A.encryptBackup(Object.assign(A.exportData(demo),
    {photos:[{id:'ph1', entryId:demo.entries[0].id, name:'藥袋.jpg', size:100, dataUrl:'data:image/jpeg;base64,AAAA'}]}), 'correct-horse-1');
  ok(!JSON.stringify(encPhotos).includes('藥袋'), 'encrypted backup with photos hides names');
  const backPhotos = await A.decryptBackup(encPhotos, 'correct-horse-1');
  ok(backPhotos.photos.length === 1 && backPhotos.photos[0].id === 'ph1', 'encrypted photo backup roundtrip');
  const encSingle = await A.encryptBackup(single, 'correct-horse-1');
  ok(!JSON.stringify(encSingle).includes('陳婆婆'), 'single encrypted backup hides elder name');
  const backSingle = await A.decryptBackup(encSingle, 'correct-horse-1');
  ok(A.previewSingleElder(backSingle).elder.name === '陳婆婆', 'single encrypted roundtrip + preview');

  // v1.6 advanced filters
  const fe = (id, dt, extra) => Object.assign(A.blankEntry('daily'),
    {id:id, elder:'陳婆婆', elderId:'elder1', datetime:dt}, extra || {});
  const fList = [
    fe('f1','2026-12-01T09:00',{todos:'買紙巾', photoCount:2, ackBy:'細仔'}),
    fe('f2','2026-12-10T09:00',{type:'clinic', watch:'夜晚陪'}),
    fe('f3','2026-12-19T09:00',{todos:'覆診紙', elderId:'elder2', elder:'李伯伯'})];
  ok(A.filterEntries(fList, {}).length === 3, 'filter none returns all');
  ok(A.filterEntries(fList, {from:'2026-12-05', to:'2026-12-15'}).length === 1, 'filter date range');
  ok(A.filterEntries(fList, {type:'clinic'}).length === 1, 'filter template type');
  ok(A.filterEntries(fList, {ack:'yes'}).length === 1 && A.filterEntries(fList, {ack:'no'}).length === 2, 'filter ack status');
  ok(A.filterEntries(fList, {photo:true}).length === 1, 'filter has photos');
  ok(A.filterEntries(fList, {todos:true}).length === 2, 'filter open todos');
  ok(A.filterEntries(fList, {query:'夜晚'}).length === 1, 'filter keyword');
  ok(A.filterEntries(fList, {elderId:'elder2', todos:true}).length === 1, 'filter elder+todos combo');
  ok(A.filterEntries(fList, {from:'2026-12-20'}).length === 0, 'filter empty result');
  ok(A.entryHasOpenTodos({todos:'  \n'}) === false, 'blank todos not open');

  // v1.6 month summary (30 days)
  const mEntries = [
    fe('m1','2026-12-20T09:00',{meds:{morning:'taken',noon:'taken',evening:'not',bedtime:'na'},
      spirit:'good', nextAppt:'2026-12-25 10:00 示範醫院'}),
    fe('m2','2026-11-25T09:00',{meds:{morning:'taken'}, spirit:'ok'}),
    fe('m3','2026-11-01T09:00',{spirit:'low'})];
  const ms = A.periodSummary(mEntries, 30, '2026-12-20T12:00',
    [{date:'2026-12-18'},{date:'2026-11-01'}]);
  ok(ms.count === 2, 'month count excludes older than 30d');
  ok(ms.chart.days.length === 30, 'month chart 30 days');
  ok(ms.rate === 75, 'month med rate');
  ok(ms.swapCount === 1, 'month swap count');
  ok(ms.apptCount === 1, 'month appointment count');
  ok(ms.status.spirit.good === 1 && ms.status.spirit.ok === 1 && ms.status.spirit.low === 0, 'month status distribution');
  const ws = A.periodSummary(mEntries, 7, '2026-12-20T12:00', []);
  ok(ws.count === 1 && ws.chart.days.length === 7, 'week period still 7d');
  ok(A.periodSummary([], 30, '2026-12-20').rate === null, 'month empty no fake rate');

  // v1.6 phrase sharing
  const pers = A.sanitizePersonalization({phrases:{todos:['買紙巾'], watch:['夜晚陪']}});
  const phExp = A.exportPhrases(pers);
  ok(phExp.kind === 'quick-phrases' && !JSON.stringify(phExp).includes('陳婆婆'), 'phrase export has no elder data');
  const phIn = A.parsePhrases(phExp);
  ok(phIn.todos[0] === '買紙巾' && phIn.watch[0] === '夜晚陪', 'phrase json roundtrip');
  const phText = A.phrasesToText(pers, {todos:'待辦常用句', watch:'下一班注意'});
  const phTextIn = A.parsePhrasesText(phText);
  ok(phTextIn.todos[0] === '買紙巾' && phTextIn.watch[0] === '夜晚陪', 'phrase text roundtrip');
  const pv = A.previewPhraseMerge(pers, {todos:['買紙巾','買餸'], watch:[]});
  ok(pv.todos === 2 && pv.added === 1, 'phrase merge preview counts new only');
  const mergedPh = A.mergePhrases(pers, {todos:['買紙巾','買餸'], watch:['夜晚陪']});
  ok(mergedPh.phrases.todos.length === 2 && mergedPh.phrases.watch.length === 1, 'phrase merge no duplicates');
  ok(A.parsePhrases({nope:1}) === null && A.parsePhrasesText('') === null, 'phrase import rejects junk');

  // v1.7 tags
  ok(A.TAG_KEYS.join(',') === 'clinic,fall,meds,visit,important', 'preset tags');
  ok(A.sanitizeTags([' clinic ','clinic','自訂','']).join(',') === 'clinic,自訂', 'tags dedupe trim');
  ok(A.toggleTag(['clinic'],'important').includes('important') && !A.toggleTag(['clinic'],'clinic').includes('clinic'), 'tag toggle on/off');
  const tagList=[fe('t1','2026-12-20T09:00',{tags:['clinic','important']}),fe('t2','2026-12-19T09:00',{tags:['visit']})];
  ok(A.filterEntries(tagList,{tag:'clinic'}).length===1 && A.filterEntries(tagList,{tag:'all'}).length===2, 'filter by tag');
  ok(A.sheetLines(tagList[0],'zh-HK').join(' ').includes('覆診'), 'sheet shows tags');
  const tagRt=A.validateImport(A.exportData(Object.assign(A.demoState('zh-HK'),{customTags:['物理治療'],prepItems:['輪椅']})));
  ok(tagRt.customTags.includes('物理治療') && tagRt.prepItems.includes('輪椅'), 'backup keeps custom tags + prep items');
  ok(tagRt.entries[0].tags.includes('important'), 'backup keeps entry tags');

  // v1.7 prep checklist template sharing
  const prepExp=A.exportPrepTemplate(['輪椅','雨傘','輪椅']);
  ok(prepExp.kind==='prep-checklist' && prepExp.items.length===2 && !JSON.stringify(prepExp).includes('陳婆婆'), 'prep export dedupe no elder data');
  ok(A.parsePrepTemplate(prepExp).join(',')==='輪椅,雨傘', 'prep json roundtrip');
  ok(A.parsePrepTemplateText(A.prepTemplateToText(['輪椅','雨傘'])).join(',')==='輪椅,雨傘', 'prep text roundtrip');
  const ppv=A.previewPrepMerge(['輪椅'],['輪椅','藥袋']);
  ok(ppv.total===2 && ppv.added===1, 'prep merge preview');
  ok(A.mergePrepItems(['輪椅'],['輪椅','藥袋']).join(',')==='輪椅,藥袋', 'prep merge no duplicates');
  ok(A.parsePrepTemplate({nope:1})===null && A.parsePrepTemplateText('')===null, 'prep import rejects junk');
  const prepEntry=A.blankEntry('clinic'); prepEntry.prepCustom={'輪椅':true};
  A.applyPrepTemplate(prepEntry,['輪椅','雨傘']);
  ok(prepEntry.prepItems.length===2 && prepEntry.prepCustom['輪椅']===true && prepEntry.prepCustom['雨傘']===false, 'apply prep template keeps ticks');

  // v1.7 CSV export
  const csv=A.entriesToCsv([Object.assign(fe('c1','2026-12-20T09:00',{tags:['clinic'],spirit:'good',meds:{morning:'taken'},ackBy:'細仔',elder:'=陳婆婆, "婆"'}),{})],'zh-HK');
  ok(csv.charCodeAt(0)===0xFEFF, 'csv BOM for Excel Chinese');
  ok(csv.includes('日期時間') && csv.includes('長者稱呼') && csv.includes('覆診'), 'csv headers + tag label');
  ok(csv.includes('""婆""'), 'csv quote escaping');
  ok(csv.includes("'=陳婆婆"), 'csv formula injection guard');
  ok(csv.endsWith('\r\n') && !csv.includes('photo'), 'csv CRLF no photos');
  ok(A.entriesToCsv([],'en').includes('Date/time'), 'csv english headers');

  // v1.8 tag statistics in week/month summary
  const tagStatsList=[fe('s1','2026-12-20T09:00',{tags:['clinic','important']}),
    fe('s2','2026-12-19T09:00',{tags:['clinic','自訂']}),
    fe('s3','2026-11-25T09:00',{tags:['visit']})];
  const tWeek=A.periodSummary(tagStatsList,7,'2026-12-20T12:00',[]);
  ok(tWeek.tags[0].tag==='clinic' && tWeek.tags[0].count===2 && tWeek.tagMax===2, 'tag stats week counts sorted');
  ok(!tWeek.tags.some(x=>x.tag==='visit'), 'tag stats week excludes older');
  const tMonth=A.periodSummary(tagStatsList,30,'2026-12-20T12:00',[]);
  ok(tMonth.tags.some(x=>x.tag==='visit'&&x.count===1) && tMonth.tags.some(x=>x.tag==='自訂'), 'tag stats month includes custom');
  ok(A.periodSummary([],7,'2026-12-20').tags.length===0, 'tag stats empty no fake counts');

  // v1.8 large-print prep checklist data
  const prepEntry2=A.blankEntry('clinic'); prepEntry2.elder='陳婆婆';
  prepEntry2.nextAppt='2026-12-23 10:00 示範醫院'; prepEntry2.apptPlace='內科門診';
  prepEntry2.prep.slip=true; prepEntry2.prepItems=['輪椅']; prepEntry2.prepCustom={'輪椅':true};
  const ppd=A.prepPrintData(prepEntry2,['輪椅','雨傘'],'zh-HK');
  ok(ppd.elder==='陳婆婆' && ppd.date==='2026-12-23 10:00' && ppd.place==='內科門診', 'prep print elder/date/place');
  ok(ppd.items.length===6 && ppd.items[0].checked===true && ppd.items[4].label==='輪椅' && ppd.items[4].checked===true, 'prep print items dedupe keeps ticks');
  const ppd2=A.prepPrintData(null,['雨傘'],'en',{elder:'Mrs Chan',date:'2026-12-23',place:'Clinic'});
  ok(ppd2.items.length===5 && ppd2.items[0].label.length>0 && ppd2.place==='Clinic', 'prep print overrides english');
  ok(A.sanitizeEntry(prepEntry2).apptPlace==='內科門診', 'apptPlace kept in sanitize/backup');

  // v1.8 CSV import check (read-only preview, merge basic fields only)
  const csvRows=[fe('i1','2026-12-20T09:00',{tags:['clinic','important'],spirit:'good',appetite:'ok',
      meds:{morning:'taken',noon:'not'},ackBy:'細仔',ackAt:'2026-12-20T18:00',from:'大女',to:'細仔',elder:'陳婆婆'}),
    fe('i2','2026-12-19T09:00',{type:'clinic',tags:['自訂'],elder:'李伯伯'})];
  const csvText=A.entriesToCsv(csvRows,'zh-HK');
  const parsedCsv=A.parseHistoryCsv(csvText);
  ok(!!parsedCsv && parsedCsv.entries.length===2 && parsedCsv.invalid===0, 'csv import parses own export');
  ok(parsedCsv.entries[0].tags.join(',')==='clinic,important' && parsedCsv.entries[0].spirit==='good'
    && parsedCsv.entries[0].meds.morning==='taken' && parsedCsv.entries[0].meds.noon==='not', 'csv import tags/status/meds');
  ok(parsedCsv.entries[0].ackBy==='細仔' && parsedCsv.entries[0].ackAt==='2026-12-20T18:00', 'csv import ack parsed');
  ok(parsedCsv.entries[1].type==='clinic' && parsedCsv.entries[1].tags[0]==='自訂', 'csv import template + custom tag');
  const pvCsv=A.previewCsvImport(csvRows,parsedCsv);
  ok(pvCsv.total===2 && pvCsv.newCount===0 && pvCsv.duplicateCount===2, 'csv preview all duplicate');
  const pvCsv2=A.previewCsvImport([],parsedCsv);
  ok(pvCsv2.newCount===2 && pvCsv2.duplicateCount===0, 'csv preview all new');
  const mergedCsv=A.mergeCsvEntries(A.defaultState(),parsedCsv);
  ok(mergedCsv.added===2 && mergedCsv.state.entries.length===2, 'csv merge adds new only');
  ok(mergedCsv.state.elders.some(e=>e.name==='陳婆婆') && mergedCsv.state.entries.every(e=>e.elderId), 'csv merge assigns elder profiles');
  const mergedCsv2=A.mergeCsvEntries(mergedCsv.state,parsedCsv);
  ok(mergedCsv2.added===0 && mergedCsv2.state.entries.length===2, 'csv merge again no duplicates');
  ok(A.parseHistoryCsv('a,b\n1,2')===null && A.parseHistoryCsv('')===null && A.parseHistoryCsv('\"unterminated')===null, 'csv import rejects junk');
  const badCsv=A.parseHistoryCsv(csvText+'\"not-a-date\",\"\",\"日常交更\",\"\",\"\",\"\",\"\",\"\",\"\"\r\n');
  ok(badCsv.invalid===1 && badCsv.entries.length===2, 'csv import invalid row skipped counted');
  const enParsed=A.parseHistoryCsv(A.entriesToCsv(csvRows,'en'));
  ok(!!enParsed && enParsed.entries[0].tags.includes('clinic') && enParsed.entries[0].spirit==='good', 'csv import english export roundtrip');
  const cnParsed=A.parseHistoryCsv(A.entriesToCsv(csvRows,'zh-CN'));
  ok(!!cnParsed && cnParsed.entries[0].tags.includes('important'), 'csv import simplified export roundtrip');
  ok(A.parseCsv('\"a,\"\"b\"\"\",c\r\n1,2')[0][0]==='a,\"b\"', 'csv parser quoted commas/quotes');

  // v1.9 summary tag drill-down filter parameters
  const drill7=A.summaryTagFilter('clinic',7,'2026-12-20T12:00');
  ok(drill7.tag==='clinic' && drill7.from==='2026-12-14' && drill7.to==='2026-12-20', 'drill filter week range');
  const drill30=A.summaryTagFilter('自訂標籤',30,'2026-12-20T12:00');
  ok(drill30.days===30 && drill30.from==='2026-11-21' && drill30.to==='2026-12-20', 'drill filter month range');
  ok(A.summaryTagFilter(' clinic ',99,'2026-01-05T12:00').from==='2025-12-30', 'drill filter trims + year boundary + bad days fallback');
  const drillList=[fe('d1','2026-12-20T09:00',{tags:['clinic']}),
    fe('d2','2026-12-13T09:00',{tags:['clinic']}),
    fe('d3','2026-12-20T10:00',{tags:['visit']})];
  ok(A.filterEntries(drillList,{tag:drill7.tag,from:drill7.from,to:drill7.to}).length===1, 'drill filter applies to history');

  // v1.9 appointment checklist QR (compact, optional PIN, no other elder data)
  const prepData={elder:'陳婆婆',date:'2026-12-23 10:00',place:'示範醫院內科',
    items:[{label:'覆診紙',checked:true},{label:'藥袋',checked:false},{label:'輪椅',checked:false}]};
  const prepQr=A.prepQrForData(prepData);
  ok(!!prepQr && prepQr.truncated===false && !!A.qrEncode(prepQr.url), 'prep QR fits capacity');
  const prepDec=A.decodePrepFromQr(prepQr.url.split('#c=')[1]);
  ok(prepDec.elder==='陳婆婆' && prepDec.date==='2026-12-23 10:00' && prepDec.place==='示範醫院內科', 'prep QR elder/date/place roundtrip');
  ok(prepDec.items.length===3 && prepDec.items[0].checked===true && prepDec.items[1].checked===false, 'prep QR items + ticks roundtrip');
  ok(!prepQr.url.includes('李伯伯') && A.decodePrepFromQr('AAAA')===null && A.decodePrepFromQr('')===null, 'prep QR no other elder + junk rejected');
  const prepPinQr=await A.pinQrUrlForPrep(prepData,undefined,'2468');
  ok(!!prepPinQr && prepPinQr.url.includes('#q=') && !!A.qrEncode(prepPinQr.url), 'prep QR PIN fits');
  const prepPlain=await A.pinUnprotectPayload(prepPinQr.url.split('#q=')[1],'2468');
  ok(A.decodePrepFromQr(prepPlain).items.length===3, 'prep QR PIN roundtrip');
  let prepWrongPin=false;
  try{await A.pinUnprotectPayload(prepPinQr.url.split('#q=')[1],'9999');}catch(e){prepWrongPin=true;}
  ok(prepWrongPin, 'prep QR wrong PIN rejected, no content');
  const longPrep={elder:'陳婆婆',date:'2026-12-23 10:00',place:'示範醫院'.repeat(20),
    items:Array.from({length:20},(_,i)=>({label:'出門要帶嘅物品項目編號'+i+'長長嘅名稱說明',checked:false}))};
  const longPrepQr=A.prepQrForData(longPrep);
  ok(longPrepQr===null || longPrepQr.truncated===true, 'prep QR oversize truncated or honest null');
  const hugePrep={elder:'陳婆婆',date:'2026-12-23',place:'x'.repeat(200),
    items:Array.from({length:20},(_,i)=>({label:'y'.repeat(80),checked:false}))};
  ok(A.prepQrForData(hugePrep)===null || A.prepQrForData(hugePrep).truncated===true, 'prep QR huge never silently full');

  // v1.9 CSV import conflict comparison (keep both / overwrite / skip)
  const confExisting=[fe('x1','2026-12-20T09:00',{tags:['clinic'],spirit:'good',
    meds:{morning:'taken'},from:'大女',to:'細仔',elder:'陳婆婆',watch:'原本注意'})];
  const confIncoming=A.parseHistoryCsv(A.entriesToCsv(
    [fe('y1','2026-12-20T09:00',{tags:['important'],spirit:'low',
      meds:{morning:'not'},from:'大女',to:'細仔',elder:'陳婆婆'})],'zh-HK'));
  const confPv=A.previewCsvImport(confExisting,confIncoming);
  ok(confPv.conflictCount===1 && confPv.newCount===0 && confPv.duplicateCount===0, 'csv conflict counted separately');
  ok(confPv.conflicts[0].diffs.some(d=>d.field==='spirit'&&d.existing==='good'&&d.incoming==='low')
    && confPv.conflicts[0].diffs.some(d=>d.field==='tags'), 'csv conflict diffs listed');
  const confState=Object.assign(A.defaultState(),{entries:JSON.parse(JSON.stringify(confExisting))});
  const confSkip=A.mergeCsvEntries(confState,confIncoming);
  ok(confSkip.added===0 && confSkip.updated===0 && confSkip.state.entries[0].spirit==='good', 'csv conflict default skip writes nothing');
  const confKeep=A.mergeCsvEntries(confState,confIncoming,{0:'keep'});
  ok(confKeep.added===1 && confKeep.state.entries.length===2
    && confKeep.state.entries.some(e=>e.id==='x1'&&e.spirit==='good'), 'csv conflict keep both');
  const confOver=A.mergeCsvEntries(confState,confIncoming,{0:'overwrite'});
  ok(confOver.updated===1 && confOver.added===0 && confOver.state.entries.length===1
    && confOver.state.entries[0].spirit==='low' && confOver.state.entries[0].tags.includes('important')
    && confOver.state.entries[0].watch==='原本注意', 'csv conflict overwrite basic fields only, keeps other content');
  const exactPv=A.previewCsvImport(confExisting,A.parseHistoryCsv(A.entriesToCsv(confExisting,'zh-HK')));
  ok(exactPv.conflictCount===0 && exactPv.duplicateCount===1, 'csv exact duplicate is not a conflict');
  const mixedParsed=A.parseHistoryCsv(A.entriesToCsv(
    [fe('y1','2026-12-20T09:00',{spirit:'low',elder:'陳婆婆'}),
     fe('y2','2026-12-21T09:00',{elder:'陳婆婆'})],'zh-HK'));
  const mixed=A.mergeCsvEntries(confState,mixedParsed,{0:'overwrite'});
  ok(mixed.added===1 && mixed.updated===1 && mixed.state.entries.length===2, 'csv mixed new + conflict overwrite');
  ['tagDrill','prepQrBtn','prepQrTitle','prepQrNote','prepQrTooLong','csvConflictTitle','csvKeepBoth','csvOverwrite','csvSkipRow','faq13q','faq13a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v1.9 string present all langs: '+k);
  });

  // v2.0 recycle bin (30 days) + privacy/storage dashboard
  const trashState=A.validateImport(A.exportData(A.demoState('zh-HK')));
  const trashId=trashState.entries[0].id;
  const moved=A.moveToTrash(trashState,trashId,'2026-12-20T10:00:00.000Z');
  ok(!!moved && trashState.entries.length===1 && trashState.trash.length===1, 'delete moves sheet to recycle bin');
  ok(A.moveToTrash(trashState,'nope')===null, 'move unknown id to trash is null');
  ok(A.trashDaysLeft(moved,'2026-12-20T10:00:00.000Z')===30, 'trash days left starts at 30');
  ok(A.trashDaysLeft(moved,'2027-01-10T10:00:00.000Z')===9, 'trash days left counts down');
  const trashRt=A.validateImport(A.exportData(trashState));
  ok(trashRt.trash.length===1 && trashRt.trash[0].entry.id===trashId, 'trash survives backup roundtrip');
  const restored=A.restoreFromTrash(trashState,trashId);
  ok(!!restored && trashState.entries.length===2 && trashState.trash.length===0, 'restore from recycle bin');
  ok(A.restoreFromTrash(trashState,trashId)===null, 'restore twice is null');
  A.moveToTrash(trashState,trashId,'2026-11-01T10:00:00.000Z');
  const pruned=A.pruneTrash(trashState,'2026-12-20T10:00:00.000Z');
  ok(pruned.length===1 && pruned[0]===trashId && trashState.trash.length===0, 'expired trash auto-pruned after 30 days');
  A.moveToTrash(trashState,trashState.entries[0].id,'2026-12-19T10:00:00.000Z');
  ok(A.pruneTrash(trashState,'2026-12-20T10:00:00.000Z').length===0 && trashState.trash.length===1, 'fresh trash not pruned');
  const purged=A.purgeTrashItem(trashState,trashState.trash[0].entry.id);
  ok(!!purged && trashState.trash.length===0, 'purge trash item forever');
  ok(A.sanitizeTrashItem({entry:{elder:'陳婆婆'},deletedAt:'garbage'}).deletedAt.length>0, 'trash bad date replaced');
  ok(A.sanitizeTrashItem(null)===null && A.sanitizeTrashItem({})===null, 'trash garbage rejected');
  const dupTrash=A.validateImport({entries:[{id:'d1',elder:'陳婆婆',datetime:'2026-12-20T09:00'}],
    trash:[{entry:{id:'d1',elder:'陳婆婆',datetime:'2026-12-20T09:00'},deletedAt:'2026-12-20T10:00:00.000Z'}]});
  ok(dupTrash.trash.length===0, 'trash duplicate of live entry dropped on import');
  const ps=A.privacyStats(trashState,[{id:'p1',entryId:'x',size:1000},{id:'p2',entryId:'y',size:500}]);
  ok(ps.entries===trashState.entries.length && ps.elders>=1 && ps.photos===2 && ps.photoBytes===1500, 'privacy stats counts');
  ok(ps.estBytes===ps.jsonBytes+1500 && ps.jsonBytes>0, 'privacy stats size estimate includes photos');
  ok(A.privacyStats(A.defaultState(),[]).lastBackupAt==='', 'privacy stats never backed up');
  const singleTrash=A.exportSingleElder(trashRt,trashRt.activeElderId);
  ok(Array.isArray(singleTrash.trash), 'single-elder backup includes trash list');
  ['trashTitle','trashNote','trashRestore','trashPurge','confirmTrash','confirmPurge','privacyDashTitle','dashEntries','dashSize','dashZeroUpload','faq14q','faq14a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0), 'v2.0 string present all langs: '+k);
  });

  // v2.1 todo follow-up centre + roster gaps + quick combos
  const tdMk=(id,elder,elderId,datetime,todos)=>Object.assign(A.blankEntry('daily'),
    {id:id,elder:elder,elderId:elderId,datetime:datetime,todos:todos});
  const td1=tdMk('td1','陳婆婆','elder1','2026-12-18T09:00','買紙巾\n✓ 已買藥\n[x] 已約車');
  const td2=tdMk('td2','陳婆婆','elder1','2026-12-19T09:00','買紙巾\n約覆診車');
  const td3=tdMk('td3','李伯伯','elder2','2026-12-17T09:00','買紙巾');
  const tdDemo=tdMk('td4','示範','elder1','2026-12-16T09:00','示範待辦');tdDemo.demo=true;
  ok(A.todoLineDone('✓ 買紙巾')&&A.todoLineDone('[x] 買紙巾')&&!A.todoLineDone('買紙巾'),
    'todo done markers recognised');
  ok(A.todoLineText('✓  買紙巾 ')==='買紙巾','todo done text stripped');
  ok(A.parseTodoLines(td1).length===3&&A.parseTodoLines(td1).filter(x=>!x.done).length===1,
    'todo lines parsed with done flags');
  const tdAll=A.collectOpenTodos([td2,td1,td3,tdDemo]);
  ok(tdAll.length===3&&tdAll[0].elder==='李伯伯'&&tdAll[0].date==='2026-12-17',
    'todo centre grouped by elder, oldest first, demo excluded');
  const tdPaper=tdAll.find(x=>x.elderId==='elder1'&&x.text==='買紙巾');
  ok(!!tdPaper&&tdPaper.sources.length===2&&tdPaper.date==='2026-12-18',
    'todo centre dedupes same item across sheets');
  ok(!tdAll.some(x=>x.text==='已買藥'||x.text==='已約車'),'todo centre excludes done items');
  ok(A.collectOpenTodos([tdDemo]).length===1,'todo centre shows demo items in demo-only state');
  ok(A.completeTodo([td1,td2],tdPaper)===2&&td1.todos.includes('✓ 買紙巾')
    &&td2.todos.includes('✓ 買紙巾'),'todo complete writes back to every source sheet');
  ok(A.completeTodo([td1,td2],tdPaper)===0,'todo complete twice changes nothing');
  ok(A.collectOpenTodos([td1,td2]).length===1
    &&A.collectOpenTodos([td1,td2])[0].text==='約覆診車','todo centre shrinks after complete');
  ok(A.entryHasOpenTodos(td1)===false&&A.entryHasOpenTodos(td2)===true,
    'open-todo filter ignores done lines');
  ok(A.weeklySummary([td2],'2026-12-20T12:00').todos.every(x=>!x.text.startsWith('✓')),
    'weekly summary todos exclude done lines');
  const tdDraft=A.blankEntry('daily');tdDraft.todos='約覆診車';
  ok(A.carryTodosToDraft(tdDraft,[{text:'買紙巾'},{text:'約覆診車'},{text:'買紙巾'}])===1
    &&tdDraft.todos==='約覆診車\n買紙巾','todo carry into draft without duplicates');
  ok(A.carryTodosToDraft(tdDraft,['買紙巾'])===0&&A.carryTodosToDraft(null,['x'])===0,
    'todo carry repeat / null draft safe');
  // roster gaps: 2026-12-21 is a Monday
  const gapState=A.defaultState();gapState.rosters.elder1.mon.morning='大女';
  const gaps1=A.rosterGaps(gapState,'elder1','2026-12-21');
  ok(gaps1.started&&gaps1.thisWeek.length===20&&gaps1.nextWeek.length===20&&gaps1.total===40,
    'roster gaps count this week + next week');
  ok(gaps1.nearest.date==='2026-12-21'&&gaps1.nearest.shift==='noon',
    'roster gap nearest is first unfilled shift');
  const gapsWed=A.rosterGaps(gapState,'elder1','2026-12-23');
  ok(gapsWed.thisWeek.every(g=>g.date>='2026-12-23')&&gapsWed.thisWeek.length===15,
    'roster gaps skip past days this week');
  gapState.swaps=[{id:'s1',elderId:'elder1',date:'2026-12-21',shift:'noon',from:'',to:'細仔'}];
  ok(A.rosterGaps(gapState,'elder1','2026-12-21').thisWeek.length===19,
    'roster gap covered by swap record');
  gapState.swaps.push({id:'s2',elderId:'elder2',date:'2026-12-21',shift:'evening',from:'',to:'阿明'});
  ok(A.rosterGaps(gapState,'elder1','2026-12-21').thisWeek.length===19,
    'roster gap ignores other elder swaps');
  ok(A.rosterGaps(A.defaultState(),'elder1','2026-12-21').started===false
    &&A.rosterGaps(A.defaultState(),'elder1','2026-12-21').total===0,
    'blank roster stays quiet, no invented gaps');
  const fullState=A.defaultState();
  A.ROSTER_DAYS.forEach(d=>A.ROSTER_SHIFTS.forEach(sh=>{fullState.rosters.elder1[d][sh]='家人';}));
  ok(A.rosterGaps(fullState,'elder1','2026-12-21').total===0
    &&A.rosterGaps(fullState,'elder1','2026-12-21').nearest===null,
    'full roster has no gaps');
  // quick combos
  const comboState=A.defaultState();
  ok(A.recordQuickCombo(comboState,{from:'',to:'',type:'daily'})===null,
    'quick combo needs a name');
  ok(A.recordQuickCombo(comboState,{from:'大女',to:'細仔',type:'night',elderId:'elder1',elder:'陳婆婆',demo:true})===null,
    'quick combo ignores demo sheets');
  A.recordQuickCombo(comboState,{from:'大女',to:'細仔',type:'night',elderId:'elder1',elder:'陳婆婆'},'2026-12-20T10:00:00Z');
  A.recordQuickCombo(comboState,{from:'大女',to:'細仔',type:'night',elderId:'elder1',elder:'陳婆婆'},'2026-12-20T11:00:00Z');
  A.recordQuickCombo(comboState,{from:'細仔',to:'大女',type:'daily',elderId:'elder1',elder:'陳婆婆'},'2026-12-20T12:00:00Z');
  ok(comboState.quickCombos.length===2&&comboState.quickCombos[0].count===2
    &&comboState.quickCombos[0].type==='night','quick combo counted and sorted by use');
  const comboDraft=A.blankEntry('daily');
  ok(A.applyQuickCombo(comboDraft,comboState.quickCombos[0])
    &&comboDraft.from==='大女'&&comboDraft.to==='細仔'&&comboDraft.type==='night'
    &&comboDraft.elder==='陳婆婆','quick combo fills draft');
  ok(A.applyQuickCombo(comboDraft,{from:'',to:''})===false&&A.applyQuickCombo(null,comboState.quickCombos[0])===false,
    'quick combo apply guards');
  const comboRt=A.validateImport(A.exportData(comboState));
  ok(comboRt.quickCombos.length===2&&comboRt.quickCombos[0].count===2,
    'quick combos survive backup roundtrip');
  const oldRt=A.validateImport({entries:[{id:'o1',elder:'陳婆婆',datetime:'2026-12-20T09:00',todos:'買紙巾'}]});
  ok(Array.isArray(oldRt.quickCombos)&&oldRt.quickCombos.length===0,
    'old backup without combos imports cleanly');
  const singleCombo=A.exportSingleElder(comboState,'elder1');
  ok(Array.isArray(singleCombo.quickCombos)&&singleCombo.quickCombos.length===2,
    'single-elder backup includes combos');
  const mergedCombo=A.mergeSingleElder(A.defaultState(),singleCombo);
  ok(!!mergedCombo&&mergedCombo.state.quickCombos.length===2,
    'single-elder merge brings combos');
  const comboId=comboState.quickCombos[0].id;
  ok(A.removeQuickCombo(comboState,comboId)&&comboState.quickCombos.length===1
    &&!A.removeQuickCombo(comboState,'nope'),'quick combo delete');
  const manyState=A.defaultState();
  for(let i=0;i<12;i++)A.recordQuickCombo(manyState,
    {from:'家人'+i,to:'接手'+i,type:'daily',elderId:'elder1',elder:'陳婆婆'});
  ok(manyState.quickCombos.length===A.MAX_QUICK_COMBOS,'quick combos capped at max');
  // v2.2 todo due dates
  ok(A.validDueDate('2026-12-25')==='2026-12-25'&&A.validDueDate('2026-02-30')===''
    &&A.validDueDate('25/12/2026')==='','due date validation rejects impossible dates');
  ok(A.todoLineDue('買紙巾 @2026-12-25')==='2026-12-25'
    &&A.todoLineText('✓ 買紙巾 @2026-12-25')==='買紙巾'
    &&A.todoLineDue('買紙巾')==='','due suffix parsed and stripped from text');
  const due1={id:'d1',elder:'陳婆婆',elderId:'elder1',datetime:'2026-12-18T09:00',
    todos:'無到期事項\n買紙巾 @2026-12-25\n約覆診車 @2026-12-20'};
  const due2={id:'d2',elder:'陳婆婆',elderId:'elder1',datetime:'2026-12-19T09:00',
    todos:'買紙巾 @2026-12-23'};
  const dueItems=A.collectOpenTodos([due1,due2]);
  ok(dueItems.map(x=>x.text).join('|')==='約覆診車|買紙巾|無到期事項'
    &&dueItems[1].due==='2026-12-23'&&dueItems[1].sources.length===2,
    'due sort: earliest due first, no-due last, merged item keeps earliest due');
  ok(A.todoDueStatus('2026-12-20','2026-12-22').kind==='overdue'
    &&A.todoDueStatus('2026-12-20','2026-12-22').days===-2
    &&A.todoDueStatus('2026-12-22','2026-12-22').kind==='today'
    &&A.todoDueStatus('2026-12-25','2026-12-22').kind==='future'
    &&A.todoDueStatus('','2026-12-22').kind==='none','due status overdue/today/future/none');
  const noDueItem=dueItems.find(x=>x.text==='無到期事項');
  ok(A.setTodoDue([due1,due2],noDueItem,'2026-12-21')===1
    &&due1.todos.includes('無到期事項 @2026-12-21'),'set due writes back to source sheet');
  ok(A.setTodoDue([due1],noDueItem,'2026-13-01')===0
    &&due1.todos.includes('@2026-12-21'),'invalid due rejected, data unchanged');
  ok(A.setTodoDue([due1],noDueItem,'')===1
    &&!due1.todos.includes('無到期事項 @'),'clear due removes suffix');
  const paperItem=A.collectOpenTodos([due1,due2]).find(x=>x.text==='買紙巾');
  ok(A.setTodoDue([due1,due2],paperItem,'2026-12-24')===2
    &&due1.todos.includes('買紙巾 @2026-12-24')
    &&due2.todos.includes('買紙巾 @2026-12-24'),'set due updates every source sheet');
  ok(A.completeTodo([due1,due2],paperItem)===2
    &&due1.todos.includes('✓ 買紙巾 @2026-12-24'),
    'complete keeps due suffix on original sheet');
  const carryDraft=A.blankEntry('daily');carryDraft.todos='約覆診車';
  ok(A.carryTodosToDraft(carryDraft,[{text:'買紙巾',due:'2026-12-24'},
    {text:'約覆診車',due:'2026-12-20'}])===1
    &&carryDraft.todos==='約覆診車 @2026-12-20\n買紙巾 @2026-12-24',
    'carry preserves due and adds due to existing line without duplicate');
  ok(A.weeklySummary([{elder:'陳婆婆',elderId:'elder1',datetime:'2026-12-20T09:00',
    todos:'買紙巾 @2026-12-25',meds:{}}],'2026-12-20T12:00').todos[0].due==='2026-12-25',
    'weekly summary todos carry due date');
  // v2.2 gap claim text
  const claimState=A.defaultState();claimState.rosters.elder1.mon.morning='大女';
  const claimGaps=A.rosterGaps(claimState,'elder1','2026-12-21');
  const claimText=A.gapClaimText(claimGaps,'陳婆婆','zh-HK');
  ok(claimText.includes('陳婆婆')&&claimText.includes('2026-12-21')
    &&claimText.includes('午')&&claimText.split('\n').length===claimGaps.total+3,
    'gap claim text lists date/shift/elder');
  ok(!claimText.includes('2026-12-21 星期一 早班')&&!claimText.includes('食藥')
    &&claimText.includes('12月25日 早班 大女'),
    'gap claim text omits filled slots/health, footer shows reply example');
  ok(A.gapClaimText({thisWeek:[],nextWeek:[]},'陳婆婆','zh-HK')===''
    &&A.gapClaimText(null,'陳婆婆','en')==='','gap claim empty when no gaps');
  ok(A.gapClaimText(claimGaps,'Mrs Chan','en').includes('Mrs Chan'),
    'gap claim text trilingual');
  // v2.2 combo bound phrase
  const phState=A.defaultState();
  A.recordQuickCombo(phState,{from:'大女',to:'細仔',type:'night',elderId:'elder1',
    elder:'陳婆婆',comboPhrase:{field:'watch',text:'夜晚陪去廁所'}});
  ok(phState.quickCombos[0].phrase.text==='夜晚陪去廁所'
    &&phState.quickCombos[0].phrase.field==='watch','combo binds common phrase');
  const phDraft=A.blankEntry('daily');
  ok(A.applyQuickCombo(phDraft,phState.quickCombos[0])
    &&phDraft.watch==='夜晚陪去廁所'&&phDraft.from==='大女',
    'combo apply fills phrase into notes');
  A.applyQuickCombo(phDraft,phState.quickCombos[0]);
  ok(phDraft.watch==='夜晚陪去廁所','combo phrase not duplicated on re-apply');
  A.recordQuickCombo(phState,{from:'大女',to:'細仔',type:'night',elderId:'elder1',elder:'陳婆婆'});
  ok(phState.quickCombos[0].phrase.text==='夜晚陪去廁所',
    'auto-record without phrase keeps existing binding');
  const phRt=A.validateImport(A.exportData(phState));
  ok(phRt.quickCombos[0].phrase.text==='夜晚陪去廁所','combo phrase survives backup');
  const phSingle=A.exportSingleElder(phState,'elder1');
  const phMerged=A.mergeSingleElder(A.defaultState(),phSingle);
  ok(!!phMerged&&phMerged.state.quickCombos[0].phrase.text==='夜晚陪去廁所',
    'combo phrase survives single-elder merge');
  ok(A.sanitizeComboPhrase({field:'bogus',text:'x'}).field==='watch'
    &&A.sanitizeComboPhrase({text:'  '})===null
    &&A.sanitizeComboPhrase(null)===null,'combo phrase sanitize guards');
  const todoPhraseDraft=A.blankEntry('daily');
  A.applyQuickCombo(todoPhraseDraft,{from:'大女',to:'細仔',type:'daily',
    phrase:{field:'todos',text:'買紙巾'}});
  ok(todoPhraseDraft.todos==='買紙巾','combo phrase can target todos field');
  ['todoDueHint','todoDueLabel','todoOverdue','todoDueToday','todoDueFuture',
   'todoDueNone','todoDueSet','todoDueClear','todoDueSaved','todoDueBad',
   'gapClaimBtn','gapClaimTitle','gapClaimIntro','gapClaimFooter',
   'comboPhraseLabel','comboPhraseNone','comboPhraseNote','faq16q','faq16a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.2 string present all langs: '+k);
  });
  ['tabTodos','todoCenterTitle','todoCenterNote','todoCenterEmpty','todoDoneBtn',
   'todoCarryBtn','todoCarryAll','gapTitle','gapNote','gapNone','gapThisWeek',
   'gapNextWeek','gapGoFill','gapPopupLine','comboTitle','comboNote','comboNone',
   'comboDel','comboRemember','faq15q','faq15a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.1 string present all langs: '+k);
  });

  // v2.3 todo due-date ICS
  const icsItems=[{text:'買紙巾,大包;唔好忘記',elder:'陳婆婆',due:'2026-12-25'},
    {text:'無到期事項',elder:'陳婆婆',due:''},
    {text:'壞日期',elder:'陳婆婆',due:'2026-02-30'}];
  const todoIcs=A.buildTodoIcs(icsItems,{lang:'zh-HK'});
  ok(!!todoIcs&&todoIcs.includes('BEGIN:VCALENDAR')
    &&(todoIcs.match(/BEGIN:VEVENT/g)||[]).length===1
    &&todoIcs.includes('DTSTART:20261225T090000')
    &&todoIcs.includes('DTEND:20261225T093000'),'todo ics one event per due item');
  ok(todoIcs.includes('SUMMARY:照顧待辦到期')&&!todoIcs.includes('買紙巾')
    &&!todoIcs.includes('陳婆婆'),'todo ics generic title by default, no care details');
  ok(todoIcs.includes('TRIGGER:-P1D'),'todo ics default reminder one day before');
  const todoIcsIn=A.buildTodoIcs(icsItems,
    {lang:'zh-HK',includeText:true,reminderMinutes:15,time:'08:30'});
  ok(todoIcsIn.includes('陳婆婆：買紙巾\\,大包\\;唔好忘記')
    &&todoIcsIn.includes('DTSTART:20261225T083000')
    &&todoIcsIn.includes('TRIGGER:-PT15M'),
    'todo ics opt-in includes text with escaping, custom time/reminder');
  ok(A.buildTodoIcs(icsItems,{reminderMinutes:60}).includes('TRIGGER:-PT1H')
    &&!A.buildTodoIcs(icsItems,{reminderMinutes:null}).includes('VALARM'),
    'todo ics reminder choices incl none');
  ok(A.buildTodoIcs([{text:'x',elder:'y',due:''}])===null
    &&A.buildTodoIcs([])===null&&A.buildTodoIcs(null)===null,
    'todo ics empty when nothing due');
  ok(A.buildTodoIcs(icsItems,{lang:'en'}).includes('Care to-do due')
    &&A.todoIcsEvents(icsItems,{lang:'zh-CN'})[0].summary==='照顾待办到期',
    'todo ics generic title trilingual');
  ok(A.todoIcsEvents(icsItems,{})[0].uid
    ===A.todoIcsEvents(icsItems,{})[0].uid,'todo ics uid stable for re-import');
  // v2.3 claim reply parsing
  const reply=A.parseClaimReply(
    '12月25日 早班 大女\n星期六 晚班 細仔得\n唔知講乜\n2026-12-25 早班 重複人',
    '2026-12-20');
  ok(reply.claims.length===2&&reply.claims[0].date==='2026-12-25'
    &&reply.claims[0].shift==='morning'&&reply.claims[0].name==='大女'
    &&reply.claims[1].date==='2026-12-26'&&reply.claims[1].shift==='evening'
    &&reply.claims[1].name==='細仔','claim reply parses date/weekday/shift/name');
  ok(reply.unmatched.length===1&&reply.unmatched[0]==='唔知講乜',
    'claim reply reports unparsed lines, never guesses');
  const waReply=A.parseClaimReply('[20/12/2026, 19:00] 阿May: 聽日 午班','2026-12-20');
  ok(waReply.claims.length===1&&waReply.claims[0].date==='2026-12-21'
    &&waReply.claims[0].shift==='noon'&&waReply.claims[0].name==='阿May',
    'claim reply uses WhatsApp sender name and tomorrow');
  ok(A.parseClaimReply('25/12 下午 阿May','2026-12-20').claims[0].date==='2026-12-25'
    &&A.parseClaimReply('25/12 下午 阿May','2026-12-20').claims[0].shift==='noon'
    &&A.parseClaimReply('2026-12-25 evening Tom can do it','2026-12-20')
      .claims[0].name==='Tom','claim reply slash date and English shift/name');
  ok(A.parseClaimReply('1月2日 早班 大女','2026-12-20').claims[0].date==='2027-01-02',
    'claim reply month/day already passed rolls to next year');
  ok(A.parseClaimReply('大女得閒','2026-12-20').claims.length===0
    &&A.parseClaimReply('12月25日','2026-12-20').claims.length===0
    &&A.parseClaimReply('','2026-12-20').claims.length===0,
    'claim reply needs both date and shift');
  const claimSt=A.defaultState();claimSt.rosters.elder1.mon.morning='大女';
  const gapsBefore=A.rosterGaps(claimSt,'elder1','2026-12-20').total;
  const claimPv=A.previewClaimReply(claimSt,'elder1',
    '2026-12-21 早班 細仔\n2026-12-22 晚班 阿May\n2026-12-19 早班 過去人\n2026-12-23 午班',
    '2026-12-20');
  const pvConflict=claimPv.claims.find(c=>c.date==='2026-12-21');
  const pvGap=claimPv.claims.find(c=>c.date==='2026-12-22');
  ok(pvConflict.conflict&&pvConflict.current==='大女'
    &&pvGap.isGap&&pvGap.applicable,
    'claim preview flags conflict vs gap');
  ok(claimPv.claims.some(c=>c.past&&!c.applicable)
    &&claimPv.claims.some(c=>!c.name&&!c.applicable),
    'claim preview past and nameless not applicable');
  ok(claimSt.swaps.length===0,'claim preview does not write anything');
  const claimRes=A.applyClaimReply(claimSt,'elder1',claimPv.claims,'2026-12-20');
  ok(claimRes.applied===2&&claimSt.swaps.length===2
    &&claimSt.swaps.every(sw=>sw.reason==='認領回覆')
    &&claimSt.rosters.elder1.mon.morning==='大女',
    'claim apply writes dated swaps, weekly template untouched');
  ok(A.rosterGaps(claimSt,'elder1','2026-12-20').total===gapsBefore-1,
    'claim apply fills the claimed gap');
  ok(A.applyClaimReply(claimSt,'elder1',claimPv.claims,'2026-12-20').applied===0
    &&claimSt.swaps.length===2,'claim apply idempotent');
  const claimPv2=A.previewClaimReply(claimSt,'elder1',
    '2026-12-22 晚班 阿May','2026-12-20');
  ok(claimPv2.claims[0].already&&!claimPv2.claims[0].applicable,
    'claim preview already-claimed flagged');
  // v2.3 combo multiple phrases + tags
  const multiSt=A.defaultState();
  A.recordQuickCombo(multiSt,{from:'大女',to:'細仔',type:'daily',elderId:'elder1',
    elder:'陳婆婆'},undefined,
    {phrases:[{field:'watch',text:'夜晚陪去廁所'},{field:'todos',text:'買紙巾'},
      {field:'watch',text:'夜晚陪去廁所'}],tags:['clinic','important','clinic']});
  ok(multiSt.quickCombos[0].phrases.length===2
    &&multiSt.quickCombos[0].phrase.text==='夜晚陪去廁所'
    &&multiSt.quickCombos[0].tags.join(',')==='clinic,important',
    'combo binds multiple phrases and tags deduped');
  const multiDraft=A.blankEntry('daily');
  multiDraft.watch='夜晚陪去廁所';multiDraft.tags=['visit'];
  A.applyQuickCombo(multiDraft,multiSt.quickCombos[0]);
  A.applyQuickCombo(multiDraft,multiSt.quickCombos[0]);
  ok(multiDraft.watch==='夜晚陪去廁所'&&multiDraft.todos==='買紙巾'
    &&multiDraft.tags.join(',')==='visit,clinic,important',
    'combo apply fills all phrases/tags without duplicates');
  A.recordQuickCombo(multiSt,{from:'大女',to:'細仔',type:'daily',elderId:'elder1',
    elder:'陳婆婆',tags:['fall']});
  ok(multiSt.quickCombos[0].phrases.length===2
    &&multiSt.quickCombos[0].tags.join(',')==='clinic,important',
    'auto-record without binding keeps phrases and tags');
  const multiRt=A.validateImport(A.exportData(multiSt));
  ok(multiRt.quickCombos[0].phrases.length===2
    &&multiRt.quickCombos[0].tags.length===2,'combo phrases/tags survive backup');
  const multiMerged=A.mergeSingleElder(A.defaultState(),
    A.exportSingleElder(multiSt,'elder1'));
  ok(!!multiMerged&&multiMerged.state.quickCombos[0].phrases.length===2
    &&multiMerged.state.quickCombos[0].tags.length===2,
    'combo phrases/tags survive single-elder merge');
  const legacyCombo=A.sanitizeQuickCombo({from:'大女',to:'細仔',
    phrase:{field:'watch',text:'舊句子'}});
  ok(legacyCombo.phrases.length===1&&legacyCombo.tags.length===0
    &&A.sanitizeComboPhrases('junk').length===0
    &&A.sanitizeComboPhrases([{field:'bogus',text:'x'}])[0].field==='watch',
    'legacy single-phrase combo migrates, sanitize guards');

  /* ---- v2.4 global search / versions / weekly print pack ---- */
  const gsState=A.demoState('zh-HK');
  gsState.rosters.elder1.tue.noon='大女（示範）';
  const gs=A.globalSearch(gsState,'紙巾','zh-HK');
  ok(gs.groups.entries.length>=1&&gs.groups.todos.length>=1
    &&gs.groups.phrases.length>=1,'global search groups entries/todos/phrases');
  const gsName=A.globalSearch(gsState,'大女','zh-HK');
  ok(gsName.groups.roster.length>=1&&gsName.groups.entries.length>=1,
    'global search finds roster names and handovers');
  const gsTag=A.globalSearch(gsState,'重要','zh-HK');
  ok(gsTag.groups.tags.length===1&&gsTag.groups.tags[0].tag==='important'
    &&gsTag.groups.tags[0].count>=1,'global search finds tags by label');
  ok(A.globalSearch(gsState,'','zh-HK').total===0
    &&A.globalSearch(gsState,'不存在xyz','zh-HK').total===0
    &&A.globalSearch(gsState,'陳婆婆 紙巾','zh-HK').groups.entries.length>=1,
    'global search empty/no-match/multi-term');
  ok(A.globalSearch(gsState,'tissue','en').total>=0
    &&A.searchSnippet('前面文字紙巾後面文字',['紙巾']).includes('紙巾'),
    'global search snippet');
  // versions: edit keeps old, cap 10, restore reversible, backup roundtrip
  const vState=A.defaultState();
  const vEntry=A.blankEntry('daily');
  Object.assign(vEntry,{id:'v1',elder:'陳婆婆',elderId:'elder1',
    datetime:'2026-12-20T09:00',watch:'舊注意',todos:'買紙巾'});
  vState.entries=[vEntry];
  const vDraft=JSON.parse(JSON.stringify(vEntry));vDraft.watch='新注意';
  const edited=A.applyEntryEdit(vState,vDraft,'2026-12-20T10:00:00.000Z');
  ok(!!edited&&edited.watch==='新注意'&&edited.versions.length===1
    &&edited.versions[0].entry.watch==='舊注意'
    &&vState.entries.length===1,'entry edit keeps previous version in place');
  const noChange=A.applyEntryEdit(vState,
    JSON.parse(JSON.stringify(edited)),'2026-12-20T10:05:00.000Z');
  ok(noChange.versions.length===1,'unchanged edit adds no version');
  ok(A.entryDiff(edited.versions[0].entry,edited)
    .some(d=>d.field==='watch'&&d.from==='舊注意'&&d.to==='新注意'),
    'entry diff shows changed field');
  const curEntry=vState.entries[0];
  ok(A.restoreEntryVersion(curEntry,0,'2026-12-20T11:00:00.000Z')
    &&curEntry.watch==='舊注意'&&curEntry.versions.length===2
    &&curEntry.versions[0].entry.watch==='新注意',
    'restore old version keeps current version first');
  for(let i=0;i<15;i++){curEntry.watch='版本'+i;
    A.pushEntryVersion(curEntry,'2026-12-20T12:00:00.000Z');}
  ok(curEntry.versions.length===A.MAX_ENTRY_VERSIONS
    &&curEntry.versions.every(v=>!v.entry.versions.length),
    'versions capped at 10 without nesting');
  const vRt=A.validateImport(A.exportData(vState));
  ok(vRt.entries[0].versions.length===A.MAX_ENTRY_VERSIONS,
    'versions survive full backup roundtrip');
  const vSingle=A.mergeSingleElder(A.defaultState(),
    A.exportSingleElder(vState,'elder1'));
  ok(!!vSingle&&vSingle.state.entries[0].versions.length
    ===A.MAX_ENTRY_VERSIONS,'versions survive single-elder backup');
  const dirtyVer=A.sanitizeEntry({id:'x',elder:'陳婆婆',
    versions:[{savedAt:'2026-12-20',entry:{id:'x',elder:'舊稱呼',
      versions:[{savedAt:'nested',entry:{id:'x'}}]}},
      {junk:true},null]});
  ok(dirtyVer.versions.length===1
    &&dirtyVer.versions[0].entry.versions.length===0,
    'sanitize versions drops junk and nesting');
  const ackEntry=Object.assign(A.blankEntry('daily'),
    {id:'ackv',elder:'陳婆婆',datetime:'2026-12-20T09:00'});
  A.applyAck([ackEntry],{id:'ackv',elder:'陳婆婆',
    datetime:'2026-12-20T09:00',by:'細仔',at:'2026-12-20T18:00'});
  ok(ackEntry.versions.length===1,'ack change keeps previous version');
  const todoEntry=Object.assign(A.blankEntry('daily'),
    {id:'tdv',elder:'陳婆婆',elderId:'elder1',
     datetime:'2026-12-20T09:00',todos:'買紙巾'});
  const todoItems=A.collectOpenTodos([todoEntry]);
  A.completeTodo([todoEntry],todoItems[0]);
  ok(todoEntry.versions.length===1
    &&todoEntry.versions[0].entry.todos==='買紙巾',
    'todo completion keeps previous version');
  // weekly print pack: Mon-Sun entries, roster swap, open todos, footers
  const packState=A.demoState('zh-HK');
  packState.entries[0].datetime='2026-12-21T09:00'; // Monday
  packState.entries[1].datetime='2026-12-20T09:00'; // previous Sunday
  packState.rosters.elder1.mon.morning='大女';
  packState.swaps=[{id:'sw1',elderId:'elder1',date:'2026-12-21',
    shift:'morning',from:'大女',to:'細仔',reason:'',createdAt:''}];
  const pack=A.weeklyPrintPack(packState,'elder1','zh-HK','2026-12-23');
  ok(pack.from==='2026-12-21'&&pack.to==='2026-12-27'
    &&pack.entryCount===1,'weekly pack covers Mon-Sun entries only');
  ok(pack.pages.length===4
    &&pack.pages.map(x=>x.kind).join(',')==='summary,roster,todos,entry'
    &&pack.pages.every(x=>x.footer.includes(A.APP_VERSION)),
    'weekly pack pages separated with privacy footer');
  ok(pack.pages[1].lines.join(' ').includes('細仔')
    &&pack.pages[1].lines.join(' ').includes('⇄'),
    'weekly pack roster applies swap');
  ok(pack.pages[2].lines.join(' ').includes('買紙巾')
    &&pack.pages[0].lines.join(' ').includes('2026-12-21'),
    'weekly pack summary and open todos');
  const packEmpty=A.weeklyPrintPack(A.defaultState(),'elder1','en','2026-12-23');
  ok(packEmpty.entryCount===0&&packEmpty.pages.length===4
    &&packEmpty.pages[3].lines.join(' ').includes('No handovers'),
    'weekly pack empty week still prints honestly');

  // v2.5 clinic summary: last 30 days only, trend counts, med rate,
  // incidents, open todos, editable questions, honest empty
  const csState=A.defaultState();
  csState.elders=[{id:'elder1',name:'陳婆婆',archived:false}];
  const mk=(id,dt,extra)=>Object.assign(A.blankEntry('daily'),
    {id:id,elder:'陳婆婆',elderId:'elder1',datetime:dt},extra||{});
  csState.entries=[
   mk('cs-old','2026-11-01T09:00',{spirit:'low',incident:'舊事件唔應入',
     meds:{morning:'not',noon:'',evening:'',bedtime:''}}),
   mk('cs-1','2026-12-01T09:00',{spirit:'low',sleep:'ok',
     incident:'下晝差啲跣倒，無跌低',todos:'買紙巾',
     questions:'夜晚瞓得唔好？',
     meds:{morning:'taken',noon:'not',evening:'na',bedtime:''}}),
   mk('cs-2','2026-12-19T09:00',{spirit:'good',sleep:'low',
     incident:'',todos:'約覆診車 @2026-12-22\n✓ 已買藥',
     questions:'藥物要唔要調整？',
     nextAppt:'2026-12-23 10:00 示範醫院覆診',
     meds:{morning:'taken',noon:'taken',evening:'',bedtime:''}})];
  const cs=A.clinicSummary(csState,'elder1','zh-HK','2026-12-20');
  ok(cs.from==='2026-11-21'&&cs.to==='2026-12-20'&&cs.count===2,
    'clinic summary covers last 30 days only');
  ok(cs.status.spirit.low===1&&cs.status.spirit.lowEarlier===1
    &&cs.status.spirit.lowRecent===0&&cs.status.sleep.lowRecent===1,
    'clinic summary status trend recent vs earlier counts');
  ok(cs.meds.taken===3&&cs.meds.not===1&&cs.rate===75
    &&cs.meds.byShift.noon.not===1,
    'clinic summary medication tick rate and by shift');
  ok(cs.incidents.length===1&&cs.incidents[0].text.includes('跣倒')
    &&!cs.lines.join(' ').includes('舊事件'),
    'clinic summary incidents in range only');
  ok(cs.todos.length===2&&cs.questions.length===2
    &&cs.nextAppt.includes('2026-12-23'),
    'clinic summary open todos questions next appointment');
  ok(cs.lines.join(' ').includes('唔係醫療建議')
    &&cs.lines.join(' ').includes('唔判斷病情'),
    'clinic summary disclaimer not medical advice');
  A.setClinicQuestions(csState,'elder1','新問題一\n新問題二');
  const cs2=A.clinicSummary(csState,'elder1','zh-HK','2026-12-20');
  ok(cs2.questions.join(',')==='新問題一,新問題二',
    'clinic questions editable and stored per elder');
  const csRt=A.validateImport(A.exportData(csState));
  ok(csRt.clinicQuestions.elder1==='新問題一\n新問題二',
    'clinic questions survive full backup');
  const csSingle=A.mergeSingleElder(A.defaultState(),
    A.exportSingleElder(csState,'elder1'));
  ok(!!csSingle&&csSingle.state.clinicQuestions.elder1
    ==='新問題一\n新問題二','clinic questions survive single backup');
  const csEmpty=A.clinicSummary(A.defaultState(),'elder1','en','2026-12-20');
  ok(csEmpty.count===0&&csEmpty.rate===null
    &&csEmpty.lines.join(' ').includes('nothing to summarise'),
    'clinic summary empty honest no fake figures');
  ok(A.clinicSummary(csState,'elder1','en','2026-12-20')
    .lines.join(' ').includes('not medical advice'),
    'clinic summary English disclaimer');
  // v2.5 saved searches: recent dedupe/cap, favorites toggle, remove, backup
  let recent=[];
  recent=A.addRecentSearch(recent,'紙巾');
  recent=A.addRecentSearch(recent,'覆診');
  recent=A.addRecentSearch(recent,'紙巾');
  ok(recent.join(',')==='紙巾,覆診','recent search dedupe moves to front');
  for(let i=0;i<15;i++)recent=A.addRecentSearch(recent,'關鍵字'+i);
  ok(recent.length===A.MAX_SEARCH_RECENT,'recent search capped');
  ok(A.addRecentSearch(recent,'  ').length===A.MAX_SEARCH_RECENT,
    'blank search not recorded');
  let fav=A.toggleFavoriteSearch([],'重要');
  ok(fav.added&&fav.list.join(',')==='重要','favorite search added');
  fav=A.toggleFavoriteSearch(fav.list,'重要');
  ok(!fav.added&&fav.list.length===0,'favorite search toggled off');
  ok(A.removeSearchTerm(['紙巾','覆診'],'紙巾').join(',')==='覆診'
    &&A.sanitizeSearchList([' 紙巾 ','紙巾','',123]).join(',')==='紙巾',
    'search term remove and sanitize');
  const ssState=A.defaultState();
  ssState.searchRecent=['紙巾'];ssState.searchFavorites=['重要'];
  const ssRt=A.validateImport(A.exportData(ssState));
  ok(ssRt.searchRecent[0]==='紙巾'&&ssRt.searchFavorites[0]==='重要',
    'saved searches survive backup roundtrip');
  const ssOld=A.validateImport({entries:[]});
  ok(Array.isArray(ssOld.searchRecent)&&ssOld.searchRecent.length===0
    &&typeof ssOld.clinicQuestions==='object',
    'old backup without v2.5 fields imports cleanly');
  // v2.5 data health: orphan/duplicate/expired/backup/storage/mismatch
  const dhState=A.defaultState();
  dhState.elders=[{id:'elder1',name:'陳婆婆',archived:false}];
  const dhE=mk('dh1','2026-12-19T09:00',{watch:'注意',photoCount:1});
  const dhDup=JSON.parse(JSON.stringify(dhE));dhDup.id='dh2';
  dhDup.photoCount=0;
  dhState.entries=[dhE,dhDup];
  dhState.trash=[{entry:mk('dh-trash','2026-11-01T09:00'),
    deletedAt:'2026-11-01T10:00:00.000Z'}];
  dhState.lastBackupAt='2026-11-01T10:00:00.000Z';
  const dh=A.dataHealthCheck(dhState,[
    {id:'ph1',entryId:'dh1',size:100},
    {id:'ph-orphan',entryId:'gone',size:200},
    {id:'ph-trash',entryId:'dh-trash',size:50}],
    '2026-12-20T10:00:00.000Z');
  const dhItem=k=>dh.items.find(x=>x.key===k);
  ok(dh.orphanCount===1&&dhItem('orphanPhotos').ids[0]==='ph-orphan'
    &&dhItem('orphanPhotos').bytes===200,
    'health orphan photos excludes trash photos');
  ok(dh.duplicateCount===1&&dhItem('duplicates').groups===1,
    'health duplicate handovers detected');
  ok(dh.expiredTrashCount===1&&dhItem('expiredTrash').level==='warn',
    'health expired trash detected');
  ok(dh.backup.level==='stale'&&dhItem('backup').level==='warn',
    'health stale backup warned');
  ok(dhItem('storage').estBytes>350&&dhItem('integrity').count===0
    &&dhItem('photoMismatch').count===0,
    'health storage estimate integrity photo match');
  const dhMismatch=A.dataHealthCheck(dhState,[],
    '2026-12-20T10:00:00.000Z');
  ok(dhMismatch.items.find(x=>x.key==='photoMismatch').count===1,
    'health photo count mismatch detected');
  const dhCleanState=A.defaultState();
  dhCleanState.lastBackupAt='2026-12-20T09:00:00.000Z';
  const dhClean=A.dataHealthCheck(dhCleanState,[],
    '2026-12-20T10:00:00.000Z');
  ok(dhClean.warnCount===0,'health clean state no warnings');
  ok(dhState.entries.length===2&&dhState.trash.length===1,
    'health check never deletes anything');

  // v2.6 calendar month view
  const calState=A.defaultState();
  const mkCal=(id,dt,type,extra)=>Object.assign(A.blankEntry(type||'daily'),
    {id:id,elder:'陳婆婆',elderId:'elder1',datetime:dt},extra||{});
  calState.entries=[
    mkCal('cal1','2026-12-20T09:00','daily',
      {todos:'買紙巾 @2026-12-25\n✓ 已做嘢 @2026-12-20',
       nextAppt:'2026-12-23 10:00 示範醫院覆診'}),
    mkCal('cal2','2026-12-20T18:00','clinic',{}),
    mkCal('cal3','2026-11-30T09:00','daily',{})];
  const cal=A.calendarMonth(calState,'elder1','2026-12','2026-12-20');
  ok(cal.cells.length%7===0&&cal.cells[0].date==='2026-11-30',
    'calendar monday-first grid');
  const calDay=d=>cal.cells.find(c=>c.date===d);
  ok(calDay('2026-12-20').entryCount===2
    &&calDay('2026-12-20').clinicCount===1
    &&calDay('2026-12-20').isToday,
    'calendar entry and clinic-type counts today');
  ok(calDay('2026-12-23').clinicCount===1
    &&calDay('2026-12-23').entryCount===0,
    'calendar clinic arrangement on appointment day');
  ok(calDay('2026-12-25').todoCount===1
    &&calDay('2026-12-20').todoCount===0,
    'calendar open todo due only, done excluded');
  ok(cal.totals.entries===2&&cal.totals.clinic===2
    &&cal.totals.todos===1,'calendar month totals in-month only');
  ok(A.shiftYearMonth('2026-12',1)==='2027-01'
    &&A.shiftYearMonth('2026-01',-1)==='2025-12',
    'calendar shift month across year');
  ok(A.calendarMonth(calState,'all','bad','2026-12-20').ym==='2026-12',
    'calendar bad month falls back to today month');
  ok(A.calendarMonth(calState,'nobody','2026-12','2026-12-20')
    .totals.entries===0,'calendar elder filter');

  // v2.6 question templates
  ['zh-HK','zh-CN','en'].forEach(l=>{
    const groups=A.questionTemplates(l);
    ok(groups.length===5
      &&groups.every(g=>g.label&&g.questions.length===3),
      'question templates five categories: '+l);});
  ok(A.questionTemplates('zh-HK').map(g=>g.cat).join(',')
    ==='meds,sleep,appetite,activity,visit',
    'question template categories order');
  const qAdd=A.addQuestionToList('夜晚瞓得唔好，可以點改善？',
    '漏食一劑應該點處理？');
  ok(qAdd.added&&qAdd.text.split('\n').length===2,
    'question template adds to list');
  ok(!A.addQuestionToList(qAdd.text,'漏食一劑應該點處理？').added,
    'question template duplicate skipped');
  const qFull=Array.from({length:20},(_,i)=>'問題'+i).join('\n');
  ok(A.addQuestionToList(qFull,'新問題').reason==='full',
    'question list cap 20');
  let customTpl=A.addCustomQuestionTemplate([],'  我想問嘅問題  ','custom');
  ok(customTpl.added&&customTpl.list[0].text==='我想問嘅問題',
    'custom question template saved trimmed');
  ok(!A.addCustomQuestionTemplate(customTpl.list,'我想問嘅問題').added,
    'custom question template duplicate skipped');
  ok(A.removeCustomQuestionTemplate(customTpl.list,'我想問嘅問題').length===0,
    'custom question template removed');
  ok(A.sanitizeCustomQuestionTemplates(
    [{text:'好問題',cat:'evil'},'字串範本',{text:'好問題'},42,null])
    .length===2,'custom templates sanitize dedupe garbage');
  const tplState=A.defaultState();
  tplState.customQuestionTemplates=customTpl.list;
  const tplRt=A.validateImport(A.exportData(tplState));
  ok(tplRt.customQuestionTemplates.length===1,
    'custom templates full backup roundtrip');
  const tplSingle=A.exportSingleElder(tplState,'elder1');
  ok(tplSingle.customQuestionTemplates.length===1,
    'custom templates single-elder export');
  const tplOld=A.validateImport({entries:[]});
  ok(Array.isArray(tplOld.customQuestionTemplates)
    &&tplOld.customQuestionTemplates.length===0,
    'old backup without templates compatible');

  // v2.6 restore drill preview (no writing)
  const drillState=A.defaultState();
  drillState.entries=[mkCal('dr1','2026-12-20T09:00')];
  drillState.trash=[{entry:mkCal('dr2','2026-12-19T09:00'),
    deletedAt:'2026-12-20T10:00:00.000Z'}];
  const drillObj=A.exportData(drillState);
  drillObj.photos=[{id:'ph1',entryId:'dr1',size:100,createdAt:'2026-12-20'},
    {bad:true}];
  const drillPv=A.backupPreview(drillObj);
  ok(drillPv.kind==='full'&&drillPv.entries===1&&drillPv.elders===1
    &&drillPv.photos===1&&drillPv.trash===1,
    'restore preview full counts valid photos only');
  ok(A.backupPreview({nope:1})===null
    &&A.backupPreview(null)===null,'restore preview rejects garbage');
  ok(A.backupPreview({encrypted:true,salt:'x'}).kind==='encrypted',
    'restore preview encrypted marker');
  const drillSingle=A.exportSingleElder(drillState,'elder1');
  const drillSinglePv=A.backupPreview(drillSingle);
  ok(drillSinglePv.kind==='single-elder'&&drillSinglePv.entries===1,
    'restore preview single-elder counts');
  const drillPlain=await A.inspectBackupText(JSON.stringify(drillObj),'');
  ok(drillPlain.ok&&!drillPlain.encrypted
    &&drillPlain.preview.entries===1,'inspect plain backup ok');
  const drillEnc=await A.encryptBackup(drillObj,'drill-pass-123');
  const drillNeed=await A.inspectBackupText(JSON.stringify(drillEnc),'');
  ok(!drillNeed.ok&&drillNeed.error==='need-password',
    'inspect encrypted needs password');
  const drillWrong=await A.inspectBackupText(
    JSON.stringify(drillEnc),'wrong-pass-123');
  ok(!drillWrong.ok&&drillWrong.error==='wrong-password'
    &&drillWrong.passwordOk===false,'inspect wrong password rejected');
  const drillOk=await A.inspectBackupText(
    JSON.stringify(drillEnc),'drill-pass-123');
  ok(drillOk.ok&&drillOk.passwordOk===true
    &&drillOk.preview.entries===1,'inspect encrypted correct password');
  const drillBad=await A.inspectBackupText('not json','');
  ok(!drillBad.ok&&drillBad.error==='invalid',
    'inspect garbage invalid');
  ok(drillState.entries.length===1,
    'restore drill preview never writes');

  ['calTitle','calNote','calPrev','calNext','calThisMonth','calEntryMark',
   'calClinicMark','calTodoMark','calEntryCount','calClinicCount',
   'calTodoCount','calCellLabel','calSelectedDay','calNoRecord',
   'calClearDay','calTodayMark','qTplTitle','qTplNote','qTplCatMeds',
   'qTplCatSleep','qTplCatAppetite','qTplCatActivity','qTplCatVisit',
   'qTplCatCustom','qTplMedsList','qTplSleepList','qTplAppetiteList',
   'qTplActivityList','qTplVisitList','qTplAdd','qTplAdded','qTplAlready',
   'qTplFull','qTplCustomPh','qTplCustomAdd','qTplCustomNone','qTplRemove',
   'restoreTitle','restoreNote','restorePick','restorePw',
   'restorePreviewTitle','restoreCounts','restoreElders','restoreExportedAt',
   'restoreEncryptedOk','restorePlain','restoreNeedPw','restoreWrongPw',
   'restoreInvalid','restoreConfirm','restoreCancelNote','restoreSingle',
   'restoreFull','restoreCurrent','faq20q','faq20a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.6 string present all langs: '+k);
  });

  ['clinicSumBtn','clinicSumTitle','clinicSumNote','clinicSumRange',
   'clinicSumCount','clinicSumStatus','clinicSumTrend','clinicSumMeds',
   'clinicSumIncidents','clinicSumNoIncident','clinicSumIncidentMore',
   'clinicSumTodos','clinicSumQuestions','clinicSumQuestionsPh',
   'clinicSumNone','clinicSumNext','clinicSumPrint','clinicSumCopy',
   'clinicSumDisclaimer','searchRecent','searchFavorites','searchFavAdd',
   'searchFavRemove','searchClearRecent','searchClearFavorites',
   'searchRecentNone','searchFavNone','searchSavedNote','searchRemoveOne',
   'healthTitle','healthNote','healthRun','healthOk','healthWarnCount',
   'healthOrphanPhotos','healthOrphanFix','healthDuplicates',
   'healthDuplicatesFix','healthExpiredTrash','healthExpiredTrashFix',
   'healthBackup','healthBackupFix','healthStorage','healthStorageFix',
   'healthIntegrity','healthIntegrityFix','healthPhotoMismatch',
   'healthPhotoMismatchFix','healthGo','healthFixNow','healthItemOk',
   'healthCount','faq19q','faq19a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.5 string present all langs: '+k);
  });

  ['tabSearch','searchTitle','searchNote','globalSearchPh','searchNone',
   'searchCount','searchGroupEntries','searchGroupTodos','searchGroupRoster',
   'searchGroupPhrases','searchGroupTags','searchAllElders','editEntry',
   'editingTitle','editingNote','editCancel','versionsBtn','versionsTitle',
   'versionsNote','versionSavedAt','versionRestore','versionRestoreConfirm',
   'versionRestored','versionNoDiff','versionCurrent','versionOld',
   'weekPackBtn','weekPackTitle','weekPackNote','weekPackSummary',
   'weekPackRoster','weekPackTodos','weekPackEntries','weekPackNone',
   'weekPackRange','weekPackCount','faq18q','faq18a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.4 string present all langs: '+k);
  });

  ['todoIcsTitle','todoIcsNote','todoIcsInclude','todoIcsGenericTitle',
   'todoIcsDesc','todoIcsReminder','todoIcsRem15','todoIcsRem60','todoIcsRemDay',
   'todoIcsRemNone','todoIcsTime','todoIcsBtn','todoIcsPreview','todoIcsEmpty',
   'todoIcsPrivacyWarn','claimReplyTitle','claimReplyNote','claimReplyPh',
   'claimReplyParse','claimReplyPreviewTitle','claimReplyNone',
   'claimReplyUnmatched','claimReplyConfirm','claimReplyDone','claimReplyNoName',
   'claimReplyPast','claimReplyGap','claimReplyFilled','claimReplyAlready',
   'claimReplySwapNote','comboBindTitle','comboBindPhrases','comboBindTags',
   'comboBindNote','faq17q','faq17a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string' && A.I18N[l][k].length>0),
      'v2.3 string present all langs: '+k);
  });

  // v2.7 family sharing stats
  const shareState=A.defaultState();
  shareState.elders=[{id:'elder1',name:'陳婆婆',archived:false},
    {id:'elder2',name:'李伯伯',archived:false}];
  shareState.activeElderId='elder1';
  const mkEntry=(id,dt,from,elderId,todos,nextAppt)=>{
    const e=A.blankEntry('daily');e.id=id;e.datetime=dt;e.from=from;
    e.to='接手';e.elder='陳婆婆';e.elderId=elderId;e.todos=todos||'';
    e.nextAppt=nextAppt||'';return e;};
  shareState.entries=[
    mkEntry('s1','2026-12-20T09:00','大女','elder1',
      '✓ 買紙巾\n買尿片 @2026-12-25','2026-12-23 上午10點 示範醫院覆診'),
    mkEntry('s2','2026-12-19T09:00','大女','elder1','✓ 覆診紙'),
    mkEntry('s3','2026-12-14T09:00','細仔','elder1',''),
    mkEntry('s4','2026-12-13T09:00','細仔','elder1',''),
    mkEntry('s5','2026-12-20T10:00','外人','elder2','✓ 唔應該計')];
  shareState.rosters={elder1:A.blankRoster(),elder2:A.blankRoster()};
  shareState.rosters.elder1.mon.morning='大女';
  shareState.rosters.elder1.tue.morning='大女';
  shareState.rosters.elder1.wed.evening='細仔';
  shareState.swaps=[{id:'sw1',elderId:'elder1',date:'2026-12-16',
    shift:'evening',from:'細仔',to:'阿May',reason:''}];
  const share7=A.familyShareStats(shareState,'elder1',7,'2026-12-20');
  const byName={};share7.people.forEach(x=>{byName[x.name]=x;});
  ok(share7.from==='2026-12-14'&&share7.to==='2026-12-20',
    'share 7d window Mon-Sun dates');
  ok(byName['大女']&&byName['大女'].handovers===2
    &&byName['大女'].todosDone===2&&byName['大女'].rosterShifts===2,
    'share counts handovers/todos/roster for 大女');
  ok(byName['細仔']&&byName['細仔'].handovers===1
    &&byName['細仔'].rosterShifts===0,
    'share swap overrides roster person');
  ok(byName['阿May']&&byName['阿May'].rosterShifts===1
    &&byName['阿May'].handovers===0,'share swap receiver counted');
  ok(!byName['外人'],'share other elder excluded');
  ok(share7.people.map(x=>x.name).join('|')===
    share7.people.map(x=>x.name).slice()
      .sort((a,b)=>a.localeCompare(b)).join('|'),
    'share sorted by name not by count (no ranking)');
  const share30=A.familyShareStats(shareState,'elder1',30,'2026-12-20');
  const by30={};share30.people.forEach(x=>{by30[x.name]=x;});
  ok(by30['細仔'].handovers===2,'share 30d includes older handover');
  ok(by30['大女'].rosterShifts>byName['大女'].rosterShifts,
    'share 30d roster expands over more days');
  ok(A.familyShareStats(A.defaultState(),'elder1',7,'2026-12-20')
    .people.length===0,'share empty state no fake people');
  ok(share7.totals.handovers===3&&share7.totals.todosDone===2,
    'share totals');

  // v2.7 calendar print data
  const calPrint=A.calendarPrintData(shareState,'elder1','2026-12',
    'zh-HK','2026-12-20');
  ok(calPrint.elderName==='陳婆婆'&&calPrint.ym==='2026-12'
    &&calPrint.weekdays.length===7,'cal print elder/month/weekdays');
  ok(calPrint.cells.length%7===0,'cal print whole weeks');
  const cell20=calPrint.cells.find(c=>c.date==='2026-12-20');
  ok(cell20&&cell20.isToday&&cell20.marks.includes('交 1'),
    'cal print today flagged with handover mark');
  const cell23=calPrint.cells.find(c=>c.date==='2026-12-23');
  ok(cell23&&cell23.marks.includes('診 1'),'cal print clinic mark');
  const calPrintEn=A.calendarPrintData(shareState,'elder1','2026-12',
    'en','2026-12-20');
  ok(calPrintEn.cells.find(c=>c.date==='2026-12-20')
    .marks.includes('H 1'),'cal print English marks');
  ok(!JSON.stringify(calPrint).includes('買紙巾'),
    'cal print counts only, no todo details');

  // v2.7 gentle completeness
  const compBlank=A.handoverCompleteness(A.blankEntry('daily'));
  ok(!compBlank.complete
    &&compBlank.items.map(x=>x.key).join(',')==='from,to,status,todos',
    'completeness blank draft lists gentle items');
  ok(compBlank.items.find(x=>x.key==='status').fields.length===5,
    'completeness all status blank');
  const compFull=A.blankEntry('daily');
  compFull.from='大女';compFull.to='細仔';compFull.todos='買紙巾';
  A.STATUS_KEYS.forEach(k=>{compFull[k]='good';});
  ok(A.handoverCompleteness(compFull).complete,
    'completeness filled draft complete');
  compFull.sleep='na';
  const compNa=A.handoverCompleteness(compFull);
  ok(!compNa.complete&&compNa.items.length===1
    &&compNa.items[0].fields.join(',')==='sleep',
    'completeness not-observed pointed out only');
  const persHide=A.defaultPersonalization();
  persHide.status.sleep.show=false;
  ok(A.handoverCompleteness(compFull,persHide).complete,
    'completeness respects hidden status items');
  ok(!('score' in compBlank)&&!('percent' in compBlank),
    'completeness has no score');

  ['shareTitle','shareNote','shareHandovers','shareRoster',
   'shareTodosDone','shareNone','shareTodoNote','calPrintBtn',
   'calPrintTitle','calPrintNote','completeTitle','completeNote',
   'completeOk','completeTo','completeFrom','completeStatus',
   'completeTodos','faq21q','faq21a'].forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string'
      &&A.I18N[l][k].length>0),'v2.7 string present all langs: '+k);
  });
  ok(A.I18N['zh-HK'].shareNote.includes('唔係排名'),
    'share note says not a ranking');
  ok(A.I18N['zh-HK'].completeNote.includes('照樣儲存'),
    'completeness note says saving still allowed');

  // v2.8 gratitude card (no ranking) + self-care rotation
  const thanks=A.gratitudeCard({name:'大女',handovers:3,rosterShifts:5,todosDone:2},
    {days:7},'陳婆婆','zh-HK');
  ok(thanks.title.includes('大女')&&thanks.text.includes('陳婆婆')
    &&thanks.line.includes('3')&&thanks.line.includes('5')
    &&thanks.line.includes('2'),'gratitude card counts and elder');
  ok(thanks.period==='過去 7 日'
    &&A.gratitudeCard({name:'細仔'},{days:30},'陳婆婆','zh-HK').period==='過去 30 日',
    'gratitude card period 7/30');
  ok(!thanks.text.includes('細仔')&&!thanks.text.includes('排名'),
    'gratitude card no other person, no ranking');
  const thanksEn=A.gratitudeCard({name:'May',handovers:1,rosterShifts:0,todosDone:0},
    {days:7},'Mrs Chan','en');
  ok(thanksEn.text.includes('Thank you, May')
    &&thanksEn.line.includes('1 handovers'),'gratitude card English');
  ok(A.gratitudeCard(null,null,'','zh-HK').handovers===0,
    'gratitude card empty safe');
  ok(A.SELF_CARE_KEYS.length===5,'self-care five rotating tips');
  ok(A.selfCareTipIndex('2026-12-20')>=0
    &&A.selfCareTipIndex('2026-12-20')<5
    &&A.selfCareTipIndex('2026-12-21')===(A.selfCareTipIndex('2026-12-20')+1)%5,
    'self-care tip rotates daily');
  ok(A.selfCareTipIndex('bad-date')===0,'self-care bad date safe');
  ok(A.shouldShowSelfCare({},false)
    &&!A.shouldShowSelfCare({selfCareOff:true},false)
    &&!A.shouldShowSelfCare({},true)
    &&!A.shouldShowSelfCare(null,true),'self-care show/dismiss/never');
  ok(html.includes('https://matthewksc1219.github.io/elder-care-card/'),
    'med card link points to Pages');
  ok(!html.includes("MED_CARD_URL='https://github.com/matthewksc1219/elder-care-card'"),
    'med card old repo link removed');
  ['thanksBtn','thanksPrintBtn','thanksTitle','thanksIntro','thanksPeriod7',
   'thanksPeriod30','thanksLine','thanksClosing','thanksNote','selfCareTitle',
   'selfCare1','selfCare2','selfCare3','selfCare4','selfCare5',
   'selfCareClose','selfCareNever','selfCareHotline','faq22q','faq22a']
   .forEach(k=>{
    ok(langs.every(l=>typeof A.I18N[l][k]==='string'
      &&A.I18N[l][k].length>0),'v2.8 string present all langs: '+k);
  });
  ok(A.I18N['zh-HK'].thanksNote.includes('唔排名'),
    'thanks note says no ranking');
  ok(A.I18N['zh-HK'].selfCare5.includes('182183'),
    'self-care tip includes 182183 hotline');


  // v2.9 stronger encrypted backup (OWASP 600k) + legacy compatibility
  ok(enc.iterations===600000 && A.BACKUP_ITERATIONS===600000,
    'new encrypted backup uses 600k PBKDF2 iterations');
  ok(A.BACKUP_MIN_PASSWORD===8,'new backup password minimum is 8');
  ok(langs.every(l=>A.I18N[l].encPw.includes('8')
    &&A.I18N[l].encPwShort.includes('8')),'password hint says 8 in all langs');
  for(const bad of [1,99999,2000001,1.5,'600000']){
    let caught=false;
    try{ await A.decryptBackup(Object.assign({},enc,{iterations:bad}),
      'correct-horse-1'); }catch(e){ caught=true; }
    ok(caught,'weak/absurd kdf iterations rejected: '+bad);
  }
  let shortSalt=false;
  try{ await A.decryptBackup(Object.assign({},enc,
    {salt:Buffer.from('short').toString('base64')}),'correct-horse-1');
  }catch(e){ shortSalt=true; }
  ok(shortSalt,'short salt rejected');
  // legacy v2.8 file: 150k iterations, 6-char password still decrypts
  const legacySalt=crypto.getRandomValues(new Uint8Array(16));
  const legacyIv=crypto.getRandomValues(new Uint8Array(12));
  const km=await crypto.subtle.importKey('raw',
    new TextEncoder().encode('abc123'),'PBKDF2',false,['deriveKey']);
  const lk=await crypto.subtle.deriveKey({name:'PBKDF2',salt:legacySalt,
    iterations:150000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},
    false,['encrypt','decrypt']);
  const ldata=await crypto.subtle.encrypt({name:'AES-GCM',iv:legacyIv},lk,
    new TextEncoder().encode(JSON.stringify(A.exportData(demo))));
  const b64=u8=>Buffer.from(u8).toString('base64');
  const legacy={app:'CareHandoverHK',encrypted:true,version:1,
    kdf:'PBKDF2-SHA256',iterations:150000,salt:b64(legacySalt),
    iv:b64(legacyIv),data:b64(new Uint8Array(ldata))};
  const legacyBack=await A.decryptBackup(legacy,'abc123');
  ok(A.validateImport(legacyBack).entries.length===demo.entries.length,
    'legacy 150k backup with 6-char password still decrypts');

  console.log(`\n${pass}/${pass + fail} unit tests passed`);
  process.exit(fail ? 1 : 0);
})();
