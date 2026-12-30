import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, RefreshCw, Clock3, CheckCircle2, XCircle, AlertCircle, Copy, Upload } from 'lucide-react';

type BillingOverview = {
  account: {
    id: string;
    name: string;
    status: 'PENDING_PAYMENT' | 'ACTIVE' | 'SUSPENDED';
    acquisitionFeeKz: number;
    acquisitionPaymentStatus: 'PENDING' | 'PAID' | 'WAIVED';
    monthlyFeeKz: number;
    activatedAt: string | null;
    nextDueAt: string | null;
    graceUntil: string | null;
  };
  paymentInstructions: {
    bankName: string;
    bankAccountNumber: string;
    accountHolder: string;
    expressPhone: string;
  };
  payments: Array<{
    id: string;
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
  }>;
};

const money = (value: number) => new Intl.NumberFormat('pt-AO', {
  style: 'currency', currency: 'AOA', maximumFractionDigits: 0,
}).format(value);

const date = (value: string | null) => value
  ? new Date(value).toLocaleDateString('pt-AO')
  : '—';

const statusLabel: Record<string, string> = {
  PENDING_PAYMENT: 'A aguardar pagamento de adesão',
  ACTIVE: 'Conta activa',
  SUSPENDED: 'Conta suspensa',
  PENDING: 'Em análise',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
  PAID: 'Pago',
  WAIVED: 'Isento',
};

const statusStyle: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700',
  APPROVED: 'bg-emerald-50 text-emerald-700',
  PAID: 'bg-emerald-50 text-emerald-700',
  PENDING: 'bg-amber-50 text-amber-700',
  PENDING_PAYMENT: 'bg-amber-50 text-amber-700',
  REJECTED: 'bg-rose-50 text-rose-700',
  SUSPENDED: 'bg-rose-50 text-rose-700',
  WAIVED: 'bg-slate-100 text-slate-600',
};

