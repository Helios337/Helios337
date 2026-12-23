// Runs in the workflow. Reads the open "launch: <angle> <power>" issues, flies
// each one again and records the result. Titles come from strangers: they only
// ever reach a strict pattern here, never a shell.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { POWER, compare, fly, normalise, score } from '../docs/engine.js';
import { WORLDS } from '../docs/worlds.js';
import { PLAY_URL, rank, writeSky } from './sky.mjs';

const TITLE = /^launch: (\d{1,3}(?:\.[05])?) (\d{1,3})$/;
const USER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

export function parseTitle(title) {
  const m = TITLE.exec(title);
  if (!m) return null;
  const angle = Number(m[1]);
  const power = Number(m[2]);
  if (angle >= 360 || power < POWER.min || power > POWER.max) return null;
  return normalise(angle, power);
}

/** Returns the new list and a reply for each issue. One entry per person: their best. */
export function record(flights, issues) {
  const next = [...flights];
  const replies = [];
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    const user = issue.user?.login ?? '';
    if (!issue.title.startsWith('launch:') || issue.pull_request || !USER.test(user)) continue;
    const input = parseTitle(issue.title);
    if (!input) {
      replies.push({ number: issue.number, reason: 'not_planned', body: `This title could not be read as a launch.\nIt should look like \`launch: 330 47\`: an angle from 0 to 359.5 in half degrees, then a power from 1 to 100.\nThe [game](${PLAY_URL}) fills it in for you.` });
      continue;
    }
    const flight = fly(input.angle, input.power);
    const entry = { user, ...input, ...score(flight), issue: issue.number };
    const old = next.findIndex((f) => f.user === user);
    const better = old < 0 || compare(entry, next[old]) < 0;
    if (better) {
      if (old >= 0) next.splice(old, 1);
      next.push(entry);
    }
    const names = flight.visits.map((v) => WORLDS[v.world].short).join(', ');
    const place = rank(next).findIndex((f) => f.user === user) + 1;
    replies.push({
      number: issue.number,
      reason: 'completed',
      body: [
        `Your probe reached ${entry.worlds} of 6 projects${names ? `: ${names}` : ''}.`,
        better ? `You are number ${place} of ${next.length} on the [chart](https://github.com/Helios337).` : `Your earlier flight was better, so it stays on the [chart](https://github.com/Helios337) at number ${place}.`,
        'GitHub can take a few minutes to show the new picture.',
        `[Fly again](${PLAY_URL}?angle=${entry.angle}&power=${entry.power})`,
      ].join('\n'),
    });
  }
  return { flights: next, replies };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [issuesFile, repliesFile] = process.argv.slice(2);
  const data = new URL('../data/flights.json', import.meta.url);
  const result = record(JSON.parse(readFileSync(data, 'utf8')), JSON.parse(readFileSync(issuesFile, 'utf8')));
  writeFileSync(data, `${JSON.stringify(result.flights, null, 2)}\n`);
  writeFileSync(repliesFile, JSON.stringify(result.replies));
  writeSky(result.flights);
  console.log(`Read ${result.replies.length} launch issue(s).`);
}
