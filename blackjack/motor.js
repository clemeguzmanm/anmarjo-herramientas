// Motor de blackjack: reglas, zapato, estrategia básica calculada y simulación.
// Sin dependencias ni acceso a la página, para poder probarlo con Node.
(function (raiz) {
'use strict';

const REGLAS = {
  mazos: 6,        // 1, 2, 4, 6 u 8
  h17: false,      // true: el crupier pide con 17 suave
  bj: 1.5,         // pago del blackjack: 1.5 (3 a 2) o 1.2 (6 a 5)
  das: true,       // doblar después de dividir
  doblar: 'todo',  // 'todo', '9-11' o '10-11'
  rendir: true,    // rendición tardía (solo si el crupier revisa)
  revisa: true,    // true: carta oculta y revisión; false: sin carta oculta (europeo)
  corte: 0.75,     // parte del zapato que se juega antes de barajar
  min: 5000,
  max: 500000,
};
const MAX_MANOS = 4;

// Cada carta es un entero único en el zapato: mazo*52 + palo*13 + rango (0 = as).
const rango = c => c % 13;
const palo = c => Math.floor((c % 52) / 13);
const valor = c => Math.min(rango(c) + 1, 10);
const hilo = c => { const v = valor(c); return v === 1 || v === 10 ? -1 : v <= 6 ? 1 : 0; };

function total(cartas) {
  let t = 0, as = false;
  for (const c of cartas) { const v = valor(c); t += v; if (v === 1) as = true; }
  return as && t <= 11 ? { t: t + 10, suave: true } : { t, suave: false };
}
const esBJ = cartas => cartas.length === 2 && total(cartas).t === 21;

/* ---------- Mesa ---------- */

function azarSeguro(n) { // entero uniforme en [0, n), sin sesgo
  const lim = Math.floor(4294967296 / n) * n, b = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(b); } while (b[0] >= lim);
  return b[0] % n;
}
const azarRapido = n => Math.floor(Math.random() * n);

function nuevaMesa(reglas, saldo, azar) {
  const M = { R: { ...REGLAS, ...reglas }, saldo, fase: 'apuesta', manos: [], crupier: [], activa: 0,
    seguro: 0, tapada: false, resultado: null, otros: [], mia: [], lados: {} };
  barajar(M, azar);
  return M;
}

function barajar(M, azar = azarSeguro) {
  const n = M.R.mazos * 52, z = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = azar(i + 1); const x = z[i]; z[i] = z[j]; z[j] = x; }
  M.zapato = z;
  M.i = 1;       // la primera carta se quema sin mostrarla
  M.cuenta = 0;  // Hi-Lo de las cartas vistas
}
const tocaBarajar = M => M.i >= M.R.corte * M.zapato.length;
const mazosRestantes = M => (M.zapato.length - M.i) / 52;
const cuentaReal = M => M.cuenta / Math.max(mazosRestantes(M), 0.25);

// Todas las manos de jugadores en la mesa, incluida la propia mientras juega otro puesto.
const todas = M => [...new Set([...M.manos, ...(M.mia || []), ...(M.otros || []).flatMap(p => p.manos)])];

function sacar(M, visible = true) {
  if (M.i >= M.zapato.length) { // zapato agotado a mitad de mano: se barajan los descartes
    const enMesa = new Set([...M.crupier, ...todas(M).flatMap(h => h.cartas)]);
    const vuelve = M.zapato.filter(x => !enMesa.has(x));
    for (let i = vuelve.length - 1; i > 0; i--) { const j = azarSeguro(i + 1); [vuelve[i], vuelve[j]] = [vuelve[j], vuelve[i]]; }
    M.zapato = [...enMesa, ...vuelve];
    M.i = enMesa.size;
    M.cuenta = 0;
    M.crupier.forEach((x, k) => { if (!(M.tapada && k === 1)) M.cuenta += hilo(x); });
    todas(M).forEach(h => h.cartas.forEach(x => { M.cuenta += hilo(x); }));
  }
  const c = M.zapato[M.i++];
  if (visible) M.cuenta += hilo(c);
  return c;
}

