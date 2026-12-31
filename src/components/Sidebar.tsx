import React from 'react';
import {
  LayoutDashboard,
  Store,
  Package,
  ArrowLeftRight,
  Tags,
  Truck,
  BarChart3,
  Users,
  BookOpen,
  CreditCard,
  ShieldCheck,
  MessageCircle,
  X,
} from 'lucide-react';
import { AppUser } from '../types';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  currentUser: AppUser;
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  lowStockCount: number;
  isPlatformAdmin?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  currentUser,
  isOpen,
  setIsOpen,
  lowStockCount,
  isPlatformAdmin = false,
}) => {
  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'config', label: 'Configuração da Loja', icon: Store, adminOnly: true },
    { id: 'inventory', label: 'Gestão de Estoque', icon: Package },
    { id: 'movements', label: 'Movimentação', icon: ArrowLeftRight },
    { id: 'categories', label: 'Categorias', icon: Tags },
    { id: 'suppliers', label: 'Fornecedores', icon: Truck },
    { id: 'reports', label: 'Relatórios', icon: BarChart3 },
    { id: 'users', label: 'Operadores & Acesso', icon: Users, adminOnly: true },
    { id: 'billing', label: 'Pagamentos & Manutenção', icon: CreditCard, adminOnly: true },
    { id: 'platform-customers', label: 'Gestão de clientes', icon: Users, platformOnly: true },
    { id: 'platform-payments', label: 'Gestão de pagamentos', icon: ShieldCheck, platformOnly: true },
    { id: 'support', label: 'Chat de suporte', icon: MessageCircle },
    { id: 'guide', label: 'Guia de Utilização', icon: BookOpen },
  ];

  const filteredItems = isPlatformAdmin
    ? menuItems.filter((item) => ['platform-customers', 'platform-payments', 'support'].includes(item.id))
    : menuItems.filter((item) => {
        if (item.adminOnly && currentUser.role !== 'ADMINISTRADOR') return false;
        if (item.platformOnly) return false;
        if (item.id === 'billing' && currentUser.isAccountOwner !== true) return false;
        return true;
      });

  const roleLabel = currentUser.role === 'ADMINISTRADOR' ? 'Administrador' : 'Operador de Loja';

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-xs lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      <aside
        className={`
          fixed top-0 bottom-0 left-0 z-50 w-72 max-w-[85vw] bg-slate-900 text-slate-100 flex flex-col transition-transform duration-300 ease-in-out
          lg:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        {/* Brand header */}
        <div className="h-16 sm:h-20 flex items-center justify-between px-5 border-b border-slate-800 bg-slate-950/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg shadow-emerald-500/20 text-slate-950 font-bold text-xl shrink-0">
              📦
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-base sm:text-lg tracking-wide text-white truncate">
                Estoque Pro
              </h1>
              <p className="text-[11px] text-emerald-400 font-medium truncate">Sistema Comercial</p>
            </div>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="lg:hidden min-h-11 min-w-11 inline-flex items-center justify-center text-slate-400 hover:text-white p-1.5 rounded-lg"
            aria-label="Fechar menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 overflow-y-auto py-5 px-3.5 space-y-1">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu Principal
          </div>
          {filteredItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setCurrentTab(item.id);
                  setIsOpen(false);
                }}
                className={`
                  w-full min-h-11 flex items-center gap-3 px-3.5 py-3 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer
                  ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }
                `}
              >
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.id === 'inventory' && lowStockCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-bold bg-amber-500 text-slate-950 rounded-full shrink-0">
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User profile footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40 shrink-0">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-sm shrink-0">
              {currentUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate">{currentUser.name}</p>
              <p className="text-xs text-emerald-400 font-medium truncate">{roleLabel}</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
