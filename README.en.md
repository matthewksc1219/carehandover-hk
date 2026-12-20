# CareHandover HK v2.8.0

One clear page for family caregiver handover, visits and clinic appointments:
who is handing over, how today went, medicine ticked off, what the next shift
should watch. Large-print A4 for the fridge, copy text into WhatsApp, or listen
aloud. Works alongside CareMate HK and Elder Med Card.

**Free, no ads, for everyone.** MIT open source. Pure front-end PWA: no account,
no backend, no tracking. All data stays on your device (browser localStorage)
and is **never uploaded**.

> **Important:** this is a handover notebook only. It gives no medical advice,
> does not judge conditions or medicines, and does not claim to sync with
> eHealth or HA Go. Follow your doctor and pharmacist; call 999 in an emergency.
> Carer Support Hotline: 182183 (24 hours).

## How to use
1. Open the app and pick a template: daily handover, before a visit, clinic escort.
2. Fill in a little at a time: nickname, from/to, today's state, medicine ticks,
   to-dos, watch-next-shift notes.
3. Tap "Make one page": print A4 large print, copy the text to send yourself, or listen.

## Features
Seven one-page templates (daily, visit, clinic, first day home, night,
domestic helper, after care-home visit), gentle state notes, medicine tick-off,
one-tap print/copy/read-aloud, QR relay preview + system share, AES-GCM
encrypted backup export/import, week summary and duty roster (advanced mode),
Cantonese voice input, to-do follow-up reminder, searchable history, import of CareMate /
Elder Med Card backups (manual, not live sync), emergency contact card
(182183 / 999, wallet-card print), simple + advanced modes, Traditional /
Simplified Chinese + English, three font sizes, high contrast, reduced motion,
offline PWA (first opening needs a network). Privacy: no upload, no external
AI, no API keys collected, export warnings, nicknames suggested.

Name candidates: CareHandover HK (adopted) / CareRelay HK / OnePage Care HK.
Trademark checks not yet done. GitHub + GitHub Pages only, no Cloudflare.

Tests: `node tests/run-tests.js`, `python3 tests/browser_test.py`, `python3 scripts/check.py`.
Licence: MIT, see `LICENSE`.