const nuevaMano = apuesta => ({ cartas: [], apuesta, estado: 'juega', dividida: false, doblada: false });
// Puestos vistos por el jugador: 0 y 1 a su derecha (juegan antes), 2 el suyo, 3 y 4 a su izquierda.
const PUESTOS = { 0: [], 2: [1, 3], 4: [0, 1, 3, 4] };

// `lados`: apuestas laterales { pares, tres }. `otros`: cuántos jugadores más hay (0, 2 o 4).
function repartir(M, apuesta, lados = {}, otros = 0) {
  if (M.fase !== 'apuesta' && M.fase !== 'fin') throw new Error('Hay una mano en juego');
  const extra = (lados.pares || 0) + (lados.tres || 0);
  if (!(apuesta > 0) || !(extra >= 0) || apuesta + extra > M.saldo) throw new Error('Apuesta no válida');
  M.saldo -= apuesta;
  const mano = nuevaMano(apuesta);
  M.manos = [mano]; M.crupier = []; M.activa = 0; M.seguro = 0; M.resultado = null;
  M.mia = []; M.lados = {};
  M.otros = PUESTOS[otros].map(asiento => ({ asiento, saldo: 1e9, activa: 0, listo: false,
    manos: [nuevaMano(Math.min(M.R.max, M.R.min * [1, 1, 2, 3, 5][Math.floor(Math.random() * 5)]))] }));
  const ronda = () => {
    for (const p of M.otros) if (p.asiento < 2) p.manos[0].cartas.push(sacar(M));
    mano.cartas.push(sacar(M));
    for (const p of M.otros) if (p.asiento > 2) p.manos[0].cartas.push(sacar(M));
  };
  ronda();
  M.crupier.push(sacar(M));
  ronda();
  for (const k of ['pares', 'tres']) if (lados[k] > 0) { // se pagan antes de jugar la mano
    const premio = k === 'pares' ? premioPares(...mano.cartas) : premioTres(...mano.cartas, M.crupier[0]);
    const neto = premio ? lados[k] * premio[1] : -lados[k];
    M.saldo += neto; M.lados[k] = { apuesta: lados[k], neto, nombre: premio ? premio[0] : '' };
  }
  M.tapada = M.R.revisa;
  if (M.tapada) M.crupier.push(sacar(M, false));
  if (valor(M.crupier[0]) === 1) M.fase = 'seguro';
  else trasSeguro(M);
}

/* Apuestas laterales: pagos más habituales, por unidad apostada. */
const LADOS = {
  pares: [['Par perfecto', 25], ['Par del mismo color', 12], ['Par mixto', 6]],
  tres: [['Trío del mismo palo', 100], ['Escalera de color', 40], ['Trío', 30], ['Escalera', 10], ['Color', 5]],
};
function premioPares(a, b) {
  if (rango(a) !== rango(b)) return null;
  const P = LADOS.pares, rojo = c => palo(c) === 1 || palo(c) === 2;
  return palo(a) === palo(b) ? P[0] : rojo(a) === rojo(b) ? P[1] : P[2];
}
function premioTres(a, b, c) {
  const P = LADOS.tres, r = [a, b, c].map(rango).sort((x, y) => x - y);
  const color = palo(a) === palo(b) && palo(b) === palo(c), trio = r[0] === r[2];
  const esc = (r[1] === r[0] + 1 && r[2] === r[1] + 1) || (r[0] === 0 && r[1] === 11 && r[2] === 12);
  return trio ? (color ? P[0] : P[2]) : esc ? (color ? P[1] : P[3]) : color ? P[4] : null;
}
function ventajaLados(R) {
  const n = R.mazos, N = 52 * n; let p = 0, t = 0;
  for (let a = 0; a < 52; a++) for (let b = 0; b < 52; b++) {
    const q = n / N * (n - (a === b)) / (N - 1); if (!q) continue;
    p += q * (premioPares(a, b)?.[1] ?? -1);
    for (let c = 0; c < 52; c++) t += q * (n - (c === a) - (c === b)) / (N - 2) * (premioTres(a, b, c)?.[1] ?? -1);
  }
  return { pares: -p, tres: -t };
}

function decidirSeguro(M, si) {
  if (M.fase !== 'seguro') throw new Error('No hay seguro que decidir');
  const s = M.manos[0].apuesta / 2;
  if (si && s <= M.saldo) { M.saldo -= s; M.seguro = s; }
  trasSeguro(M);
}

