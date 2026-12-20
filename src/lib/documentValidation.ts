import {
  DEFAULT_BOARD_AUTOMATIONS,
  LABEL_COLORS,
  newId,
  nowIso,
  type Board,
  type Card,
  type Label,
  type LabelColor,
  type Priority,
} from '../types.ts';

export const BOARD_LIMITS = {
  boardTitle: 200,
  listTitle: 120,
  cardTitle: 500,
  description: 20_000,
  comment: 5_000,
  checklistText: 1_000,
  labelName: 80,
  labels: 100,
  lists: 50,
  cardsPerList: 1_000,
  cardsTotal: 5_000,
  checklistPerCard: 200,
  commentsPerCard: 1_000,
  labelIdsPerCard: 100,
  documentBytes: 2_000_000,
} as const;

export interface BoardValidationResult {
  ok: boolean;
  board: Board | null;
  errors: string[];
  /** Correções seguras aplicadas a documentos antigos (ex.: etiqueta legada). */
  repairs: string[];
}

const PRIORITIES = new Set<Priority>(['low', 'medium', 'high']);
const LABEL_COLOR_SET = new Set(Object.keys(LABEL_COLORS));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(
  value: unknown,
  fallback: string,
  max: number,
  path: string,
  errors: string[],
  required = false,
): string {
  if (typeof value !== 'string') {
    if (required) errors.push(`${path} deve ser texto.`);
    return fallback;
  }
  if (value.length > max) {
    errors.push(`${path} excede ${max} caracteres.`);
    return value.slice(0, max);
  }
  return value;
}

function idValue(
  value: unknown,
  path: string,
  _errors: string[],
  repairs: string[],
): string {
  if (typeof value === 'string' && value.trim() && value.length <= 200) {
    return value;
  }
  repairs.push(`${path} sem id válido recebeu um novo id.`);
  return newId();
}

function dateTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value
    : fallback;
}

function dueDate(value: unknown, path: string, errors: string[]): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    errors.push(`${path} deve estar no formato AAAA-MM-DD.`);
    return null;
  }
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    errors.push(`${path} não é uma data válida.`);
    return null;
  }
  return value;
}

/**
 * Valida profundamente um quadro/documento e devolve uma cópia normalizada.
 *
 * Documentos antigos são reparados quando isso é seguro (campos ausentes e
 * etiqueta em texto da Etapa 1). Estrutura errada, ids duplicados, referências
 * quebradas, enums inválidos e limites excedidos são erros explícitos: quem
 * chama deve preservar o bruto para recuperação em vez de sobrescrevê-lo.
 */
