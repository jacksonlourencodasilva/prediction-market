/* =====================================================================
   rules.js — regras das damas brasileiras (tabuleiro 8x8)

   - peão anda uma casa na diagonal para frente
   - peão CAPTURA para frente e para trás
   - dama anda e captura à distância (dama voadora)
   - captura é obrigatória e vale a LEI DA MAIORIA: entre as sequências
     possíveis é preciso escolher uma das que capturam mais peças
   - as peças capturadas só saem no fim da sequência, e nenhuma pode ser
     saltada duas vezes
   - promoção só quando o peão PARA na última linha
   ===================================================================== */

const N = 8;
const EMPTY = 0, W_MAN = 1, W_KING = 2, B_MAN = 3, B_KING = 4;

const isWhite = p => p === W_MAN || p === W_KING;
const isBlack = p => p === B_MAN || p === B_KING;
const isKing  = p => p === W_KING || p === B_KING;
const colorOf = p => p === EMPTY ? 0 : (isWhite(p) ? 1 : -1);
const inside  = (r, c) => r >= 0 && r < N && c >= 0 && c < N;
/* casas de jogo: as claras, como no tabuleiro do jogo original (A1 é escura) */
const playable = (r, c) => ((r + c) & 1) === 1;

const DIAG = [[-1,-1],[-1,1],[1,-1],[1,1]];

function initialBoard() {
  const b = new Int8Array(N * N);
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!playable(r, c)) {continue;}
      if (r < 3) {b[r * N + c] = B_MAN;}        // pretas em cima (linhas 0-2)
      else if (r > 4) {b[r * N + c] = W_MAN;}   // brancas embaixo (linhas 5-7)
    }
  }
  return b;
}

const at = (b, r, c) => b[r * N + c];
const set = (b, r, c, v) => { b[r * N + c] = v; };
const cloneBoard = b => Int8Array.from(b);

/* --------------------------------------------------------- capturas */
/**
 * Todas as sequências de captura de uma peça, em profundidade.
 * Devolve lances { from, to, path[], captured[] }.
 */
function captureSequences(board, r0, c0) {
  const piece = at(board, r0, c0);
  if (piece === EMPTY) {return [];}
  const me = colorOf(piece);
  const out = [];

  function walk(b, r, c, king, captured, path) {
    let extended = false;

    for (const [dr, dc] of DIAG) {
      if (king) {
        /* dama: procura a primeira peça na diagonal e pousa em qualquer
           casa livre depois dela */
        let rr = r + dr, cc = c + dc;
        while (inside(rr, cc) && at(b, rr, cc) === EMPTY) { rr += dr; cc += dc; }
        if (!inside(rr, cc)) {continue;}
        const victim = at(b, rr, cc);
        if (colorOf(victim) !== -me) {continue;}                 // vazio ou peça própria
        if (captured.some(x => x.r === rr && x.c === cc)) {continue;}  // já saltada
        let lr = rr + dr, lc = cc + dc;
        while (inside(lr, lc) && at(b, lr, lc) === EMPTY) {
          const nb = cloneBoard(b);
          set(nb, r, c, EMPTY); set(nb, lr, lc, piece);
          extended = true;
          walk(nb, lr, lc, true,
               captured.concat([{ r: rr, c: cc, piece: victim }]),
               path.concat([{ r: lr, c: lc }]));
          lr += dr; lc += dc;
        }
      } else {
        /* peão: salta a peça vizinha, para frente ou para trás */
        const mr = r + dr, mc = c + dc;
        const lr = r + dr * 2, lc = c + dc * 2;
        if (!inside(lr, lc)) {continue;}
        const victim = at(b, mr, mc);
        if (colorOf(victim) !== -me) {continue;}
        if (captured.some(x => x.r === mr && x.c === mc)) {continue;}
        if (at(b, lr, lc) !== EMPTY) {continue;}
        const nb = cloneBoard(b);
        set(nb, r, c, EMPTY); set(nb, lr, lc, piece);
        extended = true;
        walk(nb, lr, lc, false,
             captured.concat([{ r: mr, c: mc, piece: victim }]),
             path.concat([{ r: lr, c: lc }]));
      }
    }

    if (!extended && captured.length) {
      out.push({
        from: { r: r0, c: c0 },
        to: { r, c },
        path: path.slice(),
        captured: captured.slice()
      });
    }
  }

  /* durante a sequência a peça NÃO vira dama ao passar pela última linha */
  walk(board, r0, c0, isKing(piece), [], []);
  return out;
}