function trasSeguro(M) {
  const v = valor(M.crupier[0]);
  if (M.tapada && (v === 1 || v === 10) && esBJ(M.crupier)) {
    destapar(M); liquidar(M); return;
  }
  if (esBJ(M.manos[0].cartas)) M.manos[0].estado = 'blackjack';
  for (const p of M.otros) if (esBJ(p.manos[0].cartas)) { p.manos[0].estado = 'blackjack'; p.listo = true; }
  if (M.otros.some(p => p.asiento < 2)) { M.fase = 'antes'; return; }
  M.fase = 'juego';
  avanzar(M); trasMiTurno(M);
}
function trasMiTurno(M) {
  if (M.fase === 'crupier' && M.otros.some(p => p.asiento > 2 && !p.listo)) M.fase = 'despues';
}

// Una jugada de los demás jugadores, que siguen la básica. Avanza de fase cuando terminan.
function pasoOtros(M, T) {
  const antes = M.fase === 'antes';
  if (!antes && M.fase !== 'despues') return false;
  const p = M.otros.find(x => !x.listo && (antes ? x.asiento < 2 : x.asiento > 2));
  if (!p) {
    M.fase = antes ? 'juego' : 'crupier';
    if (antes) { avanzar(M); trasMiTurno(M); }
    return false;
  }
  const mio = [M.manos, M.activa, M.saldo, M.fase];
  M.mia = M.manos; M.manos = p.manos; M.activa = p.activa; M.saldo = p.saldo; M.fase = 'juego';
  avanzar(M);
  if (M.fase === 'juego') mover(M, consejo(M, T).jugada);
  p.listo = M.fase === 'crupier'; p.activa = M.activa; p.saldo = M.saldo;
  [M.manos, M.activa, M.saldo, M.fase] = mio; M.mia = [];
  return true;
}

function destapar(M) {
  if (M.tapada) { M.tapada = false; M.cuenta += hilo(M.crupier[1]); }
}

// Pasa a la mano siguiente; a las manos divididas les da su segunda carta al llegar su turno.
function avanzar(M) {
  while (M.activa < M.manos.length) {
    const h = M.manos[M.activa];
    if (h.cartas.length === 1) {
      h.cartas.push(sacar(M));
      if (valor(h.cartas[0]) === 1) h.estado = 'plantada'; // ases divididos: una sola carta
    }
    if (h.estado === 'juega' && total(h.cartas).t === 21) h.estado = 'plantada';
    if (h.estado === 'juega') return;
    M.activa++;
  }
  M.fase = 'crupier';
}

function acciones(M) {
  if (M.fase !== 'juego') return [];
  const h = M.manos[M.activa], R = M.R, a = ['H', 'S'], dos = h.cartas.length === 2, hay = M.saldo >= h.apuesta;
  if (dos && hay && puedeDoblar(R, total(h.cartas)) && (!h.dividida || R.das)) a.push('D');
  if (dos && hay && valor(h.cartas[0]) === valor(h.cartas[1]) && M.manos.length < MAX_MANOS) a.push('P');
  if (dos && !h.dividida && R.rendir && R.revisa) a.push('R');
  return a;
}
function puedeDoblar(R, { t, suave }) {
  if (R.doblar === 'todo') return true;
  return !suave && t <= 11 && t >= (R.doblar === '9-11' ? 9 : 10);
}

function accion(M, a) { mover(M, a); trasMiTurno(M); }
function mover(M, a) {
  if (!acciones(M).includes(a)) throw new Error('Acción no permitida: ' + a);
  const h = M.manos[M.activa];
  if (a === 'S') h.estado = 'plantada';
  if (a === 'R') h.estado = 'rendida';
  if (a === 'H') { h.cartas.push(sacar(M)); if (total(h.cartas).t > 21) h.estado = 'pasada'; }
  if (a === 'D') {
    M.saldo -= h.apuesta; h.apuesta *= 2; h.doblada = true;
    h.cartas.push(sacar(M));
    h.estado = total(h.cartas).t > 21 ? 'pasada' : 'plantada';
  }
  if (a === 'P') {
    M.saldo -= h.apuesta;
    h.dividida = true;
    M.manos.splice(M.activa + 1, 0,
      { cartas: [h.cartas.pop()], apuesta: h.apuesta, estado: 'juega', dividida: true, doblada: false });
  }
  avanzar(M);
}

