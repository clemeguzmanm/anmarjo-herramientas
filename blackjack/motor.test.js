// Ejecutar con: node --test blackjack/
const test = require('node:test'), assert = require('node:assert');
const Mo = require('./motor.js');
const UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1];
const reglas = r => ({ ...Mo.REGLAS, ...r });
const fila = (T, g, k) => UPS.map(u => Mo.mejor(T[g][k][u], Object.keys(T[g][k][u]))).join('');
const carta = (r, mazo = 0) => mazo * 52 + r - 1; // r: 1 = as ... 13 = rey

// Mesa con las primeras cartas elegidas: jugador, crupier, jugador, oculta, siguientes...
function mesa(rangos, r = {}, saldo = 1000) {
  const M = Mo.nuevaMesa(reglas(r), saldo);
  M.zapato = [0, ...rangos.map((x, i) => carta(x, i % 6)), ...Array(60).fill(carta(10))];
  return M;
}
const terminar = M => { while (Mo.pasoCrupier(M)); return M.resultado; };

test('la tabla calculada coincide con la básica publicada (6 mazos, planta en 17, DAS, rendición)', () => {
  const T = Mo.crearTabla(reglas({}));
  const h = { 8: 'HHHHHHHHHH', 9: 'HDDDDHHHHH', 10: 'DDDDDDDDHH', 11: 'DDDDDDDDDH', 12: 'HHSSSHHHHH',
    13: 'SSSSSHHHHH', 14: 'SSSSSHHHHH', 15: 'SSSSSHHHRH', 16: 'SSSSSHHRRR', 17: 'SSSSSSSSSS' };
  const s = { 13: 'HHHDDHHHHH', 14: 'HHHDDHHHHH', 15: 'HHDDDHHHHH', 16: 'HHDDDHHHHH', 17: 'HDDDDHHHHH', 18: 'SDDDDSSHHH', 19: 'SSSSSSSSSS' };
  const p = { 1: 'PPPPPPPPPP', 2: 'PPPPPPHHHH', 3: 'PPPPPPHHHH', 4: 'HHHPPHHHHH', 5: 'DDDDDDDDHH',
    6: 'PPPPPHHHHH', 7: 'PPPPPPHHHH', 8: 'PPPPPPPPPP', 9: 'PPPPPSPPSS', 10: 'SSSSSSSSSS' };
  for (const [g, filas] of Object.entries({ h, s, p })) for (const k in filas) assert.equal(fila(T, g, k), filas[k], g + k);
});

test('la tabla cambia con las reglas como corresponde', () => {
  const T = Mo.crearTabla(reglas({ h17: true }));
  assert.equal(fila(T, 'h', 11), 'DDDDDDDDDD');
  assert.equal(fila(T, 's', 19), 'SSSSDSSSSS');
  assert.equal(fila(T, 'h', 17), 'SSSSSSSSSR');
  assert.equal(fila(Mo.crearTabla(reglas({ revisa: false })), 'p', 8), 'PPPPPPPPHH');
});

test('pagos: blackjack 3 a 2 y 6 a 5', () => {
  for (const [bj, neto] of [[1.5, 150], [1.2, 120]]) {
    const M = mesa([1, 9, 13, 8], { bj });
    Mo.repartir(M, 100);
    assert.equal(terminar(M).neto, neto);
    assert.equal(M.saldo, 1000 + neto);
  }
});

test('el seguro paga 2 a 1 y compensa el blackjack del crupier', () => {
  const M = mesa([10, 1, 9, 13]);
  Mo.repartir(M, 100); assert.equal(M.fase, 'seguro');
  Mo.decidirSeguro(M, true);
  assert.equal(M.fase, 'fin'); assert.equal(M.saldo, 1000);
});

test('dividir, doblar después de dividir y rendirse', () => {
  // 8-8 contra 6; divide: 8+3 dobla con 10 = 21; 8+10 se planta; crupier 6+10+10 se pasa
  const M = mesa([8, 6, 8, 10, 3, 10, 10, 10]);
  Mo.repartir(M, 100); Mo.accion(M, 'P');
  assert.ok(Mo.acciones(M).includes('D')); Mo.accion(M, 'D'); Mo.accion(M, 'S');
  assert.equal(terminar(M).neto, 300); assert.equal(M.saldo, 1300);
  const N = mesa([10, 10, 6, 7]);
  Mo.repartir(N, 100); Mo.accion(N, 'R');
  assert.equal(terminar(N).neto, -50); assert.equal(N.crupier.length, 2);
});

test('los ases divididos reciben una carta y su 21 no es blackjack', () => {
  const M = mesa([1, 6, 1, 10, 10, 5, 10]);
  Mo.repartir(M, 100); Mo.accion(M, 'P');
  assert.equal(M.fase, 'crupier');
  assert.deepEqual(terminar(M).manos.map(m => m.neto), [100, 100]);
});

test('17 suave: el crupier pide o se planta según la regla', () => {
  for (const [h17, n] of [[false, 2], [true, 3]]) {
    const M = mesa([10, 6, 10, 1, 10], { h17 });
    Mo.repartir(M, 100); Mo.accion(M, 'S'); terminar(M);
    assert.equal(M.crupier.length, n);
  }
});

