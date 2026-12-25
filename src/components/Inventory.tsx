import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  FileSpreadsheet, 
  Trash2, 
  Edit3, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Filter,
  Upload,
  Download,
  X
} from 'lucide-react';
import { Product, Category, StoreConfig, AppUser } from '../types';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';

interface InventoryProps {
  products: Product[];
  categories: Category[];
  storeConfig: StoreConfig;
  currentUser: AppUser;
  onAddProduct: (product: Partial<Product>) => Promise<void>;
  onEditProduct: (id: string, product: Partial<Product>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onImportProducts: (products: Partial<Product>[]) => Promise<void>;
}

export const Inventory: React.FC<InventoryProps> = ({
  products,
  categories,
  storeConfig,
  currentUser,
  onAddProduct,
  onEditProduct,
  onDeleteProduct,
  onImportProducts
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form state
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: categories[0]?.name || 'Geral',
    description: '',
    unit: 'Un',
    quantity: 0,
    minQuantity: 5,
    costPrice: 0,
    profitMargin: storeConfig.defaultProfitMargin
  });

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setFormData({
      code: 'REF-' + Math.floor(100 + Math.random() * 900),
      name: '',
      category: categories[0]?.name || 'Geral',
      description: '',
      unit: 'Un',
      quantity: 10,
      minQuantity: 5,
      costPrice: 100,
      profitMargin: storeConfig.defaultProfitMargin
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
      quantity: prod.quantity,
      minQuantity: prod.minQuantity,
      costPrice: prod.costPrice,
      profitMargin: prod.profitMargin
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingProduct) {
        await onEditProduct(editingProduct.id, formData);
      } else {
        await onAddProduct(formData);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      alert(err.message || 'Erro ao guardar produto.');
    }
  };

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                            p.code.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = !selectedCategory || p.category === selectedCategory;
      const matchesStatus = !selectedStatus || p.status === selectedStatus;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [products, searchTerm, selectedCategory, selectedStatus]);

  // Pagination
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: storeConfig.currency || 'Kz' }).format(val);
  };

  // Export to Excel
  const exportToExcel = () => {
    const ws = XLSX.utils.json_to_sheet(filteredProducts.map(p => ({
      'Código': p.code,
      'Nome do Produto': p.name,
      'Categoria': p.category,
      'Unidade': p.unit,
      'Quantidade': p.quantity,
      'Qtd Mínima': p.minQuantity,
      'Preço Custo': p.costPrice,
      'Margem (%)': p.profitMargin,
      'Preço Venda': p.sellingPrice,
      'Total Custo': p.totalCost,
      'Total Venda': p.totalSale,
      'Estado': p.status
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Estoque");
    XLSX.writeFile(wb, "gestao_estoque_pro.xlsx");
  };

  // Import from Excel or CSV
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileExt = file.name.split('.').pop()?.toLowerCase();
    if (fileExt === 'csv') {
      Papa.parse(file, {
        header: true,
        complete: async (results) => {
          const imported = results.data.map((row: any) => ({
            code: row['Código'] || row['code'] || 'REF-' + Math.floor(Math.random() * 1000),
            name: row['Nome do Produto'] || row['name'] || 'Produto Sem Nome',
            category: row['Categoria'] || row['category'] || 'Geral',
            unit: row['Unidade'] || row['unit'] || 'Un',
            quantity: Number(row['Quantidade'] || row['quantity'] || 0),
            minQuantity: Number(row['Qtd Mínima'] || row['minQuantity'] || 5),
            costPrice: Number(row['Preço Custo'] || row['costPrice'] || 100),
            profitMargin: Number(row['Margem (%)'] || row['profitMargin'] || storeConfig.defaultProfitMargin)
          }));
          await onImportProducts(imported);
          alert('Produtos importados com sucesso!');
        }
      });
    } else {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws);
        const imported = data.map((row: any) => ({
          code: row['Código'] || row['code'] || 'REF-' + Math.floor(Math.random() * 1000),
          name: row['Nome do Produto'] || row['name'] || 'Produto Sem Nome',
          category: row['Categoria'] || row['category'] || 'Geral',
          unit: row['Unidade'] || row['unit'] || 'Un',
          quantity: Number(row['Quantidade'] || row['quantity'] || 0),
          minQuantity: Number(row['Qtd Mínima'] || row['minQuantity'] || 5),
          costPrice: Number(row['Preço Custo'] || row['costPrice'] || 100),
          profitMargin: Number(row['Margem (%)'] || row['profitMargin'] || storeConfig.defaultProfitMargin)
        }));
        await onImportProducts(imported);
        alert('Produtos importados com sucesso!');
      };
      reader.readAsBinaryString(file);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900">Gestão de Estoque & Produtos</h2>
          <p className="text-xs text-slate-500">Cadastre, edite e controle o inventário completo da sua loja com cálculo automático de margens.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer transition-colors border border-slate-300">
            <Upload className="w-4 h-4 text-slate-600" />
            <span>Importar Excel/CSV</span>
            <input type="file" accept=".xlsx, .xls, .csv" onChange={handleFileUpload} className="hidden" />
          </label>

          <button
            onClick={exportToExcel}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 transition-colors border border-slate-300"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Exportar Excel</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Produto</span>
          </button>
        </div>
      </div>

      {/* Filters and search bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
          <input
            type="text"
            placeholder="Pesquisar por nome ou código..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
          />
        </div>

        <div>
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-700 cursor-pointer"
          >
            <option value="">Todas as Categorias</option>
            {categories.map(c => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        </div>

        <div>
          <select
            value={selectedStatus}
            onChange={e => setSelectedStatus(e.target.value)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium text-slate-700 cursor-pointer"
          >
            <option value="">Todos os Estados</option>
            <option value="OK">Normal (OK)</option>
            <option value="BAIXO">Estoque Baixo</option>
            <option value="FORA">Esgotado (Fora)</option>
          </select>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <th className="py-4 px-4 font-bold">Código</th>
                <th className="py-4 px-4 font-bold">Produto</th>
                <th className="py-4 px-4 font-bold">Categoria</th>
                <th className="py-4 px-4 font-bold text-center">Qtd Atual</th>
                <th className="py-4 px-4 font-bold text-right">P. Custo</th>
                <th className="py-4 px-4 font-bold text-right">P. Venda</th>
                <th className="py-4 px-4 font-bold text-right">Total Venda</th>
                <th className="py-4 px-4 font-bold text-center">Estado</th>
                <th className="py-4 px-4 font-bold text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedProducts.length > 0 ? (
                paginatedProducts.map((prod) => (
                  <tr key={prod.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs font-bold text-slate-600">{prod.code}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {prod.name}
                      {prod.description && <span className="block text-xs text-slate-400 font-normal">{prod.description}</span>}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-lg text-xs font-medium">
                        {prod.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span className="font-bold text-slate-900">{prod.quantity}</span>
                      <span className="text-xs text-slate-500 ml-1">{prod.unit}</span>
                      <span className="block text-[10px] text-slate-400">Mín: {prod.minQuantity}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-medium text-slate-700">{formatCurrency(prod.costPrice)}</td>
                    <td className="py-3.5 px-4 text-right font-bold text-emerald-600">{formatCurrency(prod.sellingPrice)}</td>
                    <td className="py-3.5 px-4 text-right font-semibold text-slate-900">{formatCurrency(prod.totalSale)}</td>
                    <td className="py-3.5 px-4 text-center">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold uppercase ${
                        prod.status === 'OK' ? 'bg-emerald-100 text-emerald-800' :
                        prod.status === 'BAIXO' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {prod.status === 'OK' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {prod.status === 'BAIXO' && <AlertTriangle className="w-3.5 h-3.5" />}
                        {prod.status === 'FORA' && <XCircle className="w-3.5 h-3.5" />}
                        {prod.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          onClick={() => handleOpenEdit(prod)}
                          className="p-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-lg transition-colors"
                          title="Editar"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {currentUser.role === 'ADMINISTRADOR' && (
                          <button
                            onClick={async () => {
                              if (confirm(`Tem certeza que deseja eliminar o produto ${prod.name}?`)) {
                                await onDeleteProduct(prod.id);
                              }
                            }}
                            className="p-1.5 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-lg transition-colors"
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

        {/* Pagination footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-200 flex items-center justify-between bg-slate-50">
            <span className="text-xs text-slate-500">
              Mostrando página <strong className="text-slate-800">{currentPage}</strong> de <strong className="text-slate-800">{totalPages}</strong> ({filteredProducts.length} produtos)
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(p - 1, 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                onClick={() => setCurrentPage(p => Math.min(p + 1, totalPages))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white disabled:opacity-50"
              >
                Seguinte
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">{editingProduct ? 'Editar Produto' : 'Cadastrar Novo Produto'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Código / Referência</label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={e => setFormData({ ...formData, code: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Nome do Produto</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Categoria</label>
                  <select
                    value={formData.category}
                    onChange={e => setFormData({ ...formData, category: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium cursor-pointer"
                  >
                    {categories.length > 0 ? (
                      categories.map(c => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))
                    ) : (
                      <option value="Geral">Geral</option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Unidade de Medida</label>
                  <input
                    type="text"
                    required
                    value={formData.unit}
                    onChange={e => setFormData({ ...formData, unit: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Quantidade Inicial</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formData.quantity}
                    onChange={e => setFormData({ ...formData, quantity: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Quantidade Mínima</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={formData.minQuantity}
                    onChange={e => setFormData({ ...formData, minQuantity: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Preço de Custo ({storeConfig.currency})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.costPrice}
                    onChange={e => setFormData({ ...formData, costPrice: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Margem de Lucro (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    required
                    value={formData.profitMargin}
                    onChange={e => setFormData({ ...formData, profitMargin: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Descrição</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              {/* Preview calculated selling price */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between text-xs text-emerald-900">
                <div>
                  <p className="font-bold">Preço de Venda Calculado:</p>
                  <p className="text-[11px] text-emerald-700">Custo + Margem de {formData.profitMargin}%</p>
                </div>
                <div className="text-lg font-black text-emerald-700">
                  {formatCurrency(formData.costPrice * (1 + formData.profitMargin / 100))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20"
                >
                  {editingProduct ? 'Guardar Alterações' : 'Cadastrar Produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
