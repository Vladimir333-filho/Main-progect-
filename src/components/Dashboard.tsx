import React from 'react';
import {
  Package,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  DollarSign,
  ArrowUpRight,
  AlertOctagon,
  ArrowRight,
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
  Legend,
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
  onNavigate,
}) => {
  const totalProducts = products.length;
  const normalStock = products.filter((p) => p.status === 'OK').length;
  const lowStock = products.filter((p) => p.status === 'BAIXO').length;
  const outStock = products.filter((p) => p.status === 'FORA').length;

  const totalCostValue = products.reduce((sum, p) => sum + p.totalCost, 0);
  const totalSaleValue = products.reduce((sum, p) => sum + p.totalSale, 0);
  const potentialProfit = totalSaleValue - totalCostValue;

  const validMovements = movements.filter((m) => !m.reversed && !m.reversesId);
  const totalEntries = validMovements
    .filter((m) => m.type === 'ENTRADA')
    .reduce((sum, m) => sum + m.quantity, 0);
  const totalExits = validMovements
    .filter((m) => m.type === 'SAIDA')
    .reduce((sum, m) => sum + m.quantity, 0);

  // Category chart data
  const categoryMap: Record<string, { qty: number; cost: number; sale: number }> = {};
  products.forEach((p) => {
    if (!categoryMap[p.category]) {
      categoryMap[p.category] = { qty: 0, cost: 0, sale: 0 };
    }
    categoryMap[p.category].qty += p.quantity;
    categoryMap[p.category].cost += p.totalCost;
    categoryMap[p.category].sale += p.totalSale;
  });
  const categoryChartData = Object.keys(categoryMap).map((cat) => ({
    name: cat.length > 14 ? cat.slice(0, 14) + '…' : cat,
    quantidade: categoryMap[cat].qty,
    custo: categoryMap[cat].cost,
    venda: categoryMap[cat].sale,
  }));

  // Entries vs Exits by day
  const dateMap: Record<string, { entradas: number; saidas: number }> = {};
  [...validMovements].reverse().forEach((m) => {
    const day = new Date(m.date).toLocaleDateString('pt-AO', { day: '2-digit', month: '2-digit' });
    if (!dateMap[day]) dateMap[day] = { entradas: 0, saidas: 0 };
    if (m.type === 'ENTRADA') dateMap[day].entradas += m.quantity;
    else dateMap[day].saidas += m.quantity;
  });
  const movementChartData = Object.keys(dateMap)
    .slice(-10)
    .map((day) => ({
      dia: day,
      Entradas: dateMap[day].entradas,
      Saídas: dateMap[day].saidas,
    }));

  // Stock status chart data
  const statusChartData = [
    { name: 'Normal (OK)', value: normalStock, color: '#10b981' },
    { name: 'Baixo', value: lowStock, color: '#f59e0b' },
    { name: 'Esgotado', value: outStock, color: '#ef4444' },
  ].filter((item) => item.value > 0);

  const alertProducts = products.filter((p) => p.status === 'BAIXO' || p.status === 'FORA');

  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    const formatted = new Intl.NumberFormat('pt-AO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
    return `${formatted} ${storeConfig.currency || 'Kz'}`;
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-12">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-5 sm:p-7 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-emerald-500/20 to-transparent pointer-events-none" />
        <div className="relative z-10">
          <span className="inline-block bg-emerald-500/20 text-emerald-300 text-[11px] sm:text-xs font-semibold px-3 py-1 rounded-full border border-emerald-500/30 max-w-full truncate">
            Painel Comercial • {storeConfig.name}
          </span>
          <h2 className="text-xl sm:text-2xl md:text-3xl font-extrabold mt-3 tracking-tight">
            Gestão de Estoque & Operações
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm md:text-base mt-2 max-w-2xl leading-relaxed">
            Acompanhe em tempo real o estado do inventário, avaliação financeira, entradas, saídas e margens de lucro potenciais da sua loja.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row flex-wrap gap-2.5 sm:gap-3">
            <button
              onClick={() => onNavigate('movements')}
              className="bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition-all shadow-md shadow-emerald-500/20 flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4 shrink-0" /> Registar Movimentação
            </button>
            <button
              onClick={() => onNavigate('inventory')}
              className="bg-slate-800 hover:bg-slate-700 text-white font-semibold px-5 py-2.5 rounded-xl text-xs sm:text-sm transition-all border border-slate-700 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Package className="w-4 h-4 text-emerald-400 shrink-0" /> Consultar Produtos
            </button>
          </div>
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
              Total Produtos
            </p>
            <h3 className="text-2xl font-black text-slate-900 mt-1">{totalProducts}</h3>
            <p className="text-xs text-emerald-600 font-medium mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{normalStock} em estoque normal</span>
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
              Estoque Baixo
            </p>
            <h3 className="text-2xl font-black text-amber-600 mt-1">{lowStock}</h3>
            <p className="text-xs text-amber-700 font-medium mt-1 truncate">
              Abaixo do mínimo recomendado
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
              Sem Estoque
            </p>
            <h3 className="text-2xl font-black text-rose-600 mt-1">{outStock}</h3>
            <p className="text-xs text-rose-600 font-medium mt-1 truncate">
              Requer reposição urgente
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <XCircle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
              Valor ao Custo
            </p>
            <h3 className="text-lg sm:text-xl font-black text-slate-900 mt-1 break-words">
              {formatCurrency(totalCostValue)}
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-1 truncate">
              Investimento em armazém
            </p>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Secondary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
            Valor Potencial de Venda
          </p>
          <h3 className="text-lg sm:text-xl font-black text-emerald-600 mt-1 break-words">
            {formatCurrency(totalSaleValue)}
          </h3>
          <p className="text-xs text-slate-500 mt-1">Faturação prevista do inventário</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
            Margem de Lucro Potencial
          </p>
          <h3 className="text-lg sm:text-xl font-black text-indigo-600 mt-1 break-words">
            {formatCurrency(potentialProfit)}
          </h3>
          <p className="text-xs text-slate-500 mt-1">Lucro bruto estimado</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
            Total de Entradas
          </p>
          <h3 className="text-lg sm:text-xl font-black text-blue-600 mt-1">{totalEntries} un.</h3>
          <p className="text-xs text-slate-500 mt-1">Compras e reposições válidas</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">
            Total de Saídas
          </p>
          <h3 className="text-lg sm:text-xl font-black text-purple-600 mt-1">{totalExits} un.</h3>
          <p className="text-xs text-slate-500 mt-1">Vendas e baixas registadas</p>
        </div>
      </div>

      {/* Alerts Section */}
      {alertProducts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div className="flex items-start sm:items-center gap-3">
              <div className="p-2 bg-amber-500 text-slate-950 rounded-xl shrink-0">
                <AlertOctagon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  Alertas de Estoque Crítico
                </h3>
                <p className="text-xs text-amber-800">
                  Produtos que atingiram o limite mínimo ou esgotaram completamente.
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="self-start sm:self-auto text-xs font-bold text-amber-900 hover:text-amber-950 flex items-center gap-1 bg-amber-200/70 px-3 py-1.5 rounded-lg transition-colors shrink-0 cursor-pointer"
            >
              Ver Todos <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {alertProducts.slice(0, 6).map((prod) => (
              <div
                key={prod.id}
                className="bg-white p-3.5 rounded-xl border border-amber-200 shadow-xs flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <span className="text-[11px] font-mono font-bold text-slate-400 block truncate">
                    {prod.code}
                  </span>
                  <h4 className="font-semibold text-slate-900 text-sm truncate">{prod.name}</h4>
                  <p className="text-xs font-medium text-slate-600 mt-0.5">
                    Qtd:{' '}
                    <strong className={prod.quantity === 0 ? 'text-rose-600' : 'text-amber-600'}>
                      {prod.quantity} {prod.unit}
                    </strong>{' '}
                    (Mín: {prod.minQuantity})
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase shrink-0 ${
                    prod.status === 'FORA'
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {prod.status === 'FORA' ? 'Esgotado' : 'Baixo'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* Products by Category */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base mb-1">
            Volume de Produtos por Categoria
          </h3>
          <p className="text-xs text-slate-500 mb-4 sm:mb-6">
            Distribuição quantitativa do inventário atual
          </p>
          <div className="h-64 sm:h-72 w-full">
            {categoryChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      color: '#fff',
                      borderRadius: '12px',
                      border: 'none',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="quantidade" name="Quantidade" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs sm:text-sm text-center px-4">
                Cadastre produtos para visualizar a distribuição por categoria.
              </div>
            )}
          </div>
        </div>

        {/* Stock Status Pie Chart */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base mb-1">
            Situação Geral do Estoque
          </h3>
          <p className="text-xs text-slate-500 mb-4 sm:mb-6">
            Proporção de produtos normais, baixos e esgotados
          </p>
          <div className="h-64 sm:h-72 w-full flex items-center justify-center">
            {statusChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusChartData}
                    cx="50%"
                    cy="48%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {statusChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs sm:text-sm text-center px-4">
                Sem produtos cadastrados no momento.
              </div>
            )}
          </div>
        </div>

        {/* Entries & Exits Evolution */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base mb-1">
            Evolução de Entradas & Saídas
          </h3>
          <p className="text-xs text-slate-500 mb-4 sm:mb-6">
            Comparativo diário de movimentação de mercadorias
          </p>
          <div className="h-64 sm:h-72 w-full">
            {movementChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={movementChartData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="dia" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      color: '#fff',
                      borderRadius: '12px',
                      border: 'none',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="Entradas" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Saídas" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs sm:text-sm text-center px-4">
                Registe entradas e saídas para acompanhar a evolução.
              </div>
            )}
          </div>
        </div>

        {/* Financial Comparison by Category */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
          <h3 className="font-bold text-slate-900 text-sm sm:text-base mb-1">
            Valor Financeiro do Estoque ({storeConfig.currency})
          </h3>
          <p className="text-xs text-slate-500 mb-4 sm:mb-6">
            Custo de aquisição vs. valor potencial de venda por categoria
          </p>
          <div className="h-64 sm:h-72 w-full">
            {categoryChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    formatter={(val: any) => formatCurrency(Number(val))}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      color: '#fff',
                      borderRadius: '12px',
                      border: 'none',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="custo" name="Valor ao Custo" fill="#64748b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="venda" name="Potencial de Venda" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-xs sm:text-sm text-center px-4">
                Cadastre produtos para visualizar o comparativo financeiro.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
