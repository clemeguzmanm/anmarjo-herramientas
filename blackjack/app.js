{
'use strict';
const Mo = window.Motor, $ = id => document.getElementById(id), LLAVE = 'blackjack-v1', SALDO = 200000;
const NOM = { H: 'Pedir', S: 'Plantarse', D: 'Doblar', P: 'Dividir', R: 'Rendirse' };
const ABR = { H: 'Pe', S: 'Pl', D: 'Do', P: 'Di', R: 'Re' };
const UPS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 1], CARA = ['A', 2, 3, 4, 5, 6, 7, 8, 9, 10, 'J', 'Q', 'K'];
const FICHAS = [[500, '#7d6a72'], [1000, '#8a8f98'], [5000, '#d0243f'], [10000, '#2459b8'], [25000, '#14805f'], [100000, '#1c181d'], [500000, '#7a3fa0']];
const plata = x => (x < 0 ? '−' : '') + '$' + Math.abs(Math.round(x)).toLocaleString('es-CL', { useGrouping: 'always' });
const signo = x => (x > 0 ? '+' : '') + plata(x);
const num = (x, d = 1) => x.toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const up = v => (v === 1 ? 'as' : v);
const espera = ms => new Promise(r => setTimeout(r, matchMedia('(prefers-reduced-motion:reduce)').matches ? ms / 3 : ms));

const sesionNueva = saldo => ({ comprado: saldo, manos: 0, g: 0, e: 0, p: 0, bj: 0, apostado: 0, esperado: 0, lat: { ap: 0, neto: 0 },
  dec: 0, bien: 0, costo: 0, fallos: {}, linea: [0] });
let E, T, ventaja, vLados, ocupado = false, vistas = new Set(), oculta = false, nota = '';

function cargar(previo) {
  let g = previo;
  if (!g?.mesa) try { g = JSON.parse(localStorage.getItem(LLAVE)); } catch { /* sin almacenamiento */ }
  E = g?.mesa ? g : { mesa: Mo.nuevaMesa(Mo.REGLAS, SALDO), ses: sesionNueva(SALDO), apuesta: 10000, ultima: 10000,
    cfg: { modo: 'practica', cuenta: 'no', sonido: 'si' } };
  E.lados ??= { pares: 0, tres: 0 }; E.circulo ??= 'principal'; E.ses.lat ??= { ap: 0, neto: 0 };
  E.cfg['otros-n'] ??= '2'; E.mesa.otros ??= []; E.mesa.lados ??= {};
  E.cfg.musica ??= 'si'; E.cfg.vol ??= 40;
  pintarMusica(); calcular();
}
function guardar() { try { localStorage.setItem(LLAVE, JSON.stringify(E)); } catch { /* sigue en memoria */ } }
function calcular() { T = Mo.crearTabla(E.mesa.R); ventaja = Mo.ventajaCasa(E.mesa.R, T); vLados = Mo.ventajaLados(E.mesa.R); }
const LADO = { pares: 'Pares perfectos', tres: '21+3' }, CORTO = { pares: 'Pares', tres: '21+3' }, TOPE_LADO = 100000;
const enLados = () => E.lados.pares + E.lados.tres, enTotal = () => E.apuesta + enLados();
window.claude?.hot?.snapshot?.(() => E);

/* ---------- Sonido ---------- */
let audio;
function suena(tipo) {
  if (E.cfg.sonido !== 'si') return;
  try {
    audio ??= new AudioContext();
    const n = audio.sampleRate * (tipo === 'ficha' ? 0.05 : 0.09), b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
    f.type = 'bandpass'; f.frequency.value = tipo === 'ficha' ? 5200 : 1700; f.Q.value = tipo === 'ficha' ? 9 : 0.8;
    v.gain.value = tipo === 'ficha' ? 0.9 : 0.35;
    s.buffer = b; s.connect(f).connect(v).connect(audio.destination); s.start();
  } catch { /* sin sonido */ }
}

function pintarMusica() {
  $('b-musica').setAttribute('aria-pressed', E.cfg.musica === 'si');
  window.Musica.volumen((E.cfg.vol / 100) ** 1.5);
}
$('b-musica').addEventListener('click', () => {
  // Si aún no ha empezado a sonar, el primer toque la inicia.
  E.cfg.musica = E.cfg.musica === 'si' && window.Musica.estado() ? 'no' : 'si';
  $('musica').value = E.cfg.musica; pintarMusica(); window.Musica.activar(E.cfg.musica === 'si'); guardar();
});
// Empieza con el primer toque o tecla, salvo que ese toque sea para apagarla.
for (const ev of ['click', 'keydown']) addEventListener(ev, function primero(e) {
  if (!E || e.target.closest?.('#b-musica')) return;
  window.Musica.activar(E.cfg.musica === 'si'); removeEventListener(ev, primero);
});

/* ---------- Dibujo de la mesa ---------- */
const X = [32, 50, 68], PIPS = {
  1: [[50, 70]], 2: [[50, 30], [50, 110]], 3: [[50, 30], [50, 70], [50, 110]],
  4: [[32, 30], [68, 30], [32, 110], [68, 110]], 5: [[32, 30], [68, 30], [50, 70], [32, 110], [68, 110]],
  6: [30, 70, 110].flatMap(y => [[X[0], y], [X[2], y]]),
};
PIPS[7] = [...PIPS[6], [50, 50]]; PIPS[8] = [...PIPS[7], [50, 90]];
PIPS[9] = [...[28, 56, 84, 112].flatMap(y => [[32, y], [68, y]]), [50, 70]];
PIPS[10] = [...PIPS[9].slice(0, 8), [50, 42], [50, 98]];

