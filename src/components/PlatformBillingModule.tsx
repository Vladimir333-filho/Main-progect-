import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock3, RefreshCw, ShieldCheck, XCircle, FileText, Search, Ban, Users, Pencil } from 'lucide-react';

type Payment = {
  id: string;
  accountId: string;
  accountName: string;
  paymentType: 'ACQUISITION' | 'MONTHLY';
  paymentMethod: 'BANK_TRANSFER' | 'MULTICAIXA_EXPRESS';
  amountKz: number;
  periodStart: string | null;
  periodEnd: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  customerNote: string;
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
  proofAvailable: boolean;
};

type Customer = {
  accountId: string;
  companyName: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  accountStatus: string;
  acquisitionPaymentStatus: string;
  acquisitionFeeKz: number;
  monthlyFeeKz: number;
  nextDueAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string;
  payments: { id: string; type: string; amountKz: number; status: string; periodStart: string | null; periodEnd: string | null; createdAt: string }[];
};

interface Props {
  token: string;
  section?: 'customers' | 'payments';
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const money = (value: number) => new Intl.NumberFormat('pt-AO', {
  style: 'currency', currency: 'AOA', maximumFractionDigits: 0,
}).format(value);

export const PlatformBillingModule: React.FC<Props> = ({ token, onNotify, section = 'payments' }) => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customersLoading, setCustomersLoading] = useState(false);
  const [cancelBusyId, setCancelBusyId] = useState('');
  const [status, setStatus] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>('PENDING');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/platform/billing/payments?status=' + status, {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar os pagamentos.');
      setPayments(result.payments || []);
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar a fila de pagamentos.');
    } finally {
      setLoading(false);
    }
  }, [status, token]);

  useEffect(() => { if (section !== 'customers') void load(); }, [load, section]);
  const loadCustomers = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const response = await fetch('/api/platform/billing/customers', {
        headers: { Authorization: 'Bearer ' + token }, cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar os clientes.');
      setCustomers(result.customers || []);
    } catch (err: any) {
      onNotify('error', err.message || 'Falha ao carregar a lista de clientes.');
    } finally {
      setCustomersLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => { if (section !== 'payments') void loadCustomers(); }, [loadCustomers, section]);

  const editCustomerContact = async (customer: Customer) => {
    const phone = window.prompt('Número de telefone do cliente:', customer.phone || '');
    if (phone === null) return;
    const address = window.prompt('Endereço completo do cliente:', customer.address || '');
    if (address === null) return;
    try {
      const response = await fetch('/api/platform/billing/customers/' + encodeURIComponent(customer.accountId) + '/contact', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim(), address: address.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível actualizar os contactos.');
      onNotify('success', 'Contactos do cliente actualizados.');
      await loadCustomers();
    } catch (err: any) {
      onNotify('error', err.message || 'Falha ao actualizar os contactos.');
    }
  };

  const cancelCustomer = async (customer: Customer) => {
    const reason = window.prompt('Indique o motivo do cancelamento por falta de pagamento:');
    if (reason === null) return;
    if (reason.trim().length < 5) {
      onNotify('error', 'O motivo deve ter pelo menos 5 caracteres.');
      return;
    }
    setCancelBusyId(customer.accountId);
    try {
      const response = await fetch('/api/platform/billing/customers/' + encodeURIComponent(customer.accountId) + '/cancel', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível cancelar a conta.');
      onNotify('success', 'Conta cancelada. Os dados foram preservados.');
      await loadCustomers();
    } catch (err: any) {
      onNotify('error', err.message || 'Falha ao cancelar a conta.');
    } finally {
      setCancelBusyId('');
    }
  };




  const openProof = async (payment: Payment) => {
    try {
      const response = await fetch('/api/billing/payments/' + encodeURIComponent(payment.id) + '/proof', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível abrir o comprovativo.');
      window.open(result.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      onNotify('error', err.message || 'Falha ao abrir o comprovativo.');
    }
  };

  const review = async (payment: Payment, decision: 'APPROVED' | 'REJECTED') => {
    const note = String(notes[payment.id] || '').trim();
    if (decision === 'REJECTED' && note.length < 3) {
      onNotify('error', 'Indique o motivo da rejeição antes de continuar.');
      return;
    }
    setBusyId(payment.id);
    try {
      const response = await fetch('/api/platform/billing/payments/' + encodeURIComponent(payment.id) + '/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível rever o pagamento.');
      onNotify('success', decision === 'APPROVED' ? 'Pagamento aprovado.' : 'Pagamento rejeitado.');
      await load();
    } catch (err: any) {
      onNotify('error', err.message || 'Erro ao rever o pagamento.');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      {section !== 'customers' && (
        <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><ShieldCheck className="h-4 w-4" /> Administração global</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Revisão de pagamentos</h1>
          <p className="mt-1 text-sm text-slate-500">Acesso reservado ao email autorizado da plataforma.</p>
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </button>
      </header>

      <div className="flex flex-wrap gap-2">
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((item) => (
          <button key={item} onClick={() => setStatus(item)} className={'rounded-xl px-4 py-2 text-sm font-semibold ' + (status === item ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-700')}>
            {item === 'PENDING' ? 'Por analisar' : item === 'APPROVED' ? 'Aprovados' : item === 'REJECTED' ? 'Rejeitados' : 'Todos'}
          </button>
        ))}
      </div>

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div>}
      {loading ? (
        <div className="flex min-h-40 items-center justify-center text-slate-500"><RefreshCw className="mr-2 h-5 w-5 animate-spin" /> A carregar pagamentos...</div>
      ) : payments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">Não existem pagamentos nesta categoria.</div>
      ) : (
        <div className="space-y-4">
          {payments.map((payment) => (
            <article key={payment.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-900">{payment.accountName}</h2>
                  <p className="mt-1 text-sm text-slate-600">{payment.paymentType === 'ACQUISITION' ? 'Aquisição da plataforma' : 'Manutenção mensal'} · {payment.paymentMethod === 'BANK_TRANSFER' ? 'Transferência bancária' : 'Multicaixa Express'}</p>
                  <p className="mt-1 text-xs text-slate-500">Submetido em {new Date(payment.createdAt).toLocaleString('pt-AO')}</p>
                  {payment.periodStart && <p className="mt-1 text-xs text-slate-500">Período: {payment.periodStart} a {payment.periodEnd}</p>}
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold text-slate-900">{money(payment.amountKz)}</p>
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                    {payment.status === 'APPROVED' ? <CheckCircle2 className="h-3.5 w-3.5" /> : payment.status === 'REJECTED' ? <XCircle className="h-3.5 w-3.5" /> : <Clock3 className="h-3.5 w-3.5" />}
                    {payment.status === 'APPROVED' ? 'Aprovado' : payment.status === 'REJECTED' ? 'Rejeitado' : 'Por analisar'}
                  </span>
                </div>
              </div>
              {payment.customerNote && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Nota do cliente: {payment.customerNote}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-xs text-slate-500">{payment.proofAvailable ? 'Comprovativo guardado em armazenamento privado.' : 'Sem comprovativo anexado.'}</p>
                {payment.proofAvailable && <button onClick={() => void openProof(payment)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700"><FileText className="h-4 w-4" /> Ver comprovativo</button>}
              </div>
              {payment.status === 'PENDING' && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                  <label className="block text-sm font-medium text-slate-700">
                    Nota / motivo (obrigatório para rejeitar)
                    <textarea value={notes[payment.id] || ''} onChange={(event) => setNotes((prev) => ({ ...prev, [payment.id]: event.target.value }))} rows={2} maxLength={1000} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-emerald-500" placeholder="Escreva uma observação ou o motivo da rejeição." />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button disabled={busyId === payment.id} onClick={() => void review(payment, 'APPROVED')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">Aprovar pagamento</button>
                    <button disabled={busyId === payment.id} onClick={() => void review(payment, 'REJECTED')} className="rounded-xl border border-rose-300 bg-white px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50">Rejeitar</button>
                  </div>
                </div>
              )}
              {payment.adminNote && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Nota da administração: {payment.adminNote}</p>}
            </article>
          ))}
        </div>
      )}

        </>
      )}

      {section !== 'payments' && (
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><Users className="h-4 w-4" /> Gestão de clientes</div>
            <h2 className="mt-1 text-xl font-bold text-slate-900">Clientes registados</h2>
            <p className="mt-1 text-sm text-slate-500">Dados de contacto, situação da conta e histórico recente de pagamentos.</p>
          </div>
          <button onClick={() => void loadCustomers()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700"><RefreshCw className="h-4 w-4" /> Actualizar clientes</button>
        </header>
        <label className="relative block">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} placeholder="Pesquisar por empresa, nome, email ou telefone..." className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm" />
        </label>
        {customersLoading ? (
          <div className="py-8 text-center text-sm text-slate-500"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" /> A carregar clientes...</div>
        ) : customers.filter((customer) => [customer.companyName, customer.customerName, customer.email, customer.phone, customer.address].join(' ').toLowerCase().includes(customerSearch.trim().toLowerCase())).length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Nenhum cliente encontrado.</div>
        ) : (
          <div className="space-y-3">
            {customers.filter((customer) => [customer.companyName, customer.customerName, customer.email, customer.phone, customer.address].join(' ').toLowerCase().includes(customerSearch.trim().toLowerCase())).map((customer) => (
              <article key={customer.accountId} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">{customer.companyName}</h3>
                    <p className="mt-1 text-sm text-slate-700">{customer.customerName}</p>
                    <p className="text-sm text-slate-500">{customer.email || 'Email não disponível'} · {customer.phone || 'Telefone não informado'}</p>
                    <p className="mt-1 text-sm text-slate-500">{customer.address || 'Endereço não informado'}</p>
                  </div>
                  <div className="text-right">
                    <span className={'inline-flex rounded-full px-2.5 py-1 text-xs font-bold ' + (customer.accountStatus === 'CANCELLED' ? 'bg-rose-100 text-rose-700' : customer.acquisitionPaymentStatus === 'PAID' || customer.acquisitionPaymentStatus === 'WAIVED' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800')}>
                      {customer.accountStatus === 'CANCELLED' ? 'Cancelada' : customer.acquisitionPaymentStatus === 'PAID' || customer.acquisitionPaymentStatus === 'WAIVED' ? 'Aquisição regularizada' : 'Aquisição por pagar'}
                    </span>
                    <p className="mt-2 text-xs text-slate-500">Manutenção: {money(customer.monthlyFeeKz)} / 30 dias</p>
                    <p className="text-xs text-slate-500">Vencimento: {customer.nextDueAt || 'Ainda não definido'}</p>
                  </div>
                </div>
                {customer.payments.length > 0 && (
                  <div className="mt-3 rounded-lg bg-slate-50 p-3">
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Pagamentos recentes</p>
                    {customer.payments.map((payment) => <p key={payment.id} className="mt-1 text-xs text-slate-600">{payment.type === 'ACQUISITION' ? 'Aquisição' : 'Manutenção'} · {money(payment.amountKz)} · {payment.status === 'APPROVED' ? 'Aprovado' : payment.status === 'REJECTED' ? 'Rejeitado' : 'Em análise'} {payment.periodStart ? '· ' + payment.periodStart + ' a ' + payment.periodEnd : ''}</p>)}
                  </div>
                )}
                {customer.accountStatus === 'CANCELLED' ? (
                  <p className="mt-3 text-xs text-rose-700">Cancelada em {customer.cancelledAt ? new Date(customer.cancelledAt).toLocaleString('pt-AO') : '—'} · {customer.cancellationReason}</p>
                ) : (
                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                    <button onClick={() => void editCustomerContact(customer)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700"><Pencil className="h-4 w-4" /> Editar contacto</button>
                    <button disabled={cancelBusyId === customer.accountId} onClick={() => void cancelCustomer(customer)} className="inline-flex items-center gap-2 rounded-xl border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"><Ban className="h-4 w-4" /> {cancelBusyId === customer.accountId ? 'A cancelar...' : 'Cancelar conta por falta de pagamento'}</button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
      )}
    </div>
  );
};
