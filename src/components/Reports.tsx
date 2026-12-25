import React, { useState } from 'react';
import { BarChart3, FileSpreadsheet, FileText, Download, Printer } from 'lucide-react';
import { Product, Movement, StoreConfig, Category } from '../types';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';

interface ReportsProps {
  products: Product[];
  movements: Movement[];
  categories: Category[];
  storeConfig: StoreConfig;
}

export const Reports: React.FC<ReportsProps> = ({
  products,
  movements,
  categories,
  storeConfig
}) => {
  const [reportType, setReportType] = useState<
    'general' | 'low' | 'out' | 'entries' | 'exits' | 'movements_user' | 'total_value' | 'financial' | 'categories'
  >('general');

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: storeConfig.currency || 'Kz' }).format(val);
  };

  // Export PDF
  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text(storeConfig.name, 14, 20);
    doc.setFontSize(12);
    doc.text(`Relatório: ${getReportTitle(reportType)}`, 14, 28);
    doc.setFontSize(10);
    doc.text(`Data de Emissão: ${new Date().toLocaleDateString('pt-AO')}`, 14, 34);

    let tableColumn: string[] = [];
    let tableRows: any[] = [];

    if (reportType === 'general' || reportType === 'low' || reportType === 'out') {
      const data = reportType === 'low' ? products.filter(p => p.status === 'BAIXO') :
                   reportType === 'out' ? products.filter(p => p.status === 'FORA') : products;
      tableColumn = ['Código', 'Produto', 'Categoria', 'Qtd', 'Preço Custo', 'Preço Venda', 'Estado'];
      tableRows = data.map(p => [p.code, p.name, p.category, `${p.quantity} ${p.unit}`, formatCurrency(p.costPrice), formatCurrency(p.sellingPrice), p.status]);
    } else if (reportType === 'entries' || reportType === 'exits') {
      const type = reportType === 'entries' ? 'ENTRADA' : 'SAIDA';
      const data = movements.filter(m => m.type === type);
      tableColumn = ['Data', 'Subtipo', 'Produto', 'Qtd', 'Total', 'Responsável'];
      tableRows = data.map(m => [new Date(m.date).toLocaleDateString('pt-AO'), m.subType, m.productName, m.quantity, formatCurrency(m.totalValue), m.responsible]);
    } else if (reportType === 'categories') {
      tableColumn = ['Categoria', 'Qtd Produtos', 'Total em Estoque'];
      tableRows = categories.map(c => {
        const catProds = products.filter(p => p.category === c.name);
        const qty = catProds.reduce((sum, p) => sum + p.quantity, 0);
        return [c.name, catProds.length, qty];
      });
    } else {
      tableColumn = ['Métrica', 'Valor'];
      tableRows = [
        ['Valor Total ao Custo', formatCurrency(products.reduce((s, p) => s + p.totalCost, 0))],
        ['Valor Total de Venda', formatCurrency(products.reduce((s, p) => s + p.totalSale, 0))],
        ['Lucro Potencial', formatCurrency(products.reduce((s, p) => s + p.totalSale - p.totalCost, 0))],
        ['Total de Produtos', products.length]
      ];
    }

    (doc as any).autoTable({
      head: [tableColumn],
      body: tableRows,
      startY: 40,
    });

    doc.save(`relatorio_${reportType}.pdf`);
  };

  // Export Excel
  const exportExcel = () => {
    let dataToExport: any[] = [];
    if (reportType === 'general' || reportType === 'low' || reportType === 'out') {
      const data = reportType === 'low' ? products.filter(p => p.status === 'BAIXO') :
                   reportType === 'out' ? products.filter(p => p.status === 'FORA') : products;
      dataToExport = data.map(p => ({
        Código: p.code,
        Produto: p.name,
        Categoria: p.category,
        Quantidade: p.quantity,
        Unidade: p.unit,
        'Preço Custo': p.costPrice,
        'Preço Venda': p.sellingPrice,
        'Total Custo': p.totalCost,
        'Total Venda': p.totalSale,
        Estado: p.status
      }));
    } else {
      dataToExport = movements.map(m => ({
        Data: m.date,
        Tipo: m.type,
        Subtipo: m.subType,
        Produto: m.productName,
        Quantidade: m.quantity,
        'Valor Total': m.totalValue,
        Responsável: m.responsible
      }));
    }

    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Relatorio");
    XLSX.writeFile(wb, `relatorio_${reportType}.xlsx`);
  };

  const getReportTitle = (type: string) => {
    switch (type) {
      case 'general': return 'Relatório Geral de Estoque';
      case 'low': return 'Produtos com Estoque Baixo';
      case 'out': return 'Produtos Esgotados';
      case 'entries': return 'Relatório de Entradas';
      case 'exits': return 'Relatório de Saídas';
      case 'movements_user': return 'Movimentações por Responsável';
      case 'total_value': return 'Valor Total do Estoque';
      case 'financial': return 'Relatório Financeiro & Margens';
      case 'categories': return 'Produtos por Categoria';
      default: return 'Relatório Comercial';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-black text-slate-900">Relatórios Automáticos & Exportação</h2>
          <p className="text-xs text-slate-500">Gere relatórios comerciais detalhados e exporte para PDF, Excel ou CSV.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={exportExcel}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 transition-colors border border-slate-300"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Exportar Excel
          </button>
          <button
            onClick={exportPDF}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-2 shadow-md shadow-emerald-600/20 transition-all"
          >
            <FileText className="w-4 h-4" /> Exportar PDF
          </button>
        </div>
      </div>

      {/* Report selector tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {[
          { id: 'general', label: 'Geral de Estoque' },
          { id: 'low', label: 'Estoque Baixo' },
          { id: 'out', label: 'Produtos Esgotados' },
          { id: 'entries', label: 'Entradas' },
          { id: 'exits', label: 'Saídas' },
          { id: 'categories', label: 'Por Categoria' },
          { id: 'financial', label: 'Relatório Financeiro' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setReportType(tab.id as any)}
            className={`p-3 rounded-xl text-xs font-bold transition-all text-center border ${
              reportType === tab.id
                ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report preview container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-base">{getReportTitle(reportType)}</h3>
            <p className="text-xs text-slate-500">Visualização prévia do relatório gerado com dados em tempo real.</p>
          </div>
          <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full">
            {storeConfig.name}
          </span>
        </div>

        <div className="p-6">
          {(reportType === 'general' || reportType === 'low' || reportType === 'out') && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase">
                    <th className="p-3">Código</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3">Categoria</th>
                    <th className="p-3 text-center">Quantidade</th>
                    <th className="p-3 text-right">Preço Custo</th>
                    <th className="p-3 text-right">Preço Venda</th>
                    <th className="p-3 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reportType === 'low' ? products.filter(p => p.status === 'BAIXO') :
                    reportType === 'out' ? products.filter(p => p.status === 'FORA') : products).map(p => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-slate-600">{p.code}</td>
                      <td className="p-3 font-semibold text-slate-900">{p.name}</td>
                      <td className="p-3">{p.category}</td>
                      <td className="p-3 text-center font-bold">{p.quantity} {p.unit}</td>
                      <td className="p-3 text-right">{formatCurrency(p.costPrice)}</td>
                      <td className="p-3 text-right font-bold text-emerald-600">{formatCurrency(p.sellingPrice)}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                          p.status === 'OK' ? 'bg-emerald-100 text-emerald-800' :
                          p.status === 'BAIXO' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(reportType === 'entries' || reportType === 'exits') && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase">
                    <th className="p-3">Data</th>
                    <th className="p-3">Subtipo</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3 text-center">Quantidade</th>
                    <th className="p-3 text-right">Valor Total</th>
                    <th className="p-3">Responsável</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.filter(m => m.type === (reportType === 'entries' ? 'ENTRADA' : 'SAIDA')).map(m => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="p-3 text-slate-500">{new Date(m.date).toLocaleDateString('pt-AO')}</td>
                      <td className="p-3 font-semibold text-slate-900">{m.subType}</td>
                      <td className="p-3">{m.productName}</td>
                      <td className="p-3 text-center font-bold">{m.quantity}</td>
                      <td className="p-3 text-right font-semibold">{formatCurrency(m.totalValue)}</td>
                      <td className="p-3 text-slate-600">{m.responsible}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportType === 'financial' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Valor Total ao Custo</p>
                <h3 className="text-2xl font-black text-slate-900 mt-2">
                  {formatCurrency(products.reduce((s, p) => s + p.totalCost, 0))}
                </h3>
              </div>
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Valor Potencial de Venda</p>
                <h3 className="text-2xl font-black text-emerald-600 mt-2">
                  {formatCurrency(products.reduce((s, p) => s + p.totalSale, 0))}
                </h3>
              </div>
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Lucro Bruto Estimado</p>
                <h3 className="text-2xl font-black text-indigo-600 mt-2">
                  {formatCurrency(products.reduce((s, p) => s + p.totalSale - p.totalCost, 0))}
                </h3>
              </div>
            </div>
          )}

          {reportType === 'categories' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white uppercase">
                    <th className="p-3">Categoria</th>
                    <th className="p-3">Descrição</th>
                    <th className="p-3 text-center">Nº de Produtos</th>
                    <th className="p-3 text-right">Qtd Total em Estoque</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map(c => {
                    const catProds = products.filter(p => p.category === c.name);
                    const qty = catProds.reduce((sum, p) => sum + p.quantity, 0);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{c.name}</td>
                        <td className="p-3 text-slate-500">{c.description || '-'}</td>
                        <td className="p-3 text-center font-bold">{catProds.length}</td>
                        <td className="p-3 text-right font-semibold">{qty}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