function dibujo(c) {
  const r = Mo.rango(c), s = Mo.palo(c), k = CARA[r], u = (x, y, z, giro) => `<use href="#s${s}" x="${x - z / 2}" y="${y - z / 2}" width="${z}" height="${z}"${giro ? ` transform="rotate(180 ${x} ${y})"` : ''}/>`;
  const esq = `<text x="13" y="24" font-size="25" font-weight="700" text-anchor="middle" letter-spacing="${k === 10 ? -3 : 0}">${k}</text>${u(13, 37, 16)}`;
  let centro;
  if (r > 9) { // figuras: busto doble con corona, tocado o gorro
    const toca = { 11: 'M34 40q16-26 32 0l-4 6H38z', 12: 'M33 42l-3-18 11 9 9-14 9 14 11-9-3 18z', 10: 'M33 42q-3-18 14-18 15-1 22 10l-6 8z' }[r === 10 ? 10 : r === 11 ? 11 : 12];
    const medio = `<path d="${toca}"/><circle cx="50" cy="48" r="10" fill="#fff" stroke="currentColor" stroke-width="2"/><path d="M27 70q2-13 23-13t23 13z"/><path d="M44 57l6 13 6-13z" fill="#fff"/>`;
    centro = `<rect x="24" y="14" width="52" height="112" rx="3" fill="none" stroke="currentColor" stroke-width="1.500"/>${medio}<g transform="rotate(180 50 70)">${medio}</g>${u(33, 60, 0)}`;
  } else centro = PIPS[r + 1].map(([x, y]) => u(x, y, r ? 19 : 44, y > 70)).join('');
  return `<svg viewBox="0 0 100 140" fill="currentColor" role="img" aria-label="${r === 0 ? 'As' : k} de ${['picas', 'corazones', 'diamantes', 'tréboles'][s]}">${esq}<g transform="rotate(180 50 70)">${esq}</g>${centro}</svg>`;
}

const PASO = 0.13;
function cartaHTML(c, tapada, orden) {
  const id = tapada ? 'x' + c : c, nueva = !vistas.has(id), gira = !tapada && vistas.has('x' + c);
  vistas.add(id);
  const cl = nueva ? (gira ? ' vuelta' : ' nueva') : '', st = nueva && !gira ? ` style="animation-delay:${orden * PASO}s"` : '';
  if (tapada) return `<div class="carta dorso${cl}"${st} role="img" aria-label="Carta tapada"></div>`;
  return `<div class="carta ${Mo.palo(c) % 3 ? 'r' : 'n'}${cl}"${st}>${dibujo(c)}</div>`;
}
function montonHTML(x) {
  const pila = []; let q = x;
  for (const [v, k] of [...FICHAS].reverse()) while (q >= v && pila.length < 9) { pila.push([v, k]); q -= v; }
  return `<div class="monton">${pila.map(([v, k], i) => `<div class="ficha" style="--k:${k};bottom:${i * 4}px">${corta(v)}</div>`).join('')}</div>`;
}
// Los tres círculos impresos frente al jugador: laterales a los costados y la apuesta principal al centro.
function circulosHTML(principal, lados, apostando, res) {
  const cir = (k, x, nombre, extra) => {
    const dentro = `<span class="aro">${x ? montonHTML(x) : ''}</span>`, pie = `<span class="nom">${nombre}</span>`;
    return apostando ? `<button class="cir ${k}" data-cir="${k}" aria-pressed="${E.circulo === k}" aria-label="${LADO[k] || 'Apuesta principal'}: ${plata(x)}">${dentro}${pie}</button>`
      : `<div class="cir ${k}">${dentro}${extra || pie}</div>`;
  };
  const lado = k => { const r = E.mesa.lados[k], x = apostando ? lados[k] : r && r.neto > 0 ? r.apuesta : 0;
    return cir(k, x, x && apostando ? plata(x) : CORTO[k], !apostando && r ? `<span class="nom ${r.neto > 0 ? 'si' : 'no'}">${signo(r.neto)}</span>` : ''); };
  return `<div class="circulos">${lado('pares')}${cir('principal', principal, plata(principal))}${lado('tres')}${res || ''}</div>`;
}
const corta = v => (v >= 1000 ? v / 1000 + 'k' : v);
const totalTxt = cartas => { const { t, suave } = Mo.total(cartas); return suave && t < 21 ? `${t - 10} o ${t}` : t; };
const TIPOS = { blackjack: 'Blackjack', gana: 'Ganas', empate: 'Empate', pierde: 'Pierdes', pasada: 'Te pasaste', rendida: 'Te rendiste' };

