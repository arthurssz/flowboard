import type { ReactElement } from 'react';
import type { Screen } from '../types';

interface BottomNavProps {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
}

const ITEMS: { name: Screen['name']; label: string; icon: ReactElement }[] = [
  {
    name: 'boards',
    label: 'Quadros',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="4" width="5" height="16" rx="1.5" />
        <rect x="10" y="4" width="5" height="11" rx="1.5" />
        <rect x="17" y="4" width="4" height="14" rx="1.5" />
      </svg>
    ),
  },
  {
    name: 'calendar',
    label: 'Calendário',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" strokeWidth="2" />
        <path d="M3 10h18M8 3v4M16 3v4" fill="none" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'profile',
    label: 'Perfil',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1.5-3.6 4.5-5.4 8-5.4s6.5 1.8 8 5.4" fill="none" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
];

/**
 * Navegação inferior simples: três destinos, sempre visível.
 * A busca fica no topo da tela de quadros, onde é usada de verdade.
 */
export function BottomNav({ screen, onNavigate }: BottomNavProps) {
  const active =
    screen.name === 'board' ? 'boards' : screen.name === 'focus' ? 'profile' : screen.name;

  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      {ITEMS.map((item) => (
        <button
          key={item.name}
          type="button"
          className={active === item.name ? 'nav-item nav-item-active' : 'nav-item'}
          aria-current={active === item.name ? 'page' : undefined}
          onClick={() => onNavigate({ name: item.name } as Screen)}
        >
          <span className="nav-icon">{item.icon}</span>
          {item.label}
        </button>
      ))}
    </nav>
  );
}
