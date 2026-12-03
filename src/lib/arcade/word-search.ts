/**
 * Temas do Caça-Palavras.
 *
 * Vinham da tabela `word_search_categories` no projeto original, editáveis
 * pelo painel. Sem painel, ficam aqui: o jogo continua lendo tudo do servidor
 * (nada de grade pronta no cliente) e só entram temas com pelo menos 15
 * palavras, que é o tamanho mínimo de grade do nível difícil.
 */
export interface WordSearchCategory {
  id: string
  name: string
  icon: string
  words: string[]
}

export const WORD_SEARCH_CATEGORIES: WordSearchCategory[] = [
  {
    "id": "animais",
    "name": "Animais",
    "icon": "cat-animais.svg",
    "words": [
      "Gato",
      "Leão",
      "Cavalo",
      "Elefante",
      "Tucano",
      "Tartaruga",
      "Golfinho",
      "Macaco",
      "Coelho",
      "Lobo",
      "Tigre",
      "Panda",
      "Camelo",
      "Zebra",
      "Baleia",
      "Jacaré",
      "Coruja",
      "Formiga"
    ]
  },
  {
    "id": "frutas",
    "name": "Frutas",
    "icon": "cat-frutas.svg",
    "words": [
      "Banana",
      "Manga",
      "Abacaxi",
      "Melancia",
      "Morango",
      "Uva",
      "Laranja",
      "Goiaba",
      "Caju",
      "Pera",
      "Kiwi",
      "Acerola",
      "Mamão",
      "Coco",
      "Limão",
      "Pêssego",
      "Jabuticaba",
      "Maracujá"
    ]
  },
  {
    "id": "paises",
    "name": "Países",
    "icon": "cat-paises.svg",
    "words": [
      "Brasil",
      "Argentina",
      "Chile",
      "Japão",
      "Canadá",
      "Egito",
      "França",
      "Itália",
      "México",
      "Portugal",
      "Espanha",
      "Alemanha",
      "Índia",
      "Peru",
      "Uruguai",
      "Noruega",
      "Quênia",
      "Grécia"
    ]
  },
  {
    "id": "futebol",
    "name": "Futebol",
    "icon": "cat-futebol.svg",
    "words": [
      "Gol",
      "Zagueiro",
      "Escanteio",
      "Árbitro",
      "Torcida",
      "Pênalti",
      "Campeonato",
      "Atacante",
      "Goleiro",
      "Drible",
      "Chuteira",
      "Estádio",
      "Bandeira",
      "Falta",
      "Craque",
      "Empate",
      "Impedimento"
    ]
  },
  {
    "id": "tecnologia",
    "name": "Tecnologia",
    "icon": "cat-tecnologia.svg",
    "words": [
      "Teclado",
      "Monitor",
      "Software",
      "Internet",
      "Roteador",
      "Arquivo",
      "Senha",
      "Nuvem",
      "Robô",
      "Pixel",
      "Memória",
      "Código",
      "Notebook",
      "Algoritmo",
      "Tablet",
      "Servidor",
      "Bateria"
    ]
  },
  {
    "id": "comida",
    "name": "Comida",
    "icon": "cat-comida.svg",
    "words": [
      "Feijoada",
      "Pastel",
      "Coxinha",
      "Brigadeiro",
      "Tapioca",
      "Acarajé",
      "Churrasco",
      "Moqueca",
      "Vatapá",
      "Farofa",
      "Pudim",
      "Cuscuz",
      "Esfiha",
      "Pamonha",
      "Canjica",
      "Quibe",
      "Risoto"
    ]
  },
  {
    "id": "corpo",
    "name": "Corpo Humano",
    "icon": "cat-corpo.svg",
    "words": [
      "Coração",
      "Pulmão",
      "Cérebro",
      "Fígado",
      "Joelho",
      "Cotovelo",
      "Ombro",
      "Tornozelo",
      "Estômago",
      "Músculo",
      "Artéria",
      "Retina",
      "Crânio",
      "Tendão",
      "Pâncreas",
      "Costela",
      "Rótula"
    ]
  },
  {
    "id": "espaco",
    "name": "Espaço",
    "icon": "cat-espaco.svg",
    "words": [
      "Planeta",
      "Estrela",
      "Galáxia",
      "Cometa",
      "Satélite",
      "Asteroide",
      "Foguete",
      "Órbita",
      "Marte",
      "Júpiter",
      "Saturno",
      "Nebulosa",
      "Eclipse",
      "Cratera",
      "Gravidade",
      "Netuno",
      "Meteoro"
    ]
  },
  {
    "id": "profissoes",
    "name": "Profissões",
    "icon": "cat-profissoes.svg",
    "words": [
      "Médico",
      "Professor",
      "Engenheiro",
      "Advogado",
      "Padeiro",
      "Piloto",
      "Dentista",
      "Pedreiro",
      "Jornalista",
      "Cozinheiro",
      "Eletricista",
      "Enfermeiro",
      "Mecânico",
      "Arquiteto",
      "Veterinário",
      "Costureira"
    ]
  },
  {
    "id": "musica",
    "name": "Música",
    "icon": "cat-musica.svg",
    "words": [
      "Violão",
      "Bateria",
      "Saxofone",
      "Pandeiro",
      "Cavaquinho",
      "Trompete",
      "Melodia",
      "Harmonia",
      "Samba",
      "Forró",
      "Maestro",
      "Partitura",
      "Acorde",
      "Refrão",
      "Berimbau",
      "Sanfona",
      "Clarinete"
    ]
  },
  {
    "id": "natureza",
    "name": "Natureza",
    "icon": "cat-natureza.svg",
    "words": [
      "Floresta",
      "Cachoeira",
      "Montanha",
      "Deserto",
      "Oceano",
      "Riacho",
      "Orvalho",
      "Trovoada",
      "Semente",
      "Raízes",
      "Neblina",
      "Pântano",
      "Caverna",
      "Vulcão",
      "Geleira",
      "Duna",
      "Mangue"
    ]
  },
  {
    "id": "escola",
    "name": "Escola",
    "icon": "cat-escola.svg",
    "words": [
      "Caderno",
      "Borracha",
      "Lápis",
      "Mochila",
      "Prova",
      "Recreio",
      "Quadro",
      "Régua",
      "Tesoura",
      "Aluno",
      "Diretoria",
      "Biblioteca",
      "Merenda",
      "Apontador",
      "Estojo",
      "Cartilha",
      "Boletim"
    ]
  }
]
