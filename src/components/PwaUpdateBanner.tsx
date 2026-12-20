import { useEffect, useRef, useState } from 'react';

/**
 * Registro do PWA com atualização confirmada pela pessoa.
 *
 * O service worker novo fica em espera; nada troca no meio de uma edição.
 * Ao tocar em Atualizar, pedimos SKIP_WAITING e recarregamos quando o novo
 * worker assumir. Também mostra um aviso claro quando o aparelho fica
 * offline, sem prometer sincronização da nuvem sem conexão.
 */
export function PwaUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  // Não inicializar por navigator.onLine: alguns WebViews Android retornam
  // false mesmo com rede e sincronização funcionando. Só o evento offline
  // liga o aviso; o evento online desliga.
  const [online, setOnline] = useState(true);
  const reloadingRef = useRef(false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (
          !cancelled &&
          worker.state === 'installed' &&
          navigator.serviceWorker.controller
        ) {
          setWaitingWorker(worker);
          setDismissed(false);
        }
      });
    };

    const onControllerChange = () => {
      if (reloadingRef.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const register = () => {
      void navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then((nextRegistration) => {
          if (cancelled) return;
          registration = nextRegistration;
          if (registration.waiting && navigator.serviceWorker.controller) {
            setWaitingWorker(registration.waiting);
          }
          registration.addEventListener('updatefound', () => {
            watchWorker(registration?.installing ?? null);
          });
          // Procura atualização ao voltar para o app, sem baixar dados da conta.
          void registration.update().catch(() => undefined);
        })
        .catch(() => {
          // Instalação/offline são progressivos; o app continua sem SW.
        });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        onControllerChange,
      );
    };
  }, []);

  if (waitingWorker && !dismissed) {
    return (
      <div className="pwa-banner" role="status">
        <span>Uma nova versão do FlowBoard está pronta.</span>
        <span className="invite-banner-buttons">
          <button
            type="button"
            onClick={() => {
              reloadingRef.current = true;
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            }}
          >
            Atualizar agora
          </button>
          <button type="button" onClick={() => setDismissed(true)}>
            Depois
          </button>
        </span>
      </div>
    );
  }

  if (!online) {
    return (
      <div className="pwa-banner pwa-banner-offline" role="status">
        <span>
          Você está offline. O demo e alterações pendentes deste aparelho
          continuam disponíveis; a nuvem sincroniza quando a conexão voltar.
        </span>
      </div>
    );
  }

  return null;
}
