import React from 'react';
import { 
  Package, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  DollarSign, 
  TrendingUp, 
  ArrowDownLeft, 
  ArrowUpRight,
  AlertOctagon,
  ArrowRight
} from 'lucide-react';
import { Product, Movement, StoreConfig } from '../types';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  PieChart, 
  Pie, 
  Cell, 
  CartesianGrid, 
  Legend 
} from 'recharts';

interface DashboardProps {
  products: Product[];
  movements: Movement[];
  storeConfig: StoreConfig;
  onNavigate: (tab: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  products,
  movements,
  storeConfig,
  onNavigate
}) => {
  // Calculations
  const totalProducts = products.length;
  const normalStock = products.filter(p => p.status === 'OK').length;
  const lowStock = products.filter(p => p.status === 'BAIXO').length;
  const outStock = products.filter(p => p.status === 'FORA').length;

  const totalCostValue = products.reduce((sum, p) => sum + p.totalCost, 0);
  const totalSaleValue = products.reduce((sum, p) => sum + p.totalSale, 0);
  const potentialProfit = totalSaleValue - totalCostValue;

  const totalEntries = movements.filter(m => m.type === 'ENTRADA').reduce((sum, m) => sum + m.quantity, 0);
  const totalExits = movements.filter(m => m.type === 'SAIDA').reduce((sum, m) => sum + m.quantity, 0);

  // Category chart data
  const categoryMap: { [key: string]: number } = {};
  products.forEach(p => {
    categoryMap[p.category] = (categoryMap[p.category] || 0) + p.quantity;
  });
  const categoryChartData = Object.keys(categoryMap).map(cat => ({
    name: cat,
    quantidade: categoryMap[cat]
  }));

  // Stock status chart data
  const statusChartData = [
    { name: 'Normal (OK)', value: normalStock, color: '#10b981' },
    { name: 'Baixo', value: lowStock, color: '#f59e0b' },
    { name: 'Sem Estoque', value: outStock, color: '#ef4444' },
  ];

  // Alerts products
  const alertProducts = products.filter(p => p.status === 'BAIXO' || p.status === 'FORA');

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: storeConfig.currency || 'Kz' }).format(val);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-emerald-500/20 to-transparent pointer-events-none" />
        <div className="relative z-10">
          <span className="bg-emerald-500/20 text-emerald-300 text-xs font-semibold px-3 py-1 rounded-full border border-emerald-500/30">
            Painel Comercial Ativo • {storeConfig.name}
          </span>
          <h2 className="text-2xl md:text-3xl font-extrabold mt-3 tracking-tight">
            Gestão de Estoque & Operações
          </h2>
          <p className="text-slate-300 text-sm md:text-base mt-2 max-w-2xl">
            Acompanhe em tempo real o estado do inventário, avaliação financeira, entradas, saídas e margens de lucro potenciais da sua loja.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              onClick={() => onNavigate('movements')}
              className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm transition-all shadow-md shadow-emerald-500/20 flex items-center gap-2"
            >
              <ArrowUpRight className="w-4 h-4" /> Registar Movimentação
            </button>
            <button
              onClick={() => onNavigate('inventory')}
              className="bg-slate-800 hover:bg-slate-700 text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-all border border-slate-700 flex items-center gap-2"
            >
              <Package className="w-4 h-4 text-emerald-400" /> Consultar Produtos
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Products */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Produtos</p>
            <h3 className="text-2xl font-black text-slate-900 mt-1">{totalProducts}</h3>
            <p className="text-xs text-emerald-600 font-medium mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {normalStock} em estoque normal
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
        </div>

        {/* Low Stock */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Estoque Baixo</p>
            <h3 className="text-2xl font-black text-amber-600 mt-1">{lowStock}</h3>
            <p className="text-xs text-amber-700 font-medium mt-1">Abaixo do mínimo recomendado</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
        </div>

        {/* Out of stock */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Sem Estoque (Esgotados)</p>
            <h3 className="text-2xl font-black text-rose-600 mt-1">{outStock}</h3>
            <p className="text-xs text-rose-600 font-medium mt-1">Requer reposição urgente</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="w-6 h-6" />
          </div>
        </div>

        {/* Total Cost Value */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Valor ao Custo</p>
            <h3 className="text-xl font-black text-slate-900 mt-1">{formatCurrency(totalCostValue)}</h3>
            <p className="text-xs text-slate-500 font-medium mt-1">Investimento em armazém</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Secondary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Valor Potencial de Venda</p>
          <h3 className="text-xl font-black text-emerald-600 mt-1">{formatCurrency(totalSaleValue)}</h3>
          <p className="text-xs text-slate-500 mt-1">Faturação prevista do inventário</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Margem de Lucro Potencial</p>
          <h3 className="text-xl font-black text-indigo-600 mt-1">{formatCurrency(potentialProfit)}</h3>
          <p className="text-xs text-slate-500 mt-1">Lucro bruto estimado</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Total de Entradas</p>
          <h3 className="text-xl font-black text-blue-600 mt-1">{totalEntries} un.</h3>
          <p className="text-xs text-slate-500 mt-1">Em todas as compras e entradas</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Total de Saídas</p>
          <h3 className="text-xl font-black text-purple-600 mt-1">{totalExits} un.</h3>
          <p className="text-xs text-slate-500 mt-1">Em vendas e saídas registadas</p>
        </div>
      </div>

      {/* Alerts Section */}
      {alertProducts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500 text-slate-950 rounded-xl">
                <AlertOctagon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">Alertas de Estoque Crítico</h3>
                <p className="text-xs text-amber-800">Produtos que atingiram o limite mínimo ou esgotaram completamente.</p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs font-bold text-amber-900 hover:text-amber-950 flex items-center gap-1 bg-amber-200/60 px-3 py-1.5 rounded-lg transition-colors"
            >
              Ver Todos <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {alertProducts.slice(0, 6).map(prod => (
              <div key={prod.id} className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-400">{prod.code}</span>
                  <h4 className="font-semibold text-slate-900 text-sm truncate max-w-[180px]">{prod.name}</h4>
                  <p className="text-xs font-medium text-slate-600 mt-0.5">
                    Qtd: <strong className={prod.quantity === 0 ? 'text-rose-600' : 'text-amber-600'}>{prod.quantity} {prod.unit}</strong> (Mín: {prod.minQuantity})
                  </p>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                  prod.status === 'FORA' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'
                }`}>
                  {prod.status === 'FORA' ? 'Esgotado' : 'Baixo'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Products by Category */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <h3 className="font-bold text-slate-900 text-base mb-1">Volume de Produtos por Categoria</h3>
          <p className="text-xs text-slate-500 mb-6">Distribuição quantitativa do inventário atual</p>
          <div className="h-72 w-full">
            {categoryChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={12} />
                  <YAxis stroke="#64748b" fontSize={12} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: '#0f172a', color: '#fff', borderRadius: '12px', border: 'none' }}
                  />
                  <Bar dataKey="quantidade" fill="#10b981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                Sem dados suficientes
              </div>
            )}
          </div>
        </div>

        {/* Stock Status Pie Chart */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
          <h3 className="font-bold text-slate-900 text-base mb-1">Situação Geral do Estoque</h3>
          <p className="text-xs text-slate-500 mb-6">Proporção de produtos normais, baixos e esgotados</p>
          <div className="h-72 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={100}
                  paddingAngle={4}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {statusChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
