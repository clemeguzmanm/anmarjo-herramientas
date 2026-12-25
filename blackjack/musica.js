// Música de ambiente: un trío de jazz de salón generado al momento con Web Audio.
// No usa grabaciones ni melodías ajenas; el solo se improvisa y nunca se repite igual.
{
'use strict';
const NEGRA = 60 / 104, COMPAS = 4 * NEGRA, hz = m => 440 * 2 ** ((m - 69) / 12);
const azar = (a, b) => a + Math.random() * (b - a), elige = l => l[Math.floor(Math.random() * l.length)];
// [bajo, voces del piano, notas para el solo]
const AC = {
  Gm: [43, [58, 62, 65, 69], [67, 69, 70, 72, 74, 77]], C7: [36, [58, 62, 64, 69], [67, 69, 70, 72, 74, 76]],
  F: [41, [57, 60, 64, 67], [65, 67, 69, 72, 74, 76]], Dm: [38, [57, 60, 64, 65], [65, 69, 72, 74, 76, 77]],
  D7: [38, [54, 60, 63, 65], [66, 69, 72, 74, 75, 78]], Bb: [46, [57, 60, 62, 65], [65, 69, 70, 72, 74, 77]],
  Bbm: [46, [55, 58, 61, 65], [65, 67, 70, 72, 73, 77]], Am: [45, [55, 60, 64, 67], [67, 69, 72, 74, 76, 79]],
  G7: [43, [53, 57, 59, 64], [65, 69, 71, 74, 76, 77]],
};
const A = 'Gm C7 F Dm Gm C7 F D7'.split(' '), FORMA = [...A, ...A, ...'Bb Bbm Am D7 Gm G7 Gm C7'.split(' '), ...A];

function crearBanda(ctx, salida) {
  const mezcla = ctx.createGain(), eco = ctx.createConvolver(), nivelEco = ctx.createGain();
  const n = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = azar(-1, 1) * (1 - i / n) ** 3; }
  eco.buffer = ir; nivelEco.gain.value = 0.22;
  mezcla.connect(salida); mezcla.connect(eco).connect(nivelEco).connect(salida);
  const ruido = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate), rd = ruido.getChannelData(0);
  for (let i = 0; i < rd.length; i++) rd[i] = azar(-1, 1);

  const nota = (t, m, dur, vol, parciales, ataque = 0.006) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + ataque);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur); g.connect(mezcla);
    for (const [mult, v, tipo] of parciales) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = tipo || 'sine'; o.frequency.value = hz(m) * mult; a.gain.value = v;
      o.connect(a).connect(g); o.start(t); o.stop(t + dur + 0.02);
    }
  };
  const bajo = (t, m, v = 0.3) => nota(t, m, NEGRA * 1.15, v, [[1, 1], [2, 0.35, 'triangle'], [3, 0.08]], 0.012);
  const piano = (t, voces, dur) => voces.forEach((m, i) => nota(t + i * 0.008, m, dur, azar(0.045, 0.06), [[1, 1], [2, 0.22], [4, 0.06]]));
  const vibra = (t, m, v) => nota(t, m, 1.5, v, [[1, 1], [4, 0.16], [1.004, 0.5]]);
  const plato = (t, dur, v, f = 7000) => {
    const s = ctx.createBufferSource(), h = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = ruido; h.type = 'highpass'; h.frequency.value = f;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0004, t + dur);
    s.connect(h).connect(g).connect(mezcla); s.start(t, azar(0, 0.2)); s.stop(t + dur);
  };
  const corchea = (t, c) => t + (Math.floor(c / 2) + (c % 2 ? 0.64 : 0)) * NEGRA; // con swing
  let ultima = 72;

  return function compas(k, t) {
    const [raiz, voces, solo] = AC[FORMA[k % 32]], sig = AC[FORMA[(k + 1) % 32]][0];
    // Bajo caminante: raíz, dos notas del acorde y una de paso hacia el siguiente.
    const quinta = raiz + 7 > 48 ? raiz - 5 : raiz + 7, tercera = raiz + (voces.some(v => (v - raiz) % 12 === 4) ? 4 : 3);
    [raiz, ...(Math.random() < 0.5 ? [tercera, quinta] : [quinta, tercera]), sig + elige([-1, 1])].forEach((m, i) => bajo(t + i * NEGRA, m, i ? 0.25 : 0.3));
    for (const c of elige([[0, 3], [1, 4], [0, 5], [3], [1, 6]])) piano(corchea(t, c), voces, azar(0.7, 1.5));
    for (const c of [0, 2, 3, 4, 6, 7]) plato(corchea(t, c), 0.16, c % 4 === 2 ? 0.05 : 0.032);
    plato(t + NEGRA, 0.05, 0.05, 4500); plato(t + 3 * NEGRA, 0.05, 0.05, 4500);
    // El vibráfono entra tras la primera vuelta de ocho compases y deja silencios.
    if (k >= 8 && k % 4 !== 3) for (let c = 0; c < 8; c++) if (Math.random() < (c % 2 ? 0.3 : 0.38)) {
      const cerca = solo.filter(m => m !== ultima && Math.abs(m - ultima) < 6);
      ultima = elige(cerca.length ? cerca : solo); vibra(corchea(t, c), ultima, azar(0.05, 0.09));
    }
  };
}

let ctx, volumen, compas, k = 0, sigue = 0, reloj = 0, quiere = false, nivel = 0.4;
function programar() {
  if (ctx.state !== 'running') return;
  if (sigue < ctx.currentTime) sigue = ctx.currentTime + 0.1;
  while (sigue < ctx.currentTime + 1.5) { compas(k++, sigue); sigue += COMPAS; }
}
function atender() {
  if (!ctx) return;
  if (quiere && !document.hidden) {
    ctx.resume().then(programar).catch(() => {});
    reloj ||= setInterval(programar, 400);
  } else { clearInterval(reloj); reloj = 0; ctx.suspend().catch(() => {}); }
}
// El navegador solo deja sonar tras un toque: `activar` se llama desde uno.
window.Musica = {
  activar(si) {
    quiere = si;
    if (si && !ctx) try {
      ctx = new AudioContext(); volumen = ctx.createGain(); volumen.gain.value = nivel;
      volumen.connect(ctx.destination); compas = crearBanda(ctx, volumen);
    } catch { return; }
    atender();
  },
  volumen(v) { nivel = v; if (ctx) volumen.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
  estado: () => ctx?.state, crearBanda, COMPAS,
};
document.addEventListener('visibilitychange', atender);
}
