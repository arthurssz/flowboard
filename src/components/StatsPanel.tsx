import { useMemo } from 'react';
import { todayKey } from '../lib/dates';
import { computeStats, type FocusSessionRecord } from '../lib/stats';
import { useModalDialog } from '../hooks/useModalDialog';
import type { Board } from '../types';

interface StatsPanelProps {
  boards: Board[];
  focusHistory: FocusSessionRecord[];
  /** Quando informado, mostra o detalhe daquele quadro. */
  board?: Board;
  onClose?: () => void;
}

function Bar({ value }: { value: number }) {
  return (
    <span className="stats-bar" aria-hidden="true">
      <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}

/** Estatísticas sem biblioteca de gráficos: cartões e barras leves. */
export function StatsPanel({ boards, focusHistory, board, onClose }: StatsPanelProps) {
  const dialogRef = useModalDialog<HTMLDivElement>(() => onClose?.(), Boolean(onClose));
  const stats = useMemo(
    () =>
      computeStats(
        board ? [board] : boards,
        todayKey(),
        board ? focusHistory.filter((session) => session.boardId === board.id) : focusHistory,
      ),
    [board, boards, focusHistory],
  );
  const maxWeekly = Math.max(
    1,
    ...stats.weekly.map((day) => Math.max(day.completed, day.created)),
  );

  const content = (
    <>
      <div className="stats-grid">
        <div className="stat-card"><strong>{stats.done}</strong><span>concluídas</span></div>
        <div className="stat-card"><strong>{stats.open}</strong><span>abertas</span></div>
        <div className="stat-card stat-card-alert"><strong>{stats.overdue}</strong><span>atrasadas</span></div>
        <div className="stat-card"><strong>{stats.dueToday + stats.dueTomorrow}</strong><span>hoje/amanhã</span></div>
        <div className="stat-card"><strong>{stats.progress}%</strong><span>progresso atual</span></div>
        <div className="stat-card"><strong>{stats.focusSessionsLast7}</strong><span>focos em 7 dias</span></div>
      </div>

      <section className="stats-section">
        <h3>Estado atual</h3>
        <div className="stats-line"><span>Progresso geral</span><strong>{stats.done}/{stats.total}</strong></div>
        <Bar value={stats.progress} />
        <div className="stats-line"><span>Checklist concluída</span><strong>{stats.checklistDone}/{stats.checklistTotal}</strong></div>
        <Bar value={stats.checklistTotal ? (stats.checklistDone / stats.checklistTotal) * 100 : 0} />
        <p className="stats-note">
          {stats.dueNext7} tarefa{stats.dueNext7 === 1 ? '' : 's'} aberta{stats.dueNext7 === 1 ? '' : 's'} vence
          {stats.dueNext7 === 1 ? '' : 'm'} nos próximos 7 dias.
        </p>
      </section>

      <section className="stats-section">
        <h3>Últimos 7 dias</h3>
        <div className="weekly-chart" role="img" aria-label="Gráfico de conclusões e criações dos últimos sete dias">
          {stats.weekly.map((day) => (
            <div className="weekly-day" key={day.key}>
              <div className="weekly-bars">
                <span
                  className="weekly-bar weekly-bar-done"
                  style={{ height: `${Math.max(6, (day.completed / maxWeekly) * 64)}px` }}
                  title={`${day.completed} concluídas`}
                />
                <span
                  className="weekly-bar weekly-bar-created"
                  style={{ height: `${Math.max(6, (day.created / maxWeekly) * 64)}px` }}
                  title={`${day.created} criadas`}
                />
              </div>
              <span>{day.label}</span>
              <strong>{day.completed}</strong>
            </div>
          ))}
        </div>
        <p className="stats-note">
          Roxo: conclusões registradas. Lavanda: cartões criados. {stats.completedLast7}{' '}
          {stats.completedLast7 === 1 ? 'conclusão' : 'conclusões'} e {stats.focusMinutesLast7} min de foco no período.
        </p>
        {!stats.hasCompletionHistory && (
          <p className="stats-note">
            Cartões concluídos antes da Etapa 4 não têm data de conclusão registrada,
            por isso não entram no histórico semanal.
          </p>
        )}
        <div className="stats-line">
          <span>Sequência de dias com conclusão</span>
          <strong>{stats.completionStreak} {stats.completionStreak === 1 ? 'dia' : 'dias'}</strong>
        </div>
      </section>

      {!board && stats.boards.length > 0 && (
        <section className="stats-section">
          <h3>Por quadro</h3>
          {stats.boards.map((item) => (
            <div className="stats-distribution" key={item.boardId}>
              <div className="stats-line"><span>{item.title}</span><strong>{item.progress}%</strong></div>
              <Bar value={item.progress} />
              <p className="stats-note">
                {item.done}/{item.total} concluídas · {item.overdue} atrasadas · {item.dueToday + item.dueTomorrow} hoje/amanhã
              </p>
            </div>
          ))}
        </section>
      )}

      <section className="stats-section">
        <h3>Prioridades abertas</h3>
        {stats.priorities.map((item) => (
          <div className="stats-distribution" key={item.id}>
            <div className="stats-line"><span>{item.label}</span><strong>{item.count}</strong></div>
            <Bar value={item.percent} />
          </div>
        ))}
      </section>

      {stats.labels.length > 0 && (
        <section className="stats-section">
          <h3>Etiquetas abertas</h3>
          {stats.labels.slice(0, 8).map((item) => (
            <div className="stats-distribution" key={item.id}>
              <div className="stats-line"><span>{item.label}</span><strong>{item.count}</strong></div>
              <Bar value={item.percent} />
            </div>
          ))}
        </section>
      )}
    </>
  );

  if (!onClose) return <div className="stats-panel">{content}</div>;

  return (
    <div ref={dialogRef} tabIndex={-1} className="overlay" role="dialog" aria-modal="true" aria-label={`Estatísticas de ${board?.title ?? 'todos os quadros'}`}>
      <div className="sheet sheet-stats">
        <header className="share-header">
          <div>
            <h2 className="sheet-title">Estatísticas</h2>
            <p className="share-subtitle">{board?.title ?? 'Todos os quadros'}</p>
          </div>
          <button type="button" className="icon-button" aria-label="Fechar estatísticas" data-autofocus onClick={onClose}>×</button>
        </header>
        <div className="stats-panel">{content}</div>
      </div>
    </div>
  );
}
