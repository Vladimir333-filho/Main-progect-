import React from 'react';
import { Menu, Shield, UserCheck, Bell, Store as StoreIcon, LogOut, BellRing } from 'lucide-react';
import { AppUser, StoreConfig } from '../types';

interface NavbarProps {
  setSidebarOpen: (open: boolean) => void;
  currentUser: AppUser;
  onLogout: () => void;
  storeConfig: StoreConfig;
  lowStockCount: number;
  onNavigate: (tab: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  setSidebarOpen,
  currentUser,
  onLogout,
  storeConfig,
  lowStockCount,
  onNavigate
}) => {
  const requestPushPermission = () => {
    if ('Notification' in window) {
      Notification.requestPermission().then(permission => {
        if (permission === 'granted') {
          new Notification('Gestão de Estoque Pro', {
            body: 'Notificações Push ativadas com sucesso! Receberá alertas de stock baixo.',
            icon: '/favicon.ico'
          });
        } else {
          alert('Permissão de notificações recusada pelo navegador.');
        }
      });
    } else {
      alert('O seu navegador não suporta Notificações Push.');
    }
  };

  return (
    <header className="h-20 bg-white border-b border-slate-200 sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between shadow-xs">
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        <button 
          onClick={() => setSidebarOpen(true)}
          className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition-colors flex-shrink-0"
          aria-label="Abrir menu"
        >
          <Menu className="w-6 h-6" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <StoreIcon className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md truncate max-w-[150px] sm:max-w-xs">
              {storeConfig.name} ({storeConfig.currency})
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">Gestão Comercial & Estoque</h2>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-4 flex-shrink-0">
        {/* Push Notification button */}
        <button
          onClick={requestPushPermission}
          className="p-2.5 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 text-xs font-bold"
          title="Ativar Notificações Push"
        >
          <BellRing className="w-4 h-4" />
          <span className="hidden md:inline">Notificações Push</span>
        </button>

        {/* Low stock alert badge */}
        {lowStockCount > 0 && (
          <button 
            onClick={() => onNavigate('inventory')}
            className="hidden md:flex items-center gap-2 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-amber-100 transition-colors"
          >
            <Bell className="w-4 h-4 text-amber-600 animate-bounce" />
            <span>{lowStockCount} alerta(s) de estoque</span>
          </button>
        )}

        {/* Current user badge & Logout */}
        <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
          <div className="flex items-center gap-2 px-2.5 py-1">
            {currentUser.role === 'ADMINISTRADOR' ? <Shield className="w-4 h-4 text-indigo-600" /> : <UserCheck className="w-4 h-4 text-emerald-600" />}
            <div className="hidden sm:block text-left">
              <p className="text-xs font-bold text-slate-900 leading-none">{currentUser.name}</p>
              <p className="text-[10px] font-semibold text-slate-500 uppercase">{currentUser.role}</p>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="p-2 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl transition-colors shadow-xs"
            title="Terminar Sessão"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