// Un paso del crupier: destapa, saca una carta o liquida. Devuelve false al terminar.
function pasoCrupier(M) {
  if (M.fase !== 'crupier') return false;
  if (M.tapada) { destapar(M); return true; }
  const vivas = todas(M).some(h => h.estado === 'plantada');
  const bjs = todas(M).some(h => h.estado === 'blackjack');
  const v = valor(M.crupier[0]);
  let pide = false;
  if (M.crupier.length === 1) pide = vivas || M.seguro > 0 || (bjs && (v === 1 || v === 10));
  else if (vivas) { const { t, suave } = total(M.crupier); pide = t < 17 || (t === 17 && suave && M.R.h17); }
  if (pide) { M.crupier.push(sacar(M)); return true; }
  liquidar(M);
  return false;
}

function liquidar(M) {
  const cBJ = esBJ(M.crupier), cT = total(M.crupier).t;
  let neto = 0;
  const pagar = h => {
    const A = h.apuesta, t = total(h.cartas).t, natural = !h.dividida && esBJ(h.cartas);
    let n, tipo;
    if (h.estado === 'rendida') { n = -A / 2; tipo = 'rendida'; }
    else if (h.estado === 'pasada') { n = -A; tipo = 'pasada'; }
    else if (natural && cBJ) { n = 0; tipo = 'empate'; }
    else if (natural) { n = A * M.R.bj; tipo = 'blackjack'; }
    else if (cBJ) { n = -A; tipo = 'pierde'; }
    else if (cT > 21 || t > cT) { n = A; tipo = 'gana'; }
    else if (t === cT) { n = 0; tipo = 'empate'; }
    else { n = -A; tipo = 'pierde'; }
    return { neto: n, tipo };
  };
  const manos = M.manos.map(pagar);
  manos.forEach((r, i) => { M.saldo += M.manos[i].apuesta + r.neto; neto += r.neto; });
  for (const p of M.otros || []) p.res = p.manos.map(pagar);
  for (const k in M.lados || {}) neto += M.lados[k].neto; // ya cobradas al repartir
  let seguro = 0;
  if (M.seguro) { seguro = cBJ ? 2 * M.seguro : -M.seguro; M.saldo += M.seguro + seguro; neto += seguro; }
  M.resultado = { manos, seguro, neto, crupierBJ: cBJ };
  M.fase = 'fin';
}

/* ---------- Estrategia básica ---------- */
// Se calcula el valor esperado de cada jugada para las reglas elegidas. Las probabilidades
// salen del zapato completo menos las cartas a la vista, y quedan fijas durante la mano.

function solucion(R, up, vistas) {
  const n = Array(11).fill(4 * R.mazos); n[10] *= 4; n[0] = 0;
  n[up]--; for (const v of vistas) n[v]--;
  const N = n.reduce((a, b) => a + b), p = n.map(x => x / N);

  const fin = new Float64Array(23); // 17..21, 22 = se pasa
  let pBJ = 0;
  const seguir = (t, as, q) => {
    const s = as && t <= 11 ? t + 10 : t, suave = s !== t;
    if (s > 21) { fin[22] += q; return; }
    if (s > 17 || (s === 17 && !(suave && R.h17))) { fin[s] += q; return; }
    for (let v = 1; v <= 10; v++) seguir(t + v, as || v === 1, q * p[v]);
  };
  const cierra = up === 1 ? 10 : up === 10 ? 1 : 0;
  const base = R.revisa && cierra ? 1 / (1 - p[cierra]) : 1;
  for (let v = 1; v <= 10; v++) {
    if (v === cierra) { if (!R.revisa) pBJ = p[v]; continue; }
    seguir(up + v, up === 1 || v === 1, p[v] * base);
  }
  // El blackjack del crupier (sin revisión) le gana a cualquier total del jugador.
  const plantar = t => {
    if (t > 21) return -1;
    let e = fin[22] - pBJ;
    for (let d = 17; d <= 21; d++) e += t > d ? fin[d] : t < d ? -fin[d] : 0;
    return e;
  };
  const suma = (t, suave, v) => { // total nuevo al recibir v
    let x = t + v;
    if (v === 1 && !suave && t + 11 <= 21) return [t + 11, true];
    if (suave && x > 21) return [x - 10, false];
    return [x, suave];
  };
  const memo = new Map();
  const pedir = (t, suave) => {
    const k = t * 2 + suave; if (memo.has(k)) return memo.get(k);
    let e = 0;
    for (let v = 1; v <= 10; v++) {
      const [x, s] = suma(t, suave, v);
      e += p[v] * (x > 21 ? -1 : x === 21 ? plantar(21) : Math.max(plantar(x), pedir(x, s)));
    }
    memo.set(k, e); return e;
  };
  const doblar = (t, suave) => {
    let e = 0;
    for (let v = 1; v <= 10; v++) e += p[v] * plantar(suma(t, suave, v)[0]);
    return 2 * e;
  };
  const dividir = c => {
    let e = 0;
    for (let v = 1; v <= 10; v++) {
      const [t, s] = suma(c === 1 ? 11 : c, c === 1, v);
      let m = plantar(t);
      if (c !== 1 && t !== 21) {
        m = Math.max(m, pedir(t, s));
        if (R.das && puedeDoblar(R, { t, suave: s })) m = Math.max(m, doblar(t, s));
      }
      e += p[v] * m;
    }
    return 2 * e;
  };
  return { plantar, pedir, doblar, dividir };
}

