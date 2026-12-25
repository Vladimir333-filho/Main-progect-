import React from 'react';
import { BookOpen, CheckCircle2, ArrowRight, Store, Package, ArrowLeftRight, BarChart3, Users } from 'lucide-react';

export const UserGuide: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div className="bg-slate-900 text-white rounded-2xl p-8 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-emerald-500 text-slate-950 rounded-2xl">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-black">Guia de Utilização - Gestão de Estoque Pro</h2>
            <p className="text-slate-300 text-sm mt-1">Manual completo para utilização profissional do sistema comercial.</p>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* Step 1 */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center flex-shrink-0 text-base">
            1
          </div>
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <Store className="w-5 h-5 text-emerald-600" /> Configuração da Loja
            </h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Aceda ao módulo <strong>Configuração da Loja</strong> para definir o nome da empresa, localização, responsável, contacto, moeda padrão (ex: MZN) e margem de lucro padrão. A margem definida será aplicada automaticamente ao calcular o preço de venda dos novos produtos.
            </p>
          </div>
        </div>

        {/* Step 2 */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center flex-shrink-0 text-base">
            2
          </div>
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <Package className="w-5 h-5 text-emerald-600" /> Cadastro de Categorias & Produtos
            </h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Primeiro cadastre as <strong>Categorias</strong> (ex: Bebidas, Mercearia). Em seguida, no módulo <strong>Gestão de Estoque</strong>, clique em "Novo Produto" para preencher o código, nome, quantidade inicial, quantidade mínima e preço de custo. O sistema calcula automaticamente o preço de venda e o estado (OK, Baixo ou Fora).
            </p>
          </div>
        </div>

        {/* Step 3 */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center flex-shrink-0 text-base">
            3
          </div>
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <ArrowLeftRight className="w-5 h-5 text-emerald-600" /> Movimentação de Estoque (Entradas e Saídas)
            </h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              No módulo <strong>Movimentação</strong>, registe compras (Entradas) que aumentam o estoque ou vendas/perdas (Saídas) que diminuem o estoque. O sistema impede automaticamente saídas superiores ao estoque disponível e atualiza o Dashboard em tempo real.
            </p>
          </div>
        </div>

        {/* Step 4 */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex gap-4">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 font-black flex items-center justify-center flex-shrink-0 text-base">
            4
          </div>
          <div className="space-y-2">
            <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-emerald-600" /> Relatórios & Dashboard
            </h3>
            <p className="text-slate-600 text-sm leading-relaxed">
              Acompanhe indicadores consolidados no <strong>Dashboard</strong>. Utilize o módulo de <strong>Relatórios</strong> para gerar análises financeiras, de estoque baixo ou de movimentações, exportando instantaneamente em Excel ou PDF.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
