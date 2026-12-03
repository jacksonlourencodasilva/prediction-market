/* =====================================================================
   words.js — normalização de palavras
   Cada palavra é mostrada com acento na lista e procurada sem acento na
   grade, então "LIMÃO" aparece bonito e se acha como L-I-M-A-O.

   As listas de temas ficavam aqui e foram para o banco (tabela
   word_search_categories, tela "Temas do caça-palavras" no admin). O jogo as
   busca em /ability/arcade/{slug}/wordsearch. Manter uma cópia neste arquivo
   faria as duas divergirem na primeira edição feita no painel.
   ===================================================================== */

/** tira acentos e deixa só A-Z */
function normalizeWord(w) {
  return w.normalize('NFD').replace(/[̀-ͯ]/g, '')
          .toUpperCase().replace(/[^A-Z]/g, '');
}