interface BillingModuleProps {
  token: string;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const BillingModule: React.FC<BillingModuleProps> = ({ token, onNotify }) => {
  const [data, setData] = useState<BillingOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'BANK_TRANSFER' | 'MULTICAIXA_EXPRESS'>('BANK_TRANSFER');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/billing/overview', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível consultar a cobrança.');
      setData(result);
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar a cobrança.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);


  const submitPayment = async (paymentType: 'ACQUISITION' | 'MONTHLY') => {
    if (!proofFile) {
      onNotify('error', 'Seleccione o comprovativo do pagamento.');
      return;
    }
    if (proofFile.size > 7 * 1024 * 1024) {
      onNotify('error', 'O comprovativo deve ter no máximo 7 MB.');
      return;
    }
    setSubmitting(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Não foi possível ler o ficheiro seleccionado.'));
        reader.readAsDataURL(proofFile);
      });
      const response = await fetch('/api/billing/payments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentType,
          paymentMethod,
          note: paymentNote,
          fileBase64: dataUrl.split(',')[1] || '',
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível submeter o comprovativo.');
      onNotify('success', paymentType === 'ACQUISITION' ? 'Comprovativo de aquisição enviado. Aguarda validação administrativa.' : 'Comprovativo de manutenção enviado. Aguarda validação administrativa.');
      setProofFile(null);
      setPaymentNote('');
      await load();
    } catch (err: any) {
      onNotify('error', err.message || 'Falha ao enviar o comprovativo.');
    } finally {
      setSubmitting(false);
    }
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify('success', `${label} copiado.`);
    } catch {
      onNotify('error', 'Não foi possível copiar. Seleccione o texto e copie manualmente.');
    }
  };

  if (loading) return (
    <div className="flex min-h-64 items-center justify-center text-slate-500">
      <RefreshCw className="mr-2 h-5 w-5 animate-spin" /> A carregar dados de cobrança...
    </div>
  );

  if (error) return (
    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 text-amber-700" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-amber-900">Cobrança indisponível</h2>
          <p className="mt-1 text-sm text-amber-800">{error}</p>
          <button onClick={() => void load()} className="mt-3 rounded-lg bg-amber-800 px-3 py-2 text-sm font-semibold text-white">
            Tentar novamente
          </button>
        </div>
      </div>
    </section>
  );

  if (!data) return null;

  const account = data.account;
  const todayLuanda = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const monthlyDue = Boolean(account.nextDueAt && todayLuanda >= account.nextDueAt.slice(0, 10));
  const monthlyPending = data.payments.some((payment) => payment.paymentType === 'MONTHLY' && payment.status === 'PENDING');
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-emerald-700">Conta do cliente</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Pagamentos e manutenção</h1>
          <p className="mt-1 text-sm text-slate-500">{account.name}</p>
        </div>
        <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Actualizar
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500"><CreditCard className="h-5 w-5" /><span className="text-sm font-semibold">Aquisição única</span></div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{money(account.acquisitionFeeKz)}</p>
          <span className={`mt-3 inline-flex rounded-full px-3 py-1 text-xs font-bold ${statusStyle[account.acquisitionPaymentStatus] || statusStyle.PENDING}`}>
            {statusLabel[account.acquisitionPaymentStatus] || account.acquisitionPaymentStatus}
          </span>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-slate-500"><Clock3 className="h-5 w-5" /><span className="text-sm font-semibold">Manutenção mensal</span></div>
          <p className="mt-3 text-2xl font-bold text-slate-900">{money(account.monthlyFeeKz)}</p>
          <p className="mt-3 text-xs text-slate-500">Próximo vencimento: {date(account.nextDueAt)}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Estado da conta</h2>
            <p className="mt-1 text-sm text-slate-500">O estado é actualizado após validação administrativa do pagamento.</p>
          </div>
          <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${statusStyle[account.status] || statusStyle.PENDING_PAYMENT}`}>
            {statusLabel[account.status] || account.status}
          </span>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Dados para pagamento</h2>
        <p className="mt-1 text-sm text-slate-500">Escolha transferência bancária ou Multicaixa Express. A confirmação é feita manualmente após análise do comprovativo.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Transferência bancária</p>
            <p className="mt-3 text-sm text-slate-500">Banco</p><p className="font-bold text-slate-900">{data.paymentInstructions.bankName}</p>
            <p className="mt-2 text-sm text-slate-500">Número da conta</p>
            <div className="flex items-center justify-between gap-2"><p className="break-all font-bold text-slate-900">{data.paymentInstructions.bankAccountNumber}</p><button onClick={() => void copy(data.paymentInstructions.bankAccountNumber, 'Número da conta')} aria-label="Copiar conta" className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"><Copy className="h-4 w-4" /></button></div>
            <p className="mt-2 text-sm text-slate-500">Titular</p><p className="font-bold text-slate-900">{data.paymentInstructions.accountHolder}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Multicaixa Express</p>
            <p className="mt-3 text-sm text-slate-500">Número de destino</p>
            <div className="flex items-center justify-between gap-2"><p className="font-bold text-slate-900">{data.paymentInstructions.expressPhone}</p><button onClick={() => void copy(data.paymentInstructions.expressPhone, 'Número Multicaixa Express')} aria-label="Copiar número" className="rounded-lg p-2 text-emerald-700 hover:bg-emerald-50"><Copy className="h-4 w-4" /></button></div>
          </div>
        </div>
      </section>


      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <p className="text-sm font-semibold text-emerald-900">Oferta de lançamento — Janeiro de 2027 gratuito</p>
        <p className="mt-1 text-sm text-emerald-800">A manutenção custa 3.000 Kz por cada ciclo de 30 dias. A contagem começa na activação, mas Janeiro de 2027 é gratuito. A primeira cobrança só poderá ocorrer a partir de Fevereiro de 2027 e depois de terminar o período inicial de 30 dias.</p>
        <p className="mt-2 text-xs text-emerald-800">Data de activação: {date(account.activatedAt)} · Primeiro vencimento previsto: {date(account.nextDueAt)}</p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Enviar comprovativo de aquisição</h2>
        <p className="mt-1 text-sm text-slate-500">Valor fixo: {money(account.acquisitionFeeKz)}. A confirmação é manual; não envie PIN, palavra-passe ou códigos de autenticação.</p>
        {account.acquisitionPaymentStatus === 'PAID' || account.acquisitionPaymentStatus === 'WAIVED' ? (
          <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">A aquisição desta conta já está regularizada.</p>
        ) : data.payments.some((payment) => payment.paymentType === 'ACQUISITION' && payment.status === 'PENDING') ? (
          <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm font-medium text-amber-800">Já existe um comprovativo em análise. Aguarde a validação antes de enviar outro.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Método de pagamento
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as 'BANK_TRANSFER' | 'MULTICAIXA_EXPRESS')} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3">
                <option value="BANK_TRANSFER">Transferência bancária</option>
                <option value="MULTICAIXA_EXPRESS">Multicaixa Express</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Comprovativo (PDF, JPG ou PNG; máximo 7 MB)
              <input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2 text-sm" />
            </label>
            <label className="block text-sm font-medium text-slate-700 md:col-span-2">Observação (opcional)
              <textarea value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm" placeholder="Ex.: nome do titular da transferência ou referência da operação." />
            </label>
            <div className="md:col-span-2">
              <button disabled={!proofFile || submitting} onClick={() => void submitPayment('ACQUISITION')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                <Upload className="h-4 w-4" /> {submitting ? 'A enviar...' : 'Enviar comprovativo'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Enviar comprovativo de manutenção</h2>
        <p className="mt-1 text-sm text-slate-500">Valor por ciclo de 30 dias: {money(account.monthlyFeeKz)}.</p>
        {!account.activatedAt ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">A manutenção ficará disponível depois da aprovação da aquisição e activação da conta.</p>
        ) : !monthlyDue ? (
          <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">Ainda está no período gratuito ou antes do primeiro vencimento. Não é necessário pagar agora.</p>
        ) : monthlyPending ? (
          <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Já existe um comprovativo de manutenção em análise. Aguarde a validação administrativa.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">Método de pagamento
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as 'BANK_TRANSFER' | 'MULTICAIXA_EXPRESS')} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3">
                <option value="BANK_TRANSFER">Transferência bancária</option>
                <option value="MULTICAIXA_EXPRESS">Multicaixa Express</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">Comprovativo (PDF, JPG ou PNG; máximo 7 MB)
              <input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" onChange={(event) => setProofFile(event.target.files?.[0] || null)} className="mt-1 block w-full rounded-xl border border-slate-300 bg-white p-2 text-sm" />
            </label>
            <label className="block text-sm font-medium text-slate-700 md:col-span-2">Observação (opcional)
              <textarea value={paymentNote} onChange={(event) => setPaymentNote(event.target.value)} maxLength={500} rows={2} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm" placeholder="Referência da transferência ou operação." />
            </label>
            <div className="md:col-span-2">
              <button disabled={!proofFile || submitting} onClick={() => void submitPayment('MONTHLY')} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                <Upload className="h-4 w-4" /> {submitting ? 'A enviar...' : 'Enviar comprovativo de manutenção'}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Histórico de pagamentos</h2>
        {data.payments.length === 0 ? (
          <div className="mt-4 rounded-xl bg-slate-50 p-6 text-center text-sm text-slate-500">Ainda não existem pagamentos submetidos nesta conta.</div>
        ) : (
          <div className="mt-4 space-y-3">
            {data.payments.map((payment) => (
              <article key={payment.id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900">{payment.paymentType === 'ACQUISITION' ? 'Pagamento de aquisição' : 'Manutenção mensal'}</p>
                    <p className="mt-1 text-xs text-slate-500">{date(payment.createdAt)} · {payment.paymentMethod === 'BANK_TRANSFER' ? 'Transferência bancária' : 'Multicaixa Express'}</p>
                    {payment.periodStart && <p className="mt-1 text-xs text-slate-500">Período: {date(payment.periodStart)} a {date(payment.periodEnd)}</p>}
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-900">{money(payment.amountKz)}</p>
                    <span className={`mt-1 inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${statusStyle[payment.status] || statusStyle.PENDING}`}>
                      {payment.status === 'APPROVED' ? <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> : payment.status === 'REJECTED' ? <XCircle className="mr-1 h-3.5 w-3.5" /> : <Clock3 className="mr-1 h-3.5 w-3.5" />}
                      {statusLabel[payment.status] || payment.status}
                    </span>
                  </div>
                </div>
                {payment.adminNote && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Nota da administração: {payment.adminNote}</p>}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
