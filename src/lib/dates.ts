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

export function greetingForHour(hour: number): string {
  if (hour < 5 || hour >= 18) return 'Boa noite';
  if (hour < 12) return 'Bom dia';
  return 'Boa tarde';
}

export function boardUpdatedLabel(updatedAt: string, now = new Date()): string {
  const updated = new Date(updatedAt);
  if (Number.isNaN(updated.getTime())) return 'atualização desconhecida';
  const updatedDay = toKey(updated);
  const today = toKey(now);
  if (updatedDay === today) return 'atualizado hoje';
  if (diffDateKeys(updatedDay, today) === 1) return 'atualizado ontem';
  return `atualizado em ${updated.toLocaleDateString('pt-BR')}`;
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
  const includeYear = year !== new Date().getFullYear();
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' as const } : {}),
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
export function relativeTime(iso: string, now = Date.now()): string {
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return 'data desconhecida';
  const seconds = Math.floor((now - timestamp) / 1000);
  if (seconds < -60) return new Date(iso).toLocaleDateString('pt-BR');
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

/** Valida uma chave AAAA-MM-DD sem converter para outro fuso. */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Componentes locais de uma chave AAAA-MM-DD. */
export function parseDateKey(key: string): { year: number; month: number; day: number } {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
}

/** Soma dias a uma chave usando UTC apenas como calendário abstrato. */
export function addDaysToKey(key: string, offset: number): string {
  const { year, month, day } = parseDateKey(key);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

/** Diferença b - a em dias de calendário. */
export function diffDateKeys(a: string, b: string): number {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  return Math.round(
    (Date.UTC(pb.year, pb.month - 1, pb.day) -
      Date.UTC(pa.year, pa.month - 1, pa.day)) /
      86_400_000,
  );
}

/** Chave local do dia de um timestamp ISO, ou null se inválido. */
export function localDateKeyFromIso(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : toKey(date);
}

/** Nome do mês/ano em pt-BR para o cabeçalho do calendário. */
export function monthLabel(year: number, month: number): string {
  const label = new Date(year, month - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
