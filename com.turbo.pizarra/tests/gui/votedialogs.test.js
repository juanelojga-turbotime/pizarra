// The voting dialogs, one timer and past votes (#209 to #216, 15 Dec 2026;
// whiteboard-frontend.md, section 10): the time picker's steps, the votes
// stepper, the "End for all" confirm, the ranked results and past votes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepMinutes, stepCount } from '../../gui/ui/timepicker.js';
import { endConfirmLines, BAR_HEARTS } from '../../gui/ui/vote.js';
import { rankRows, endLine, whenText, pastTop, counted, FIRST_ROWS } from '../../gui/ui/voteresults.js';
import { makeT } from '../../gui/i18n.js';
import en from '../../gui/strings/en.js';
import es from '../../gui/strings/es.js';
import pt from '../../gui/strings/pt.js';

const t = makeT('en');
const src = (p) => readFileSync(new URL(`../../gui/${p}`, import.meta.url), 'utf8');

test('the time picker steps one minute, from 1 to 60, and "No limit" only where allowed', () => {
  assert.equal(stepMinutes(3, 1), 4);
  assert.equal(stepMinutes(3, -1), 2);
  assert.equal(stepMinutes(1, -1), 1, 'the board timer never goes below 1:00');
  assert.equal(stepMinutes(60, 1), 60);
  assert.equal(stepMinutes(1, -1, { noLimit: true }), 0, 'a vote can go to "No limit"');
  assert.equal(stepMinutes(0, -1, { noLimit: true }), 0);
  assert.equal(stepMinutes(0, 1, { noLimit: true }), 1, '+ from "No limit" gives 1:00');
});

test('the votes stepper stays from 1 to 20, whatever is typed', () => {
  assert.equal(stepCount(3, 1), 4);
  assert.equal(stepCount(1, -1), 1);
  assert.equal(stepCount(20, 1), 20);
  assert.equal(stepCount(NaN, 0), 1);
  assert.equal(stepCount(99, 0), 20);
  assert.equal(stepCount(2.6, 0), 3);
});

test('"End for all" names who still has votes left, or says everyone voted', () => {
  const some = endConfirmLines(t, { here: 5, waiting: ['Camila', 'Marta'] });
  assert.equal(some.first, '2 of 5 people still have votes left.');
  assert.equal(some.names, 'Camila, Marta');
  assert.equal(some.last, 'Everyone sees the results at once.');
  const none = endConfirmLines(t, { here: 3, waiting: [] });
  assert.equal(none.first, 'Everyone here has used their votes.');
  assert.equal(none.names, '');
});

test('results are ranked highest first, ties share a place and all win', () => {
  const text = { a: 'Unclear ticket scope', b: 'Write the scope\nin the ticket', c: 'Meetings', d: 'Docs', z: '' };
  const rows = rankRows({ a: 5, b: 4, c: 5, d: 1, z: 0 }, (id) => text[id] || '');
  assert.deepEqual(rows.map((r) => [r.id, r.place, r.winner]),
    [['c', 1, true], ['a', 1, true], ['b', 3, false], ['d', 4, false]]);
  assert.equal(rows[2].name, 'Write the scope', 'the first line of the text');
  assert.equal(rows[0].share, 1);
  assert.equal(rows[3].share, 0.2);
  assert.deepEqual(rankRows({}, () => ''), []);
  assert.equal(FIRST_ROWS, 5);
});

test('the results line says how many voted, how many votes and how it ended', () => {
  const at = Date.UTC(2026, 11, 15, 10, 24) / 1000;
  assert.match(endLine(t, { people: 5, votes: 15, end_reason: 'time', ended_at: at }, 'en'),
    /^5 people voted · 15 votes · ended by the timer at \d{1,2}:24/);
  assert.match(endLine(t, { people: 1, votes: 1, end_reason: 'person', ended_at: at }, 'en'),
    /^1 person voted · 1 vote · ended early at/);
  assert.match(endLine(t, { people: 2, votes: 2, end_reason: 'all_voted', ended_at: at }, 'en'),
    /ended when everyone had voted at/);
  assert.equal(endLine(t, { people: 0, votes: 0 }), '0 people voted · 0 votes');
  assert.equal(counted(t, 'vote.people', 1), '1 person');
});

test('past votes say when they ended and what won', () => {
  const now = Date.UTC(2026, 11, 15, 12, 0);
  const today = Date.UTC(2026, 11, 15, 10, 21) / 1000;
  assert.match(whenText(t, today, 'en', now), /^Today, /);
  const older = whenText(t, Date.UTC(2026, 11, 9, 12, 2) / 1000, 'en', now);
  assert.match(older, /Dec 9/);
  assert.doesNotMatch(older, /Today/);
  const names = { a: 'Weekly report', b: 'Old dashboard', c: 'Lighthouse' };
  assert.equal(pastTop(t, { c: 4, a: 1 }, (id) => names[id]), 'Lighthouse');
  assert.equal(pastTop(t, { a: 3, b: 3 }, (id) => names[id]), 'Old dashboard, tied with Weekly report');
  assert.equal(pastTop(t, {}, () => ''), 'Nobody voted.');
});

test('the new strings are in English, Spanish and Portuguese', () => {
  const keys = ['vote.secret', 'vote.pastLink', 'vote.untitled', 'vote.leftShort', 'vote.startedBy', 'vote.endTitle',
    'vote.endWaiting', 'vote.keep', 'vote.resultsTitle', 'vote.tabPast', 'vote.mostVotes', 'vote.showOnBoard',
    'vote.noLimit', 'timer.hint', 'timer.less', 'timer.more'];
  for (const strings of [en, es, pt]) for (const k of keys) assert.ok(strings[k] && strings[k].trim(), k);
  assert.equal(en['vote.end'], 'End for all');
  assert.equal(en['vote.prompt'], 'Question (optional)');
  assert.equal(en['vote.start'], 'Start vote');
  assert.equal(en['vote.clear'], 'Clear from board');
});

test('the vote bar holds the clock and "End for all" only for whoever may end (#210, #215)', () => {
  const vote = src('ui/vote.js');
  assert.match(vote, /vote\.can_end && !readOnly/);
  assert.match(vote, /vote\.startedBy/);
  assert.match(vote, /actions\.push\(renderPill\(\)\)/, 'the clock pill sits in the bar');
  assert.doesNotMatch(src('ui/board.js'), /root\.append\(voting\.clock\(\)\)/, 'no clock apart at the top right');
  assert.equal(BAR_HEARTS, 10);
  // The question is optional: no check stops an empty one.
  assert.doesNotMatch(vote, /if \(!text\)/);
  // One time picker for the board timer and the vote dialog.
  assert.match(src('ui/timer.js'), /timePicker\(/);
  assert.match(vote, /timePicker\(/);
});
