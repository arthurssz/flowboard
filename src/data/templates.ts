import { newId, nowIso, type Board, type BoardList } from '../types';

/**
 * Modelos prontos para criar um quadro novo.
 * Cada modelo define as listas iniciais e alguns cartões de exemplo
 * que a pessoa pode editar ou apagar.
 */
export interface BoardTemplate {
  id: 'blank' | 'personal' | 'studies' | 'work';
  name: string;
  description: string;
  lists: { title: string; isDone?: boolean; cards: string[] }[];
}

const defaultLists = (
  cards: Record<string, string[]> = {},
): BoardTemplate['lists'] => [
  { title: 'A fazer', cards: cards['A fazer'] ?? [] },
  { title: 'Fazendo', cards: cards['Fazendo'] ?? [] },
  { title: 'Revisão', cards: cards['Revisão'] ?? [] },
  { title: 'Feito', isDone: true, cards: cards['Feito'] ?? [] },
];

export const TEMPLATES: BoardTemplate[] = [
  {
    id: 'personal',
    name: 'Pessoal',
    description: 'Tarefas do dia a dia, casa e projetos próprios.',
    lists: defaultLists({
      'A fazer': ['Organizar a semana', 'Marcar revisão do carro'],
      Fazendo: ['Arrumar o escritório'],
      Feito: ['Pagar as contas do mês'],
    }),
  },
  {
    id: 'studies',
    name: 'Estudos',
    description: 'Matérias, trabalhos e revisões para provas.',
    lists: defaultLists({
      'A fazer': ['Ler o capítulo 4', 'Lista de exercícios'],
      Fazendo: ['Resumo para a prova'],
      Revisão: ['Trabalho em grupo'],
    }),
  },
  {
    id: 'work',
    name: 'Trabalho',
    description: 'Projetos e entregas com a equipe.',
    lists: defaultLists({
      'A fazer': ['Planejar a próxima entrega'],
      Fazendo: ['Reunião de alinhamento'],
      Revisão: ['Documento para aprovação'],
      Feito: ['Relatório da semana'],
    }),
  },
  {
    id: 'blank',
    name: 'Em branco',
    description: 'Só as listas padrão, sem cartões de exemplo.',
    lists: defaultLists(),
  },
];

/** Cria um quadro novo a partir de um modelo. */
export function boardFromTemplate(template: BoardTemplate, title: string): Board {
  const lists: BoardList[] = template.lists.map((list) => ({
    id: newId(),
    title: list.title,
    isDone: list.isDone,
    cards: list.cards.map((cardTitle) => ({
      id: newId(),
      title: cardTitle,
      createdAt: nowIso(),
    })),
  }));

  return {
    id: newId(),
    title: title.trim() || template.name,
    lists,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

/**
 * Dados de exemplo do modo demo.
 * Mostram o app funcionando sem precisar criar conta.
 */
export function demoBoards(): Board[] {
  const card = (title: string, label?: string) => ({
    id: newId(),
    title,
    label,
    createdAt: nowIso(),
  });

  return [
    {
      id: newId(),
      title: 'Portfólio',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        {
          id: newId(),
          title: 'A fazer',
          cards: [card('Publicar a demo', 'Deploy'), card('Escrever o README')],
        },
        {
          id: newId(),
          title: 'Fazendo',
          cards: [
            card('Arrastar cartões entre colunas', 'Dev'),
            card('Entrar com Google', 'Login'),
          ],
        },
        {
          id: newId(),
          title: 'Revisão',
          cards: [card('Testar no Android')],
        },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [card('Criar repositório'), card('Definir o estilo')],
        },
      ],
    },
    {
      id: newId(),
      title: 'Estudos',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        {
          id: newId(),
          title: 'A fazer',
          cards: [card('Revisar TypeScript'), card('Exercícios de React')],
        },
        {
          id: newId(),
          title: 'Fazendo',
          cards: [card('Curso de Supabase')],
        },
        { id: newId(), title: 'Revisão', cards: [] },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [card('Configurar o ambiente')],
        },
      ],
    },
    {
      id: newId(),
      title: 'Pessoal',
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        {
          id: newId(),
          title: 'A fazer',
          cards: [card('Planejar a viagem')],
        },
        { id: newId(), title: 'Fazendo', cards: [] },
        { id: newId(), title: 'Revisão', cards: [] },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [card('Organizar as fotos')],
        },
      ],
    },
  ];
}
