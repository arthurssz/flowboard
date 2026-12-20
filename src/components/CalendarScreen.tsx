/**
 * Calendário de prazos — chega na Etapa 4, junto com os prazos
 * dos cartões (Etapa 2). Por enquanto, um aviso elegante.
 */
export function CalendarScreen() {
  return (
    <main className="screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Calendário</h1>
          <p className="screen-subtitle">Seus prazos em um só lugar</p>
        </div>
      </header>

      <div className="placeholder-card">
        <div className="placeholder-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" strokeWidth="2" />
            <path d="M3 10h18M8 3v4M16 3v4" fill="none" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
        <h2>Chega na Etapa 4</h2>
        <p>
          Quando os cartões tiverem prazos, eles vão aparecer aqui em forma de
          calendário — para você enxergar a semana inteira de uma vez.
        </p>
      </div>
    </main>
  );
}