export function validateBoard(raw: unknown): BoardValidationResult {
  const errors: string[] = [];
  const repairs: string[] = [];
  if (!isRecord(raw)) {
    return { ok: false, board: null, errors: ['Quadro não é um objeto.'], repairs };
  }

  try {
    const bytes = new TextEncoder().encode(JSON.stringify(raw)).byteLength;
    if (bytes > BOARD_LIMITS.documentBytes) {
      errors.push(`Documento excede ${BOARD_LIMITS.documentBytes} bytes.`);
    }
  } catch {
    errors.push('Documento não pode ser serializado em JSON.');
  }

  const rawLabels = raw.labels === undefined ? [] : raw.labels;
  if (!Array.isArray(rawLabels)) errors.push('labels deve ser uma lista.');
  if (Array.isArray(rawLabels) && rawLabels.length > BOARD_LIMITS.labels) {
    errors.push(`Quadro excede ${BOARD_LIMITS.labels} etiquetas.`);
  }

  const labels: Label[] = [];
  const labelIds = new Set<string>();
  if (Array.isArray(rawLabels)) {
    rawLabels.slice(0, BOARD_LIMITS.labels).forEach((rawLabel, index) => {
      const path = `labels[${index}]`;
      if (!isRecord(rawLabel)) {
        errors.push(`${path} deve ser um objeto.`);
        return;
      }
      const id = idValue(rawLabel.id, path, errors, repairs);
      if (labelIds.has(id)) errors.push(`Etiqueta duplicada: ${id}.`);
      labelIds.add(id);
      const color = rawLabel.color;
      if (typeof color !== 'string' || !LABEL_COLOR_SET.has(color)) {
        errors.push(`${path}.color é inválida.`);
      }
      labels.push({
        id,
        name: text(rawLabel.name, 'Etiqueta', BOARD_LIMITS.labelName, `${path}.name`, errors, true),
        color: (LABEL_COLOR_SET.has(String(color)) ? color : 'violet') as LabelColor,
      });
    });
  }

  const labelIdForLegacy = (name: string): string => {
    const existing = labels.find(
      (label) => label.name.toLowerCase() === name.toLowerCase(),
    );
    if (existing) return existing.id;
    const created: Label = { id: newId(), name, color: 'violet' };
    labels.push(created);
    labelIds.add(created.id);
    repairs.push(`Etiqueta legada “${name}” convertida.`);
    return created.id;
  };

  const rawLists = raw.lists === undefined ? [] : raw.lists;
  if (!Array.isArray(rawLists)) errors.push('lists deve ser uma lista.');
  if (Array.isArray(rawLists) && rawLists.length > BOARD_LIMITS.lists) {
    errors.push(`Quadro excede ${BOARD_LIMITS.lists} listas.`);
  }

  const listIds = new Set<string>();
  const cardIds = new Set<string>();
  let cardsTotal = 0;
  const lists = Array.isArray(rawLists)
    ? rawLists.slice(0, BOARD_LIMITS.lists).map((rawList, listIndex) => {
        const listPath = `lists[${listIndex}]`;
        if (!isRecord(rawList)) {
          errors.push(`${listPath} deve ser um objeto.`);
          return { id: newId(), title: 'Lista', cards: [] };
        }
        const listId = idValue(rawList.id, listPath, errors, repairs);
        if (listIds.has(listId)) errors.push(`Lista duplicada: ${listId}.`);
        listIds.add(listId);

        const rawCards = rawList.cards === undefined ? [] : rawList.cards;
        if (!Array.isArray(rawCards)) errors.push(`${listPath}.cards deve ser uma lista.`);
        if (Array.isArray(rawCards) && rawCards.length > BOARD_LIMITS.cardsPerList) {
          errors.push(`${listPath} excede ${BOARD_LIMITS.cardsPerList} cartões.`);
        }
        cardsTotal += Array.isArray(rawCards) ? rawCards.length : 0;

        const cards: Card[] = Array.isArray(rawCards)
          ? rawCards.slice(0, BOARD_LIMITS.cardsPerList).map((rawCard, cardIndex) => {
              const path = `${listPath}.cards[${cardIndex}]`;
              if (!isRecord(rawCard)) {
                errors.push(`${path} deve ser um objeto.`);
                return {
                  id: newId(), title: 'Sem título', description: '', dueDate: null,
                  priority: null, labelIds: [], checklist: [], comments: [],
                  createdAt: nowIso(), completedAt: null,
                };
              }
              const cardId = idValue(rawCard.id, path, errors, repairs);
              if (cardIds.has(cardId)) errors.push(`Cartão duplicado: ${cardId}.`);
              cardIds.add(cardId);

              const rawLabelIds = rawCard.labelIds === undefined ? [] : rawCard.labelIds;
              if (!Array.isArray(rawLabelIds)) errors.push(`${path}.labelIds deve ser uma lista.`);
              if (Array.isArray(rawLabelIds) && rawLabelIds.length > BOARD_LIMITS.labelIdsPerCard) {
                errors.push(`${path} excede ${BOARD_LIMITS.labelIdsPerCard} etiquetas.`);
              }
              const cardLabelIds: string[] = [];
              if (Array.isArray(rawLabelIds)) {
                for (const labelId of rawLabelIds.slice(0, BOARD_LIMITS.labelIdsPerCard)) {
                  if (typeof labelId !== 'string' || !labelIds.has(labelId)) {
                    errors.push(`${path} referencia etiqueta inexistente.`);
                  } else if (!cardLabelIds.includes(labelId)) {
                    cardLabelIds.push(labelId);
                  }
                }
              }
              if (typeof rawCard.label === 'string' && rawCard.label.trim() && cardLabelIds.length === 0) {
                cardLabelIds.push(labelIdForLegacy(rawCard.label.trim().slice(0, BOARD_LIMITS.labelName)));
              }

              const rawChecklist = rawCard.checklist === undefined ? [] : rawCard.checklist;
              if (!Array.isArray(rawChecklist)) errors.push(`${path}.checklist deve ser uma lista.`);
              if (Array.isArray(rawChecklist) && rawChecklist.length > BOARD_LIMITS.checklistPerCard) {
                errors.push(`${path} excede ${BOARD_LIMITS.checklistPerCard} itens de checklist.`);
              }
              const checklistIds = new Set<string>();
              const checklist = Array.isArray(rawChecklist)
                ? rawChecklist.slice(0, BOARD_LIMITS.checklistPerCard).map((item, itemIndex) => {
                    const itemPath = `${path}.checklist[${itemIndex}]`;
                    if (!isRecord(item)) {
                      errors.push(`${itemPath} deve ser um objeto.`);
                      return { id: newId(), text: '', done: false };
                    }
                    const itemId = idValue(item.id, itemPath, errors, repairs);
                    if (checklistIds.has(itemId)) errors.push(`Checklist duplicada em ${path}.`);
                    checklistIds.add(itemId);
                    if (typeof item.done !== 'boolean') errors.push(`${itemPath}.done deve ser booleano.`);
                    return {
                      id: itemId,
                      text: text(item.text, '', BOARD_LIMITS.checklistText, `${itemPath}.text`, errors, true),
                      done: item.done === true,
                    };
                  })
                : [];

              const rawComments = rawCard.comments === undefined ? [] : rawCard.comments;
              if (!Array.isArray(rawComments)) errors.push(`${path}.comments deve ser uma lista.`);
              if (Array.isArray(rawComments) && rawComments.length > BOARD_LIMITS.commentsPerCard) {
                errors.push(`${path} excede ${BOARD_LIMITS.commentsPerCard} comentários.`);
              }
              const commentIds = new Set<string>();
              const comments = Array.isArray(rawComments)
                ? rawComments.slice(0, BOARD_LIMITS.commentsPerCard).map((comment, commentIndex) => {
                    const commentPath = `${path}.comments[${commentIndex}]`;
                    if (!isRecord(comment)) {
                      errors.push(`${commentPath} deve ser um objeto.`);
                      return {
                        id: newId(), authorId: 'desconhecido', authorName: 'Alguém',
                        text: '', createdAt: nowIso(),
                      };
                    }
                    const commentId = idValue(comment.id, commentPath, errors, repairs);
                    if (commentIds.has(commentId)) errors.push(`Comentário duplicado em ${path}.`);
                    commentIds.add(commentId);
                    return {
                      id: commentId,
                      authorId: text(comment.authorId, 'desconhecido', 200, `${commentPath}.authorId`, errors, true),
                      authorName: text(comment.authorName, 'Alguém', 200, `${commentPath}.authorName`, errors, true),
                      text: text(comment.text, '', BOARD_LIMITS.comment, `${commentPath}.text`, errors, true),
                      createdAt: dateTime(comment.createdAt, nowIso()),
                    };
                  })
                : [];

              const priority = rawCard.priority ?? null;
              if (priority !== null && !PRIORITIES.has(priority as Priority)) {
                errors.push(`${path}.priority é inválida.`);
              }

              return {
                id: cardId,
                title: text(rawCard.title, 'Sem título', BOARD_LIMITS.cardTitle, `${path}.title`, errors, true),
                description: text(rawCard.description, '', BOARD_LIMITS.description, `${path}.description`, errors),
                dueDate: dueDate(rawCard.dueDate, `${path}.dueDate`, errors),
                priority: PRIORITIES.has(priority as Priority) ? (priority as Priority) : null,
                labelIds: cardLabelIds,
                checklist,
                comments,
                createdAt: dateTime(rawCard.createdAt, nowIso()),
                completedAt:
                  rawCard.completedAt === null || rawCard.completedAt === undefined
                    ? null
                    : dateTime(rawCard.completedAt, nowIso()),
              };
            })
          : [];

        return {
          id: listId,
          title: text(rawList.title, 'Lista', BOARD_LIMITS.listTitle, `${listPath}.title`, errors, true),
          isDone: rawList.isDone === true ? true : undefined,
          cards,
        };
      })
    : [];

  if (cardsTotal > BOARD_LIMITS.cardsTotal) {
    errors.push(`Quadro excede ${BOARD_LIMITS.cardsTotal} cartões.`);
  }

  const rawAutomations = isRecord(raw.automations) ? raw.automations : {};
  if (raw.automations !== undefined && !isRecord(raw.automations)) {
    errors.push('automations deve ser um objeto.');
  }
  const automationValue = (key: keyof typeof DEFAULT_BOARD_AUTOMATIONS): boolean => {
    const value = rawAutomations[key];
    if (value === undefined) return DEFAULT_BOARD_AUTOMATIONS[key];
    if (typeof value !== 'boolean') {
      errors.push(`automations.${key} deve ser booleano.`);
      return DEFAULT_BOARD_AUTOMATIONS[key];
    }
    return value;
  };

  const board: Board = {
    id: idValue(raw.id, 'board', errors, repairs),
    title: text(raw.title, 'Quadro', BOARD_LIMITS.boardTitle, 'title', errors, true),
    labels,
    lists,
    automations: {
      completeChecklistOnDone: automationValue('completeChecklistOnDone'),
      moveOnChecklistComplete: automationValue('moveOnChecklistComplete'),
      prioritizeDueSoon: automationValue('prioritizeDueSoon'),
    },
    createdAt: dateTime(raw.createdAt, nowIso()),
    updatedAt: dateTime(raw.updatedAt, nowIso()),
  };

  return { ok: errors.length === 0, board, errors, repairs };
}

