import React, { useState } from 'react';
import { Tags, Plus, Trash2, Edit3, Package, X, Eye } from 'lucide-react';
import { Category, Product, AppUser } from '../types';
import { ConfirmModal } from './ConfirmModal';

interface CategoriesProps {
  categories: Category[];
  products: Product[];
  currentUser: AppUser;
  onAddCategory: (category: { name: string; description: string }) => Promise<void>;
  onEditCategory: (id: string, category: { name: string; description: string }) => Promise<void>;
  onDeleteCategory: (id: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const Categories: React.FC<CategoriesProps> = ({
  categories,
  products,
  currentUser,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
  onNotify,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [viewCategory, setViewCategory] = useState<Category | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  const handleOpenAdd = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (cat: Category) => {
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingCategory) {
        await onEditCategory(editingCategory.id, { name, description });
        onNotify('success', `Categoria "${name}" atualizada.`);
      } else {
        await onAddCategory({ name, description });
        onNotify('success', `Categoria "${name}" criada.`);
      }
      setIsModalOpen(false);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao guardar categoria.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await onDeleteCategory(deleteTarget.id);
      onNotify('success', `Categoria "${deleteTarget.name}" eliminada.`);
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao eliminar categoria.');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-12">
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900">Gestão de Categorias</h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Organize os produtos em categorias para facilitar a navegação, relatórios e filtros.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nova Categoria</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const catProducts = products.filter((p) => p.category === cat.name);
          return (
            <div
              key={cat.id}
              className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3 gap-2">
                  <span className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shrink-0">
                    <Tags className="w-5 h-5" />
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setViewCategory(cat)}
                      className="p-1.5 bg-slate-100 hover:bg-sky-50 text-slate-600 hover:text-sky-600 rounded-lg transition-colors cursor-pointer"
                      title="Consultar Produtos"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleOpenEdit(cat)}
                      className="p-1.5 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-lg transition-colors cursor-pointer"
                      title="Editar"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {currentUser.role === 'ADMINISTRADOR' && (
                      <button
                        onClick={() => setDeleteTarget(cat)}
                        className="p-1.5 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                        title="Eliminar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                <h3 className="font-bold text-slate-900 text-base break-words">{cat.name}</h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {cat.description || 'Sem descrição cadastrada.'}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-600">
                <span className="flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-emerald-600 shrink-0" /> Produtos associados:
                </span>
                <button
                  onClick={() => setViewCategory(cat)}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 text-slate-900 hover:text-emerald-700 rounded-lg font-bold cursor-pointer"
                >
                  {catProducts.length}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base">
                {editingCategory ? 'Editar Categoria' : 'Nova Categoria'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4"><p className="text-xs text-slate-500">Crie um grupo para organizar produtos semelhantes. Ex.: Bebidas, Mercearia ou Higiene.</p>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nome da Categoria
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex.: Bebidas"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Descrição
                </label>
                <textarea
                  rows={3}
                  placeholder="Explique que produtos pertencem a esta categoria. Ex.: águas, sumos e refrigerantes."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Category Products Modal */}
      {viewCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden animate-fadeIn">
            <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
              <h3 className="font-bold text-base truncate pr-3">
                Produtos em: {viewCategory.name}
              </h3>
              <button onClick={() => setViewCategory(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 max-h-[65vh] overflow-y-auto space-y-2.5">
              {products.filter((p) => p.category === viewCategory.name).length > 0 ? (
                products
                  .filter((p) => p.category === viewCategory.name)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] text-slate-400 block">{p.code}</span>
                        <strong className="text-slate-900 text-sm block truncate">{p.name}</strong>
                      </div>
                      <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-bold shrink-0">
                        {p.quantity} {p.unit}
                      </span>
                    </div>
                  ))
              ) : (
                <p className="text-center text-slate-400 text-xs py-8">
                  Nenhum produto associado a esta categoria.
                </p>
              )}
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setViewCategory(null)}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Eliminar Categoria"
        message={`Tem certeza que deseja eliminar a categoria "${deleteTarget?.name}"?`}
        confirmLabel="Eliminar"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
