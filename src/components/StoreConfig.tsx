import React, { useState, useEffect } from 'react';
import { Store as StoreIcon, Save, CheckCircle2 } from 'lucide-react';
import { StoreConfig as StoreConfigType } from '../types';

interface StoreConfigProps {
  config: StoreConfigType;
  onSave: (updated: StoreConfigType) => Promise<void>;
}

export const StoreConfig: React.FC<StoreConfigProps> = ({ config, onSave }) => {
  const [formData, setFormData] = useState<StoreConfigType>(config);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState(false);

  useEffect(() => {
    setFormData(config);
  }, [config]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(formData);
      setSuccessMsg(true);
      setTimeout(() => setSuccessMsg(false), 4000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="bg-slate-900 px-5 sm:px-6 py-5 text-white flex items-center gap-3">
          <div className="p-2 bg-emerald-500 text-slate-950 rounded-xl shrink-0">
            <StoreIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold">Configuração da Loja</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Personalize os dados da empresa, margem de lucro e método de custeio do stock.
            </p>
          </div>
        </div>

        {successMsg && (
          <div className="mx-5 sm:mx-6 mt-5 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3 text-emerald-800 animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-bold text-sm">Configurações guardadas com sucesso!</p>
              <p className="text-xs">As configurações da loja e o método de custeio foram guardados.</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-6">
          <div className="rounded-xl bg-sky-50 border border-sky-200 p-4 text-sm text-sky-900"><strong>Como preencher:</strong> os campos com * são obrigatórios. Os restantes podem ficar vazios e ser completados mais tarde.</div>
          <div><h3 className="text-sm font-bold text-slate-900">Identificação da loja</h3><p className="text-xs text-slate-500 mt-1">Informações que identificam esta empresa dentro do sistema.</p></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Nome da Loja
              </label>
              <input
                type="text"
                required
                placeholder="Ex.: Mini Mercado Central"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Localização / Endereço
              </label>
              <input
                type="text"
                required
                placeholder="Ex.: Rua Direita de Viana, Luanda"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Responsável pelo Estoque
              </label>
              <input
                type="text"
                required
                placeholder="Ex.: Maria António"
                value={formData.manager}
                onChange={(e) => setFormData({ ...formData, manager: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Data da última conferência (opcional)
              </label>
              <input
                type="date"
                value={formData.conferenceDate}
                onChange={(e) => setFormData({ ...formData, conferenceDate: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Telefone
              </label>
              <input
                type="text"
                placeholder="Ex.: +244 923 000 000"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Email
              </label>
              <input
                type="email"
                placeholder="Ex.: contacto@minhaloja.ao"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Fornecedor principal (opcional)
              </label>
              <input
                type="text"
                placeholder="Ex.: Distribuidora Kiala (opcional)"
                value={formData.mainSupplier}
                onChange={(e) => setFormData({ ...formData, mainSupplier: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Contacto do Fornecedor
              </label>
              <input
                type="text"
                placeholder="Ex.: +244 923 111 222 (opcional)"
                value={formData.supplierContact}
                onChange={(e) => setFormData({ ...formData, supplierContact: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Margem de Lucro Padrão (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="500"
                required
                value={formData.defaultProfitMargin}
                onChange={(e) =>
                  setFormData({ ...formData, defaultProfitMargin: parseFloat(e.target.value) || 0 })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
              <p className="text-xs text-slate-500 mt-1">
                Ex.: 30 significa acrescentar 30% ao custo de cada produto. Não é um valor em dinheiro.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Método de Custeio do Stock
              </label>
              <select
                value={formData.inventoryCostMethod || 'FIFO'}
                onChange={(e) => setFormData({ ...formData, inventoryCostMethod: e.target.value as 'FIFO' | 'LIFO' })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              >
                <option value="FIFO">FIFO — Primeiro a entrar, primeiro a sair</option>
                <option value="LIFO">LIFO — Último a entrar, primeiro a sair</option>
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Define de que lotes é retirado o custo nas próximas saídas. O stock existente é preservado como saldo de abertura; o histórico anterior não é reconstruído.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                Moeda Utilizada
              </label>
              <input
                type="text"
                required
                value={formData.currency}
                onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 sm:py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
              />
              <p className="text-xs text-slate-500 mt-1">Ex: Kz, USD, EUR, etc.</p>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto justify-center bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-3 rounded-xl text-sm transition-all shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'A guardar...' : 'Guardar Alterações'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
