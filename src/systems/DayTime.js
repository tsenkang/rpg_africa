import { TIME_OF_DAY } from '../config/timeOfDay.js';

/**
 * Regras puras da hora do dia (relógio em horas totais desde o começo: GameClock.totalHours).
 *
 * @example
 *   clock.totalHours = advanceTo(clock.totalHours, 10); // próximo 10:00 (nunca volta no tempo)
 *   clock.totalHours = skipNight(clock.totalHours);     // "Sempre de dia": pula a noite
 */

/** Próximo instante, a partir de `total`, em que o relógio marca `hour` (0..24). */
export function advanceTo(total, hour) {
  const day = Math.floor(total / 24) * 24;
  const t = day + hour;
  return t >= total ? t : t + 24;
}

/** Se `total` está fora da janela do dia, leva para `from` (do mesmo dia de manhã ou do seguinte). */
export function skipNight(total, cfg = TIME_OF_DAY) {
  const h = ((total % 24) + 24) % 24;
  if (h >= cfg.from && h < cfg.to) return total;
  return advanceTo(total, cfg.from);
}

/** Está de dia (dentro da janela)? */
export function isDay(total, cfg = TIME_OF_DAY) {
  const h = ((total % 24) + 24) % 24;
  return h >= cfg.from && h < cfg.to;
}
