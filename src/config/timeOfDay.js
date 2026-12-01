/**
 * Hora do dia pelo menu (Esc): "Deixar de dia" e "Sempre de dia".
 * - dayHour: hora para onde "Deixar de dia" leva o relógio (sempre para a frente)
 * - from / to: janela do dia; com "Sempre de dia", ao chegar em `to` o relógio pula
 *   para `from` do dia seguinte (a noite não acontece)
 * - storageKey: onde a escolha "Sempre de dia" fica salva
 */
export const TIME_OF_DAY = {
  dayHour: 10,
  from: 7,
  to: 17.5,
  storageKey: 'veuDeAreia.sempreDeDia.v1',
};
