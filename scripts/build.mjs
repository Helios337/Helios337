// Regenerates every README image and the generated parts of README.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { WORLDS } from '../docs/worlds.js';
import { flightScene, button, page, words } from './svg.mjs';
import { PLAY_URL, replaceBlock, writeSky } from './sky.mjs';

const root = new URL('../', import.meta.url);
const save = (name, text) => writeFileSync(new URL(name, root), text);

const HERO = { angle: -30, power: 47 };
const POWER = HERO.power;
const ANGLES = [100, 80, 70, 45, 10, -30, -35, -60];

const heroLabel =
  'Aditya Gupta. An animated star chart: a probe launches, swings around the sun and visits six projects that orbit it. Select it to play Grand Tour.';

function hero() {
  const { markup } = flightScene(HERO.angle, HERO.power);
  return page(1280, 800, heroLabel,
    `<g transform="translate(840 402) scale(.92)">${markup}</g>${words('Aditya', 48, 138, 118)}${words('Gupta', 48, 246, 118)}` +
    words('My projects orbit the sun.', 52, 652, 27) + words('Launch a probe to visit them.', 52, 686, 27) + button('Play Grand Tour', 48, 710, 26));
}

function heroSmall() {
  const { markup } = flightScene(HERO.angle, HERO.power, { labelSize: 30 });
  return page(720, 1060, heroLabel,
    `<g transform="translate(376 560) scale(.8)">${markup}</g>${words('Aditya Gupta', 36, 124, 106)}` +
    words('My projects orbit the sun.', 40, 176, 34) + button('Play Grand Tour', 36, 944, 36));
}

const ENDINGS = {
  sun: 'The probe fell into the sun.',
  lost: 'The probe left the system.',
  battery: 'The probe stayed in orbit until its battery ran out.',
  tour: 'A Grand Tour: all six projects in one launch.',
};
const COUNT = ['no projects', 'one project', 'two projects', 'three projects', 'four projects', 'five projects', 'all six projects'];

const signed = (a) => (a < 0 ? `${-a}° down` : a === 0 ? 'Straight ahead' : `${a}° up`);

function launches() {
  return ANGLES.map((angle) => {
    const { flight, markup } = flightScene(angle, POWER, { speed: 3.5 });
    const file = `assets/flight-${angle < 0 ? `down-${-angle}` : `up-${angle}`}.svg`;
    const names = flight.visits.map((v) => WORLDS[v.world].short);
    const result = `Reached ${COUNT[names.length]}.`;
    const alt = `Launch angle: ${signed(angle).toLowerCase()}. ${result} ${ENDINGS[flight.end]}`;
    save(file, page(1240, 800, alt, `<g transform="translate(620 402) scale(.92)">${markup}</g>`));
    const list = flight.visits.map((v) => `- [${WORLDS[v.world].name}](${WORLDS[v.world].url}): ${WORLDS[v.world].text}`);
    return [
      '<details name="launch">',
      `<summary><b>${signed(angle)}</b></summary>`,
      '<br>',
      `<a href="${PLAY_URL}?angle=${flight.angle}&power=${flight.power}"><img src="${file}" width="100%" alt="${alt} Select it to fly this launch in the game."></a>`,
      '',
      `**${result}** ${ENDINGS[flight.end]}`,
      ...(list.length ? ['', ...list] : []),
      '',
      '</details>',
    ].join('\n');
  }).join('\n');
}

const projects = [...WORLDS].reverse()
  .map((w) => `- **[${w.name}](${w.url})**: ${w.text}<br><sub>${w.stack}</sub>`)
  .join('\n');

save('assets/hero.svg', hero());
save('assets/hero-small.svg', heroSmall());
let readme = readFileSync(new URL('README.md', root), 'utf8');
readme = replaceBlock(readme, 'launches', launches());
readme = replaceBlock(readme, 'projects', projects);
save('README.md', readme);
writeSky(JSON.parse(readFileSync(new URL('data/flights.json', root), 'utf8')));