test('sin carta oculta, el blackjack del crupier se lleva también lo doblado', () => {
  const M = mesa([6, 10, 5, 10, 1], { revisa: false });
  Mo.repartir(M, 100); Mo.accion(M, 'D');
  assert.equal(terminar(M).neto, -200);
});

test('el dinero cuadra y la ventaja simulada coincide con la calculada', () => {
  for (const r of [{}, { mazos: 1, h17: true, das: false, rendir: false, corte: 0.9 }, { revisa: false }]) {
    const R = reglas(r), T = Mo.crearTabla(R), M = Mo.nuevaMesa(R, 1e9, Mo.azarRapido), n = 1e6;
    let neto = 0;
    for (let i = 0; i < n; i++) {
      if (Mo.tocaBarajar(M)) Mo.barajar(M, Mo.azarRapido);
      neto += Mo.jugarMano(M, T, 10, Mo.JUEGOS.basica);
    }
    assert.equal(M.saldo, 1e9 + neto);
    // Error típico cercano a 0,0012; un mazo muy profundo añade efecto de la carta de corte.
    assert.ok(Math.abs(-neto / n / 10 - Mo.ventajaCasa(R, T)) < (r.mazos === 1 ? 0.012 : 0.006), JSON.stringify(r) + ' ' + -neto / n / 10 + ' ' + Mo.ventajaCasa(R, T));
  }
});

test('apuestas laterales: premios y ventaja conocida con 6 mazos', () => {
  const c = (r, p) => p * 13 + r - 1;
  assert.equal(Mo.premioPares(c(9, 1), c(9, 1) + 52)[1], 25);
  assert.equal(Mo.premioPares(c(9, 1), c(9, 2))[1], 12);
  assert.equal(Mo.premioPares(c(9, 1), c(9, 3))[1], 6);
  assert.equal(Mo.premioPares(c(12, 1), c(13, 1)), null);
  assert.equal(Mo.premioTres(c(1, 0), c(13, 0), c(12, 0))[1], 40);
  assert.equal(Mo.premioTres(c(1, 0), c(2, 1), c(3, 2))[1], 10);
  assert.equal(Mo.premioTres(c(13, 0), c(1, 1), c(2, 2)), null);
  assert.equal(Mo.premioTres(c(5, 0), c(5, 1), c(5, 2))[1], 30);
  assert.equal(Mo.premioTres(c(5, 0), c(9, 0), c(12, 0))[1], 5);
  const v = Mo.ventajaLados(reglas({}));
  assert.ok(Math.abs(v.pares - 0.0611) < 5e-4, v.pares);
  // Conteo directo de combinaciones de 3 cartas en 312.
  const C3 = n => n * (n - 1) * (n - 2) / 6, st = 52 * C3(6), tr = 13 * C3(24) - st, ec = 48 * 6 ** 3, es = 12 * 24 ** 3 - ec, co = 4 * C3(78) - st - ec;
  const gana = st * 100 + ec * 40 + tr * 30 + es * 10 + co * 5, pierde = C3(312) - st - tr - ec - es - co;
  assert.ok(Math.abs(v.tres - (pierde - gana) / C3(312)) < 1e-9, v.tres);
});

test('con otros jugadores: orden de reparto, cuentas y conteo correctos', () => {
  for (const r of [{}, { mazos: 1, corte: 0.85 }, { revisa: false }]) {
    const R = reglas(r), T = Mo.crearTabla(R), M = Mo.nuevaMesa(R, 1e9);
    let neto = 0, limpio = null; // zapato barajado normalmente, con su carta quemada
    for (let i = 0; i < 4000; i++) {
      if (Mo.tocaBarajar(M)) Mo.barajar(M);
      if (M.i === 1) limpio = M.zapato;
      const antes = M.saldo, z = M.zapato, i0 = M.i, cabe = i0 + 12 < z.length;
      Mo.repartir(M, 5000, { pares: 1000, tres: 1000 }, 4);
      if (cabe) {
        assert.equal(M.manos[0].cartas[0], z[i0 + 2]); assert.equal(M.crupier[0], z[i0 + 5]);
      }
      if (M.fase === 'seguro') Mo.decidirSeguro(M, false);
      for (let k = 0; M.fase !== 'fin'; k++) {
        assert.ok(k < 200);
        if (M.fase === 'juego') Mo.accion(M, Mo.consejo(M, T).jugada);
        else if (M.fase === 'crupier') Mo.pasoCrupier(M);
        else Mo.pasoOtros(M, T);
      }
      const cartas = [M.crupier, ...M.manos.map(h => h.cartas), ...M.otros.flatMap(p => p.manos.map(h => h.cartas))].flat();
      assert.equal(new Set(cartas).size, cartas.length);
      assert.ok(M.otros.every(p => p.res.length === p.manos.length));
      assert.equal(M.saldo - antes, M.resultado.neto);
      if (M.zapato === limpio) assert.equal(M.cuenta, z.slice(1, M.i).reduce((s, c) => s + Mo.hilo(c), 0));
      neto += M.resultado.neto;
    }
    assert.equal(M.saldo, 1e9 + neto);
  }
});
