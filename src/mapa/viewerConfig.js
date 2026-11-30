/** Ajustes do visualizador do mapa (câmera livre). */
export const VIEWER = {
  fov: 62,
  speed: 40, // m/s voando
  boost: 6, // × com Shift
  mouse: 0.0022, // rad por pixel
  minClearance: 1.6, // m acima do chão
  grassMaxHeight: 40, // m: acima disso o capim não é desenhado
  startHour: 16.5,
  hourSpeed: 2, // horas por segundo segurando [ ou ]
  forcedHours: 6, // horas de jogo que o clima forçado (1/2/3) dura antes de voltar ao sorteio
  start: { dx: 0, dz: 260, height: 60, yaw: 0, pitch: -0.18 }, // ao sul da Vila Renascimento, olhando para o norte
  /** Água: ondas FFT na malha mais fina, espuma, refração e reflexo do céu, em qualquer nível gráfico. */
  water: { reflection: 'sky', quality: 'ultra' }, // 'planar' (reflexo do cenário) mostrava uma faixa escura reta no mar aberto
  minimapFastAltitude: 60, // m acima do chão: o minimapa abre para a vista "rápida"
  minimapFlyAltitude: 200, // m acima do chão: vista mais aberta ("voando")
  graphics: 'medio', // nível inicial (G troca)
  storageKey: 'veuDeAreia.mapa.graphics',
};
