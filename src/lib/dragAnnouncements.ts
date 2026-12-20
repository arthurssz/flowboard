import type { Announcements } from '@dnd-kit/core';
import type { Board } from '../types';

export const DRAG_SCREEN_READER_INSTRUCTIONS =
  'Para arrastar um cartão com o teclado, pressione Espaço para pegar, use as setas para mover, pressione Espaço novamente para soltar ou Escape para cancelar. Pressione Enter para abrir o cartão.';

function cardAndList(board: Board, cardId: string | number) {
  for (const list of board.lists) {
    const card = list.cards.find((item) => item.id === String(cardId));
    if (card) return { card, list };
  }
  return null;
}

function destination(board: Board, overId: string | number | undefined) {
  if (overId === undefined) return null;
  const byCard = cardAndList(board, overId);
  if (byCard) return byCard;
  const list = board.lists.find((item) => item.id === String(overId));
  return list ? { card: null, list } : null;
}

/** Anúncios do arrastar em português para leitores de tela. */
export function dragAnnouncements(board: Board): Announcements {
  return {
    onDragStart({ active }) {
      const found = cardAndList(board, active.id);
      return found
        ? `Cartão ${found.card.title} pego na lista ${found.list.title}.`
        : 'Cartão pego.';
    },
    onDragOver({ active, over }) {
      const moving = cardAndList(board, active.id);
      const target = destination(board, over?.id);
      if (!moving) return undefined;
      if (!target) return `Cartão ${moving.card.title} fora de uma lista.`;
      return target.card && target.card.id !== moving.card.id
        ? `Cartão ${moving.card.title} sobre ${target.card.title}, na lista ${target.list.title}.`
        : `Cartão ${moving.card.title} sobre a lista ${target.list.title}.`;
    },
    onDragEnd({ active, over }) {
      const moving = cardAndList(board, active.id);
      const target = destination(board, over?.id);
      if (!moving) return 'Cartão solto.';
      return target
        ? `Cartão ${moving.card.title} solto na lista ${target.list.title}.`
        : `Cartão ${moving.card.title} solto.`;
    },
    onDragCancel({ active }) {
      const moving = cardAndList(board, active.id);
      return moving
        ? `Arrasto do cartão ${moving.card.title} cancelado.`
        : 'Arrasto cancelado.';
    },
  };
}