export function validateBoards(raw: unknown): {
  ok: boolean;
  boards: Board[];
  errors: string[];
  invalid: { index: number; raw: unknown; errors: string[] }[];
} {
  if (!Array.isArray(raw)) {
    return { ok: false, boards: [], errors: ['Coleção de quadros não é uma lista.'], invalid: [] };
  }
  const boards: Board[] = [];
  const invalid: { index: number; raw: unknown; errors: string[] }[] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    const result = validateBoard(item);
    if (!result.ok || !result.board) {
      invalid.push({ index, raw: item, errors: result.errors });
      return;
    }
    if (seen.has(result.board.id)) {
      invalid.push({ index, raw: item, errors: [`Quadro duplicado: ${result.board.id}.`] });
      return;
    }
    seen.add(result.board.id);
    boards.push(result.board);
  });
  return {
    ok: invalid.length === 0,
    boards,
    errors: invalid.flatMap((item) => item.errors),
    invalid,
  };
}

/** Compatibilidade: normaliza só quadros válidos/reparáveis. */
export function normalizeBoards(raw: unknown): Board[] {
  return validateBoards(raw).boards;
}

export function assertValidBoard(board: Board): Board {
  const result = validateBoard(board);
  if (!result.ok || !result.board) {
    throw new Error(`Documento do quadro inválido: ${result.errors.join(' ')}`);
  }
  return result.board;
}