// Tabla completa: T.h[total][carta], T.s[total suave][carta], T.p[valor del par][carta].
function crearTabla(R) {
  const T = { h: {}, s: {}, p: {} };
  const celda = (up, t, suave, comps) => {
    const e = { H: 0, S: 0, D: 0 }; let W = 0;
    for (const [vs, w] of comps) {
      const x = solucion(R, up, vs); W += w;
      e.S += w * x.plantar(t); e.H += w * (t === 21 ? -1 : x.pedir(t, suave)); e.D += w * x.doblar(t, suave);
    }
    for (const k in e) e[k] /= W;
    if (!puedeDoblar(R, { t, suave })) delete e.D;
    if (R.rendir && R.revisa) e.R = -0.5;
    return e;
  };
  const peso = v => (v === 10 ? 4 : 1);
  for (let up = 1; up <= 10; up++) {
    for (let t = 4; t <= 21; t++) {
      const comps = [];
      for (let a = 2; a <= 10; a++) for (let b = a + 1; b <= 10; b++) if (a + b === t) comps.push([[a, b], peso(a) * peso(b)]);
      (T.h[t] ??= {})[up] = celda(up, t, false, comps.length ? comps : [[t === 4 ? [2, 2] : t === 20 ? [10, 10] : [], 1]]);
    }
    for (let t = 12; t <= 21; t++) (T.s[t] ??= {})[up] = celda(up, t, true, [[[1, t - 11], 1]]);
    for (let c = 1; c <= 10; c++) {
      const e = celda(up, c === 1 ? 12 : 2 * c, c === 1, [[[c, c], 1]]);
      e.P = solucion(R, up, [c, c]).dividir(c);
      (T.p[c] ??= {})[up] = e;
    }
  }
  return T;
}

const mejor = (e, permitidas) => permitidas.reduce((a, b) => (e[b] > (e[a] ?? -9) ? b : a), permitidas[0]);

function celdaDe(T, cartas, up, permitidas) {
  const { t, suave } = total(cartas);
  if (permitidas.includes('P')) return T.p[valor(cartas[0])][up];
  return T[suave ? 's' : 'h'][t][up];
}
// Mejor jugada básica para la mano activa, con el valor esperado de cada opción.
function consejo(M, T) {
  const per = acciones(M), e = celdaDe(T, M.manos[M.activa].cartas, valor(M.crupier[0]), per);
  return { jugada: mejor(e, per), ev: Object.fromEntries(per.map(a => [a, e[a]])) };
}
// Valor del seguro por unidad de la apuesta principal, sin contar cartas.
const evSeguro = R => 0.5 * (3 * (16 * R.mazos) / (52 * R.mazos - 1) - 1);