function pintarMesa() {
  const M = E.mesa, fin = M.fase === 'fin' && !oculta, enJuego = M.manos.length > 0, R = M.R;
  $('t1').textContent = `El blackjack paga ${R.bj === 1.5 ? '3 a 2' : '6 a 5'}`;
  $('t2').textContent = `El crupier ${R.h17 ? 'pide con' : 'se planta en'} 17 suave`;
  const jug = M.i / M.zapato.length;
  document.querySelector('#descarte i').style.height = jug * 100 + '%';
  document.querySelector('#zapato i').style.height = (1 - jug) * 100 + '%';
  document.querySelector('#zapato span').textContent = E.cfg.modo === 'practica' ? num(Mo.mazosRestantes(M)) + ' mazos' : 'Zapato';

  // Orden real de reparto: puestos de la derecha, el propio, los de la izquierda y el crupier.
  const n = M.otros.length, vuelta = n + 2, turno = a => (n ? a === 2 ? n / 2 : M.otros.findIndex(p => p.asiento === a) + (a > 2 ? 1 : 0) : 0);
  $('pano').classList.toggle('dividido', M.manos.length > 1);
  const cr = M.crupier, visibles = M.tapada ? cr.slice(0, 1) : cr, inicio = M.manos.length === 1 && M.manos[0].cartas.length === 2;
  $('crupier').innerHTML = cr.length ? `<div class="mano"><div class="cartas">${cr.map((c, i) => cartaHTML(c, M.tapada && i === 1, inicio && i < 2 ? vuelta * i + n + 1 : 0)).join('')}</div>
    <span class="tot">${Mo.esBJ(visibles) ? 'Blackjack' : 'Crupier ' + totalTxt(visibles)}</span></div>` : '';
  const pj = $('jugador'); pj.className = 'm' + M.manos.length;
  if (!enJuego) pj.innerHTML = `<div class="mano">${circulosHTML(E.apuesta, E.lados, !ocupado)}</div>`;
  else pj.innerHTML = M.manos.map((h, i) => {
    const act = M.fase === 'juego' && i === M.activa, r = fin && M.resultado.manos[i];
    const res = r ? `<div class="res${r.neto > 0 ? ' g1' : ''}">${TIPOS[r.tipo]}${r.neto ? `<br>${signo(r.neto)}` : ''}</div>` : '';
    return `<div class="mano${act ? ' activa' : M.fase === 'juego' ? ' espera' : ''}"><div class="cartas">${h.cartas.map((c, j) => cartaHTML(c, false, inicio ? vuelta * j + turno(2) : 0)).join('')}</div>
      <span class="tot">${!h.dividida && Mo.esBJ(h.cartas) ? 'Blackjack' : totalTxt(h.cartas)}</span>
      ${M.manos.length === 1 ? circulosHTML(h.apuesta, {}, false, res) : `<div class="circulo">${montonHTML(h.apuesta)}<span>${plata(h.apuesta)}</span></div>${res}`}</div>`;
  }).join('');
  const conGente = +E.cfg['otros-n'] ? { 2: [1, 3], 4: [0, 1, 3, 4] }[E.cfg['otros-n']] : [];
  $('otros').innerHTML = (enJuego ? M.otros : conGente.map(asiento => ({ asiento, manos: [] }))).map(p => {
    const juega = !p.listo && (M.fase === 'antes' ? p.asiento < 2 : M.fase === 'despues' && p.asiento > 2) && p === M.otros.find(q => !q.listo && (M.fase === 'antes') === (q.asiento < 2));
    const manos = p.manos.map((h, i) => { const r = fin && p.res?.[i];
      return `<div class="mano"><div class="cartas">${h.cartas.map((c, j) => cartaHTML(c, false, inicio ? vuelta * j + turno(p.asiento) : 0)).join('')}</div>
        <span class="tot${r ? (r.neto > 0 ? ' gano' : r.neto < 0 ? ' perdio' : '') : ''}">${r ? (r.neto > 0 ? 'Gana' : r.neto < 0 ? 'Pierde' : 'Empata') : !h.dividida && Mo.esBJ(h.cartas) ? 'BJ' : Mo.total(h.cartas).t}</span></div>`; }).join('');
    const ap = p.manos.reduce((s, h) => s + h.apuesta, 0);
    return `<div class="otro p${p.asiento}${juega ? ' activa' : ''}"><div class="manitos">${manos}</div><div class="aros"><i></i><b>${ap ? montonHTML(ap) : ''}</b><i></i></div></div>`;
  }).join('');
  pintarMandos(fin);
}

function pintarMandos(fin) {
  const M = E.mesa, R = M.R, m = $('mandos'), prac = E.cfg.modo === 'practica';
  const boton = (id, txt, cl = 'b2', no = false) => `<button id="${id}" class="${cl}"${no || ocupado ? ' disabled' : ''}>${txt}</button>`;
  let aviso = nota, h = '';
  if (M.fase === 'seguro' && !ocupado) {
    aviso = `El crupier muestra un as. El seguro cuesta ${plata(M.manos[0].apuesta / 2)} y paga 2 a 1 si tiene blackjack.`;
    h = boton('seg-no', 'Sin seguro', 'b1') + boton('seg-si', 'Tomar seguro', 'b2', M.saldo < M.manos[0].apuesta / 2);
  } else if (M.fase === 'juego') {
    const a = Mo.acciones(M);
    h = ['H', 'S', 'D', 'P', 'R'].filter(k => k !== 'R' || (R.rendir && R.revisa)).map(k => boton('a-' + k, NOM[k], k === 'H' || k === 'S' ? 'b1' : 'b2', !a.includes(k))).join('');
    if (prac) h += boton('consejo', 'Consejo');
  } else if (['antes', 'despues', 'crupier'].includes(M.fase) || ocupado) { aviso = nota || (M.fase === 'crupier' ? 'Juega el crupier.' : M.fase === 'despues' ? 'Juegan los demás.' : 'Juegan antes que tú los de la derecha.'); }
  else if (M.saldo < R.min) {
    aviso = `${nota} Te quedan ${plata(M.saldo)} y el mínimo es ${plata(R.min)}.`;
    h = boton('comprar', `Comprar ${plata(SALDO)} en fichas`, 'b1');
  } else {
    const k = E.circulo, princ = k === 'principal', puesto = princ ? E.apuesta : E.lados[k];
    const tope = Math.min(princ ? R.max : TOPE_LADO, M.saldo - enTotal() + puesto), ok = E.apuesta >= R.min && E.apuesta <= R.max && enTotal() <= M.saldo;
    h = FICHAS.slice(1).filter(([v]) => v <= R.max).map(([v, k]) => `<button class="ficha" data-v="${v}" style="--k:${k}" aria-label="Agregar ${plata(v)}"${puesto + v > tope ? ' disabled' : ''}>${corta(v)}</button>`).join('')
      + '<span class="salto"></span>' + boton('quitar', 'Quitar', 'b2', !puesto) + boton('por2', 'Duplicar', 'b2', !puesto || puesto * 2 > tope)
      + boton('repartir', enTotal() ? `Repartir ${plata(enTotal())}` : 'Repartir', 'b1', !ok);
    if (!nota) aviso = !princ ? `${LADO[k]}: paga hasta ${Mo.LADOS[k][0][1]} a 1. La casa se queda en promedio con ${num(vLados[k] * 100)} % de lo apostado aquí.` : enTotal() && !E.apuesta ? 'Falta la apuesta principal, en el círculo grande.' : `Mesa de ${plata(R.min)} a ${plata(R.max)}. Pon tu apuesta.`;
  }
  $('aviso').textContent = aviso; m.innerHTML = h;
  const neto = M.saldo + (fin || M.fase === 'apuesta' ? 0 : M.manos.reduce((s, x) => s + x.apuesta, 0) + M.seguro) - E.ses.comprado;
  $('pie').innerHTML = `<span>Saldo <b>${oculta ? '…' : plata(M.saldo)}</b></span><span>Sesión <b>${oculta ? '…' : signo(neto)}</b></span>`
    + (E.cfg.cuenta === 'si' ? `<span>Cuenta <b>${M.cuenta > 0 ? '+' : ''}${num(M.cuenta, 0)}</b></span><span>Cuenta real <b>${num(Mo.cuentaReal(M))}</b></span>` : '') + '<a id="ir-guia" href="#guia">¿Primera vez?</a>';
}

