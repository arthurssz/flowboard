import { useMemo, useState } from 'react';
import {
  buildMonthGrid,
  collectCalendarEntries,
  shiftMonth,
} from '../lib/calendar';
import { longDate, monthLabel, parseDateKey, todayKey } from '../lib/dates';
import { LABEL_COLORS, PRIORITY_LABELS, type Board } from '../types';

interface CalendarScreenProps {
  boards: Board[];
  onOpenCard: (boardId: string, cardId: string) => void;
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Calendário da Etapa 4: mês para enxergar, agenda para agir. */
export function CalendarScreen({ boards, onOpenCard }: CalendarScreenProps) {
  const today = todayKey();
  const todayParts = parseDateKey(today);
  const [visibleMonth, setVisibleMonth] = useState({
    year: todayParts.year,
    month: todayParts.month,
  });
  const [selectedDay, setSelectedDay] = useState(today);
  const entries = useMemo(() => collectCalendarEntries(boards), [boards]);
  const days = useMemo(
    () => buildMonthGrid(visibleMonth.year, visibleMonth.month, entries, today),
    [entries, today, visibleMonth],
  );
  const selectedEntries = entries.filter((entry) => entry.dueDate === selectedDay);
  const overdueEntries = entries.filter((entry) => !entry.done && entry.dueDate < today);

  function moveMonth(offset: number) {
    setVisibleMonth((current) => shiftMonth(current.year, current.month, offset));
  }

  function goToday() {
    setVisibleMonth({ year: todayParts.year, month: todayParts.month });
    setSelectedDay(today);
  }

  function selectDay(key: string) {
    setSelectedDay(key);
    const parts = parseDateKey(key);
    if (parts.year !== visibleMonth.year || parts.month !== visibleMonth.month) {
      setVisibleMonth({ year: parts.year, month: parts.month });
    }
  }

  return (
    <main className="screen calendar-screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Calendário</h1>
          <p className="screen-subtitle">Prazos de todos os quadros em um só lugar</p>
        </div>
        <button type="button" className="btn btn-outline btn-small" onClick={goToday}>
          Hoje
        </button>
      </header>

      {overdueEntries.length > 0 && selectedDay !== overdueEntries[0].dueDate && (
        <button
          type="button"
          className="due-alert calendar-overdue-alert"
          onClick={() => selectDay(overdueEntries[0].dueDate)}
        >
          <strong>
            {overdueEntries.length}{' '}
            {overdueEntries.length === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}
          </strong>
          <span>Toque para ver a mais antiga</span>
        </button>
      )}

      <section className="calendar-card" aria-label="Calendário mensal">
        <div className="calendar-toolbar">
          <button
            type="button"
            className="icon-button"
            aria-label="Mês anterior"
            onClick={() => moveMonth(-1)}
          >
            ‹
          </button>
          <h2>{monthLabel(visibleMonth.year, visibleMonth.month)}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Próximo mês"
            onClick={() => moveMonth(1)}
          >
            ›
          </button>
        </div>
        <div className="calendar-weekdays" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {days.map((day) => {
            const selected = day.key === selectedDay;
            const isToday = day.key === today;
            const label = `${longDate(day.key)}${day.entries.length ? `, ${day.entries.length} tarefa${day.entries.length > 1 ? 's' : ''}` : ''}${day.overdueCount ? `, ${day.overdueCount} atrasada${day.overdueCount > 1 ? 's' : ''}` : ''}`;
            return (
              <button
                key={day.key}
                type="button"
                className={[
                  'calendar-day',
                  day.inMonth ? '' : 'calendar-day-outside',
                  selected ? 'calendar-day-selected' : '',
                  isToday ? 'calendar-day-today' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={label}
                aria-pressed={selected}
                aria-current={isToday ? 'date' : undefined}
                onClick={() => selectDay(day.key)}
              >
                <span>{day.day}</span>
                {day.entries.length > 0 && (
                  <span className="calendar-dots" aria-hidden="true">
                    {day.overdueCount > 0 && <i className="calendar-dot-overdue" />}
                    {day.openCount > day.overdueCount && <i className="calendar-dot-open" />}
                    {day.doneCount > 0 && <i className="calendar-dot-done" />}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="calendar-legend">
          <span><i className="calendar-dot-overdue" /> atrasada</span>
          <span><i className="calendar-dot-open" /> aberta</span>
          <span><i className="calendar-dot-done" /> concluída</span>
        </p>
      </section>

      <section className="calendar-agenda" aria-label={`Agenda de ${longDate(selectedDay)}`}>
        <div className="section-heading-row">
          <h2>{selectedDay === today ? 'Hoje' : longDate(selectedDay)}</h2>
          <span className="count-badge">{selectedEntries.length}</span>
        </div>
        {entries.length === 0 ? (
          <div className="empty-state">
            <p>Nenhuma tarefa com prazo ainda.</p>
            <p>Defina um prazo em um cartão e ele aparecerá aqui.</p>
          </div>
        ) : selectedEntries.length === 0 ? (
          <div className="empty-state">
            <p>Nada vencendo neste dia.</p>
            <p>Toque em um dia com pontinho para ver as tarefas.</p>
          </div>
        ) : (
          <ul className="agenda-list">
            {selectedEntries.map((entry) => {
              const board = boards.find((item) => item.id === entry.boardId);
              const labels = board?.labels.filter((label) =>
                entry.card.labelIds.includes(label.id),
              );
              const overdue = !entry.done && entry.dueDate < today;
              return (
                <li key={`${entry.boardId}:${entry.card.id}`}>
                  <button
                    type="button"
                    className={`agenda-item${entry.done ? ' agenda-item-done' : ''}${overdue ? ' agenda-item-overdue' : ''}`}
                    onClick={() => onOpenCard(entry.boardId, entry.card.id)}
                  >
                    <span className="agenda-item-top">
                      <strong>{entry.card.title}</strong>
                      {overdue && <span className="agenda-badge-overdue">Atrasada</span>}
                      {entry.done && <span className="agenda-badge-done">Concluída</span>}
                    </span>
                    <span className="agenda-meta">
                      {entry.boardTitle} · {entry.listTitle}
                      {entry.card.priority
                        ? ` · prioridade ${PRIORITY_LABELS[entry.card.priority].toLowerCase()}`
                        : ''}
                    </span>
                    {labels && labels.length > 0 && (
                      <span className="card-chips">
                        {labels.map((label) => (
                          <span
                            key={label.id}
                            className="card-label"
                            style={{
                              background: LABEL_COLORS[label.color].background,
                              color: LABEL_COLORS[label.color].foreground,
                            }}
                          >
                            {label.name}
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
