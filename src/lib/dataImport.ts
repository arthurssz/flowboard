import { validateBoard } from './documentValidation.ts';
import { newId, nowIso, type Board } from '../types.ts';

export const IMPORT_LIMITS = {
  fileBytes: 10_000_000,
  boards: 100,
} as const;

export interface ImportPreview {
  /** Cópias prontas para entrar no app, sempre com ids novos. */
  boards: Board[];
  sourceMode: 'demo' | 'google' | 'desconhecido';
  exportedAt: string | null;
  counts: {
    boards: number;
    lists: number;
    cards: number;
    checklistItems: number;
    comments: number;
    labels: number;
  };
  warnings: string[];
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function importedTitle(title: string): string {
  const suffix = ' (cópia importada)';
  const clean = title.trim() || 'Quadro';
  return clean.length + suffix.length <= 200
    ? `${clean}${suffix}`
    : `${clean.slice(0, 200 - suffix.length).trimEnd()}${suffix}`;
}

/**
 * Regenera todos os ids para a importação nunca colidir com quadros,
 * listas, cartões, etiquetas, checklist ou comentários já existentes.
 * Membros, convites, atividades e foco do arquivo não são recriados:
 * importar backup restaura o conteúdo dos quadros como cópias novas.
 */
export function copyBoardForImport(
  board: Board,
  makeId: () => string = newId,
  importedAt: string = nowIso(),
): Board {
  const labelIds = new Map(board.labels.map((label) => [label.id, makeId()]));
  return {
    id: makeId(),
    title: importedTitle(board.title),
    labels: board.labels.map((label) => ({
      ...label,
      id: labelIds.get(label.id) as string,
    })),
    lists: board.lists.map((list) => ({
      ...list,
      id: makeId(),
      cards: list.cards.map((card) => ({
        ...card,
        id: makeId(),
        labelIds: card.labelIds
          .map((labelId) => labelIds.get(labelId))
          .filter((labelId): labelId is string => Boolean(labelId)),
        checklist: card.checklist.map((item) => ({ ...item, id: makeId() })),
        comments: card.comments.map((comment) => ({
          ...comment,
          id: makeId(),
          // Não reaproveita o id de outra conta como se fosse a atual.
          authorId: `importado-${makeId()}`,
        })),
      })),
    })),
    automations: { ...board.automations },
    createdAt: importedAt,
    updatedAt: importedAt,
  };
}

/**
 * Lê e valida profundamente um JSON exportado pelo próprio FlowBoard.
 * Se qualquer quadro estiver inválido, nada é importado: a prévia mostra
 * os erros e o arquivo pode ser corrigido/exportado de novo.
 */
export function parseFlowBoardImport(
  text: string,
  makeId: () => string = newId,
  importedAt: string = nowIso(),
): ImportPreview {
  const emptyCounts = {
    boards: 0,
    lists: 0,
    cards: 0,
    checklistItems: 0,
    comments: 0,
    labels: 0,
  };
  const fail = (errors: string[]): ImportPreview => ({
    boards: [],
    sourceMode: 'desconhecido',
    exportedAt: null,
    counts: emptyCounts,
    warnings: [],
    errors,
  });

  if (new TextEncoder().encode(text).byteLength > IMPORT_LIMITS.fileBytes) {
    return fail([`Arquivo excede ${IMPORT_LIMITS.fileBytes} bytes.`]);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return fail(['Arquivo não é um JSON válido.']);
  }
  if (!isRecord(parsed)) return fail(['Arquivo de importação deve ser um objeto JSON.']);
  if (parsed.app !== 'FlowBoard' || parsed.kind !== 'personal-data-export') {
    return fail(['Este arquivo não é uma exportação de dados do FlowBoard.']);
  }
  if (parsed.version !== 1) {
    return fail([`Versão de exportação não suportada: ${String(parsed.version)}.`]);
  }
  if (!Array.isArray(parsed.boards)) {
    return fail(['Exportação sem a lista de quadros.']);
  }
  if (parsed.boards.length === 0) {
    return fail(['Exportação não contém quadros para importar.']);
  }
  if (parsed.boards.length > IMPORT_LIMITS.boards) {
    return fail([`Exportação excede ${IMPORT_LIMITS.boards} quadros.`]);
  }

  const errors: string[] = [];
  const warnings: string[] = [
    'Serão criadas cópias novas; nenhum quadro existente será sobrescrito.',
    'Membros, convites, atividades e histórico de foco não são recriados na importação.',
  ];
  if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
    warnings.push('A exportação original registrou avisos de leitura no campo errors.');
  }

  const copies: Board[] = [];
  parsed.boards.forEach((entry, index) => {
    const rawBoard = isRecord(entry) && 'board' in entry ? entry.board : entry;
    const validation = validateBoard(rawBoard);
    if (!validation.ok || !validation.board) {
      errors.push(
        `Quadro ${index + 1}: ${validation.errors.join(' ') || 'documento inválido.'}`,
      );
      return;
    }
    if (validation.repairs.length > 0) {
      warnings.push(`Quadro ${index + 1}: ${validation.repairs.join(' ')}`);
    }
    copies.push(copyBoardForImport(validation.board, makeId, importedAt));
  });

  if (errors.length > 0) {
    return {
      boards: [],
      sourceMode: parsed.mode === 'demo' || parsed.mode === 'google' ? parsed.mode : 'desconhecido',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      counts: emptyCounts,
      warnings,
      errors,
    };
  }

  const counts = copies.reduce(
    (total, board) => {
      total.boards += 1;
      total.lists += board.lists.length;
      total.labels += board.labels.length;
      for (const list of board.lists) {
        total.cards += list.cards.length;
        for (const card of list.cards) {
          total.checklistItems += card.checklist.length;
          total.comments += card.comments.length;
        }
      }
      return total;
    },
    { ...emptyCounts },
  );

  return {
    boards: copies,
    sourceMode: parsed.mode === 'demo' || parsed.mode === 'google' ? parsed.mode : 'desconhecido',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    counts,
    warnings,
    errors: [],
  };
}