/* ---------- Juego ---------- */
function describir(M) {
  const c = M.manos[M.activa].cartas, { t, suave } = Mo.total(c), par = c.length === 2 && Mo.valor(c[0]) === Mo.valor(c[1]);
  return `${par ? `Par de ${Mo.valor(c[0]) === 1 ? 'ases' : Mo.valor(c[0])}` : suave ? `${t} suave` : t} contra ${up(Mo.valor(M.crupier[0]))}`;
}
function anotar(clave, bien, costo) {
  const s = E.ses; s.dec++;
  if (bien) { s.bien++; return; }
  s.costo += costo;
  const f = s.fallos[clave] ??= { n: 0, costo: 0 }; f.n++; f.costo += costo;
}
function limpiar() { const M = E.mesa; M.fase = 'apuesta'; M.manos = []; M.crupier = []; M.otros = []; M.lados = {}; }
async function repartir() {
  const M = E.mesa; if (ocupado || !['apuesta', 'fin'].includes(M.fase) || M.saldo < M.R.min) return;
  if (E.apuesta < M.R.min || E.apuesta > M.R.max || enTotal() > M.saldo) return;
  nota = ''; vistas.clear();
  ocupado = true;
  if (Mo.tocaBarajar(M)) {
    limpiar(); M.resultado = null; nota = 'Salió la carta de corte. Se baraja el zapato.';
    Mo.barajar(M); pintarMesa(); await espera(1300);
  }
  E.ultima = E.apuesta; Mo.repartir(M, E.apuesta, E.lados, +E.cfg['otros-n']); M.anotada = false;
  E.ses.apostado += E.apuesta; E.ses.esperado -= ventaja * E.apuesta;
  nota = '';
  for (const k in M.lados) {
    const l = M.lados[k]; s_lat(l);
    E.ses.esperado -= vLados[k] * l.apuesta; E.ses.apostado += l.apuesta;
    if (l.neto > 0) nota += `${LADO[k]}: ${l.nombre.toLowerCase()}, ganas ${plata(l.neto)}. `;
  }
  suena('carta'); seguir(true);
}
const s_lat = l => { E.ses.lat.ap += l.apuesta; E.ses.lat.neto += l.neto; };
async function seguir(recien) {
  const M = E.mesa; guardar();
  ocupado = true; oculta = M.fase === 'fin'; pintarMesa();
  if (recien) await espera((2 * (M.otros.length + 2)) * PASO * 1000 + 300);
  while (M.fase === 'antes' || M.fase === 'despues') {
    if (Mo.pasoOtros(M, T)) { suena('carta'); pintarMesa(); await espera(480); }
  }
  if (M.fase === 'juego') { ocupado = false; guardar(); return pintarMesa(); }
  if (M.fase === 'crupier') pintarMesa();
  while (M.fase === 'crupier') {
    await espera(620);
    const n = M.crupier.length, tapada = M.tapada;
    Mo.pasoCrupier(M);
    oculta = M.fase === 'fin';
    if (M.crupier.length > n || tapada) suena('carta');
    if (M.fase !== 'fin') pintarMesa();
  }
  if (M.fase === 'fin') cerrar();
  ocupado = false; oculta = false; guardar(); pintarMesa();
}
function cerrar() {
  const M = E.mesa, s = E.ses, r = M.resultado;
  if (M.anotada) return; M.anotada = true;
  s.manos++; s[r.neto > 0 ? 'g' : r.neto < 0 ? 'p' : 'e']++;
  if (r.manos.some(x => x.tipo === 'blackjack')) s.bj++;
  s.linea.push(M.saldo - s.comprado); if (s.linea.length > 2000) s.linea = s.linea.filter((_, i) => i % 2 === 0);
  const seg = M.seguro ? ` Seguro: ${signo(r.seguro)}.` : '';
  nota = `${nota} ${r.neto > 0 ? 'Ganaste ' + plata(r.neto) : r.neto < 0 ? 'Perdiste ' + plata(-r.neto) : 'Quedas igual'} en la mano.${seg}`.trim();
  E.apuesta = Math.min(E.ultima, M.R.max, M.saldo); E.circulo = 'principal';
  if (enTotal() > M.saldo) E.lados = { pares: 0, tres: 0 };
  suena('ficha');
}
function jugar(a) {
  const M = E.mesa; if (ocupado || !Mo.acciones(M).includes(a)) return;
  const { jugada, ev } = Mo.consejo(M, T), costo = (ev[jugada] - ev[a]) * M.manos[M.activa].apuesta, bien = costo < 1e-9, d = describir(M);
  anotar(`${d}|${a}|${jugada}`, bien, costo);
  nota = E.cfg.modo !== 'practica' ? '' : bien ? `${d}: ${NOM[a].toLowerCase()} es lo correcto.`
    : `${d}: la básica pide ${NOM[jugada].toLowerCase()}. ${NOM[a]} cuesta ${plata(costo)} en promedio.`;
  Mo.accion(M, a); suena(a === 'S' || a === 'R' ? 'ficha' : 'carta'); seguir();
}
function seguro(si) {
  const M = E.mesa; if (ocupado || M.fase !== 'seguro') return;
  const conviene = Mo.cuentaReal(M) >= 3, costo = si && !conviene ? -Mo.evSeguro(M.R) * M.manos[0].apuesta : 0;
  anotar('Seguro contra as|seguro|', !costo, costo);
  if (E.cfg.modo === 'practica') nota = costo ? `Tomar el seguro cuesta ${plata(costo)} en promedio.` : si ? 'Con la cuenta tan alta, el seguro conviene.' : '';
  Mo.decidirSeguro(M, si); seguir();
}
$('mandos').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled || ocupado) return;
  const M = E.mesa, id = b.id;
  if (id.startsWith('a-')) return jugar(id[2]);
  if (id === 'repartir') return void repartir();
  if (id === 'seg-si' || id === 'seg-no') return seguro(id === 'seg-si');
  if (id === 'consejo') {
    const { jugada, ev } = Mo.consejo(M, T);
    nota = `${describir(M)}: conviene ${NOM[jugada].toLowerCase()}. ` + Object.entries(ev).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${NOM[k]} ${num(v * 100, 0)} %`).join(', ') + ' de la apuesta.';
    return pintarMesa();
  }
  if (id === 'comprar') { M.saldo += SALDO; E.ses.comprado += SALDO; E.apuesta = Math.min(Math.max(E.ultima, M.R.min), M.R.max); }
  else if (id === 'quitar') poner(() => 0);
  else if (id === 'por2') poner(x => x * 2);
  else if (b.dataset.v) poner(x => x + +b.dataset.v);
  // Al tocar la apuesta se recoge la mano anterior.
  if (M.fase === 'fin') limpiar();
  nota = ''; suena('ficha'); guardar(); pintarMesa();
  (id ? $(id) : document.querySelector(`[data-v="${b.dataset.v}"]`))?.focus();
});
function poner(f) { if (E.circulo === 'principal') E.apuesta = f(E.apuesta); else E.lados[E.circulo] = f(E.lados[E.circulo]); }
$('jugador').addEventListener('click', e => {
  const k = e.target.closest('[data-cir]')?.dataset.cir; if (!k || ocupado) return;
  if (E.mesa.fase === 'fin') limpiar();
  E.circulo = k; nota = ''; guardar(); pintarMesa(); document.querySelector(`[data-cir="${k}"]`).focus();
});
addEventListener('keydown', e => {
  if ($('v-mesa').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.target.closest('input,select,a')) return;
  const a = { 1: 'H', 2: 'S', 3: 'D', 4: 'P', 5: 'R' }[e.key];
  if (a) jugar(a); else if (e.key === 'Enter' && !e.target.closest('button')) repartir();
});

/* ---------- Estrategia ---------- */
let sel = ['h', 16, 10];
function pintarEstrategia() {
  const R = E.mesa.R;
  $('e-intro').textContent = `${R.mazos} ${R.mazos === 1 ? 'mazo' : 'mazos'}, ventaja aproximada de la casa ${num(ventaja * 100, 2)} %. Busca tu mano a la izquierda y la carta del crupier arriba. Toca una casilla para comparar las jugadas.`;
  const mejor = e => Mo.mejor(e, Object.keys(e));
  const rej = (g, filas) => `<div class="rej"><span></span>${UPS.map(u => `<span>${u === 1 ? 'A' : u}</span>`).join('')}${filas.map(([k, n]) => `<span>${n}</span>` + UPS.map(u => {
    const j = mejor(T[g][k][u]), on = sel[0] === g && sel[1] === k && sel[2] === u;
    return `<button class="k${j}" data-c="${g},${k},${u}" aria-pressed="${on}" aria-label="${n} contra ${up(u)}: ${NOM[j]}">${ABR[j]}</button>`;
  }).join('')).join('')}</div>`;
  $('tarjeta').innerHTML = '<h3>Total duro</h3>' + rej('h', [17, 16, 15, 14, 13, 12, 11, 10, 9, 8].map(t => [t, t]))
    + '<h3>Con as que vale 11</h3>' + rej('s', [20, 19, 18, 17, 16, 15, 14, 13].map(t => [t, 'A,' + (t - 11)]))
    + '<h3>Pares</h3>' + rej('p', [1, 10, 9, 8, 7, 6, 5, 4, 3, 2].map(c => [c, c === 1 ? 'A,A' : c + ',' + c]))
    + '<div class="ley">' + Object.keys(NOM).map(k => `<span class="k${k}">${ABR[k]} ${NOM[k]}</span>`).join('') + '</div>';
  const [g, k, u] = sel, e = T[g][k][u], j = mejor(e), nom = g === 'p' ? `Par de ${k === 1 ? 'ases' : k}` : g === 's' ? `${k} suave` : `${k} duro`;
  const tope = Math.max(1, ...Object.values(e).map(Math.abs));
  const sin = Object.keys(e).filter(x => x === 'H' || x === 'S');
  $('detalle').innerHTML = `<h3 style="margin-top:0">${nom} contra ${up(u)}: ${NOM[j].toLowerCase()}</h3><p>Lo que ganas o pierdes en promedio por cada $100 apostados.</p>`
    + Object.entries(e).sort((a, b) => b[1] - a[1]).map(([a, v]) => { const w = Math.abs(v) / tope * 50;
      return `<div class="ev${a === j ? ' si' : ''}"><span>${NOM[a]}</span><div><i style="width:${w}%;left:${v < 0 ? 50 - w : 50}%"></i></div><span>${signo(v * 100)}</span></div>`; }).join('')
    + (j === 'D' || j === 'R' ? `<p>Con tres cartas o más ya no puedes ${NOM[j].toLowerCase()}: ahí toca ${NOM[Mo.mejor(e, sin)].toLowerCase()}.</p>` : '');
}
$('tarjeta').addEventListener('click', e => {
  const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
  const [g, k, u] = c.split(','); sel = [g, +k, +u]; pintarEstrategia(); document.querySelector(`[data-c="${c}"]`).focus({ preventScroll: true });
});

/* ---------- Gráficos ---------- */
// series: [{ v, tipo: 'linea' | 'banda', v2 }]; leer(i) da el texto de la guía.
function grafico(caja, { n, base, lineas = [], bandas = [], x, leer, etiqueta }) {
  const W = caja.clientWidth || 600, H = 320, iz = 66, de = 12, ab = 26, ar = 12, compacta = v => (Math.abs(v) >= 1e6 ? num(v / 1e6, 1) + ' M' : num(v / 1000, 0) + 'k');
  const todos = [base, ...lineas.flat(), ...bandas.flatMap(b => [...b[0], ...b[1]])];
  let lo = Math.min(...todos), hi = Math.max(...todos); if (hi - lo < 1000) { lo -= 5000; hi += 5000; }
  const px = i => iz + i / Math.max(1, n - 1) * (W - iz - de), py = v => ar + (hi - v) / (hi - lo) * (H - ar - ab);
  const paso = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10((hi - lo) / 4))).find(k => (hi - lo) / k <= 5);
  const marcas = []; for (let v = Math.ceil(lo / paso) * paso; v <= hi; v += paso) marcas.push(v);
  const tr = a => a.map((v, i) => `${px(i).toFixed(1)} ${py(v).toFixed(1)}`);
  caja.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${etiqueta}">
    ${marcas.map(v => `<line x1="${iz}" x2="${W - de}" y1="${py(v)}" y2="${py(v)}" stroke="#fff" stroke-opacity=".12"/><text x="${iz - 8}" y="${py(v) + 4}" text-anchor="end">${compacta(v)}</text>`).join('')}
    ${bandas.map(([a, b], i) => `<path d="M${tr(a).join('L')}L${tr(b).reverse().join('L')}Z" fill="#f6dcc4" fill-opacity="${i ? 0.34 : 0.2}"/>`).join('')}
    <line x1="${iz}" x2="${W - de}" y1="${py(base)}" y2="${py(base)}" stroke="#fff" stroke-opacity=".7" stroke-dasharray="4 4"/>
    ${lineas.map(a => `<path d="M${tr(a).join('L')}" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`).join('')}
    <text x="${iz}" y="${H - 4}">${x(0)}</text><text x="${W - de}" y="${H - 4}" text-anchor="end">${x(n - 1)}</text>
    <line class="cruz" y1="${ar}" y2="${H - ab}" stroke="#fff" hidden/></svg><div class="guia" hidden></div>`;
  const cruz = caja.querySelector('.cruz'), g = caja.querySelector('.guia');
  cruz.style.display = 'none';
  caja.onpointermove = e => {
    const q = e.clientX - caja.getBoundingClientRect().left, i = Math.max(0, Math.min(n - 1, Math.round((q - iz) / (W - iz - de) * (n - 1))));
    cruz.style.display = ''; cruz.setAttribute('x1', px(i)); cruz.setAttribute('x2', px(i));
    g.hidden = false; g.innerHTML = leer(i); g.style.left = Math.max(0, Math.min(W - g.offsetWidth, px(i) + (px(i) > W / 2 ? -g.offsetWidth - 10 : 10))) + 'px';
  };
  caja.onpointerleave = () => { cruz.style.display = 'none'; g.hidden = true; };
}

