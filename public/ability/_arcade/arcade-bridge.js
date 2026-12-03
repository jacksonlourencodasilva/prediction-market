/*
 * Ponte entre os engines dos jogos arcade e a API do chinesa.
 *
 * Os engines vieram do projeto retro e conversavam com as rotas
 * /games/{jogo}/info|win|lost. Aqui essas chamadas são reapontadas para
 * /ability/arcade/{slug}/info|win|lost sem tocar no código dos engines: eles
 * apenas leem variáveis globais (bet, coinRate, metaMultiplier, playerSpeed) e
 * chamam winGame(valor) / loseGame(). Este arquivo é quem define tudo isso.
 *
 * O valor enviado em winGame é uma reivindicação, não uma ordem: o servidor
 * corta no teto gravado na rodada. Não confie neste arquivo para nada de
 * dinheiro — ele roda na máquina do apostador.
 */
(function (global) {
    'use strict';

    var params = new URLSearchParams(global.location.search);

    var config = {
        slug: params.get('slug') || '',
        csrf: params.get('csrf') || '',
        baseurl: (params.get('baseurl') || '').replace(/\/+$/, ''),
        back: params.get('back') || '',
        velo: parseFloat(params.get('velo')) || null
    };

    // Globais que os engines dos jogos leem. Recebem valor real em load().
    global.bet = 0;
    global.coinRate = 0.01;
    global.metaMultiplier = 2;
    global.playerSpeed = 10;
    global.xmeta = 2;          // nome usado pelo engine do subway
    global.currentAction = 'playing';

    var settled = false;

    function apiUrl(action) {
        return config.baseurl + '/ability/arcade/' + encodeURIComponent(config.slug) + '/' + action;
    }

    function request(action, method, body) {
        var headers = { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

        if (method === 'POST') {
            headers['Content-Type'] = 'application/json';
            headers['X-CSRF-TOKEN'] = config.csrf;
        }

        return fetch(apiUrl(action), {
            method: method,
            headers: headers,
            credentials: 'same-origin',
            body: body ? JSON.stringify(body) : null
        }).then((res) => {
            return res.json().then(function (data) {
                return { ok: res.ok, status: res.status, data: data };
            }).catch(function () {
                return { ok: false, status: res.status, data: null };
            });
        }).catch(() => {
            return { ok: false, status: 0, data: null };
        });
    }

    function goBack(extra) {
        var url = config.back || (config.baseurl + '/');

        // Navega a janela de cima, não o iframe: o jogo roda embutido e trocar
        // só o iframe deixaria a tela de aposta dentro da moldura da partida.
        // Mesma origem, então window.top é acessível; o try cobre o caso de o
        // jogo ser aberto direto, fora do iframe.
        try {
            (global.top || global).location.href = url + (extra || '');
        } catch (e) {
            global.location.href = url + (extra || '');
        }
    }

    var Arcade = {
        settings: {},

        /**
         * Busca a rodada aberta e publica as globais que o engine espera.
         * Resolve com o payload da rodada, ou null se não houver rodada.
         */
        load: function () {
            return request('info', 'GET').then((res) => {
                if (!res.ok || !res.data || typeof res.data.bet === 'undefined') {
                    var url = (res.data && res.data.play_url) || config.back;
                    alert('Inicie uma partida para jogar.');
                    if (url) { global.location.href = url; }
                    return null;
                }

                var s = res.data.settings || {};

                global.bet = Number(res.data.bet);
                global.coinRate = Number(s.coin_rate);
                global.metaMultiplier = Number(s.meta_multiplier);
                global.xmeta = Number(s.meta_multiplier);
                // velo da URL tem prioridade: é o que o admin ajusta no jogo.
                global.playerSpeed = config.velo !== null ? config.velo : Number(s.player_speed);

                Arcade.settings = s;
                Arcade.meta = Number(res.data.meta);
                Arcade.maxPayout = Number(res.data.max_payout);

                return res.data;
            });
        },

        /**
         * Encerra a partida com ganho. O servidor corta no teto da rodada.
         *
         * @param opcoes {voltar:false} liquida sem sair da tela, para o jogo
         *        poder mostrar o próprio pop-up de fim de partida. Sem isso a
         *        navegação acontece na hora e o pop-up nunca aparece.
         */
        win: function (amount, opcoes) {
            if (settled) { return Promise.resolve(); }
            settled = true;
            global.currentAction = 'win';

            var value = Number(amount);
            if (!isFinite(value) || value < 0) { value = 0; }
            var voltar = !(opcoes && opcoes.voltar === false);

            return request('win', 'POST', { amount: value }).then((res) => {
                var paid = (res.data && typeof res.data.payout !== 'undefined') ? res.data.payout : 0;
                Arcade.payout = paid;
                if (voltar) { goBack('?win_amount=' + paid); }
                return paid;
            });
        },

        /**
         * Encerra a partida como perda. A aposta já foi debitada na abertura.
         *
         * Liquidar é obrigatório mesmo perdendo: rodada que fica aberta é
         * retomada na próxima aposta de mesmo valor, sem novo débito — foi o
         * que fazia o saldo parar de descontar.
         *
         * @param opcoes {voltar:false} igual ao win().
         */
        lose: function (opcoes) {
            if (settled) { return Promise.resolve(); }
            settled = true;
            global.currentAction = 'lose';

            var voltar = !(opcoes && opcoes.voltar === false);

            return request('lost', 'POST').then(() => {
                if (voltar) { goBack('?win_amount=0'); }
            });
        },

        /** Volta para a tela de escolha da aposta. */
        voltar: function () {
            goBack('');
        },

        /** Valor acumulado a partir dos pontos do jogo. */
        toMoney: function (points) {
            return Number(points) * global.coinRate;
        },

        /** O jogador já pode encerrar e receber? */
        reachedMeta: function (amount) {
            return Number(amount) >= global.bet * global.metaMultiplier;
        },

        config: config
    };

    // Nomes que os engines do retro chamam diretamente.
    global.Arcade = Arcade;
    global.winGame = function (valor) { return Arcade.win(valor); };
    global.loseGame = function () { return Arcade.lose(); };
    global.fetchApi = function (route, method, payload) {
        // Compatibilidade: alguns engines chamam fetchApi('../../games/x/win', ...).
        var action = String(route).split('/').pop();
        if (action === 'win') {
            var valor = payload && payload.get ? payload.get('ganho') : 0;
            return Arcade.win(valor);
        }
        if (action === 'lost') { return Arcade.lose(); }
        if (action === 'info') { return Arcade.load(); }
        return Promise.resolve(null);
    };
}(window));
