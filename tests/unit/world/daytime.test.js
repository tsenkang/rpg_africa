import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceTo, skipNight, isDay } from '../../../src/systems/DayTime.js';
import { TIME_OF_DAY } from '../../../src/config/timeOfDay.js';

test('deixar de dia: vai para o próximo 10:00 sem voltar no tempo', () => {
  assert.equal(advanceTo(24 * 2 + 8, 10), 24 * 2 + 10); // 08:00 → 10:00 do mesmo dia
  assert.equal(advanceTo(24 * 2 + 21, 10), 24 * 3 + 10); // 21:00 → 10:00 do dia seguinte
  assert.equal(advanceTo(24 * 2 + 10, 10), 24 * 2 + 10);
});

test('sempre de dia: a noite é pulada; de dia nada muda', () => {
  const C = TIME_OF_DAY;
  assert.equal(skipNight(24 + 12, C), 24 + 12);
  assert.equal(skipNight(24 + C.to, C), 48 + C.from, 'fim da tarde → manhã seguinte');
  assert.equal(skipNight(24 + 3, C), 24 + C.from, 'madrugada → manhã do mesmo dia');
  assert.ok(isDay(skipNight(24 + 23.9, C), C));
});