/* ---------- Simulador ---------- */
let simulado = null, corridas = [], turno = 0;
const pct = x => num(x * 100, x > 0 && x < 0.01 ? 1 : 0) + ' %';
async function simular() {
  const R = E.mesa.R, mio = ++turno, V = 1000, saldo = +$('sim-saldo').value, base = +$('sim-base').value;
  const o = { saldo, base, manos: +$('sim-manos').value, juego: $('sim-juego').value, sistema: $('sim-sistema').value };
  if (!(base >= R.min && base <= R.max && saldo >= base)) {
    $('sim-res').innerHTML = `<p class="grande">La apuesta base debe estar entre ${plata(R.min)} y ${plata(R.max)}, y no superar el dinero de la visita.</p>`; return;
  }
  o.cada = o.manos / 50;
  $('sim-ir').disabled = true; const vs = [];
  for (let i = 0; i < V && mio === turno; ) {
    const t0 = performance.now();
    while (i < V && performance.now() - t0 < 30) { vs.push(Mo.visita(R, T, o)); i++; }
    $('sim-ir').textContent = `Simulando: ${num(i, 0)} de 1.000`;
    await new Promise(r => setTimeout(r));
  }
  if (mio !== turno) return;
  $('sim-ir').disabled = false; $('sim-ir').textContent = 'Simular mil visitas';
  const q = [0.05, 0.25, 0.5, 0.75, 0.95].map(() => []);
  for (let k = 0; k <= 50; k++) { const c = vs.map(v => v.pts[k]).sort((a, b) => a - b); [0.05, 0.25, 0.5, 0.75, 0.95].forEach((p, j) => q[j].push(c[Math.round(p * (V - 1))])); }
  const media = vs.reduce((s, v) => s + v.final - saldo, 0) / V, ds = Math.sqrt(vs.reduce((s, v) => s + (v.final - saldo - media) ** 2, 0) / V);
  simulado = { o, q, gana: vs.filter(v => v.final > saldo).length / V, quiebra: vs.filter(v => v.quiebra).length / V, media, error: 2 * ds / Math.sqrt(V) };
  const nombre = id => $(id).selectedOptions[0].text.split(':')[0];
  corridas.unshift({ n: `${nombre('sim-juego')}, ${nombre('sim-sistema').toLowerCase()}, ${plata(base)}, ${o.manos} manos`, ...simulado }); corridas.length = Math.min(corridas.length, 6);
  pintarSim();
}
function pintarSim() {
  if (!simulado) return;
  const { o, q, gana, quiebra, media, error } = simulado;
  $('sim-res').innerHTML = `<div class="cifras"><div><b>${pct(gana)}</b>terminas ganando</div><div><b>${pct(quiebra)}</b>te quedas sin dinero</div><div><b>${plata(q[2][50])}</b>saldo final típico</div><div><b>${signo(media)}</b>resultado medio, margen ±${plata(error)}</div></div>
    <p>La línea es la visita del medio. La franja clara reúne a la mitad de las visitas y la más tenue a 9 de cada 10. La línea punteada es tu dinero inicial.</p>`;
  grafico($('g-sim'), { n: 51, base: o.saldo, lineas: [q[2]], bandas: [[q[0], q[4]], [q[1], q[3]]], etiqueta: `Saldo a lo largo de ${o.manos} manos`,
    x: i => (i ? `Mano ${num(i * o.cada, 0)}` : 'Inicio'),
    leer: i => `Mano ${num(i * o.cada, 0)}<br><b>${plata(q[2][i])}</b> visita del medio<br>9 de 10: ${plata(q[0][i])} a ${plata(q[4][i])}` });
  $('sim-comp').innerHTML = `<h3>Tus últimas simulaciones</h3><table><thead><tr><th>Forma de jugar</th><th>Ganas</th><th>Sin dinero</th><th>Media</th></tr></thead><tbody>${corridas.map(c => `<tr><td>${c.n}</td><td>${pct(c.gana)}</td><td>${pct(c.quiebra)}</td><td>${signo(c.media)}</td></tr>`).join('')}</tbody></table>`;
}
$('f-sim').addEventListener('submit', e => { e.preventDefault(); simular(); });