// Ventaja aproximada de la casa al empezar un zapato, jugando la básica.
function ventajaCasa(R, T) {
  const n = Array(11).fill(4 * R.mazos); n[10] *= 4; n[0] = 0;
  const N = 52 * R.mazos; let E = 0;
  for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) for (let u = 1; u <= 10; u++) {
    const q = n[a] / N * (n[b] - (a === b)) / (N - 1) * (n[u] - (u === a) - (u === b)) / (N - 2);
    const tapa = u === 1 ? 10 : u === 10 ? 1 : 0;
    const pc = tapa ? (n[tapa] - (a === tapa) - (b === tapa)) / (N - 3) : 0;
    if ((a === 1 && b === 10) || (a === 10 && b === 1)) { E += q * (1 - pc) * R.bj; continue; }
    const par = a === b, as = a === 1 || b === 1, t = a + b + (as ? 10 : 0);
    const e = par ? T.p[a][u] : T[as ? 's' : 'h'][t][u];
    const m = Math.max(...Object.values(e));
    E += q * (R.revisa ? pc * -1 + (1 - pc) * m : m);
  }
  return -E;
}

/* ---------- Simulación ---------- */

const JUEGOS = {
  basica: (M, T) => consejo(M, T).jugada,
  crupier: M => { const { t } = total(M.manos[M.activa].cartas); return t < 17 ? 'H' : 'S'; },
  miedo: M => { const { t, suave } = total(M.manos[M.activa].cartas); return t < 12 || (suave && t < 18) ? 'H' : 'S'; },
};

// Cada sistema recibe la apuesta base, el neto de la mano anterior y su apuesta inicial.
const SISTEMAS = {
  fija: base => base,
  martingala: (base, u) => (u.neto < 0 ? u.apuesta * 2 : u.neto > 0 || !u.apuesta ? base : u.apuesta),
  paroli: (base, u) => {
    if (u.neto > 0) return u.apuesta * 2;
    return u.neto === 0 && u.apuesta ? u.apuesta : base;
  },
  hilo: (base, u, M) => base * Math.min(8, Math.max(1, 2 * (Math.floor(cuentaReal(M)) - 1))),
};

function jugarMano(M, T, apuesta, juego, seguroSi) {
  repartir(M, apuesta);
  if (M.fase === 'seguro') decidirSeguro(M, seguroSi && cuentaReal(M) >= 3);
  while (M.fase === 'juego') accion(M, juego(M, T));
  while (pasoCrupier(M));
  return M.resultado.neto;
}

// Una visita al casino: devuelve el saldo tras cada tramo de `cada` manos.
function visita(R, T, { saldo, base, manos, juego, sistema, cada }, azar = azarRapido) {
  const M = nuevaMesa(R, saldo, azar), pts = [saldo], u = { neto: 0, apuesta: 0, racha: 0 };
  let apostado = 0, jugadas = 0, quiebra = false;
  for (let k = 1; k <= manos; k++) {
    if (!quiebra) {
      if (tocaBarajar(M)) barajar(M, azar);
      let a = Math.min(SISTEMAS[sistema](base, u, M), R.max, M.saldo);
      if (M.saldo < R.min) quiebra = true;
      else {
        a = Math.max(a, R.min);
        const n = jugarMano(M, T, a, JUEGOS[juego], sistema === 'hilo');
        u.racha = n > 0 ? u.racha + 1 : n < 0 ? 0 : u.racha;
        if (u.racha >= 3) { u.racha = 0; u.neto = 0; u.apuesta = 0; } else { u.neto = n; u.apuesta = a; }
        apostado += a; jugadas++;
      }
    }
    if (k % cada === 0) pts.push(M.saldo);
  }
  return { pts, final: M.saldo, quiebra: M.saldo < R.min, apostado, jugadas };
}

const Motor = { REGLAS, MAX_MANOS, rango, palo, valor, hilo, total, esBJ, nuevaMesa, barajar, tocaBarajar,
  mazosRestantes, cuentaReal, repartir, decidirSeguro, acciones, accion, pasoCrupier, crearTabla, mejor,
  consejo, LADOS, premioPares, premioTres, ventajaLados, pasoOtros, evSeguro, ventajaCasa, visita, jugarMano, JUEGOS, SISTEMAS, azarRapido, azarSeguro };
if (typeof module !== 'undefined') module.exports = Motor; else raiz.Motor = Motor;
})(typeof window !== 'undefined' ? window : globalThis);
