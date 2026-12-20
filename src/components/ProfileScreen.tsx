import { useRef, useState } from 'react';
import { usePwaInstall } from '../hooks/usePwaInstall';
import type { FocusSessionRecord } from '../lib/stats';
import type { Board, Session } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { StatsPanel } from './StatsPanel';
import { downloadDataExport, type FlowBoardDataExport } from '../lib/dataExport';
import { parseFlowBoardImport, type ImportPreview } from '../lib/dataImport';

interface ProfileScreenProps {
  session: Session;
  boards: Board[];
  focusHistory: FocusSessionRecord[];
  onSignOut: () => void;
  onResetDemoData: () => void;
  onEraseDemoData: () => void;
  onExportData: () => Promise<FlowBoardDataExport>;
  onImportBoards: (boards: Board[]) => number;
  onDeleteAccount: (confirmation: string) => Promise<void>;
  onOpenFocus: () => void;
}

/** Perfil, estatísticas gerais, instalação PWA e saída. */
export function ProfileScreen({
  session,
  boards,
  focusHistory,
  onSignOut,
  onResetDemoData,
  onEraseDemoData,
  onExportData,
  onImportBoards,
  onDeleteAccount,
  onOpenFocus,
}: ProfileScreenProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const { canInstall, installed, install } = usePwaInstall();
  const isDemo = session.kind === 'demo';
  const displayName = isDemo ? 'Modo demo' : (session.name ?? 'Sua conta');
  const displayDetail = isDemo
    ? 'Você está explorando sem conta. Os dados ficam só neste aparelho.'
    : (session.email ?? 'Conectado com Google');

  async function exportData() {
    if (exporting) return;
    setExporting(true);
    setPrivacyNotice(null);
    try {
      const payload = await onExportData();
      downloadDataExport(payload);
      setPrivacyNotice(
        payload.errors.length > 0
          ? 'Exportação baixada com avisos de leitura. Confira o campo errors do arquivo.'
          : 'Exportação baixada em JSON.',
      );
    } catch {
      setPrivacyNotice('Não consegui exportar agora. Verifique a conexão e tente novamente.');
    } finally {
      setExporting(false);
    }
  }

  async function readImportFile(file: File | undefined) {
    if (!file) return;
    setImportFileName(file.name);
    setPrivacyNotice(null);
    try {
      const preview = parseFlowBoardImport(await file.text());
      setImportPreview(preview);
    } catch {
      setImportPreview(null);
      setPrivacyNotice('Não consegui ler este arquivo. Escolha um JSON exportado pelo FlowBoard.');
    }
  }

  function confirmImport() {
    if (!importPreview || importPreview.errors.length > 0 || importing) return;
    setImporting(true);
    try {
      const count = onImportBoards(importPreview.boards);
      setPrivacyNotice(
        count > 0
          ? `${count} ${count === 1 ? 'quadro importado' : 'quadros importados'} como cópia, sem sobrescrever os existentes.`
          : 'Nenhum quadro foi importado.',
      );
      setImportPreview(null);
      setImportFileName(null);
      if (importInputRef.current) importInputRef.current.value = '';
    } finally {
      setImporting(false);
    }
  }

  async function deleteAccount() {
    if (deletingAccount || deleteConfirmation !== 'EXCLUIR') return;
    setDeletingAccount(true);
    setDeleteError(null);
    try {
      await onDeleteAccount(deleteConfirmation);
    } catch {
      setDeleteError(
        'Não consegui excluir sua conta agora. Nada foi apagado por esta tentativa; verifique a conexão e tente novamente.',
      );
      setDeletingAccount(false);
    }
  }

  return (
    <main className="screen profile-screen">
      <header className="screen-header">
        <div>
          <h1 className="screen-title">Perfil</h1>
          <p className="screen-subtitle">Sua conta e seu ritmo no FlowBoard</p>
        </div>
      </header>

      <div className="profile-card">
        <div className="avatar avatar-large" aria-hidden="true">
          {displayName.charAt(0).toUpperCase()}
        </div>
        <div>
          <strong>{displayName}</strong>
          <p>{displayDetail}</p>
        </div>
      </div>

      <div className="profile-stats">
        <div>
          <strong>{boards.length}</strong>
          <span>{boards.length === 1 ? 'quadro' : 'quadros'}</span>
        </div>
        <div>
          <strong>{isDemo ? 'Demo' : 'Google'}</strong>
          <span>modo de acesso</span>
        </div>
      </div>

      <section className="profile-section" aria-label="Estatísticas gerais">
        <div className="section-heading-row">
          <h2>Seu ritmo</h2>
          <button type="button" className="btn btn-outline btn-small" onClick={onOpenFocus}>
            Modo foco
          </button>
        </div>
        <StatsPanel boards={boards} focusHistory={focusHistory} />
      </section>

      <section className="profile-section install-card" aria-label="Instalar aplicativo">
        <h2>FlowBoard no aparelho</h2>
        {installed ? (
          <p>Instalado. Você está usando o FlowBoard como aplicativo.</p>
        ) : canInstall ? (
          <>
            <p>Instale para abrir em tela cheia e acessar mais rápido.</p>
            <button type="button" className="btn btn-primary" onClick={() => void install()}>
              Instalar FlowBoard
            </button>
          </>
        ) : (
          <p>
            No Android, use o menu do navegador e toque em “Instalar aplicativo” ou
            “Adicionar à tela inicial”. No iPhone, use Compartilhar → “Adicionar à Tela de Início”.
          </p>
        )}
        <p className="stats-note">
          Depois de aberto uma vez, o app pode carregar offline. Quadros da nuvem
          continuam precisando de conexão para sincronizar.
        </p>
      </section>

      <section className="profile-section privacy-card" aria-label="Privacidade e seus dados">
        <h2>Privacidade e seus dados</h2>
        <p>
          Baixe uma cópia em JSON dos seus quadros, colaboração visível para você,
          convites pendentes, atividades retornadas pela API, histórico de foco e
          dados locais conhecidos deste aparelho. Tokens de convite não são exportados.
        </p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={exporting}
          onClick={() => void exportData()}
        >
          {exporting ? 'Preparando exportação…' : 'Exportar meus dados'}
        </button>
        {privacyNotice && <p className="stats-note" role="status">{privacyNotice}</p>}
        <div className="import-backup">
          <h3>Importar backup</h3>
          <p>
            Restaure um JSON exportado pelo FlowBoard como cópias novas, com ids
            novos. Membros, convites, atividades e foco não são recriados.
            {isDemo
              ? ' As cópias ficam neste aparelho.'
              : ' As cópias entram na sua conta pela fila de sincronização.'}
          </p>
          <label className="btn btn-outline import-file-button" htmlFor="flowboard-import-file">
            Escolher arquivo JSON
          </label>
          <input
            ref={importInputRef}
            id="flowboard-import-file"
            className="visually-hidden"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void readImportFile(event.target.files?.[0])}
          />
          {importFileName && <p className="stats-note">Arquivo: {importFileName}</p>}
          {importPreview && (
            <div className="import-preview" role="status" aria-live="polite">
              {importPreview.errors.length > 0 ? (
                <>
                  <strong>Não dá para importar este arquivo.</strong>
                  <ul>
                    {importPreview.errors.map((error) => <li key={error}>{error}</li>)}
                  </ul>
                </>
              ) : (
                <>
                  <strong>Prévia da importação</strong>
                  <p>
                    {importPreview.counts.boards} quadro(s), {importPreview.counts.lists} lista(s),{' '}
                    {importPreview.counts.cards} cartão(ões), {importPreview.counts.checklistItems} item(ns)
                    de checklist, {importPreview.counts.comments} comentário(s) e{' '}
                    {importPreview.counts.labels} etiqueta(s).
                  </p>
                  <ul>
                    {importPreview.boards.map((board) => (
                      <li key={board.id}>{board.title}</li>
                    ))}
                  </ul>
                </>
              )}
              {importPreview.warnings.map((warning) => (
                <p className="stats-note" key={warning}>{warning}</p>
              ))}
              <div className="card-edit-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  disabled={importing || importPreview.errors.length > 0}
                  onClick={confirmImport}
                >
                  {importing ? 'Importando…' : 'Importar cópias'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  disabled={importing}
                  onClick={() => {
                    setImportPreview(null);
                    setImportFileName(null);
                    if (importInputRef.current) importInputRef.current.value = '';
                  }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
        <p className="legal-links">
          <a href="/privacidade.html">Política de privacidade</a>
          <span aria-hidden="true"> · </span>
          <a href="/termos.html">Termos de uso</a>
        </p>
        {isDemo ? (
          <>
            <p>
              No demo, apagar remove os quadros e o histórico de foco deste aparelho.
              Exporte antes se quiser guardar uma cópia.
            </p>
            <button
              type="button"
              className="btn btn-outline btn-danger-outline"
              onClick={() => setConfirmingErase(true)}
            >
              Apagar dados do demo neste aparelho
            </button>
          </>
        ) : (
          <div className="delete-account">
            <p>
              Excluir a conta apaga seus quadros próprios, participações, perfil e
              login do FlowBoard, e anonimiza sua autoria em quadros de outras
              pessoas. Isso não apaga sua conta do Google. Recomendamos exportar
              seus dados antes. Esta ação é irreversível.
            </p>
            <label className="delete-account-label" htmlFor="delete-account-confirmation">
              Digite EXCLUIR para confirmar
            </label>
            <input
              id="delete-account-confirmation"
              className="text-input"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              value={deleteConfirmation}
              disabled={deletingAccount}
              onChange={(event) => setDeleteConfirmation(event.target.value)}
              placeholder="EXCLUIR"
            />
            <button
              type="button"
              className="btn btn-danger"
              disabled={deletingAccount || deleteConfirmation !== 'EXCLUIR'}
              onClick={() => void deleteAccount()}
            >
              {deletingAccount ? 'Excluindo conta…' : 'Excluir minha conta definitivamente'}
            </button>
            {deleteError && <p className="stats-note" role="alert">{deleteError}</p>}
          </div>
        )}
      </section>

      {isDemo && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setConfirmingReset(true)}
        >
          Restaurar dados de exemplo
        </button>
      )}

      <button type="button" className="btn btn-ghost btn-sign-out" onClick={onSignOut}>
        Sair
      </button>

      {confirmingErase && (
        <ConfirmDialog
          title="Apagar dados do demo?"
          message="Os quadros locais e o histórico de foco deste aparelho serão apagados. Esta ação não pode ser desfeita."
          confirmLabel="Apagar"
          onConfirm={() => {
            onEraseDemoData();
            setConfirmingErase(false);
            setPrivacyNotice('Dados do demo apagados deste aparelho.');
          }}
          onCancel={() => setConfirmingErase(false)}
        />
      )}

      {confirmingReset && (
        <ConfirmDialog
          title="Restaurar dados de exemplo?"
          message="Seus quadros atuais do modo demo serão substituídos pelos quadros de exemplo."
          confirmLabel="Restaurar"
          onConfirm={() => {
            onResetDemoData();
            setConfirmingReset(false);
          }}
          onCancel={() => setConfirmingReset(false)}
        />
      )}
    </main>
  );
}
