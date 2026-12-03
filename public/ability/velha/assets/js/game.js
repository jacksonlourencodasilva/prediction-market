/* ============================================================
   MARK GRAPHICS — bundled SVG files in assets/img/
   ============================================================ */
const IMG_PATH = 'assets/img/';
const SVG = {
  O: () => '<img src="' + IMG_PATH + 'mark-o.svg" alt="O" draggable="false">',
  X: () => '<img src="' + IMG_PATH + 'mark-x.svg" alt="X" draggable="false">'
};

/* ============================================================
   SOUND — every clip is a bundled file in assets/audio/
   (no network, no external library; plain HTMLAudioElement so
    it also works when index.html is opened straight from disk)
   ============================================================ */
const Sound = (() => {
  const BASE = 'assets/audio/';
  const CLIPS = {
    click:   ['click.mp3',   0.55],
    hover:   ['hover.mp3',   0.28],
    placeO:  ['place-o.mp3', 0.85],
    placeX:  ['place-x.mp3', 0.85],
    win:     ['win.mp3',     0.80],
    lose:    ['lose.mp3',    0.72],
    draw:    ['draw.mp3',    0.62],
    tick:    ['tick.mp3',    0.35],
    start:   ['start.mp3',   0.70]
  };

  let on = true, unlocked = false;
  const bank = {};                       // name -> pool of <audio> clones

  for (const name in CLIPS) {
    const [file, vol] = CLIPS[name];
    bank[name] = [];
    for (let i = 0; i < 4; i++) {        // small pool -> overlapping playback
      const a = new Audio(BASE + file);
      a.preload = 'auto';
      a.volume = vol;
      bank[name].push(a);
    }
    bank[name].idx = 0;
  }

  const music = new Audio(BASE + 'music.wav');
  music.loop = true;
  music.volume = 0.22;

  function fire(name) {
    if (!on) {return;}
    const pool = bank[name];
    if (!pool) {return;}
    const a = pool[pool.idx = (pool.idx + 1) % pool.length];
    try { a.currentTime = 0; a.play().catch(() => {}); } catch (e) {}
  }

  return {
    get enabled() { return on; },
    /* browsers block audio until the first user gesture */
    unlock() {
      if (unlocked) {return;}
      unlocked = true;
      if (on) {music.play().catch(() => {});}
    },
    toggle() {
      on = !on;
      if (on) {music.play().catch(() => {});} else {music.pause();}
      return on;
    },
    click()  { fire('click'); },
    hover()  { fire('hover'); },
    place(mark) { fire(mark === 'O' ? 'placeO' : 'placeX'); },
    win()    { fire('win'); },
    lose()   { fire('lose'); },
    draw()   { fire('draw'); },
    tick()   { fire('tick'); },
    start()  { fire('start'); }
  };
})();

/* ============================================================
   STATE
   ============================================================ */
const LINES=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const S = {
  board:Array(9).fill(null),
  turn:'O',            // O always opens
  p1Mark:'O',          // mark used by Player 1
  // Sempre contra o computador: ver o comentário no index.html.
  vsCpu:true,
  // Preenchida pelo servidor em boot(). O valor aqui é só o estado antes da
  // resposta chegar, e nunca chega a valer numa partida real.
  diff:'medium',
  // Dados da rodada apostada, publicados pela ponte.
  bet:0, prize:0, drawRefund:0, settled:false,
  scores:{p1:0,p2:0},
  running:false,
  time:180,
  timerId:null,
  busy:false
};
const $=s=>document.querySelector(s);
const boardEl=$('#board');

/* ---------- build board ---------- */
for(let i=0;i<9;i++){
  const c=document.createElement('div');
  c.className='cell'; c.dataset.i=i;
  c.addEventListener('click',()=>play(i,true));
  c.addEventListener('mouseenter',()=>{ if(!S.board[i]&&S.running&&!S.busy) {Sound.hover();} });
  boardEl.appendChild(c);
}

/* ============================================================
   MENU
   ============================================================ */
