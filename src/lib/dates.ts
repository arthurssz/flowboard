import type { Board } from '../types';

/**
 * Prazos são guardados como AAAA-MM-DD (dia, sem hora) para não
 * sofrerem com fuso horário. Todas as comparações são por dia local.
 */

function toKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Chave do dia de hoje (AAAA-MM-DD, horário local). */
export function todayKey(): string {
  return toKey(new Date());
}

/** Chave de um dia deslocado de hoje (ex.: 1 = amanhã, -2 = anteontem). */
export function dayKeyFromToday(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return toKey(date);
}

/** Diferença em dias entre o prazo e hoje (negativo = atrasado). */
export function daysUntil(dueDate: string): number {
  const [year, month, day] = dueDate.split('-').map(Number);
  const due = Date.UTC(year, month - 1, day);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86_400_000);
}

export type DueTone = 'overdue' | 'today' | 'tomorrow' | 'future' | 'done';

export interface DueInfo {
  label: string;
  tone: DueTone;
  /** Vence hoje ou já atrasou (e ainda não foi concluído). */
  urgent: boolean;
}

/** Texto inteligente do prazo: "Hoje", "Amanhã", "Atrasado há 2d"... */
export function dueInfo(dueDate: string, done = false): DueInfo {
  const diff = daysUntil(dueDate);

  if (done) {
    return { label: shortDate(dueDate), tone: 'done', urgent: false };
  }
  if (diff < 0) {
    const days = Math.abs(diff);
    return {
      label: days === 1 ? 'Atrasado há 1d' : `Atrasado há ${days}d`,
      tone: 'overdue',
      urgent: true,
    };
  }
  if (diff === 0) return { label: 'Hoje', tone: 'today', urgent: true };
  if (diff === 1) return { label: 'Amanhã', tone: 'tomorrow', urgent: false };
  return { label: shortDate(dueDate), tone: 'future', urgent: false };
}

/** Data curta em pt-BR, ex.: "20 de dez". */
export function shortDate(dueDate: string): string {
  const [year, month, day] = dueDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'short',
  });
}

/** Data longa em pt-BR, ex.: "20 de dezembro de 2026". */
export function longDate(dueDate: string): string {
  const [year, month, day] = dueDate.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Quantas tarefas do quadro vencem hoje ou estão atrasadas.
 * Cartões na lista de conclusão não contam.
 */
export function boardDueAlerts(board: Board): { today: number; overdue: number; total: number } {
  let today = 0;
  let overdue = 0;
  for (const list of board.lists) {
    if (list.isDone) continue;
    for (const card of list.cards) {
      if (!card.dueDate) continue;
      const diff = daysUntil(card.dueDate);
      if (diff === 0) today += 1;
      else if (diff < 0) overdue += 1;
    }
  }
  return { today, overdue, total: today + overdue };
}

/** Tempo relativo simples para comentários: "agora", "há 5 min", "há 2 h"... */
export function relativeTime(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'agora';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  if (days < 30) return `há ${days} dias`;
  return new Date(iso).toLocaleDateString('pt-BR');
}