- **One-page clinic summary (v2.5)**: last 30 days of status trends, medication tick rate, falls/discomfort records, open to-dos and an editable questions-for-the-doctor list on one page; large-type print/copy, no AI, not medical advice.
- **Recent + saved searches (v2.5)**: tap a recent or saved keyword to search again, clear any time, device-only.
- **Calendar view (v2.6)**: History shows handovers, clinic/visit arrangements and to-dos due per day with text and counts, never colour alone; tap a day for that day's records.
- **Clinic question templates (v2.6)**: medication, sleep, appetite, activity and visit-arrangement questions — tap to add without duplicates, save your own, not medical advice.
- **Backup restore drill (v2.6)**: Settings previews a backup without writing anything, showing counts and testing the password; confirm to really restore.
- **Family thank-you cards (v2.8)**: one tap from sharing-at-a-glance to copy thank-you text for WhatsApp or print a large-print card; never ranked.
- **Self-care reminders (v2.8)**: gentle rotating rest/water/shift/182183 prompts on opening; dismiss or never show.
- **Family sharing at a glance (v2.7)**: the weekly/30-day summary shows each family member's handovers, roster shifts and to-dos done, sorted by name and never ranked — not for blaming anyone.
- **Calendar printing (v2.7)**: one-tap A4 large-print calendar from History for the fridge, with H/C/T marks and today; counts only, no details.
- **Gentle completeness hints (v2.7)**: while writing a handover, blank items are pointed out gently; saving is never blocked and nothing is scored.
- **Data health check (v2.5)**: one tap in Settings checks orphan photos, duplicate handovers, expired recycle-bin items, old backups and storage, with fix guidance and no automatic deletion.
- v1.2: compact QR, takeover confirmation, roster/appointment ICS export, learning centre and pilot pack, copy-as-template, print footer.
- v1.4: on-device photo attachments (max 4 per sheet, compressed into IndexedDB, never uploaded or in QR/copied text, optional print thumbnails and encrypted-backup inclusion, deleted if browser data is cleared), appointment countdown with leaving-home checklist (not an official HA record), copy last week's swaps + roster templates (preview first), backup health reminder.
- v1.5: template personalisation (one-tap quick phrases, status item on/off and rename, default receiver/time), weekly charts (on-device bars + text version, statistics only, no scoring or diagnosis), encrypted one-elder backup (preview on import, never overwrites other elders), home quick-entry ordering.
- v1.6: advanced history filters (keyword, date range, template, takeover confirmation, photos, open to-dos, with result count; hidden in Simple mode), monthly summary (week / 30-day switch, 30-day charts + text, statistics only), quick-phrase sharing (text/JSON export with phrases only, no elder data; preview and merge without duplicates), batch print selected sheets.
- v1.7: handover tags (preset appointment / fall follow-up / medication / visit / important plus custom tags, filter History by tag, shown on the one-page sheet, high-contrast colours), appointment prep checklist template sharing (custom items, text/JSON export and merge import with no elder data, apply template to the countdown checklist), history CSV export (filtered results, no photos, privacy warning, BOM so Excel shows Chinese correctly).
- v1.8: tag statistics in the week/month summary (bars plus text version, counts only, no diagnosis), large-print appointment checklist (A4 big tick boxes, extra-large elder name, date/place you fill in, privacy footer), CSV import check (read-only preview of new/duplicate rows, confirm before merging basic fields; no photos or full content — use an encrypted backup for a full restore).
- v1.9: tap summary tag rows to drill into History with tag + date-range filters (Advanced mode); appointment checklist QR sharing (items plus name/date/place packed into the QR, optional PIN, no other elder’s data, honest prompt to use text export when too long); CSV import conflict comparison (same date/time and name but different fields shown side by side, choose keep-both / overwrite / skip per row, nothing written until confirmed).
- v2.2: to-do due dates (add `@date` after a to-do or set it in the follow-up centre; sorted by due date with overdue/due-today labelled in words; merged into the opening prompt; no push notifications, not an alarm); gap claim text (copy the unfilled-shift list into WhatsApp for family to claim; no health details, never auto-sent); quick combinations can bind a common phrase (filled into the notes together, no duplicates).
- v2.4: search everything (one search box on the device for handovers, open to-dos, roster names, quick phrases and tags; grouped results, tap to jump there, keywords never uploaded); handover version history (edit a sheet in place, the previous version is kept automatically before every change, up to 10 versions, compare field by field and restore, included in backups); weekly print pack (one tap prints this week's summary, roster, to-dos and handovers, one section per page with a privacy footer).
- v2.3: to-do due-date ICS export (.ics file for Google/Apple/Outlook Calendar reminders; generic titles by default with no care details, optional include-text with a privacy warning, selectable reminder time, preview before download); paste claim replies to fill the roster (parses date/shift/name from family WhatsApp replies, preview before filling that date as a swap record, unparsed lines listed for manual entry); quick combinations bind multiple phrases and tags (filled together, no duplicates).
- v2.1: to-do follow-up centre (unfinished items across sheets in one place, marking done writes back to the original sheet, carry into today's sheet without duplicates); roster gap prompts (unfilled shifts this/next week, nobody invented); quick-fill combinations (usual from → to + template in one tap).
- v2.0: 30-day recycle bin with restore (photos follow, expired items auto-cleaned with a notice); privacy & storage dashboard (on-device counts, estimated size, last backup, zero-upload note); name search notes in `docs/名稱查冊.md`.
- v1.3: optional QR PIN protection (4–6 digit PIN encryption, honestly labelled as casual-scan protection only, not strong encryption), multiple elder profiles (add/rename/archive, automatic migration), shift swap records (roster marker, ICS uses swapped carer, weekly count).
