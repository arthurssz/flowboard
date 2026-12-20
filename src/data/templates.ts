import { dayKeyFromToday } from '../lib/dates.ts';
import {
  emptyCard,
  newId,
  nowIso,
  type Board,
  type BoardList,
  type Card,
  DEFAULT_BOARD_AUTOMATIONS,
  type Label,
} from '../types.ts';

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
    cards: list.cards.map((cardTitle) => emptyCard(cardTitle)),
  }));

  return {
    id: newId(),
    title: title.trim() || template.name,
    labels: [],
    lists,
    automations: { ...DEFAULT_BOARD_AUTOMATIONS },
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

/**
 * Dados de exemplo do modo demo.
 * Mostram o app funcionando sem precisar criar conta — já com os
 * recursos da Etapa 2: prazos relativos a hoje, etiquetas,
 * prioridade, checklist e comentários.
 */
export function demoBoards(): Board[] {
  const hoursAgo = (hours: number) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();

  const dev: Label = { id: newId(), name: 'Dev', color: 'violet' };
  const ux: Label = { id: newId(), name: 'UX', color: 'teal' };
  const deploy: Label = { id: newId(), name: 'Deploy', color: 'blue' };
  const login: Label = { id: newId(), name: 'Login', color: 'pink' };

  const dragCard: Card = {
    ...emptyCard('Arrastar cartões entre colunas'),
    description:
      'Arrastar pelo toque sem brigar com a rolagem das colunas. Testar no Android com uma mão só.',
    dueDate: dayKeyFromToday(0),
    priority: 'high',
    labelIds: [dev.id, ux.id],
    checklist: [
      { id: newId(), text: 'Arrastar entre colunas', done: true },
      { id: newId(), text: 'Rolagem automática na borda', done: true },
      { id: newId(), text: 'Testar com uma mão', done: false },
    ],
    comments: [
      {
        id: newId(),
        authorId: 'demo',
        authorName: 'Você (demo)',
        text: 'Ficou suave no celular.',
        createdAt: hoursAgo(2),
      },
    ],
  };

  const publishCard: Card = {
    ...emptyCard('Publicar a demo'),
    description: 'Subir a versão de demonstração para mostrar no portfólio.',
    dueDate: dayKeyFromToday(1),
    priority: 'medium',
    labelIds: [deploy.id],
    checklist: [
      { id: newId(), text: 'Gerar a versão final', done: false },
      { id: newId(), text: 'Testar o link no celular', done: false },
    ],
  };

  const readmeCard: Card = {
    ...emptyCard('Escrever o README'),
    dueDate: dayKeyFromToday(-1),
    priority: 'low',
  };

  const googleCard: Card = {
    ...emptyCard('Entrar com Google'),
    description: 'Ativar o login real com o projeto gratuito do Supabase.',
    dueDate: dayKeyFromToday(3),
    labelIds: [login.id],
  };

  const estudo: Label = { id: newId(), name: 'Estudo', color: 'green' };

  return [
    {
      id: newId(),
      title: 'Portfólio',
      labels: [dev, ux, deploy, login],
      automations: { ...DEFAULT_BOARD_AUTOMATIONS },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        { id: newId(), title: 'A fazer', cards: [publishCard, readmeCard] },
        { id: newId(), title: 'Fazendo', cards: [dragCard, googleCard] },
        {
          id: newId(),
          title: 'Revisão',
          cards: [{ ...emptyCard('Testar no Android'), labelIds: [ux.id] }],
        },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [emptyCard('Criar repositório'), emptyCard('Definir o estilo')],
        },
      ],
    },
    {
      id: newId(),
      title: 'Estudos',
      labels: [estudo],
      automations: { ...DEFAULT_BOARD_AUTOMATIONS },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        {
          id: newId(),
          title: 'A fazer',
          cards: [
            {
              ...emptyCard('Revisar TypeScript'),
              dueDate: dayKeyFromToday(2),
              labelIds: [estudo.id],
            },
            emptyCard('Exercícios de React'),
          ],
        },
        {
          id: newId(),
          title: 'Fazendo',
          cards: [
            {
              ...emptyCard('Curso de Supabase'),
              priority: 'medium',
              checklist: [
                { id: newId(), text: 'Autenticação', done: true },
                { id: newId(), text: 'Banco de dados', done: false },
                { id: newId(), text: 'Tempo real', done: false },
              ],
            },
          ],
        },
        { id: newId(), title: 'Revisão', cards: [] },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [emptyCard('Configurar o ambiente')],
        },
      ],
    },
    {
      id: newId(),
      title: 'Pessoal',
      labels: [],
      automations: { ...DEFAULT_BOARD_AUTOMATIONS },
      createdAt: nowIso(),
      updatedAt: nowIso(),
      lists: [
        {
          id: newId(),
          title: 'A fazer',
          cards: [{ ...emptyCard('Planejar a viagem'), dueDate: dayKeyFromToday(7) }],
        },
        { id: newId(), title: 'Fazendo', cards: [] },
        { id: newId(), title: 'Revisão', cards: [] },
        {
          id: newId(),
          title: 'Feito',
          isDone: true,
          cards: [emptyCard('Organizar as fotos')],
        },
      ],
    },
  ];
}