function p2Mark(){ return S.p1Mark==='O'?'X':'O'; }
function p2Name(){ return 'Player 2'; }

/*
 * Retrato de cada lado.
 *
 * O jogador aparece com a própria foto de perfil, vinda na URL do iframe; o
 * Player 2 é uma interrogação, porque não existe pessoa do outro lado — pôr um
 * rosto qualquer ali seria dizer ao apostador que há alguém que não há.
 *
 * O símbolo do jogador (O ou X) continua visível na tela da partida, ao lado do
 * nome; aqui o espaço é de identidade, não de marca.
 */
function retrato(quem){
  if(quem==='p2'){
    return '<div class="face face--misterio">?</div>';
  }

  const foto = new URLSearchParams(location.search).get('avatar');

  return foto
    ? '<img class="face" src="'+foto+'" alt="" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'face face--misterio\',textContent:\'?\'}))">'
    : '<div class="face face--misterio">?</div>';
}

function paintMenu(){
  $('#mIcon1').innerHTML=retrato('p1');
  $('#mIcon2').innerHTML=retrato('p2');
  $('#mName1').textContent = new URLSearchParams(location.search).get('nome') || 'Você';
  $('#mName2').textContent=p2Name();
  $('#stakeBet').textContent   = money(S.bet);
  $('#stakePrize').textContent = money(S.prize);
}

/** Formata em real; usada nos rótulos de aposta e prêmio. */
function money(v){
  return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
}

$('#startBtn').onclick=()=>{ Sound.unlock(); Sound.start(); startMatch(true); };

/* ============================================================
   GAME FLOW
   ============================================================ */
function startMatch(resetScore){
  if(resetScore){ S.scores={p1:0,p2:0}; }
  $('#menu').classList.add('hidden');
  $('#game').classList.remove('hidden');
  $('#gear').classList.remove('away');
  $('#overlay').classList.add('hidden');
  newRound();
}
function newRound(){
  S.board=Array(9).fill(null);
  S.turn='O'; S.running=true; S.busy=false; S.time=180;
  boardEl.classList.remove('locked');
  [...boardEl.children].forEach(c=>{ c.className='cell'; c.innerHTML=''; });
  $('#gIcon1').innerHTML=retrato('p1');
  $('#gIcon2').innerHTML=retrato('p2');

  // Aqui o símbolo importa: é por ele que se sabe qual casa é de quem.
  const eu = new URLSearchParams(location.search).get('nome') || 'Você';
  $('#gName1').innerHTML = eu + ' <small>' + S.p1Mark + '</small>';
  $('#gName2').innerHTML = p2Name() + ' <small>' + p2Mark() + '</small>';
  $('#gTurn2').textContent = 'Vez do Player 2';
  $('#lvlTag').textContent  = '';
  paintTimer(); startTimer(); refreshTurn();
  maybeCpu();
}
function refreshTurn(){
  const oneTurn = S.turn===S.p1Mark;
  $('#gCard1').classList.toggle('active',oneTurn && S.running);
  $('#gCard2').classList.toggle('active',!oneTurn && S.running);
  $('#gTurn1').classList.toggle('on',oneTurn && S.running);
  $('#gTurn2').classList.toggle('on',!oneTurn && S.running);
}
function play(i,human){
  if(!S.running || S.board[i] || S.busy) {return;}
  if(human && S.vsCpu && S.turn!==S.p1Mark) {return;}
  S.board[i]=S.turn;
  const cell=boardEl.children[i];
  cell.innerHTML=SVG[S.turn]();
  cell.classList.add('taken','pop');
  Sound.place(S.turn);

  const line=winnerLine(S.board);
  if(line){ return finish(S.turn,line); }
  if(S.board.every(Boolean)){ return finish(null,null); }

  S.turn = S.turn==='O'?'X':'O';
  refreshTurn();
  maybeCpu();
}
function maybeCpu(){
  if(!S.vsCpu || !S.running || S.turn===S.p1Mark) {return;}
  S.busy=true; boardEl.classList.add('locked');
  setTimeout(()=>{
    S.busy=false; boardEl.classList.remove('locked');
    if(!S.running) {return;}
    play(bestMove(S.board,S.turn),false);
  }, 700+Math.random()*600);
}

