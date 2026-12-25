import React, { useState } from 'react';
import { 
  ArrowLeftRight, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  CheckCircle2, 
  AlertCircle
} from 'lucide-react';
import { Product, Movement, StoreConfig, AppUser } from '../types';

interface MovementsProps {
  products: Product[];
  movements: Movement[];
  storeConfig: StoreConfig;
  currentUser: AppUser;
  onRegisterMovement: (data: {
    type: 'ENTRADA' | 'SAIDA';
    subType: string;
    productId: string;
    quantity: number;
    responsible: string;
    observation: string;
  }) => Promise<void>;
}

export const Movements: React.FC<MovementsProps> = ({
  products,
  movements,
  storeConfig,
  currentUser,
  onRegisterMovement
}) => {
  const [type, setType] = useState<'ENTRADA' | 'SAIDA'>('ENTRADA');
  const [subType, setSubType] = useState('Compra de mercadorias');
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [observation, setObservation] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const selectedProduct = products.find(p => p.id === productId);

  const entrySubTypes = [
    'Compra de mercadorias',
    'Reposição de estoque',
    'Devolução de cliente',
    'Entrada por ajuste'
  ];

  const exitSubTypes = [
    'Venda de produtos',
    'Devolução ao fornecedor',
    'Perdas ou produtos danificados',
    'Saída por ajuste'
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!productId) {
      setErrorMsg('Selecione um produto.');
      return;
    }

    if (quantity <= 0) {
      setErrorMsg('A quantidade deve ser superior a zero.');
      return;
    }

    if (type === 'SAIDA' && selectedProduct && selectedProduct.quantity < quantity) {
      setErrorMsg(`Estoque insuficiente! Disponível atual: ${selectedProduct.quantity} ${selectedProduct.unit}.`);
      return;
    }

    setSubmitting(true);
    try {
      await onRegisterMovement({
        type,
        subType,
        productId,
        quantity,
        responsible: `${currentUser.name} (${currentUser.role})`,
        observation
      });
      setSuccessMsg(`Movimentação de ${type} registada com sucesso! Estoque atualizado.`);
      setQuantity(1);
      setObservation('');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao processar movimentação.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredMovements = movements.filter(m => 
    m.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.productCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.subType.toLowerCase().includes(searchTerm.toLowerCase()) ||
    m.responsible.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: storeConfig.currency || 'Kz' }).format(val);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <h2 className="text-xl font-black text-slate-900">Movimentação de Estoque</h2>
        <p className="text-xs text-slate-500">Registe entradas e saídas de mercadorias. O sistema atualiza o estoque e valida os limites automaticamente.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form card */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs lg:col-span-1">
          <h3 className="font-bold text-slate-900 text-base mb-4 flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-emerald-600" />
            <span>Registar Nova Operação</span>
          </h3>

          {errorMsg && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Tipo de Movimentação</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setType('ENTRADA');
                    setSubType(entrySubTypes[0]);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    type === 'ENTRADA'
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <ArrowDownLeft className="w-4 h-4" /> ENTRADA
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('SAIDA');
                    setSubType(exitSubTypes[0]);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    type === 'SAIDA'
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4" /> SAÍDA
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Subtipo da Operação</label>
              <select
                value={subType}
                onChange={e => setSubType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
              >
                {(type === 'ENTRADA' ? entrySubTypes : exitSubTypes).map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Produto</label>
              <select
                value={productId}
                onChange={e => setProductId(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.name} (Disp: {p.quantity} {p.unit})
                  </option>
                ))}
              </select>
            </div>

            {selectedProduct && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Estoque Atual:</span>
                  <strong className="text-slate-900">{selectedProduct.quantity} {selectedProduct.unit}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Preço Unitário ({type === 'ENTRADA' ? 'Custo' : 'Venda'}):</span>
                  <strong className="text-emerald-600">{formatCurrency(type === 'ENTRADA' ? selectedProduct.costPrice : selectedProduct.sellingPrice)}</strong>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Quantidade</label>
              <input
                type="number"
                min="1"
                required
                value={quantity}
                onChange={e => setQuantity(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Observação / Referência</label>
              <textarea
                rows={2}
                placeholder="Ex: Fatura #1029 ou motivo do ajuste..."
                value={observation}
                onChange={e => setObservation(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={`w-full py-3 rounded-xl font-bold text-sm text-white shadow-md transition-all cursor-pointer ${
                type === 'ENTRADA' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20' : 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/20'
              }`}
            >
              {submitting ? 'A processar...' : `Confirmar ${type}`}
            </button>
          </form>
        </div>

        {/* Movements History Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs lg:col-span-2 overflow-hidden flex flex-col">
          <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Histórico de Movimentações</h3>
              <p className="text-xs text-slate-500">Registo completo e auditado de todas as entradas e saídas.</p>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                placeholder="Pesquisar movimentações..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full sm:w-64 bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                  <th className="py-3 px-4 font-bold">Data</th>
                  <th className="py-3 px-4 font-bold">Tipo</th>
                  <th className="py-3 px-4 font-bold">Produto</th>
                  <th className="py-3 px-4 font-bold text-center">Qtd</th>
                  <th className="py-3 px-4 font-bold text-right">Total</th>
                  <th className="py-3 px-4 font-bold">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMovements.length > 0 ? (
                  filteredMovements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-500">
                        {new Date(mov.date).toLocaleString('pt-AO')}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold uppercase ${
                          mov.type === 'ENTRADA' ? 'bg-emerald-100 text-emerald-800' : 'bg-purple-100 text-purple-800'
                        }`}>
                          {mov.type}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">{mov.subType}</span>
                      </td>
                      <td className="py-3 px-4">
                        <strong className="text-slate-900">{mov.productName}</strong>
                        <span className="block text-[10px] text-slate-400 font-mono">{mov.productCode}</span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-900">
                        {mov.type === 'ENTRADA' ? '+' : '-'}{mov.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900">
                        {formatCurrency(mov.totalValue)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {mov.responsible}
                        {mov.observation && <span className="block text-[10px] text-slate-400 italic">Obs: {mov.observation}</span>}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Nenhuma movimentação registada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
