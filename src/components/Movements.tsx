import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  Search,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { Product, Movement, StoreConfig, ProductUnitOption } from '../types';
import { ConfirmModal } from './ConfirmModal';

interface MovementsProps {
  products: Product[];
  movements: Movement[];
  storeConfig: StoreConfig;
  onRegisterMovement: (data: {
    type: 'ENTRADA' | 'SAIDA';
    subType: string;
    productId: string;
    quantity: number;
    transactionQuantity?: number;
    transactionUnit?: string;
    unitPrice?: number;
    observation: string;
  }) => Promise<void>;
  onReverseMovement: (id: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const Movements: React.FC<MovementsProps> = ({
  products,
  movements,
  storeConfig,
  onRegisterMovement,
  onReverseMovement,
  onNotify,
}) => {
  const [type, setType] = useState<'ENTRADA' | 'SAIDA'>('ENTRADA');
  const [subType, setSubType] = useState('Compra de mercadorias');
  const [productId, setProductId] = useState(products[0]?.id || '');
  const [quantity, setQuantity] = useState(1);
  const [entryUnitCost, setEntryUnitCost] = useState(Number(products[0]?.costPrice || 0));
  const [transactionUnit, setTransactionUnit] = useState('');
  const [observation, setObservation] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | 'ENTRADA' | 'SAIDA'>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [reverseTarget, setReverseTarget] = useState<Movement | null>(null);
  const [reversing, setReversing] = useState(false);
  const reversalInProgress = useRef(false);

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === productId)) {
      setProductId(products[0].id);
      setTransactionUnit('');
    }
  }, [products, productId]);

  const selectedProduct = products.find((p) => p.id === productId);
  useEffect(() => {
    if (selectedProduct) setEntryUnitCost(Number(selectedProduct.costPrice) || 0);
  }, [selectedProduct?.id]);
  const availableUnits: ProductUnitOption[] = selectedProduct
    ? [{ name: selectedProduct.unit, factor: 1 }, ...((type === 'ENTRADA' ? selectedProduct.purchaseUnits : selectedProduct.saleUnits) || [])]
    : [];
  const selectedUnit = availableUnits.find((item) => item.name === transactionUnit) || availableUnits[0];
  const stockQuantity = quantity * (selectedUnit?.factor || 1);
  const transactionPrice = selectedProduct
    ? (type === 'ENTRADA' ? entryUnitCost : selectedProduct.sellingPrice) * (selectedUnit?.factor || 1)
    : 0;

  const entrySubTypes = [
    'Compra de mercadorias',
    'Reposição de estoque',
    'Devolução de cliente',
    'Entrada por ajuste',
  ];

  const exitSubTypes = [
    'Venda de produtos',
    'Devolução ao fornecedor',
    'Perdas ou produtos danificados',
    'Saída por ajuste',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!productId) {
      setErrorMsg('Cadastre ou selecione um produto primeiro.');
      return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      setErrorMsg('A quantidade deve ser superior a zero.');
      return;
    }

    if (type === 'SAIDA' && selectedProduct && selectedProduct.quantity < stockQuantity) {
      setErrorMsg(
        `Estoque insuficiente! Disponível atual: ${selectedProduct.quantity} ${selectedProduct.unit}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await onRegisterMovement({
        type,
        subType,
        productId,
        quantity: stockQuantity,
        transactionQuantity: quantity,
        transactionUnit: selectedUnit?.name || selectedProduct?.unit || '',
        unitPrice: transactionPrice,
        observation,
      });
      setSuccessMsg(`Movimentação de ${type} registada com sucesso!`);
      onNotify('success', `${type} de ${quantity} ${selectedUnit?.name || selectedProduct?.unit || 'un.'} registada com sucesso.`);
      setQuantity(1);
      setTransactionUnit('');
      setObservation('');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao processar movimentação.');
      onNotify('error', err.message || 'Erro ao processar movimentação.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReverse = async () => {
    if (!reverseTarget || reversalInProgress.current) return;
    // A ref is updated synchronously, preventing two clicks before React rerenders.
    reversalInProgress.current = true;
    setReversing(true);
    try {
      await onReverseMovement(reverseTarget.id);
      onNotify('success', `Estorno da operação ${reverseTarget.productName} efetuado com sucesso.`);
      setReverseTarget(null);
    } catch (err: any) {
      onNotify('error', err.message || 'Não foi possível estornar a movimentação.');
    } finally {
      reversalInProgress.current = false;
      setReversing(false);
    }
  };

  const filteredMovements = movements.filter((m) => {
    const matchesSearch =
      m.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.productCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.subType.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.responsible.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (m.observation || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = !typeFilter || m.type === typeFilter;
    return matchesSearch && matchesType;
  });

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
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <h2 className="text-lg sm:text-xl font-black text-slate-900">Movimentação de Estoque</h2>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
          Registe entradas e vendas para clientes. O sistema atualiza o estoque, valida limites e mantém histórico auditado com opção de estorno.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        {/* Form card */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs lg:col-span-1 self-start">
          <h3 className="font-bold text-slate-900 text-base mb-4 flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Registar Nova Operação</span>
          </h3>

          {errorMsg && (
            <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-start gap-2 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4"><div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900">Escolha <strong>Entrada</strong> quando a mercadoria chega à loja. Escolha <strong>Saída</strong> quando vende, devolve ou retira produtos do estoque.</div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Tipo de Movimentação
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setType('ENTRADA');
                    setSubType(entrySubTypes[0]);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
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
                  className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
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
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Motivo da operação
              </label>
              <select
                value={subType}
                onChange={(e) => setSubType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
              >
                {(type === 'ENTRADA' ? entrySubTypes : exitSubTypes).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Produto a movimentar
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                disabled={products.length === 0}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer disabled:opacity-60"
              >
                {products.length > 0 ? (
                  products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} - {p.name} (Disp: {p.quantity} {p.unit})
                    </option>
                  ))
                ) : (
                  <option value="">Nenhum produto cadastrado</option>
                )}
              </select>
            </div>

            {selectedProduct && type === 'ENTRADA' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Custo de aquisição por {selectedProduct.unit} ({storeConfig.currency || 'Kz'})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={entryUnitCost}
                  onChange={(e) => setEntryUnitCost(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
                <p className="text-[11px] text-slate-500 mt-1">Introduza o custo real desta compra. O valor por embalagem será calculado pela conversão configurada.</p>
              </div>
            )}

            {selectedProduct && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between gap-2"><span className="text-slate-500">Stock disponível:</span><strong className="text-slate-900">{selectedProduct.quantity} {selectedProduct.unit}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Unidade selecionada:</span><strong>{selectedUnit?.name || selectedProduct.unit} ({selectedUnit?.factor || 1} {selectedProduct.unit})</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Preço por formato:</span><strong className="text-emerald-600">{formatCurrency(transactionPrice)}</strong></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Quantidade convertida:</span><strong>{stockQuantity} {selectedProduct.unit}</strong></div>
                <div className="flex justify-between gap-2 pt-1 border-t border-slate-200"><span className="text-slate-500">Total estimado:</span><strong className="text-slate-900">{formatCurrency(quantity * transactionPrice)}</strong></div>
              </div>
            )}

            {selectedProduct && availableUnits.length > 1 && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">Em que formato {type === 'ENTRADA' ? 'recebeu' : 'retirou/vendeu'} o produto?</label><p className="text-[11px] text-slate-500 mb-1">Escolha a embalagem configurada no cadastro do produto.</p>
                <select value={selectedUnit?.name || ''} onChange={(e) => setTransactionUnit(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium">
                  {availableUnits.map((item, index) => <option key={item.name + index} value={item.name}>{item.name} — {item.factor} {selectedProduct.unit}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Quantidade ({selectedUnit?.name || selectedProduct?.unit || 'un.'})
              </label>
              <input type="number" min="0.000001" step="any" required value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"/>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Referência ou observação (opcional)
              </label>
              <textarea
                rows={2}
                placeholder="Ex.: Cliente João Manuel; fatura FT-001; motivo da perda."
                value={observation}
                onChange={(e) => setObservation(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || products.length === 0}
              className={`w-full py-3 rounded-xl font-bold text-sm text-white shadow-md transition-all cursor-pointer disabled:opacity-50 ${
                type === 'ENTRADA'
                  ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                  : 'bg-purple-600 hover:bg-purple-700 shadow-purple-600/20'
              }`}
            >
              {submitting ? 'A processar...' : `Confirmar ${type}`}
            </button>
          </form>
        </div>

        {/* Movements History */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs lg:col-span-2 overflow-hidden flex flex-col">
          <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Histórico de Movimentações</h3>
              <p className="text-xs text-slate-500">
                Registo auditado de entradas, vendas e estornos.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="">Todos os Tipos</option>
                <option value="ENTRADA">Entradas</option>
                <option value="SAIDA">Saídas</option>
              </select>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Pesquisar..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full sm:w-48 bg-slate-50 border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {filteredMovements.length > 0 ? (
              filteredMovements.map((mov) => (
                <div key={mov.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 block">
                        {new Date(mov.date).toLocaleString('pt-AO')}
                      </span>
                      <strong className="text-sm text-slate-900 block truncate">
                        {mov.productName}
                      </strong>
                      <span className="text-[11px] text-slate-500">{mov.subType}</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 ${
                        mov.type === 'ENTRADA'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      {mov.type === 'ENTRADA' ? '+' : '-'}
                      {mov.transactionQuantity ?? mov.quantity} {mov.transactionUnit || ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-slate-600 truncate pr-2">Resp: {mov.responsible}</span>
                    <strong className="text-slate-900 shrink-0">{formatCurrency(mov.totalValue)}</strong>
                  </div>
                  {mov.observation && (
                    <p className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded-lg">
                      Obs: {mov.observation}
                    </p>
                  )}
                  <div className="flex justify-end">
                    {mov.reversed ? (
                      <span className="text-[11px] font-semibold text-slate-400">Estornado</span>
                    ) : !mov.reversesId ? (
                      <button
                        onClick={() => setReverseTarget(mov)}
                        className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-lg inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Estornar
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            ) : (
              <div className="p-10 text-center text-slate-400 text-xs">
                Nenhuma movimentação registada.
              </div>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Data</th>
                  <th className="py-3 px-4 font-bold whitespace-nowrap">Tipo</th>
                  <th className="py-3 px-4 font-bold">Produto</th>
                  <th className="py-3 px-4 font-bold text-center whitespace-nowrap">Qtd</th>
                  <th className="py-3 px-4 font-bold text-right whitespace-nowrap">Total</th>
                  <th className="py-3 px-4 font-bold">Responsável / Obs</th>
                  <th className="py-3 px-4 font-bold text-center whitespace-nowrap">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredMovements.length > 0 ? (
                  filteredMovements.map((mov) => (
                    <tr key={mov.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 font-medium text-slate-500 whitespace-nowrap">
                        {new Date(mov.date).toLocaleString('pt-AO')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-bold uppercase ${
                            mov.type === 'ENTRADA'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}
                        >
                          {mov.type}
                        </span>
                        <span className="block text-[10px] text-slate-400 mt-0.5">{mov.subType}</span>
                      </td>
                      <td className="py-3 px-4">
                        <strong className="text-slate-900">{mov.productName}</strong>
                        <span className="block text-[10px] text-slate-400 font-mono">
                          {mov.productCode}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-bold text-slate-900 whitespace-nowrap">
                        {mov.type === 'ENTRADA' ? '+' : '-'}
                        {mov.transactionQuantity ?? mov.quantity} {mov.transactionUnit || ''}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(mov.totalValue)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {mov.responsible}
                        {mov.observation && (
                          <span className="block text-[10px] text-slate-400 italic">
                            Obs: {mov.observation}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {mov.reversed ? (
                          <span className="text-[11px] font-semibold text-slate-400">Estornado</span>
                        ) : !mov.reversesId ? (
                          <button
                            onClick={() => setReverseTarget(mov)}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg font-bold inline-flex items-center gap-1 cursor-pointer"
                            title="Estornar movimentação"
                          >
                            <RotateCcw className="w-3 h-3" /> Estornar
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      Nenhuma movimentação registada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(reverseTarget)}
        title="Confirmar Estorno"
        message={`Deseja estornar esta ${reverseTarget?.type} de ${reverseTarget?.quantity} un. do produto "${reverseTarget?.productName}"? Será criado um lançamento inverso no histórico de auditoria.`}
        confirmLabel="Confirmar Estorno"
        variant="primary"
        isConfirming={reversing}
        onConfirm={handleConfirmReverse}
        onCancel={() => { if (!reversing) setReverseTarget(null); }}
      />
    </div>
  );
};
