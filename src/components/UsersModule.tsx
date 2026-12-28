import React, { useState } from 'react';
import { Shield, UserCheck, Plus, Trash2, X, KeyRound, Power } from 'lucide-react';
import { AppUser } from '../types';
import { ConfirmModal } from './ConfirmModal';

interface UsersModuleProps {
  users: AppUser[];
  currentUser: AppUser;
  onAddUser: (user: {
    name: string;
    email: string;
    password: string;
    recoveryPin?: string;
    role: 'OPERADOR';
  }) => Promise<void>;
  onUpdateUser: (
    id: string,
    updates: { active?: boolean; password?: string; recoveryPin?: string }
  ) => Promise<void>;
  onDeleteUser: (id: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const UsersModule: React.FC<UsersModuleProps> = ({
  users,
  currentUser,
  onAddUser,
  onUpdateUser,
  onDeleteUser,
  onNotify,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryPin, setRecoveryPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [resetTarget, setResetTarget] = useState<AppUser | null>(null);
  const [newOpPassword, setNewOpPassword] = useState('');
  const [newOpPin, setNewOpPin] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!password || password.length < 4) {
      setErrorMsg('A senha do operador deve ter pelo menos 4 caracteres.');
      return;
    }
    if (recoveryPin && recoveryPin.trim().length < 4) {
      setErrorMsg('Se definido, o PIN de recuperação deve ter pelo menos 4 caracteres.');
      return;
    }
    setSaving(true);
    try {
      await onAddUser({
        name: name.trim(),
        email: email.trim(),
        password,
        recoveryPin: recoveryPin.trim() || undefined,
        role: 'OPERADOR',
      });
      onNotify('success', `Operador "${name}" criado com sucesso!`);
      setIsModalOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      setRecoveryPin('');
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar operador.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newOpPassword && newOpPassword.length < 4) {
      onNotify('error', 'A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (!newOpPassword && !newOpPin) {
      onNotify('info', 'Preencha uma nova senha ou um novo PIN de recuperação.');
      return;
    }
    try {
      await onUpdateUser(resetTarget.id, {
        password: newOpPassword || undefined,
        recoveryPin: newOpPin.trim() || undefined,
      });
      onNotify('success', `Credenciais de "${resetTarget.name}" atualizadas.`);
      setResetTarget(null);
      setNewOpPassword('');
      setNewOpPin('');
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao atualizar credenciais.');
    }
  };

  const handleToggleActive = async (u: AppUser) => {
    try {
      await onUpdateUser(u.id, { active: !u.active });
      onNotify('success', `Conta de "${u.name}" ${!u.active ? 'ativada' : 'desativada'}.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao alterar estado.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await onDeleteUser(deleteTarget.id);
      onNotify('success', `Operador "${deleteTarget.name}" eliminado.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao eliminar operador.');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-12">
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Gestão de Operadores de Loja
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Apenas o Administrador pode criar operadores de loja, definir a senha de acesso e gerir contas ativas.
          </p>
        </div>
        <button
          onClick={() => {
            setErrorMsg('');
            setIsModalOpen(true);
          }}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Novo Operador de Loja</span>
        </button>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {users.map((u) => (
          <div
            key={u.id}
            className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-sm shrink-0">
                  {u.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 text-sm truncate">{u.name}</p>
                  <p className="text-xs text-slate-500 truncate">{u.email}</p>
                </div>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                  u.active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {u.active ? 'Ativo' : 'Inativo'}
              </span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                  u.role === 'ADMINISTRADOR'
                    ? 'bg-indigo-100 text-indigo-800'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {u.role === 'ADMINISTRADOR' ? (
                  <Shield className="w-3.5 h-3.5" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                {u.role === 'ADMINISTRADOR' ? 'Administrador' : 'Operador de Loja'}
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setResetTarget(u);
                    setNewOpPassword('');
                    setNewOpPin('');
                  }}
                  className="p-2 bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-600 rounded-xl"
                  title="Alterar Senha / PIN"
                >
                  <KeyRound className="w-4 h-4" />
                </button>
                {u.role !== 'ADMINISTRADOR' && u.id !== currentUser.id && (
                  <>
                    <button
                      onClick={() => handleToggleActive(u)}
                      className="p-2 bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-600 rounded-xl"
                      title={u.active ? 'Desativar' : 'Ativar'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteTarget(u)}
                      className="p-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl"
                      title="Eliminar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <th className="py-4 px-6 font-bold">Utilizador</th>
                <th className="py-4 px-6 font-bold">Email / Acesso</th>
                <th className="py-4 px-6 font-bold text-center">Perfil de Permissão</th>
                <th className="py-4 px-6 font-bold text-center">Estado</th>
                <th className="py-4 px-6 font-bold text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="py-4 px-6 font-semibold text-slate-900">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-sm shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <span>{u.name}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-slate-600 font-medium">{u.email}</td>
                  <td className="py-4 px-6 text-center">
                    <span
                      className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold uppercase whitespace-nowrap ${
                        u.role === 'ADMINISTRADOR'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {u.role === 'ADMINISTRADOR' ? (
                        <Shield className="w-3.5 h-3.5" />
                      ) : (
                        <UserCheck className="w-3.5 h-3.5" />
                      )}
                      {u.role === 'ADMINISTRADOR' ? 'Administrador' : 'Operador de Loja'}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-center">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        u.active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {u.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => {
                          setResetTarget(u);
                          setNewOpPassword('');
                          setNewOpPin('');
                        }}
                        className="p-2 bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-indigo-600 rounded-xl transition-colors cursor-pointer"
                        title="Redefinir Senha / PIN"
                      >
                        <KeyRound className="w-4 h-4" />
                      </button>
                      {u.role !== 'ADMINISTRADOR' && u.id !== currentUser.id && (
                        <>
                          <button
                            onClick={() => handleToggleActive(u)}
                            className="p-2 bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-600 rounded-xl transition-colors cursor-pointer"
                            title={u.active ? 'Desativar Conta' : 'Ativar Conta'}
                          >
                            <Power className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(u)}
                            className="p-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl transition-colors cursor-pointer"
                            title="Eliminar"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Operator Modal (strictly 1 role option: Operador de Loja) */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Registar Novo Operador de Loja</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4"><p className="text-xs text-slate-500">Crie um acesso individual para o funcionário. Não utilize a sua própria senha de Administrador.</p>
              {errorMsg && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 font-medium">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Maria Operadora"
                  placeholder="Ex.: Maria António"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Email de acesso
                </label>
                <input
                  type="email"
                  required
                  placeholder="operador@loja.ao"
                  placeholder="Ex.: maria@loja.ao"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Senha de Acesso do Operador
                </label>
                <input
                  type="password"
                  required
                  placeholder="Crie uma senha com pelo menos 4 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  PIN de Recuperação (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Código secreto com pelo menos 4 caracteres (opcional)"
                  value={recoveryPin}
                  onChange={(e) => setRecoveryPin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Perfil Atribuído
                </label>
                <input
                  type="text"
                  disabled
                  value="Operador de Loja"
                  className="w-full bg-slate-100 border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-700 cursor-not-allowed"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Apenas a função de Operador de Loja está disponível para novos cadastros.
                </p>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'A criar...' : 'Criar Operador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Credentials Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base truncate pr-3">
                Atualizar Acesso: {resetTarget.name}
              </h3>
              <button onClick={() => setResetTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResetCredentials} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nova Senha (deixe em branco para manter)
                </label>
                <input
                  type="password"
                  placeholder="Mínimo 4 caracteres"
                  value={newOpPassword}
                  onChange={(e) => setNewOpPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Novo PIN de Recuperação (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Mínimo 4 caracteres"
                  value={newOpPin}
                  onChange={(e) => setNewOpPin(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Guardar Alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Eliminar Operador"
        message={`Tem certeza que deseja eliminar a conta do operador "${deleteTarget?.name}"?`}
        confirmLabel="Eliminar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