/* ---------- Sesión ---------- */
function pintarSesion() {
  const s = E.ses, caja = $('ses'), neto = s.linea.at(-1);
  if (!s.manos) { caja.innerHTML = '<p>Todavía no terminas ninguna mano. Juega en la mesa y aquí verás tu resultado, tus aciertos y las jugadas que más te cuestan.</p><a class="b1" style="display:inline-grid;place-items:center;text-decoration:none" href="#mesa">Ir a la mesa</a>'; return; }
  const f = Object.entries(s.fallos).sort((a, b) => b[1].costo - a[1].costo).slice(0, 8);
  caja.innerHTML = `<div class="cifras"><div><b>${signo(neto)}</b>resultado</div><div><b>${num(s.manos, 0)}</b>manos: ${s.g} ganadas, ${s.e} empatadas, ${s.p} perdidas</div><div><b>${s.dec ? pct(s.bien / s.dec) : 'Sin datos'}</b>decisiones según la básica</div><div><b>${plata(s.costo)}</b>costo de tus errores</div></div>
    <p>Apostaste ${plata(s.apostado)} en total. Jugando la básica sin errores, lo esperable era ${signo(s.esperado)}; con tus errores, ${signo(s.esperado - s.costo)}. La diferencia con tu resultado es suerte: ${signo(neto - s.esperado + s.costo)}.</p>
    ${s.lat.ap ? `<p>En apuestas laterales pusiste ${plata(s.lat.ap)} y tu resultado fue ${signo(s.lat.neto)}.</p>` : ''}
    <div class="graf" id="g-ses"></div>
    <h3>Jugadas que más te cuestan</h3>${f.length ? `<table><thead><tr><th>Mano</th><th>Hiciste</th><th>Básica</th><th>Veces</th><th>Costo</th></tr></thead><tbody>${f.map(([k, v]) => { const [d, a, b] = k.split('|');
      return `<tr><td>${d}</td><td>${NOM[a] ?? 'Tomar seguro'}</td><td>${NOM[b] ?? 'Sin seguro'}</td><td>${v.n}</td><td>${plata(v.costo)}</td></tr>`; }).join('')}</tbody></table>` : '<p>Ningún error hasta ahora.</p>'}
    <p style="margin-top:28px"><button class="b2" id="otra" ${enMano() ? 'disabled' : ''}>Empezar sesión nueva</button></p><p>Borra estas estadísticas y vuelve a ${plata(SALDO)}. Los datos se guardan solo en este navegador.</p>`;
  const l = s.linea;
  grafico($('g-ses'), { n: l.length, base: 0, lineas: [l], etiqueta: 'Ganancia o pérdida acumulada por mano', x: i => (i ? `Mano ${num(s.manos, 0)}` : 'Inicio'),
    leer: i => `Mano ${num(i * s.manos / Math.max(1, l.length - 1), 0)}<br><b>${signo(l[i])}</b>` });
}
$('ses').addEventListener('click', e => {
  if (e.target.id !== 'otra' || enMano()) return;
  if (!e.target.dataset.seguro) { e.target.dataset.seguro = 1; e.target.textContent = 'Toca otra vez para borrar la sesión'; return; }
  E.mesa = Mo.nuevaMesa(E.mesa.R, SALDO); E.ses = sesionNueva(SALDO); E.apuesta = E.ultima = E.mesa.R.min; E.lados = { pares: 0, tres: 0 }; nota = ''; guardar(); pintarSesion();
});
const enMano = () => ocupado || !['apuesta', 'fin'].includes(E.mesa.fase);