/* ---------- timer ---------- */
function startTimer(){
  clearInterval(S.timerId);
  S.timerId=setInterval(()=>{
    if(!S.running) {return;}
    S.time--; paintTimer();
    if(S.time<=10 && S.time>0) {Sound.tick();}
    if(S.time<=0){ finish('time',null); }
  },1000);
}
function paintTimer(){
  const m=String(Math.floor(S.time/60)).padStart(2,'0');
  const s=String(S.time%60).padStart(2,'0');
  $('#timer').textContent=m+':'+s;
  $('#timer').classList.toggle('low',S.time<=10);
}

/* ---------- end of round ---------- */
function finish(result,line){
  S.running=false; clearInterval(S.timerId);
  boardEl.classList.add('locked'); refreshTurn();
  if(line) {line.forEach(i=>boardEl.children[i].classList.add('win'));}

  let title,sub,marks;
  if(result==='time'){ title='Tempo esgotado'; sub='Ninguém fechou em 3 minutos.'; marks=''; Sound.draw(); }
  else if(!result){ title='Deu velha!'; sub='Ninguém levou a linha.'; marks=SVG.O()+SVG.X(); Sound.draw(); }
  else{
    const p1won = result===S.p1Mark;
    if(p1won){ S.scores.p1++; } else { S.scores.p2++; }
    marks=SVG[result]();
    if(p1won){ title='Você venceu!'; sub='Boa jogada.'; Sound.win(); }
    else { title='Você perdeu'; sub='O Player 2 fechou a linha.'; Sound.lose(); }
  }
  $('#panelMarks').innerHTML=marks;
  $('#panelTitle').textContent=title;
  $('#panelSub').textContent=sub;

  liquidar(result);

  setTimeout(()=>$('#overlay').classList.remove('hidden'), line?900:450);
}

/*
 * Fecha a rodada no servidor.
 *
 * O valor enviado é uma reivindicação: quem decide é o back, que corta no teto
 * gravado na abertura da rodada. Por isso o painel só mostra o número DEPOIS da
 * resposta — anunciar o valor pedido seria prometer o que o servidor ainda não
 * confirmou.
 *
 * `voltar:false` mantém a tela: sem isso a ponte navega na hora e o jogador não
 * chega a ver o resultado da partida.
 */
function liquidar(result){
  if(S.settled || !global_Arcade()) {return;}
  S.settled=true;

  const venceu = result && result!=='time' && result===S.p1Mark;
  const empate = !result;                       // tabuleiro cheio sem linha

  const alvo = $('#payout');
  alvo.textContent='Confirmando...';

  const fim = valor => {
    alvo.textContent = valor>0 ? 'Você recebeu '+money(valor) : 'Sem prêmio nesta rodada';
  };

  if(venceu){
    global_Arcade().win(S.prize, {voltar:false}).then(fim);
    return;
  }

  if(empate && S.drawRefund>0){
    global_Arcade().win(S.drawRefund, {voltar:false}).then(fim);
    return;
  }

  global_Arcade().lose({voltar:false}).then(()=>fim(0));
}

/** A ponte só existe quando o jogo roda dentro do site; solta, ela é nula. */
function global_Arcade(){ return window.Arcade || null; }

/*
 * "Jogar de novo" volta para a escolha da aposta, e não recomeça aqui: a rodada
 * apostada já foi consumida, e reiniciar dentro do jogo daria partidas de graça.
 */
$('#againBtn').onclick=()=>{
  Sound.click();
  if(global_Arcade()) {return global_Arcade().voltar();}
  $('#overlay').classList.add('hidden'); newRound();
};

function toMenu(){
  S.running=false; clearInterval(S.timerId);
  $('#overlay').classList.add('hidden');
  $('#game').classList.add('hidden');
  $('#menu').classList.remove('hidden');
  $('#gear').classList.remove('open');
  $('#gear').classList.add('away');
  paintMenu();
}