/* -------------------------------------------------------- lances simples */
function quietMoves(board, r, c) {
  const piece = at(board, r, c);
  if (piece === EMPTY) {return [];}
  const out = [];
  if (isKing(piece)) {
    for (const [dr, dc] of DIAG) {
      let rr = r + dr, cc = c + dc;
      while (inside(rr, cc) && at(board, rr, cc) === EMPTY) {
        out.push({ from: { r, c }, to: { r: rr, c: cc }, path: [{ r: rr, c: cc }], captured: [] });
        rr += dr; cc += dc;
      }
    }
  } else {
    const dir = isWhite(piece) ? -1 : 1;          // brancas sobem, pretas descem
    for (const dc of [-1, 1]) {
      const rr = r + dir, cc = c + dc;
      if (inside(rr, cc) && at(board, rr, cc) === EMPTY) {
        out.push({ from: { r, c }, to: { r: rr, c: cc }, path: [{ r: rr, c: cc }], captured: [] });
      }
    }
  }
  return out;
}

/**
 * Todos os lances legais de um lado (1 = brancas, -1 = pretas),
 * já filtrados pela obrigatoriedade e pela lei da maioria.
 */
function legalMoves(board, side) {
  const caps = [], quiets = [];
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const p = at(board, r, c);
      if (p === EMPTY || colorOf(p) !== side) {continue;}
      const cs = captureSequences(board, r, c);
      if (cs.length) {caps.push(...cs);}
      else {quiets.push(...quietMoves(board, r, c));}
    }
  }
  if (!caps.length) {return quiets;}

  /* lei da maioria: só sobram as sequências mais longas */
  let best = 0;
  for (const m of caps) {best = Math.max(best, m.captured.length);}
  return caps.filter(m => m.captured.length === best);
}

/** aplica o lance e devolve { board, promoted } */
function applyMove(board, move) {
  const b = cloneBoard(board);
  let piece = at(b, move.from.r, move.from.c);
  set(b, move.from.r, move.from.c, EMPTY);
  for (const cap of move.captured) {set(b, cap.r, cap.c, EMPTY);}

  let promoted = false;
  if (!isKing(piece)) {
    const lastRow = isWhite(piece) ? 0 : N - 1;
    if (move.to.r === lastRow) { piece = isWhite(piece) ? W_KING : B_KING; promoted = true; }
  }
  set(b, move.to.r, move.to.c, piece);
  return { board: b, promoted };
}

function countPieces(board) {
  let wm = 0, wk = 0, bm = 0, bk = 0;
  for (const p of board) {
    if (p === W_MAN) {wm++;} else if (p === W_KING) {wk++;}
    else if (p === B_MAN) {bm++;} else if (p === B_KING) {bk++;}
  }
  return { wm, wk, bm, bk, white: wm + wk, black: bm + bk };
}

/** null se o jogo continua, senão 1 / -1 (vencedor) ou 0 (empate) */
function gameResult(board, sideToMove) {
  const n = countPieces(board);
  if (n.white === 0) {return -1;}
  if (n.black === 0) {return 1;}
  if (legalMoves(board, sideToMove).length === 0) {return -sideToMove;}  // afogado perde
  return null;
}

function moveKey(m) {
  return m.from.r + ',' + m.from.c + '>' + m.path.map(p => p.r + ',' + p.c).join('>');
}
const sqName = (r, c) => 'ABCDEFGH'[c] + (N - r);
function moveNotation(m) {
  const sep = m.captured.length ? 'x' : '-';
  return sqName(m.from.r, m.from.c) + sep + m.path.map(p => sqName(p.r, p.c)).join(sep);
}
