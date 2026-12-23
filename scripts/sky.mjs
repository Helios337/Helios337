// The shared chart and ranking of posted flights.
import { readFileSync, writeFileSync } from 'node:fs';
import { compare } from '../docs/engine.js';
import { page, skyScene, words } from './svg.mjs';

const root = new URL('../', import.meta.url);
export const PLAY_URL = 'https://helios337.github.io/Helios337/';
const TRAILS = 40;
const RANKS = 10;

export function replaceBlock(text, name, body) {
  const open = `<!-- ${name}:start -->`;
  const close = `<!-- ${name}:end -->`;
  const from = text.indexOf(open);
  const to = text.indexOf(close);
  if (from < 0 || to < from) throw new Error(`README.md is missing the ${name} markers`);
  return `${text.slice(0, from + open.length)}\n${body}\n${text.slice(to)}`;
}

export const rank = (flights) => [...flights].sort((a, b) => compare(a, b) || a.issue - b.issue);

export function skyMarkdown(flights) {
  if (!flights.length) {
    return 'No one has posted a flight yet.\nThe first trail on the shared chart could be yours.';
  }
  const rows = rank(flights).slice(0, RANKS).map((f, i) => {
    const replay = `${PLAY_URL}?angle=${f.angle}&power=${f.power}`;
    return `| ${i + 1} | [@${f.user}](https://github.com/${f.user}) | ${f.worlds} of 6 | ${f.time.toFixed(2)} s | [${f.angle}°, power ${f.power}](${replay}) |`;
  });
  return [
    `<img src="assets/sky.svg" width="100%" alt="Star chart with the trails of the ${flights.length === 1 ? 'first flight' : `latest ${Math.min(TRAILS, flights.length)} flights`} posted by visitors.">`,
    '',
    '| Rank | Pilot | Projects | Last visit | Replay |',
    '| ---: | :--- | :--- | ---: | :--- |',
    ...rows,
  ].join('\n');
}

export function writeSky(flights) {
  const latest = [...flights].sort((a, b) => a.issue - b.issue).slice(-TRAILS);
  const label = flights.length === 1 ? '1 pilot' : `${flights.length} pilots`;
  if (flights.length) {
    writeFileSync(new URL('assets/sky.svg', root),
      page(1240, 800, `Trails of flights posted by ${label}`,
        `<g transform="translate(620 400)">${skyScene(latest)}</g>${words(label, 36, 64, 40)}`));
  }
  const file = new URL('README.md', root);
  writeFileSync(file, replaceBlock(readFileSync(file, 'utf8'), 'flights', skyMarkdown(flights)));
}
