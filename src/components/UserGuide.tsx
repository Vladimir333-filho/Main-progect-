import React from 'react';
import { BookOpen, Store, Package, ArrowLeftRight, BarChart3, Users } from 'lucide-react';

export const UserGuide: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="bg-slate-900 text-white rounded-2xl p-6 sm:p-8 shadow-xl">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="p-3 bg-emerald-500 text-slate-950 rounded-2xl shrink-0">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black">
              Guia de Utilização - Gestão de Estoque Pro
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm mt-1">
              Manual completo para utilização profissional do sistema comercial.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center shrink-0 text-base">
            1
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <Store className="w-5 h-5 text-emerald-600 shrink-0" /> Configuração da Loja
            </h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Aceda ao módulo <strong>Configuração da Loja</strong> (exclusivo do Administrador) para definir o nome da empresa, localização, responsável, contacto, moeda padrão (<strong>Kz</strong>) e margem de lucro padrão.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center shrink-0 text-base">
            2
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600 shrink-0" /> Cadastro de Categorias & Produtos
            </h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Cadastre as <strong>Categorias</strong> e depois adicione produtos na <strong>Gestão de Estoque</strong>. O sistema calcula automaticamente o preço de venda, valor ao custo, valor potencial de venda e estado (OK, BAIXO ou FORA).
            </p>
          </div>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center shrink-0 text-base">
            3
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-emerald-600 shrink-0" /> Movimentação de Estoque
            </h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Registe compras (Entradas) e vendas para diferentes clientes (Saídas) no módulo <strong>Movimentação</strong>, indicando o nome do cliente ou fatura em Observação. Caso precise corrigir um registo, utilize a opção <strong>Estorno</strong> com auditoria.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center shrink-0 text-base">
            4
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600 shrink-0" /> Operadores & Recuperação de Senha
            </h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              O Administrador pode cadastrar novos <strong>Operadores de Loja</strong> definindo senha e PIN de recuperação. Em caso de esquecimento de senha, utilize <em>"Esqueceu a senha?"</em> no ecrã inicial.
            </p>
          </div>
        </div>

        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center shrink-0 text-base">
            5
          </div>
          <div className="space-y-1.5 min-w-0">
            <h3 className="font-bold text-slate-900 text-base sm:text-lg flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-600 shrink-0" /> Relatórios & Exportação
            </h3>
            <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
              Consulte o <strong>Dashboard</strong> e filtre por período no módulo <strong>Relatórios</strong> para exportar instantaneamente em <strong>PDF, Excel ou CSV</strong>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