/* ============================================================
   AI  — minimax with a pinch of mercy
   ============================================================ */
function winnerLine(b){ for(const L of LINES){ const [a,c,d]=L; if(b[a]&&b[a]===b[c]&&b[a]===b[d]) {return L;} } return null; }
function winnerOf(b){ const L=winnerLine(b); return L?b[L[0]]:null; }

function minimax(b,me,turn,depth){
  const w=winnerOf(b);
  if(w) {return w===me? 10-depth : depth-10;}
  if(b.every(Boolean)) {return 0;}
  const next = turn==='O'?'X':'O';
  let best = turn===me ? -Infinity : Infinity;
  for(let i=0;i<9;i++){
    if(b[i]) {continue;}
    b[i]=turn;
    const v=minimax(b,me,next,depth+1);
    b[i]=null;
    best = turn===me ? Math.max(best,v) : Math.min(best,v);
  }
  return best;
}
/*
 * Dificuldade.
 *
 * A escada continua aqui porque é ela que traduz um nome em comportamento do
 * minimax — mas o degrau NÃO é mais escolhido nesta máquina. Quem manda é o
 * painel admin, via arcade_params.difficulty, e o valor chega em boot().
 *
 * "blunder" é a chance de o computador jogar uma casa aleatória em vez da
 * ótima. Como jogo da velha é um jogo resolvido, minimax puro nunca perde:
 * sem esse erro proposital, a única dificuldade possível seria empatar.
 */
const DIFFS={
  facil:      {label:'Fácil',      blunder:0.75},
  medio:      {label:'Médio',      blunder:0.28},
  dificil:    {label:'Difícil',    blunder:0.10},
  impossivel: {label:'Impossível', blunder:0}
};

function bestMove(b,me){
  const free=[...b.keys()].filter(i=>!b[i]);

  // Nome fora da tabela cai no médio, em vez de quebrar a partida: o valor vem
  // do banco e pode ter sido gravado errado.
  const nivel = DIFFS[S.diff] || DIFFS.medio;

  // Chance de erro: joga uma casa qualquer em vez da ótima.
  if(Math.random() < nivel.blunder) {return free[Math.random()*free.length|0];}
  let best=-Infinity, pick=[];
  const next = me==='O'?'X':'O';
  for(const i of free){
    b[i]=me; const v=minimax(b,me,next,0); b[i]=null;
    if(v>best){ best=v; pick=[i]; } else if(v===best){ pick.push(i); }
  }
  return pick[Math.random()*pick.length|0];
}

/* ============================================================
   SETTINGS
   ============================================================ */
const SPK = {
  on:  '<img src="' + IMG_PATH + 'icon-sound-on.svg"  alt="sound on">',
  off: '<img src="' + IMG_PATH + 'icon-sound-off.svg" alt="sound off">'
};
function paintSound(){ $('#soundBtn').innerHTML = Sound.enabled?SPK.on:SPK.off; }
paintSound();
$('#gearBtn').onclick=()=>{ Sound.unlock(); Sound.click(); $('#gear').classList.toggle('open'); };
$('#soundBtn').onclick=()=>{ Sound.toggle(); paintSound(); Sound.click(); };
/*
 * Sair no meio da partida encerra a rodada como perda.
 *
 * A aposta já foi debitada na abertura; rodada deixada aberta seria retomada na
 * próxima aposta de mesmo valor, sem novo débito — abandonar viraria jogar de
 * graça.
 */
$('#exitBtn').onclick=()=>{
  Sound.click();
  if(S.running && global_Arcade() && !S.settled){
    S.settled=true;
    S.running=false; clearInterval(S.timerId);
    return global_Arcade().lose();
  }
  if(global_Arcade()) {return global_Arcade().voltar();}
  toMenu();
};

/* ============================================================
   SAÍDA NO MEIO DA PARTIDA
   ============================================================ */

