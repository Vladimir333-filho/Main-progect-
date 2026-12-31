import React from 'react';
import { Menu, Shield, UserCheck, Bell, Store as StoreIcon, LogOut, BellRing } from 'lucide-react';
import { AccountStore, AppUser, StoreConfig } from '../types';

interface NavbarProps {
  setSidebarOpen: (open: boolean) => void;
  currentUser: AppUser;
  onLogout: () => void;
  storeConfig: StoreConfig;
  lowStockCount: number;
  onNavigate: (tab: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  availableStores: AccountStore[];
  onSwitchStore: (storeId: string) => void;
  activeStoreId: string;
  onCreateStore: (name: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  setSidebarOpen,
  currentUser,
  onLogout,
  storeConfig,
  lowStockCount,
  onNavigate,
  onNotify,
  availableStores,
  onSwitchStore,
  activeStoreId,
  onCreateStore,
}) => {
  const requestPushPermission = () => {
    if (!('Notification' in window)) {
      onNotify('info', 'O seu navegador não suporta Notificações Push nativas.');
      return;
    }
    if (Notification.permission === 'granted') {
      new Notification('Gestão de Estoque Pro', {
        body:
          lowStockCount > 0
            ? `Atenção: existem ${lowStockCount} produto(s) com stock baixo ou esgotado.`
            : 'Notificações Push já estão ativas e a monitorizar o seu estoque.',
        icon: '/icon.svg',
      });
      onNotify('success', 'Notificações Push já estão ativas!');
      return;
    }
    Notification.requestPermission().then((permission) => {
      if (permission === 'granted') {
        new Notification('Gestão de Estoque Pro', {
          body: 'Notificações Push ativadas! Receberá alertas de stock baixo em tempo real.',
          icon: '/icon.svg',
        });
        onNotify('success', 'Notificações Push ativadas com sucesso!');
      } else {
        onNotify('error', 'Permissão de notificações recusada pelo navegador.');
      }
    });
  };

  const roleLabel = currentUser.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador';

  return (
    <header className="h-16 sm:h-20 bg-white border-b border-slate-200 sticky top-0 z-30 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shadow-xs">
      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
        <button
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden p-2 min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          aria-label="Abrir menu"
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <StoreIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md truncate">
              {storeConfig.name} ({storeConfig.currency})
            </span>
          </div>
          <h2 className="hidden min-[400px]:block text-sm sm:text-lg font-bold text-slate-900 truncate mt-0.5">
            Gestão Comercial & Estoque
          </h2>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {availableStores.length > 1 && (
          <label className="min-h-11 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-1.5 sm:px-2 py-1.5 text-xs font-semibold text-slate-700">
            <StoreIcon className="h-4 w-4 text-emerald-600" />
            <span className="hidden sm:inline">Loja</span>
            <select
              value={activeStoreId}
              onChange={(event) => onSwitchStore(event.target.value)}
              className="max-w-[68px] sm:max-w-[180px] bg-transparent outline-none cursor-pointer"
              aria-label="Selecionar loja"
            >
              {availableStores.map((store) => (
                <option key={store.id} value={store.id}>{store.name}</option>
              ))}
            </select>
          </label>
        )}
        {currentUser.role === 'ADMINISTRADOR' && (
          <button
            type="button"
            onClick={() => {
              const name = window.prompt('Nome da nova loja:');
              if (name !== null) onCreateStore(name);
            }}
            className="p-2 min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold whitespace-nowrap"
            title="Adicionar outra loja à mesma conta"
          >
            + <span className="hidden sm:inline">Nova loja</span>
          </button>
        )}
        {/* Push Notification button */}
        <button
          onClick={requestPushPermission}
          className="p-2 min-h-11 min-w-11 sm:px-3 sm:py-2 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 rounded-xl transition-colors flex items-center justify-center sm:justify-start gap-1.5 text-xs font-bold cursor-pointer"
          title="Ativar Notificações Push"
        >
          <BellRing className="w-4 h-4 shrink-0" />
          <span className="hidden xl:inline">Notificações Push</span>
        </button>

        {/* Low stock alert badge */}
        {lowStockCount > 0 && (
          <button
            onClick={() => onNavigate('inventory')}
            className="hidden md:flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="whitespace-nowrap">{lowStockCount} alerta(s)</span>
          </button>
        )}

        {/* Current user badge & Logout */}
        <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-100 p-1 sm:p-1.5 rounded-2xl border border-slate-200">
          <div className="flex items-center gap-1.5 sm:gap-2 px-1.5 sm:px-2">
            {currentUser.role === 'ADMINISTRADOR' ? (
              <Shield className="w-4 h-4 text-indigo-600 shrink-0" />
            ) : (
              <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <div className="hidden sm:block text-left max-w-[120px]">
              <p className="text-xs font-bold text-slate-900 leading-tight truncate">
                {currentUser.name}
              </p>
              <p className="text-[10px] font-semibold text-slate-500 uppercase truncate">
                {roleLabel}
              </p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="p-2 min-h-11 min-w-11 inline-flex items-center justify-center bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl transition-colors shadow-xs cursor-pointer"
            title="Terminar Sessão"
            aria-label="Terminar Sessão"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
