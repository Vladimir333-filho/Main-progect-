import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Download, Calendar } from 'lucide-react';
import { Product, Movement, StoreConfig, Category } from '../types';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import Papa from 'papaparse';

interface ReportsProps {
  products: Product[];
  movements: Movement[];
  categories: Category[];
  storeConfig: StoreConfig;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type ReportType =
  | 'general'
  | 'low'
  | 'out'
  | 'entries'
  | 'exits'
  | 'movements_user'
  | 'categories'
  | 'financial';

export const Reports: React.FC<ReportsProps> = ({
  products,
  movements,
  categories,
  storeConfig,
  onNotify,
}) => {
  const [reportType, setReportType] = useState<ReportType>('general');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    const formatted = new Intl.NumberFormat('pt-AO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
    return `${formatted} ${storeConfig.currency || 'Kz'}`;
  };

  const getReportTitle = (type: ReportType) => {
    switch (type) {
      case 'general':
        return 'Relatório Geral de Estoque';
      case 'low':
        return 'Produtos com Estoque Baixo';
      case 'out':
        return 'Produtos Esgotados';
      case 'entries':
        return 'Relatório de Entradas';
      case 'exits':
        return 'Relatório de Saídas';
      case 'movements_user':
        return 'Movimentações por Responsável';
      case 'financial':
        return 'Relatório Financeiro & Margens';
      case 'categories':
        return 'Produtos por Categoria';
    }
  };

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const mDate = new Date(m.date);
      if (startDate) {
        const start = new Date(`${startDate}T00:00:00`);
        if (mDate < start) return false;
      }
      if (endDate) {
        const end = new Date(`${endDate}T23:59:59`);
        if (mDate > end) return false;
      }
      if (reportType === 'entries') return m.type === 'ENTRADA';
      if (reportType === 'exits') return m.type === 'SAIDA';
      return true;
    });
  }, [movements, startDate, endDate, reportType]);

  const productListForReport = useMemo(() => {
    if (reportType === 'low') return products.filter((p) => p.status === 'BAIXO');
    if (reportType === 'out') return products.filter((p) => p.status === 'FORA');
    return products;
  }, [products, reportType]);

  const userSummary = useMemo(() => {
    const map: Record<
      string,
      { responsible: string; entriesCount: number; exitsCount: number; totalEntriesValue: number; totalExitsValue: number }
    > = {};
    filteredMovements.forEach((m) => {
      if (!map[m.responsible]) {
        map[m.responsible] = {
          responsible: m.responsible,
          entriesCount: 0,
          exitsCount: 0,
          totalEntriesValue: 0,
          totalExitsValue: 0,
        };
      }
      if (m.type === 'ENTRADA') {
        map[m.responsible].entriesCount += 1;
        map[m.responsible].totalEntriesValue += m.totalValue;
      } else {
        map[m.responsible].exitsCount += 1;
        map[m.responsible].totalExitsValue += m.totalValue;
      }
    });
    return Object.values(map);
  }, [filteredMovements]);

  const totalCost = products.reduce((s, p) => s + p.totalCost, 0);
  const totalSale = products.reduce((s, p) => s + p.totalSale, 0);
  const totalProfit = totalSale - totalCost;
  const realizedSales = filteredMovements.filter((m) => m.type === 'SAIDA' && !m.reversesId && !m.reversed && String(m.subType || '').toLowerCase().includes('venda'));
  const salesWithKnownCost = realizedSales.filter((m) => typeof m.costOfGoodsSold === 'number');
  const realizedRevenue = salesWithKnownCost.reduce((sum, m) => sum + m.totalValue, 0);
  const realizedCostOfGoodsSold = salesWithKnownCost.reduce((sum, m) => sum + Number(m.costOfGoodsSold || 0), 0);
  const realizedGrossProfit = realizedRevenue - realizedCostOfGoodsSold;
  const salesWithoutKnownCost = realizedSales.length - salesWithKnownCost.length;

  // Export PDF using jspdf-autotable v5 functional API
  const exportPDF = () => {
    try {
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text(storeConfig.name, 14, 20);
      doc.setFontSize(12);
      doc.text(`Relatório: ${getReportTitle(reportType)}`, 14, 28);
      doc.setFontSize(9);
      doc.text(`Data de Emissão: ${new Date().toLocaleDateString('pt-AO')}`, 14, 34);

      let tableColumn: string[] = [];
      let tableRows: (string | number)[][] = [];

      if (reportType === 'general' || reportType === 'low' || reportType === 'out') {
        tableColumn = ['Código', 'Produto', 'Categoria', 'Qtd', 'Custo', 'Venda', 'Estado'];
        tableRows = productListForReport.map((p) => [
          p.code,
          p.name,
          p.category,
          `${p.quantity} ${p.unit}`,
          formatCurrency(p.costPrice),
          formatCurrency(p.sellingPrice),
          p.status,
        ]);
      } else if (reportType === 'entries' || reportType === 'exits') {
        tableColumn = ['Data', 'Subtipo', 'Produto', 'Qtd', 'Total', 'CMV', 'Responsável'];
        tableRows = filteredMovements.map((m) => [
          new Date(m.date).toLocaleDateString('pt-AO'),
          m.subType,
          m.productName,
          m.quantity,
          formatCurrency(m.totalValue),
          m.type === 'SAIDA' && m.costOfGoodsSold != null ? formatCurrency(m.costOfGoodsSold) : '-',
          m.responsible,
        ]);
      } else if (reportType === 'movements_user') {
        tableColumn = ['Responsável', 'Entradas', 'Valor Entradas', 'Saídas', 'Valor Saídas'];
        tableRows = userSummary.map((u) => [
          u.responsible,
          u.entriesCount,
          formatCurrency(u.totalEntriesValue),
          u.exitsCount,
          formatCurrency(u.totalExitsValue),
        ]);
      } else if (reportType === 'categories') {
        tableColumn = ['Categoria', 'Descrição', 'Nº Produtos', 'Qtd Total'];
        tableRows = categories.map((c) => {
          const catProds = products.filter((p) => p.category === c.name);
          const qty = catProds.reduce((sum, p) => sum + p.quantity, 0);
          return [c.name, c.description || '-', catProds.length, qty];
        });
      } else {
        tableColumn = ['Indicador Financeiro', 'Valor'];
        tableRows = [
          ['Valor Total ao Custo', formatCurrency(totalCost)],
          ['Valor Potencial de Venda', formatCurrency(totalSale)],
          ['Lucro Bruto Estimado do Stock Actual', formatCurrency(totalProfit)],
          ['Receita das Vendas com Custo Conhecido', formatCurrency(realizedRevenue)],
          ['CMV — Custo das Mercadorias Vendidas', formatCurrency(realizedCostOfGoodsSold)],
          ['Lucro Bruto Realizado (custo conhecido)', formatCurrency(realizedGrossProfit)],
          ['Vendas históricas sem custo por lote', salesWithoutKnownCost],
          ['Total de Produtos Cadastrados', products.length],
        ];
      }

      autoTable(doc, {
        head: [tableColumn],
        body: tableRows,
        startY: 40,
        styles: { fontSize: 8 },
        headStyles: { fillColor: [15, 23, 42] },
      });

      doc.save(`relatorio_${reportType}.pdf`);
      onNotify('success', 'Relatório PDF gerado com sucesso.');
    } catch (err) {
      console.error('PDF export error:', err);
      onNotify('error', 'Não foi possível gerar o PDF.');
    }
  };

  const buildStructuredRows = (): Record<string, string | number>[] => {
    if (reportType === 'general' || reportType === 'low' || reportType === 'out') {
      return productListForReport.map((p) => ({
        Código: p.code,
        Produto: p.name,
        Categoria: p.category,
        Quantidade: p.quantity,
        Unidade: p.unit,
        'Preço Custo': p.costPrice,
        'Preço Venda': p.sellingPrice,
        'Total Custo': p.totalCost,
        'Total Venda': p.totalSale,
        Estado: p.status,
      }));
    }
    if (reportType === 'entries' || reportType === 'exits') {
      return filteredMovements.map((m) => ({
        Data: new Date(m.date).toLocaleString('pt-AO'),
        Tipo: m.type,
        Subtipo: m.subType,
        Produto: m.productName,
        Quantidade: m.quantity,
        'Valor Total': m.totalValue,
        Responsável: m.responsible,
        'CMV (quando disponível)': m.type === 'SAIDA' && m.costOfGoodsSold != null ? m.costOfGoodsSold : 'Não disponível',
        Observação: m.observation || '',
      }));
    }
    if (reportType === 'movements_user') {
      return userSummary.map((u) => ({
        Responsável: u.responsible,
        'Nº Entradas': u.entriesCount,
        'Total Entradas': u.totalEntriesValue,
        'Nº Saídas': u.exitsCount,
        'Total Saídas': u.totalExitsValue,
      }));
    }
    if (reportType === 'categories') {
      return categories.map((c) => {
        const catProds = products.filter((p) => p.category === c.name);
        const qty = catProds.reduce((sum, p) => sum + p.quantity, 0);
        return {
          Categoria: c.name,
          Descrição: c.description || '-',
          'Nº Produtos': catProds.length,
          'Qtd Total em Estoque': qty,
        };
      });
    }
    return [
      { Indicador: 'Valor Total ao Custo', Valor: totalCost, Moeda: storeConfig.currency },
      { Indicador: 'Valor Potencial de Venda', Valor: totalSale, Moeda: storeConfig.currency },
      { Indicador: 'Lucro Bruto Estimado do Stock Actual', Valor: totalProfit, Moeda: storeConfig.currency },
      { Indicador: 'Receita das Vendas com Custo Conhecido', Valor: realizedRevenue, Moeda: storeConfig.currency },
      { Indicador: 'CMV - Custo das Mercadorias Vendidas', Valor: realizedCostOfGoodsSold, Moeda: storeConfig.currency },
      { Indicador: 'Lucro Bruto Realizado (custo conhecido)', Valor: realizedGrossProfit, Moeda: storeConfig.currency },
      { Indicador: 'Vendas históricas sem custo por lote', Valor: salesWithoutKnownCost, Moeda: '-' },
      { Indicador: 'Total de Produtos', Valor: products.length, Moeda: '-' },
    ];
  };

  const exportExcel = () => {
    const dataToExport = buildStructuredRows();
    const ws = XLSX.utils.json_to_sheet(dataToExport);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio');
    XLSX.writeFile(wb, `relatorio_${reportType}.xlsx`);
    onNotify('success', 'Relatório Excel exportado com sucesso.');
  };

  const exportCSV = () => {
    const dataToExport = buildStructuredRows();
    const csv = Papa.unparse(dataToExport);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio_${reportType}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'Relatório CSV exportado com sucesso.');
  };

  const showDateFilter =
    reportType === 'entries' || reportType === 'exits' || reportType === 'movements_user';

  return (
    <div className="space-y-5 sm:space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-slate-900">
            Relatórios Automáticos & Exportação
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Gere relatórios comerciais detalhados e exporte para PDF, Excel ou CSV.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={exportCSV}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors border border-slate-300 cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-600" /> CSV
          </button>
          <button
            onClick={exportExcel}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors border border-slate-300 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Excel
          </button>
          <button
            onClick={exportPDF}
            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <FileText className="w-4 h-4" /> Exportar PDF
          </button>
        </div>
      </div>

      {/* Report selector tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {(
          [
            { id: 'general', label: 'Geral Estoque' },
            { id: 'low', label: 'Estoque Baixo' },
            { id: 'out', label: 'Esgotados' },
            { id: 'entries', label: 'Entradas' },
            { id: 'exits', label: 'Saídas' },
            { id: 'movements_user', label: 'Por Operador' },
            { id: 'categories', label: 'Categorias' },
            { id: 'financial', label: 'Financeiro' },
          ] as { id: ReportType; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setReportType(tab.id)}
            className={`p-2.5 sm:p-3 rounded-xl text-xs font-bold transition-all text-center border cursor-pointer ${
              reportType === tab.id
                ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Date filter bar for movements */}
      {showDateFilter && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 shrink-0">
            <Calendar className="w-4 h-4 text-emerald-600" />
            <span>Filtrar Período:</span>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 flex-1">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Data inicial"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium text-slate-700"
              aria-label="Data final"
            />
          </div>
          {(startDate || endDate) && (
            <button
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer self-start sm:self-auto"
            >
              Limpar Datas
            </button>
          )}
        </div>
      )}

      {/* Report preview container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="bg-slate-50 px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-slate-900 text-base">{getReportTitle(reportType)}</h3>
            <p className="text-xs text-slate-500">
              Visualização prévia do relatório gerado com dados em tempo real.
            </p>
          </div>
          <span className="px-3 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-full self-start sm:self-auto truncate max-w-full">
            {storeConfig.name}
          </span>
        </div>

        <div className="p-4 sm:p-6">
          {(reportType === 'general' || reportType === 'low' || reportType === 'out') && (
            <>
              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-slate-100">
                {productListForReport.length > 0 ? (
                  productListForReport.map((p) => (
                    <div key={p.id} className="py-3 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono text-slate-400">{p.code}</span>
                          <p className="font-bold text-sm text-slate-900 truncate">{p.name}</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] shrink-0 ${
                            p.status === 'OK'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.status === 'BAIXO'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          Qtd: <strong className="text-slate-900">{p.quantity} {p.unit}</strong>
                        </span>
                        <span className="font-bold text-emerald-600">
                          Venda: {formatCurrency(p.sellingPrice)}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-slate-400 text-xs py-8">
                    Nenhum produto corresponde a este relatório.
                  </p>
                )}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white uppercase">
                      <th className="p-3 whitespace-nowrap">Código</th>
                      <th className="p-3">Produto</th>
                      <th className="p-3">Categoria</th>
                      <th className="p-3 text-center whitespace-nowrap">Quantidade</th>
                      <th className="p-3 text-right whitespace-nowrap">Preço Custo</th>
                      <th className="p-3 text-right whitespace-nowrap">Preço Venda</th>
                      <th className="p-3 text-center whitespace-nowrap">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {productListForReport.length > 0 ? (
                      productListForReport.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-slate-600 whitespace-nowrap">
                            {p.code}
                          </td>
                          <td className="p-3 font-semibold text-slate-900">{p.name}</td>
                          <td className="p-3">{p.category}</td>
                          <td className="p-3 text-center font-bold whitespace-nowrap">
                            {p.quantity} {p.unit}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {formatCurrency(p.costPrice)}
                          </td>
                          <td className="p-3 text-right font-bold text-emerald-600 whitespace-nowrap">
                            {formatCurrency(p.sellingPrice)}
                          </td>
                          <td className="p-3 text-center whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                                p.status === 'OK'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'BAIXO'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={7} className="p-8 text-center text-slate-400">
                          Nenhum produto corresponde a este relatório.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {(reportType === 'entries' || reportType === 'exits') && (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredMovements.length > 0 ? (
                  filteredMovements.map((m) => (
                    <div key={m.id} className="py-3 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] text-slate-400">
                            {new Date(m.date).toLocaleDateString('pt-AO')} • {m.subType}
                          </span>
                          <p className="font-bold text-sm text-slate-900 truncate">{m.productName}</p>
                        </div>
                        <strong className="text-xs font-bold text-slate-900 shrink-0">
                          {m.quantity} un.
                        </strong>
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="truncate pr-2">{m.responsible}</span>
                        <strong className="text-slate-900 shrink-0">
                          {formatCurrency(m.totalValue)}
                        </strong>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-slate-400 text-xs py-8">
                    Nenhuma movimentação encontrada para este filtro.
                  </p>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white uppercase">
                      <th className="p-3 whitespace-nowrap">Data</th>
                      <th className="p-3">Subtipo</th>
                      <th className="p-3">Produto</th>
                      <th className="p-3 text-center whitespace-nowrap">Quantidade</th>
                      <th className="p-3 text-right whitespace-nowrap">Valor Total</th>
                      <th className="p-3">Responsável</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMovements.length > 0 ? (
                      filteredMovements.map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50">
                          <td className="p-3 text-slate-500 whitespace-nowrap">
                            {new Date(m.date).toLocaleDateString('pt-AO')}
                          </td>
                          <td className="p-3 font-semibold text-slate-900">{m.subType}</td>
                          <td className="p-3">{m.productName}</td>
                          <td className="p-3 text-center font-bold">{m.quantity}</td>
                          <td className="p-3 text-right font-semibold whitespace-nowrap">
                            {formatCurrency(m.totalValue)}
                          </td>
                          <td className="p-3 text-slate-600">{m.responsible}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400">
                          Nenhuma movimentação encontrada para este filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {reportType === 'movements_user' && (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {userSummary.length > 0 ? (
                  userSummary.map((u) => (
                    <div key={u.responsible} className="py-3 space-y-1.5 text-xs">
                      <p className="font-bold text-slate-900 text-sm">{u.responsible}</p>
                      <div className="flex justify-between">
                        <span className="text-emerald-700 font-semibold">
                          Entradas ({u.entriesCount}):
                        </span>
                        <strong>{formatCurrency(u.totalEntriesValue)}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-purple-700 font-semibold">
                          Saídas ({u.exitsCount}):
                        </span>
                        <strong>{formatCurrency(u.totalExitsValue)}</strong>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-center text-slate-400 text-xs py-8">
                    Nenhuma movimentação registada no período.
                  </p>
                )}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white uppercase">
                      <th className="p-3">Responsável</th>
                      <th className="p-3 text-center">Nº Entradas</th>
                      <th className="p-3 text-right">Valor Entradas</th>
                      <th className="p-3 text-center">Nº Saídas</th>
                      <th className="p-3 text-right">Valor Saídas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {userSummary.length > 0 ? (
                      userSummary.map((u) => (
                        <tr key={u.responsible} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-900">{u.responsible}</td>
                          <td className="p-3 text-center font-semibold">{u.entriesCount}</td>
                          <td className="p-3 text-right text-emerald-700 font-bold whitespace-nowrap">
                            {formatCurrency(u.totalEntriesValue)}
                          </td>
                          <td className="p-3 text-center font-semibold">{u.exitsCount}</td>
                          <td className="p-3 text-right text-purple-700 font-bold whitespace-nowrap">
                            {formatCurrency(u.totalExitsValue)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-slate-400">
                          Nenhuma movimentação registada no período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {reportType === 'financial' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              <div className="bg-slate-50 p-5 sm:p-6 rounded-2xl border border-slate-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Valor Total ao Custo
                </p>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 mt-2 break-words">
                  {formatCurrency(totalCost)}
                </h3>
              </div>
              <div className="bg-slate-50 p-5 sm:p-6 rounded-2xl border border-slate-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Valor Potencial de Venda
                </p>
                <h3 className="text-xl sm:text-2xl font-black text-emerald-600 mt-2 break-words">
                  {formatCurrency(totalSale)}
                </h3>
              </div>
              <div className="bg-slate-50 p-5 sm:p-6 rounded-2xl border border-slate-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Lucro Bruto Estimado do Stock Actual
                </p>
                <h3 className="text-xl sm:text-2xl font-black text-indigo-600 mt-2 break-words">
                  {formatCurrency(totalProfit)}
                </h3>
              </div>
              <div className="bg-slate-50 p-5 sm:p-6 rounded-2xl border border-slate-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">CMV — Custo das Mercadorias Vendidas</p>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 mt-2 break-words">{formatCurrency(realizedCostOfGoodsSold)}</h3>
              </div>
              <div className="bg-slate-50 p-5 sm:p-6 rounded-2xl border border-slate-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Lucro Bruto Realizado (custo conhecido)</p>
                <h3 className="text-xl sm:text-2xl font-black text-indigo-600 mt-2 break-words">{formatCurrency(realizedGrossProfit)}</h3>
              </div>
              <div className="bg-amber-50 p-5 sm:p-6 rounded-2xl border border-amber-200 min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Vendas históricas sem custo por lote</p>
                <h3 className="text-xl sm:text-2xl font-black text-amber-900 mt-2 break-words">{salesWithoutKnownCost}</h3>
                <p className="text-xs text-amber-800 mt-1">Não incluídas no lucro realizado.</p>
              </div>
            </div>
          )}

          {reportType === 'categories' && (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {categories.map((c) => {
                  const catProds = products.filter((p) => p.category === c.name);
                  const qty = catProds.reduce((sum, p) => sum + p.quantity, 0);
                  return (
                    <div key={c.id} className="py-3 space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <strong className="text-sm text-slate-900">{c.name}</strong>
                        <span className="font-bold text-emerald-700">{catProds.length} prod.</span>
                      </div>
                      <p className="text-slate-500">{c.description || '-'}</p>
                      <p className="text-slate-700 font-semibold">Qtd em Estoque: {qty}</p>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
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
                    {categories.map((c) => {
                      const catProds = products.filter((p) => p.category === c.name);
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
            </>
          )}
        </div>
      </div>
    </div>
  );
};