/*
 * Fechar a aba, voltar ou clicar em "Fechar" no meio da partida encerra a
 * rodada como perda.
 *
 * Sem isto a rodada fica aberta, e ao voltar o jogador recebe um tabuleiro
 * NOVO pela mesma aposta — bastaria sair toda vez que a partida virasse contra
 * ele e tentar de novo até ganhar. Num jogo de habilidade isso não é um
 * incômodo de interface, é uma torneira aberta.
 *
 * Só vale com partida em andamento: sair do menu, antes de jogar, mantém a
 * rodada aberta e o jogador retoma a partida que pagou — ali não há informação
 * ganha nem nada a repetir.
 *
 * sendBeacon porque a página está indo embora: fetch normal é cancelado no
 * meio do descarregamento, e foi por isso que a liquidação não acontecia.
 */
addEventListener('pagehide', () => {
  if (!S.running || S.settled) {return;}

  const A = global_Arcade();
  if (!A || !navigator.sendBeacon) {return;}

  S.settled = true;

  const url = A.config.baseurl + '/ability/arcade/'
            + encodeURIComponent(A.config.slug) + '/lost';

  // O token vai no corpo: sendBeacon não deixa mandar cabeçalho próprio, e o
  // Laravel aceita _token como campo de formulário.
  const dados = new FormData();
  dados.append('_token', A.config.csrf);

  navigator.sendBeacon(url, dados);
});

/*
 * Aviso antes de sair. A perda é definitiva, então ela não pode ser silenciosa
 * — um toque errado no botão de voltar custaria a aposta sem explicação.
 */
addEventListener('beforeunload', (e) => {
  if (!S.running || S.settled) {return;}
  e.preventDefault();
  e.returnValue = '';
});

/* keyboard: 1-9 like a numpad */
const KEYMAP={'7':0,'8':1,'9':2,'4':3,'5':4,'6':5,'1':6,'2':7,'3':8};
addEventListener('keydown',e=>{
  if(!S.running) { if(e.key==='Enter'&&!$('#overlay').classList.contains('hidden')) {$('#againBtn').click();} return; }
  if(KEYMAP[e.key]!==undefined) {play(KEYMAP[e.key],true);}
});

/* ============================================================
   ABERTURA — busca a rodada e as regras no servidor
   ============================================================ */

/*
 * O menu nasce travado e só libera quando o servidor responde: sem a rodada
 * não há aposta para consumir nem prêmio para pagar, e deixar jogar antes disso
 * daria uma partida que não vale nada.
 */
function boot(){
  /*
   * Sorteia quem fica com O e quem fica com X.
   *
   * Antes havia um botão para escolher, mas ele só fazia sentido contra um
   * computador declarado. Simulando um segundo jogador, deixar o apostador
   * escolher seria dar uma vantagem que a mesa não dá: O sempre abre, então
   * escolher O é escolher começar.
   *
   * O sorteio acontece aqui, e não ao iniciar a partida, para o símbolo que o
   * menu mostra ser o mesmo com que se joga — cada rodada apostada é uma
   * partida, então uma vez por carregamento é uma vez por partida.
   */
  S.p1Mark = Math.random() < 0.5 ? 'O' : 'X';

  paintMenu();

  const A = global_Arcade();

  // Jogo aberto fora do site (arquivo solto, teste local): roda no médio, sem
  // dinheiro envolvido.
  if(!A){ S.diff='medio'; return; }

  $('#startBtn').disabled = true;
  $('#startBtn').textContent = 'Carregando...';

  A.load().then(dados => {
    if(!dados) {return;}   // a ponte já redirecionou para a tela de aposta

    const cfg = A.settings || {};

    S.diff  = String(cfg.difficulty || 'medio').toLowerCase();
    S.bet   = Number(dados.bet) || 0;

    // O prêmio é a meta da rodada: aposta × multiplicador do admin.
    S.prize = Number(dados.meta) || 0;

    // Devolução no empate, em fração da aposta (0 = não devolve).
    S.drawRefund = S.bet * (Number(cfg.draw_refund) || 0);

    $('#startBtn').disabled = false;
    $('#startBtn').textContent = 'Jogar';
    paintMenu();
  });
}

boot();
