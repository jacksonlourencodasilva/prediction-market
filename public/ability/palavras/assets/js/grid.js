/* =====================================================================
   grid.js — monta a grade e coloca as palavras
   ===================================================================== */

const DIRS = [
  { dx: 1, dy: 0,  name: 'E'  },   // ->
  { dx: 0, dy: 1,  name: 'S'  },   // baixo
  { dx: 1, dy: 1,  name: 'SE' },   // diagonal
  { dx: 1, dy: -1, name: 'NE' },
  { dx: -1, dy: 0, name: 'O'  },   // invertidas
  { dx: 0, dy: -1, name: 'N'  },
  { dx: -1, dy: -1, name: 'NO' },
  { dx: -1, dy: 1, name: 'SO' }
];

const LEVELS = {
  facil:   { size: 10, words: 8,  dirs: 2, time: 300, label: 'Fácil'    },
  medio:   { size: 12, words: 12, dirs: 4, time: 480, label: 'Médio'    },
  dificil: { size: 14, words: 15, dirs: 8, time: 600, label: 'Difícil'  }
};

const ALPHABET = 'ABCDEFGHIJLMNOPQRSTUVXZ';   // sem K, W e Y: quase não aparecem em português

/** gerador determinístico, para a mesma semente dar sempre a mesma grade */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function shuffled(arr, rnd) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** tenta encaixar uma palavra; devolve as células ou null */
function tryPlace(grid, size, letters, dirs, rnd) {
  const starts = [];
  for (let r = 0; r < size; r++) {for (let c = 0; c < size; c++) starts.push([r, c]);}
  const orderedStarts = shuffled(starts, rnd);
  const orderedDirs = shuffled(dirs, rnd);

  for (const dir of orderedDirs) {
    for (const [r0, c0] of orderedStarts) {
      const rEnd = r0 + dir.dy * (letters.length - 1);
      const cEnd = c0 + dir.dx * (letters.length - 1);
      if (rEnd < 0 || rEnd >= size || cEnd < 0 || cEnd >= size) {continue;}

      let ok = true, overlap = 0;
      for (let i = 0; i < letters.length; i++) {
        const cell = grid[r0 + dir.dy * i][c0 + dir.dx * i];
        if (cell === null) {continue;}
        if (cell === letters[i]) { overlap++; continue; }
        ok = false; break;
      }
      if (!ok) {continue;}
      /* uma palavra inteira em cima de outra não conta */
      if (overlap === letters.length) {continue;}

      const cells = [];
      for (let i = 0; i < letters.length; i++) {
        const r = r0 + dir.dy * i, c = c0 + dir.dx * i;
        grid[r][c] = letters[i];
        cells.push({ r, c });
      }
      return { cells, dir: dir.name };
    }
  }
  return null;
}

/**
 * Monta um jogo.
 * @param {string[]} pool  palavras (com acento) da categoria
 * @param {string}   level facil | medio | dificil
 * @param {number}   seed  opcional
 */
function buildPuzzle(pool, level, seed) {
  const L = LEVELS[level] || LEVELS.medio;
  seed = seed === undefined ? (Math.random() * 1e9) | 0 : seed;
  const rnd = mulberry32(seed);
  const dirs = DIRS.slice(0, L.dirs);
  const size = L.size;

  /*
   * Quem joga a partida é um SORTEIO do tema, não as palavras mais compridas
   * dele.
   *
   * Antes o embaralhamento era desfeito logo em seguida por um sort de tamanho
   * sobre o tema inteiro: as compridas encabeçavam a fila e eram sempre as
   * escolhidas. Num tema de 192 palavras, 300 partidas usavam 16 palavras
   * distintas — as outras 176 nunca apareciam, por mais que fossem cadastradas.
   *
   * Agora o sorteio decide QUAIS palavras entram, e a ordenação por tamanho
   * vale só dentro do conjunto sorteado, para decidir a ORDEM DE ENCAIXE — as
   * compridas primeiro, que são as difíceis de posicionar. Com a mesma medida,
   * as 300 partidas passam a usar 168 palavras distintas.
   */
  const embaralhadas = shuffled(pool, rnd)
    .map(w => ({ display: w, letters: normalizeWord(w) }))
    .filter(w => w.letters.length >= 3 && w.letters.length <= size);

  const sorteadas = embaralhadas.slice(0, L.words)
    .sort((a, b) => b.letters.length - a.letters.length);

  // O que sobrou fica de reserva: entra só se alguma sorteada não couber.
  const reserva = embaralhadas.slice(L.words);

  const grid = Array.from({ length: size }, () => new Array(size).fill(null));
  const placed = [];

  const encaixar = (cand) => {
    if (placed.length >= L.words) {return;}
    if (placed.some(p => p.letters === cand.letters)) {return;}
    const spot = tryPlace(grid, size, cand.letters, dirs, rnd);
    if (spot) {placed.push({ ...cand, ...spot, found: false });}
  };

  sorteadas.forEach(encaixar);

  /*
   * Completa com a reserva quando alguma sorteada não encontrou lugar. Sem
   * isto a grade sairia com menos palavras do que o nível pede — e, como
   * vencer é achar todas, o jogador nem notaria: a partida só ficaria mais
   * fácil do que o configurado.
   */
  for (const cand of reserva) {
    if (placed.length >= L.words) {break;}
    encaixar(cand);
  }

  /* letras de enchimento seguem a frequência das palavras: fica menos óbvio
     onde estão as respostas do que com letras uniformemente aleatórias */
  const bag = placed.map(p => p.letters).join('') + ALPHABET.repeat(2);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === null) {grid[r][c] = bag[Math.floor(rnd() * bag.length)];}
    }
  }

  /* lista mostrada ao jogador, em ordem alfabética */
  placed.sort((a, b) => a.display.localeCompare(b.display, 'pt'));
  return { size, grid, words: placed, seed, level };
}

/** a seleção do jogador bate com alguma palavra ainda não achada? */
function matchSelection(puzzle, cells) {
  if (!cells.length) {return null;}
  const str = cells.map(c => puzzle.grid[c.r][c.c]).join('');
  const rev = str.split('').reverse().join('');
  return puzzle.words.find(w => !w.found && (w.letters === str || w.letters === rev)) || null;
}

/** todas as células entre dois pontos, se estiverem numa das 8 linhas retas */
function lineBetween(a, b) {
  const dr = b.r - a.r, dc = b.c - a.c;
  const len = Math.max(Math.abs(dr), Math.abs(dc));
  if (len === 0) {return [{ r: a.r, c: a.c }];}
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) {return null;}   // não é reta
  const sr = Math.sign(dr), sc = Math.sign(dc);
  const out = [];
  for (let i = 0; i <= len; i++) {out.push({ r: a.r + sr * i, c: a.c + sc * i });}
  return out;
}
