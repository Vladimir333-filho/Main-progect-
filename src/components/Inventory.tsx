import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Upload,
  Download,
  X,
  Eye,
  ArrowUpDown,
} from 'lucide-react';
import { Product, Category, StoreConfig, AppUser } from '../types';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { ConfirmModal } from './ConfirmModal';

interface InventoryProps {
  products: Product[];
  categories: Category[];
  storeConfig: StoreConfig;
  currentUser: AppUser;
  onAddProduct: (product: Partial<Product>) => Promise<void>;
  onEditProduct: (id: string, product: Partial<Product>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onImportProducts: (products: Partial<Product>[]) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const Inventory: React.FC<InventoryProps> = ({
  products,
  categories,
  storeConfig,
  currentUser,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onImportProducts,
  onNotify,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'quantity' | 'sellingPrice'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: categories[0]?.name || 'Geral',
    description: '',
    unit: 'Un',
    purchaseUnits: [] as { name: string; factor: number }[],
    saleUnits: [] as { name: string; factor: number }[],
    pricingMode: 'MARGIN' as 'MARGIN' | 'MANUAL',
    sellingPrice: 0,
    quantity: 0,
    minQuantity: 5,
    costPrice: 0,
    profitMargin: storeConfig.defaultProfitMargin,
  });

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory, selectedStatus]);

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setFormData({
      code: 'REF-' + Math.floor(100 + Math.random() * 900),
      name: '',
      category: categories[0]?.name || 'Geral',
      description: '',
      unit: 'Un',
      purchaseUnits: [],
      saleUnits: [],
      pricingMode: 'MARGIN',
      sellingPrice: 0,
      quantity: 0,
      minQuantity: 5,
      costPrice: 0,
      profitMargin: storeConfig.defaultProfitMargin,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (prod: Product) => {
    setEditingProduct(prod);
    setFormData({
      code: prod.code,
      name: prod.name,
      category: prod.category,
      description: prod.description || '',
      unit: prod.unit || 'Un',
      purchaseUnits: prod.purchaseUnits || [],
      saleUnits: prod.saleUnits || [],
      pricingMode: prod.pricingMode || 'MARGIN',
      sellingPrice: prod.sellingPrice || 0,
      quantity: prod.quantity,
      minQuantity: prod.minQuantity,
      costPrice: prod.costPrice,
      profitMargin: prod.profitMargin,
    });
    setIsModalOpen(true);
  };

  const calculatedSellingPrice = formData.pricingMode === 'MANUAL'
    ? Number(formData.sellingPrice) || 0
    : Number((formData.costPrice * (1 + formData.profitMargin / 100)).toFixed(2));
  const calculatedMargin = formData.pricingMode === 'MANUAL'
    ? (formData.costPrice > 0 ? ((calculatedSellingPrice / formData.costPrice) - 1) * 100 : 0)
    : formData.profitMargin;
  const estimatedUnitProfit = calculatedSellingPrice - formData.costPrice;
  const updateUnitOption = (kind: 'purchaseUnits' | 'saleUnits', index: number, patch: Partial<{ name: string; factor: number }>) => {
    const next = [...formData[kind]];
    next[index] = { ...next[index], ...patch };
    if (kind === 'purchaseUnits') setFormData({ ...formData, purchaseUnits: next });
    else setFormData({ ...formData, saleUnits: next });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) { onNotify('error', 'Informe o nome do produto.'); return; }
    if ([...formData.purchaseUnits, ...formData.saleUnits].some((u) => !u.name.trim() || !Number.isFinite(u.factor) || u.factor <= 0)) { onNotify('error', 'Em cada embalagem, informe o nome e o número de unidades base por embalagem (maior que zero).'); return; }
    setSaving(true);
    try {
      if (editingProduct) {
        await onEditProduct(editingProduct.id, { ...formData, sellingPrice: calculatedSellingPrice, profitMargin: calculatedMargin });
        onNotify('success', `Produto ${formData.name} atualizado com sucesso.`);
      } else {
        await onAddProduct({ ...formData, sellingPrice: calculatedSellingPrice, profitMargin: calculatedMargin });
        onNotify('success', `Produto ${formData.name} cadastrado com sucesso.`);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao guardar produto.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await onDeleteProduct(deleteTarget.id);
      onNotify('success', `Produto ${deleteTarget.name} arquivado. O histórico foi preservado.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao arquivar produto.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const toggleSort = (field: 'name' | 'code' | 'quantity' | 'sellingPrice') => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const filteredProducts = useMemo(() => {
    const filtered = products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.code.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = !selectedCategory || p.category === selectedCategory;
      const matchesStatus = !selectedStatus || p.status === selectedStatus;
      return matchesSearch && matchesCategory && matchesStatus;
    });

    return [...filtered].sort((a, b) => {
      const valA = a[sortBy];
      const valB = b[sortBy];
      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortDir === 'asc' ? valA - valB : valB - valA;
      }
      return sortDir === 'asc'
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });
  }, [products, searchTerm, selectedCategory, selectedStatus, sortBy, sortDir]);

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    const formatted = new Intl.NumberFormat('pt-AO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
    return `${formatted} ${storeConfig.currency || 'Kz'}`;
  };

  const exportToExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      filteredProducts.map((p) => ({
        Código: p.code,
        'Nome do Produto': p.name,
        Categoria: p.category,
        Unidade: p.unit,
        Quantidade: p.quantity,
        'Qtd Mínima': p.minQuantity,
        'Preço Custo': p.costPrice,
        'Margem (%)': p.profitMargin,
        'Preço Venda': p.sellingPrice,
        'Total Custo': p.totalCost,
        'Total Venda': p.totalSale,
        Estado: p.status,
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Estoque');
    XLSX.writeFile(wb, 'gestao_estoque_pro.xlsx');
    onNotify('success', 'Planilha Excel exportada com sucesso.');
  };

  const exportToCSV = () => {
    const csv = Papa.unparse(
      filteredProducts.map((p) => ({
        Código: p.code,
        'Nome do Produto': p.name,
        Categoria: p.category,
        Unidade: p.unit,
        Quantidade: p.quantity,
        'Qtd Mínima': p.minQuantity,
        'Preço Custo': p.costPrice,
        'Margem (%)': p.profitMargin,
        'Preço Venda': p.sellingPrice,
        Estado: p.status,
      }))
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gestao_estoque_pro.csv';
    link.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Ficheiro CSV exportado com sucesso.');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const mapRows = (rows: any[]) =>
      rows
        .filter((row) => row['Código'] || row['code'] || row['Nome do Produto'] || row['name'])
        .map((row: any) => ({
          code: row['Código'] || row['code'] || 'REF-' + Math.floor(Math.random() * 10000),
          name: row['Nome do Produto'] || row['name'] || 'Produto Sem Nome',
          category: row['Categoria'] || row['category'] || 'Geral',
          unit: row['Unidade'] || row['unit'] || 'Un',
          quantity: Number(row['Quantidade'] || row['quantity'] || 0),
          minQuantity: Number(row['Qtd Mínima'] || row['minQuantity'] || 5),
          costPrice: Number(row['Preço Custo'] || row['costPrice'] || 100),
          profitMargin: Number(row['Margem (%)'] || row['profitMargin'] || storeConfig.defaultProfitMargin),
        }));

    const fileExt = file.name.split('.').pop()?.toLowerCase();
    if (fileExt === 'csv') {
      Papa.parse(file, {
        header: true,
        complete: async (results) => {
          try {
            const imported = mapRows(results.data as any[]);
            await onImportProducts(imported);
            onNotify('success', `${imported.length} produto(s) importado(s) via CSV.`);
          } catch (err: any) {
            onNotify('error', err.message || 'Erro ao importar ficheiro CSV.');
          }
        },
      });
    } else {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const bstr = evt.target?.result;
          const wb = XLSX.read(bstr, { type: 'binary' });
          const wsname = wb.SheetNames[0];
          const ws = wb.Sheets[wsname];
          const data = XLSX.utils.sheet_to_json(ws);
          const imported = mapRows(data as any[]);
          await onImportProducts(imported);
          onNotify('success', `${imported.length} produto(s) importado(s) via Excel.`);
        } catch (err: any) {
          onNotify('error', err.message || 'Erro ao importar ficheiro Excel.');
        }
      };
      reader.readAsBinaryString(file);
    }
    e.target.value = '';
  };

  const statusBadge = (status: Product['status']) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase whitespace-nowrap ${
        status === 'OK'
          ? 'bg-emerald-100 text-emerald-800'
          : status === 'BAIXO'
          ? 'bg-amber-100 text-amber-800'
          : 'bg-rose-100 text-rose-800'
      }`}
    >
      {status === 'OK' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
      {status === 'BAIXO' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
      {status === 'FORA' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
      {status}
    </span>
  );

  return (
    <div className="space-y-5 sm:space-y-6 pb-12">
      {/* Header actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Gestão de Estoque & Produtos
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Cadastre, edite e controle o inventário completo da loja com cálculo automático de margens.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
          <label className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors border border-slate-300">
            <Upload className="w-4 h-4 text-slate-600 shrink-0" />
            <span className="truncate">Importar</span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileUpload} className="hidden" />
          </label>

          <button
            onClick={exportToExcel}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors border border-slate-300 cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Excel</span>
          </button>

          <button
            onClick={exportToCSV}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors border border-slate-300 cursor-pointer"
          >
            <Download className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>CSV</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="col-span-2 sm:col-span-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Novo Produto</span>
          </button>
        </div>
      </div>

      {/* Filters & search bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Pesquisar nome ou código..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          />
        </div>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-700 cursor-pointer"
        >
          <option value="">Todas as Categorias</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-700 cursor-pointer"
        >
          <option value="">Todos os Estados</option>
          <option value="OK">Normal (OK)</option>
          <option value="BAIXO">Estoque Baixo</option>
          <option value="FORA">Esgotado (Fora)</option>
        </select>

        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [f, d] = e.target.value.split(':') as any;
            setSortBy(f);
            setSortDir(d);
          }}
          className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-700 cursor-pointer"
        >
          <option value="name:asc">Ordenar: Nome (A-Z)</option>
          <option value="name:desc">Ordenar: Nome (Z-A)</option>
          <option value="quantity:asc">Menor Quantidade</option>
          <option value="quantity:desc">Maior Quantidade</option>
          <option value="sellingPrice:desc">Maior Preço de Venda</option>
          <option value="code:asc">Código (A-Z)</option>
        </select>
      </div>

      {/* Mobile Cards View */}
      <div className="md:hidden space-y-3">
        {paginatedProducts.length > 0 ? (
          paginatedProducts.map((prod) => (
            <div
              key={prod.id}
              className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-[11px] font-bold text-slate-400 block">
                    {prod.code} • {prod.category}
                  </span>
                  <h3 className="font-bold text-slate-900 text-sm break-words">{prod.name}</h3>
                </div>
                {statusBadge(prod.status)}
              </div>

              <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Estoque</span>
                  <strong className="text-slate-900">
                    {prod.quantity} {prod.unit}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">P. Custo</span>
                  <span className="font-medium text-slate-700">{formatCurrency(prod.costPrice)}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">P. Venda</span>
                  <strong className="text-emerald-600">{formatCurrency(prod.sellingPrice)}</strong>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-slate-500">
                  Total Venda: <strong className="text-slate-900">{formatCurrency(prod.totalSale)}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setDetailProduct(prod)}
                    className="p-2 bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-600 rounded-xl"
                    title="Detalhes"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleOpenEdit(prod)}
                    className="p-2 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-xl"
                    title="Editar"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {currentUser.role === 'ADMINISTRADOR' && (
                    <button
                      onClick={() => setDeleteTarget(prod)}
                      className="p-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl"
                      title="Arquivar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="bg-white p-10 rounded-2xl border border-slate-200 text-center text-slate-400 text-sm">
            Nenhum produto encontrado.
          </div>
        )}
      </div>

      {/* Desktop Products Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <th className="py-4 px-4 font-bold whitespace-nowrap cursor-pointer" onClick={() => toggleSort('code')}>
                  <span className="inline-flex items-center gap-1">Código <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-4 px-4 font-bold cursor-pointer" onClick={() => toggleSort('name')}>
                  <span className="inline-flex items-center gap-1">Produto <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-4 px-4 font-bold whitespace-nowrap">Categoria</th>
                <th className="py-4 px-4 font-bold text-center whitespace-nowrap cursor-pointer" onClick={() => toggleSort('quantity')}>
                  <span className="inline-flex items-center gap-1">Qtd Atual <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-4 px-4 font-bold text-right whitespace-nowrap">P. Custo</th>
                <th className="py-4 px-4 font-bold text-right whitespace-nowrap cursor-pointer" onClick={() => toggleSort('sellingPrice')}>
                  <span className="inline-flex items-center gap-1">P. Venda <ArrowUpDown className="w-3 h-3" /></span>
                </th>
                <th className="py-4 px-4 font-bold text-right whitespace-nowrap">Total Venda</th>
                <th className="py-4 px-4 font-bold text-center whitespace-nowrap">Estado</th>
                <th className="py-4 px-4 font-bold text-center whitespace-nowrap">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedProducts.length > 0 ? (
                paginatedProducts.map((prod) => (
                  <tr key={prod.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-600 whitespace-nowrap">
                      {prod.code}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900 min-w-[180px]">
                      {prod.name}
                      {prod.description && (
                        <span className="block text-xs text-slate-400 font-normal line-clamp-1">
                          {prod.description}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg text-xs font-medium">
                        {prod.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span className="font-bold text-slate-900">{prod.quantity}</span>
                      <span className="text-xs text-slate-500 ml-1">{prod.unit}</span>
                      <span className="block text-[10px] text-slate-400">Mín: {prod.minQuantity}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-medium text-slate-700 whitespace-nowrap">
                      {formatCurrency(prod.costPrice)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-emerald-600 whitespace-nowrap">
                      {formatCurrency(prod.sellingPrice)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                      {formatCurrency(prod.totalSale)}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {statusBadge(prod.status)}
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setDetailProduct(prod)}
                          className="p-1.5 bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-600 rounded-lg transition-colors cursor-pointer"
                          title="Consultar Detalhes"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(prod)}
                          className="p-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-lg transition-colors cursor-pointer"
                          title="Editar"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {currentUser.role === 'ADMINISTRADOR' && (
                          <button
                            onClick={() => setDeleteTarget(prod)}
                            className="p-1.5 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Eliminar"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400 text-sm">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Página <strong className="text-slate-800">{currentPage}</strong> de{' '}
            <strong className="text-slate-800">{totalPages}</strong> ({filteredProducts.length} produtos)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={currentPage === 1}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white disabled:opacity-50 cursor-pointer"
            >
              Anterior
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white disabled:opacity-50 cursor-pointer"
            >
              Seguinte
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden animate-fadeIn my-auto">
            <div className="bg-slate-900 px-5 sm:px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingProduct ? 'Editar Produto' : 'Cadastrar Novo Produto'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-xs text-sky-900"><strong>Antes de começar:</strong> os campos com * são necessários. O stock é movimentado separadamente para manter o histórico auditável; o produto novo começa com quantidade zero.</div>
              <div className="border-b border-slate-200 pb-2"><h4 className="text-sm font-bold text-slate-900">1. Identificação do produto</h4><p className="text-xs text-slate-500">Código, nome, categoria e unidade usada para contar o estoque.</p></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Código / Referência
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: AGUA-500 (pode manter o código sugerido)"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Nome do Produto
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: Água mineral 500 ml"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Categoria
                  </label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
                  >
                    {categories.length > 0 ? (
                      categories.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                        </option>
                      ))
                    ) : (
                      <option value="Geral">Geral</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Unidade base *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: garrafa, kg, litro, unidade"
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Quantidade Atual
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={formData.quantity}
                    readOnly
                    disabled
                    className="w-full bg-slate-100 border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">{editingProduct ? 'O saldo só muda através de movimentos registados.' : 'O produto começa com stock zero. Registe a primeira entrada no módulo de Movimentos.'}</p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Quantidade Mínima
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={formData.minQuantity}
                    onChange={(e) => setFormData({ ...formData, minQuantity: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Preço de Custo por {formData.unit || 'unidade'} ({storeConfig.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.costPrice}
                    onChange={(e) => setFormData({ ...formData, costPrice: Number(e.target.value) })}
                    readOnly={Boolean(editingProduct)}
                    disabled={Boolean(editingProduct)}
                    className="w-full bg-slate-100 border border-slate-300 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 disabled:cursor-not-allowed"
                  />
                  {editingProduct && <p className="mt-1 text-[11px] text-slate-500">O custo registado no stock não pode ser alterado na ficha do produto.</p>}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Como definir o preço?</label>
                  <select value={formData.pricingMode} onChange={(e) => setFormData({ ...formData, pricingMode: e.target.value as 'MARGIN' | 'MANUAL' })} className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium">
                    <option value="MARGIN">Definir margem de lucro</option>
                    <option value="MANUAL">Definir preço de venda</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    {formData.pricingMode === 'MARGIN' ? 'Margem pretendida (%)' : 'Preço de venda pretendido (' + storeConfig.currency + ')'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.pricingMode === 'MARGIN' ? formData.profitMargin : formData.sellingPrice}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      if (formData.pricingMode === 'MARGIN') setFormData({ ...formData, profitMargin: value });
                      else setFormData({ ...formData, sellingPrice: value });
                    }}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>
              </div>

              <div className="border-b border-slate-200 pb-2"><h4 className="text-sm font-bold text-slate-900">2. Embalagens de compra e venda</h4><p className="text-xs text-slate-500">Opcional. Uma grade com 24 garrafas deve ter nome “grade” e fator 24. Não use o preço neste campo.</p></div>
              <div className="rounded-xl border border-slate-200 p-4 space-y-4">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Unidades e embalagens</h4>
                  <p className="text-[11px] text-slate-500">O estoque é contado na unidade base. Ex.: uma grade contém 24 garrafas; escreva “grade” e fator “24”. Se não usa pacotes, não adicione formatos.</p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-700">Unidades de compra</span><button type="button" onClick={() => setFormData({ ...formData, purchaseUnits: [...formData.purchaseUnits, { name: '', factor: 1 }] })} className="text-xs font-bold text-emerald-700">+ Adicionar embalagem</button></div>
                  {formData.purchaseUnits.map((option, index) => <div key={'purchase-' + index} className="grid grid-cols-[1fr_100px_auto] gap-2"><input aria-label="Nome da embalagem de compra" placeholder="Ex.: Grade, saco, caixa" value={option.name} onChange={(e) => updateUnitOption('purchaseUnits', index, { name: e.target.value })} className="min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"/><input aria-label="Quantidade por embalagem de compra" type="number" min="0.000001" step="any" value={option.factor} onChange={(e) => updateUnitOption('purchaseUnits', index, { factor: Number(e.target.value) })} className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 text-xs"/><button type="button" onClick={() => setFormData({ ...formData, purchaseUnits: formData.purchaseUnits.filter((_, i) => i !== index) })} className="px-2 text-rose-600" aria-label="Remover embalagem de compra">×</button></div>)}
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-700">Unidades de venda</span><button type="button" onClick={() => setFormData({ ...formData, saleUnits: [...formData.saleUnits, { name: '', factor: 1 }] })} className="text-xs font-bold text-emerald-700">+ Adicionar formato</button></div>
                  {formData.saleUnits.map((option, index) => <div key={'sale-' + index} className="grid grid-cols-[1fr_100px_auto] gap-2"><input aria-label="Nome da unidade de venda" placeholder="Ex.: Grade, garrafa, prato" value={option.name} onChange={(e) => updateUnitOption('saleUnits', index, { name: e.target.value })} className="min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"/><input aria-label="Unidades base por formato de venda" type="number" min="0.000001" step="any" value={option.factor} onChange={(e) => updateUnitOption('saleUnits', index, { factor: Number(e.target.value) })} className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-2 text-xs"/><button type="button" onClick={() => setFormData({ ...formData, saleUnits: formData.saleUnits.filter((_, i) => i !== index) })} className="px-2 text-rose-600" aria-label="Remover formato de venda">×</button></div>)}
                  {formData.saleUnits.length > 0 && <p className="text-[11px] text-slate-500">Preço de cada formato é calculado pela quantidade base × preço de venda da unidade base.</p>}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  placeholder="Ex.: Marca, tamanho, cor ou outras características do produto."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2 text-xs text-emerald-900">
                <div className="flex justify-between gap-3"><span className="font-semibold">Preço de venda por {formData.unit || 'unidade'}:</span><strong className="text-base text-emerald-700">{formatCurrency(calculatedSellingPrice)}</strong></div>
                <div className="flex justify-between gap-3"><span>Lucro estimado por {formData.unit || 'unidade'}:</span><strong>{formatCurrency(estimatedUnitProfit)}</strong></div>
                <div className="flex justify-between gap-3"><span>Margem real sobre o custo:</span><strong>{calculatedMargin.toFixed(2)}%</strong></div>
                <div className="flex justify-between gap-3 border-t border-emerald-200 pt-2"><span>Lucro estimado no stock atual:</span><strong>{formatCurrency(estimatedUnitProfit * formData.quantity)}</strong></div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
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
                  {saving ? 'A guardar...' : editingProduct ? 'Guardar Alterações' : 'Cadastrar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Details Modal */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">Detalhes do Produto</h3>
              <button onClick={() => setDetailProduct(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-bold text-slate-400">{detailProduct.code}</span>
                  <h4 className="text-lg font-black text-slate-900">{detailProduct.name}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{detailProduct.category}</p>
                </div>
                {statusBadge(detailProduct.status)}
              </div>

              {detailProduct.description && (
                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  {detailProduct.description}
                </p>
              )}

              {(detailProduct.purchaseUnits?.length || detailProduct.saleUnits?.length) ? (
                <div className="rounded-xl border border-slate-200 p-3 text-xs space-y-2">
                  <strong className="text-slate-800">Embalagens configuradas</strong>
                  {detailProduct.purchaseUnits?.map((item, index) => <p key={'dp-' + index} className="text-slate-600">Compra: {item.name} = {item.factor} {detailProduct.unit}</p>)}
                  {detailProduct.saleUnits?.map((item, index) => <p key={'ds-' + index} className="text-slate-600">Venda: {item.name} = {item.factor} {detailProduct.unit} · {formatCurrency(item.factor * detailProduct.sellingPrice)}</p>)}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-slate-500 block">Quantidade Atual</span>
                  <strong className="text-slate-900 text-sm">
                    {detailProduct.quantity} {detailProduct.unit}
                  </strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-slate-500 block">Estoque Mínimo</span>
                  <strong className="text-slate-900 text-sm">
                    {detailProduct.minQuantity} {detailProduct.unit}
                  </strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-slate-500 block">Preço de Custo</span>
                  <strong className="text-slate-900 text-sm">{formatCurrency(detailProduct.costPrice)}</strong>
                </div>
                <div className="p-3 bg-emerald-50 rounded-xl">
                  <span className="text-emerald-700 block">Preço de Venda ({detailProduct.profitMargin}%)</span>
                  <strong className="text-emerald-700 text-sm">{formatCurrency(detailProduct.sellingPrice)}</strong>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl">
                  <span className="text-slate-500 block">Valor Total ao Custo</span>
                  <strong className="text-slate-900 text-sm">{formatCurrency(detailProduct.totalCost)}</strong>
                </div>
                <div className="p-3 bg-indigo-50 rounded-xl">
                  <span className="text-indigo-700 block">Valor Total de Venda</span>
                  <strong className="text-indigo-700 text-sm">{formatCurrency(detailProduct.totalSale)}</strong>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setDetailProduct(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Arquivar Produto"
        message={`Tem certeza que deseja arquivar "${deleteTarget?.name}" (${deleteTarget?.code})? O produto sairá do catálogo, mas os movimentos e relatórios anteriores serão preservados. O stock deve estar a zero.`}
        confirmLabel="Arquivar Produto"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