/* ---------- Reglas ---------- */
const CAMPOS = [
  ['mazos', 'Mazos', [[1, '1 mazo'], [2, '2 mazos'], [4, '4 mazos'], [6, '6 mazos'], [8, '8 mazos']]],
  ['bj', 'Pago del blackjack', [[1.5, '3 a 2'], [1.2, '6 a 5']]],
  ['h17', 'Crupier con 17 suave', [[false, 'Se planta'], [true, 'Pide']]],
  ['revisa', 'Carta oculta del crupier', [[true, 'Sí, revisa si tiene blackjack'], [false, 'No, saca la segunda al final']]],
  ['doblar', 'Doblar', [['todo', 'Con cualquier par de cartas'], ['9-11', 'Solo con 9, 10 u 11'], ['10-11', 'Solo con 10 u 11']]],
  ['das', 'Doblar después de dividir', [[true, 'Permitido'], [false, 'No permitido']]],
  ['rendir', 'Rendirse por la mitad', [[true, 'Permitido, si el crupier revisa'], [false, 'No permitido']]],
  ['corte', 'Se baraja al jugar', [[0.5, 'La mitad del zapato'], [0.65, 'El 65 %'], [0.75, 'El 75 %'], [0.85, 'El 85 %']]],
  ['min', 'Apuesta mínima', [1000, 2000, 5000, 10000, 25000, 50000].map(v => [v, plata(v)])],
  ['max', 'Apuesta máxima', [50000, 100000, 250000, 500000, 1000000, 2000000].map(v => [v, plata(v)])],
];
const MODELOS = [
  ['Mesa favorable', { mazos: 6, bj: 1.5, h17: false, revisa: true, doblar: 'todo', das: true, rendir: true }],
  ['Mesa turística 6 a 5', { mazos: 8, bj: 1.2, h17: true, revisa: true, doblar: 'todo', das: true, rendir: false }],
  ['Europea sin carta oculta', { mazos: 6, bj: 1.5, h17: false, revisa: false, doblar: 'todo', das: true, rendir: false }],
];
function pintarReglas() {
  const R = E.mesa.R, no = enMano();
  $('r-ventaja').textContent = `Ventaja de la casa: cerca de ${num(ventaja * 100, 2)} %, o ${plata(ventaja * 1e6)} por cada millón apostado jugando la básica.`;
  $('r-traba').textContent = no ? 'Termina la mano en curso para cambiar las reglas.' : 'Cambiar una regla baraja el zapato. Tu saldo se mantiene.';
  $('r-modelos').innerHTML = MODELOS.map(([n], i) => `<button class="b2" data-m="${i}"${no ? ' disabled' : ''}>${n}</button>`).join('');
  $('f-reglas').innerHTML = CAMPOS.map(([k, n, ops]) => `<label>${n}<select id="r-${k}"${no ? ' disabled' : ''}>${ops.map(([v, t], i) => `<option value="${i}"${R[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`).join('');
  for (const k of ['modo', 'otros-n', 'cuenta', 'sonido', 'musica', 'vol']) $(k).value = E.cfg[k];
}
function cambiarReglas(r) {
  if (enMano()) return;
  const R = { ...E.mesa.R, ...r };
  E.mesa = Mo.nuevaMesa(R, E.mesa.saldo); vistas.clear(); nota = '';
  E.apuesta = E.ultima = Math.min(Math.max(E.apuesta, R.min), R.max, Math.max(E.mesa.saldo, 0)); E.lados = { pares: 0, tres: 0 };
  $('sim-base').value = Math.min(Math.max(+$('sim-base').value, R.min), R.max);
  turno++; simulado = null; corridas = []; for (const i of ['sim-res', 'g-sim', 'sim-comp']) $(i).innerHTML = '';
  $('sim-ir').disabled = false; $('sim-ir').textContent = 'Simular mil visitas';
  calcular(); guardar(); pintarReglas();
}
$('f-reglas').addEventListener('change', e => {
  const id = e.target.id, [k, , ops] = CAMPOS.find(c => 'r-' + c[0] === id); cambiarReglas({ [k]: ops[e.target.value][0] }); $(id).focus();
});
$('r-modelos').addEventListener('click', e => { const i = e.target.dataset.m; if (i) cambiarReglas(MODELOS[i][1]); });
$('f-modo').addEventListener('change', e => { E.cfg[e.target.id] = e.target.value; nota = ''; guardar(); pintarMusica(); if (e.target.id === 'musica') window.Musica.activar(e.target.value === 'si'); });
$('vol').addEventListener('input', e => { E.cfg.vol = +e.target.value; pintarMusica(); });

/* ---------- Navegación ---------- */
function pintarGuia() {
  $('g-lados').innerHTML = Object.keys(LADO).map(k => `<h4>${LADO[k]}</h4><p>${k === 'pares' ? 'Tus dos primeras cartas forman un par.' : 'Tus dos primeras cartas y la visible del crupier forman una jugada de póker.'} La casa se queda con ${num(vLados[k] * 100)} % en promedio, contra ${num(ventaja * 100, 2)} % de la apuesta principal.</p>
    <table><tbody>${Mo.LADOS[k].map(([n, p]) => `<tr><td>${n}</td><td>${p} a 1</td></tr>`).join('')}</tbody></table>`).join('');
}
const VISTAS = { guia: pintarGuia, mesa: pintarMesa, estrategia: pintarEstrategia, simulador: () => (simulado ? pintarSim() : simular()), sesion: pintarSesion, reglas: pintarReglas };
function ir() {
  const v = location.hash.slice(1), k = VISTAS[v] ? v : 'mesa';
  for (const x in VISTAS) $('v-' + x).hidden = x !== k;
  document.querySelectorAll('nav a').forEach(a => (a.hash === '#' + k ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  VISTAS[k](); scrollTo(0, 0);
}
addEventListener('hashchange', ir);
let ancho = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === ancho) return; ancho = innerWidth;
  if (!$('v-simulador').hidden) pintarSim(); if (!$('v-sesion').hidden) pintarSesion();
});
const empezar = previo => { cargar(previo); if (['antes', 'despues', 'crupier'].includes(E.mesa.fase) || (E.mesa.fase === 'fin' && !E.mesa.anotada)) seguir(); ir(); };
if (window.claude?.hot?.ready) window.claude.hot.ready(empezar); else empezar(window.claude?.hot?.data);
}
