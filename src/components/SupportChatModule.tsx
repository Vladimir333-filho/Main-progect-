import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw, Send, Plus, CheckCircle2, Lock, Unlock } from 'lucide-react';

type Conversation = {
  id: string;
  accountId: string;
  subject: string;
  status: 'OPEN' | 'CLOSED';
  createdAt: string;
  lastMessageAt: string;
  companyName: string;
  customerName: string;
  customerEmail: string;
};

type Message = {
  id: string;
  senderUserId: string;
  senderRole: 'CUSTOMER' | 'ADMIN';
  senderName: string;
  body: string;
  createdAt: string;
};

interface Props {
  token: string;
  isPlatformAdmin: boolean;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export const SupportChatModule: React.FC<Props> = ({ token, isPlatformAdmin, onNotify }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [subject, setSubject] = useState('');
  const [draft, setDraft] = useState('');
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const loadConversations = useCallback(async (preferredId?: string) => {
    setLoading(true);
    try {
      const response = await fetch('/api/support/conversations', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar as conversas.');
      const list: Conversation[] = result.conversations || [];
      setConversations(list);
      setSelectedId((currentId) => preferredId && list.some((item) => item.id === preferredId)
        ? preferredId
        : currentId && list.some((item) => item.id === currentId)
          ? currentId
          : list[0]?.id || '');
      if (!isPlatformAdmin && list.length === 0) setCreating(true);
    } catch (error: any) {
      onNotify('error', error.message || 'Erro ao carregar o suporte.');
    } finally {
      setLoading(false);
    }
  }, [token, isPlatformAdmin, onNotify]);

  const loadMessages = useCallback(async (conversationId: string) => {
    if (!conversationId) { setMessages([]); return; }
    setMessagesLoading(true);
    try {
      const response = await fetch('/api/support/conversations/' + encodeURIComponent(conversationId) + '/messages', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar as mensagens.');
      setMessages(result.messages || []);
      setConversations((prev) => prev.map((item) => item.id === conversationId ? { ...item, status: result.status } : item));
    } catch (error: any) {
      onNotify('error', error.message || 'Erro ao carregar mensagens.');
    } finally {
      setMessagesLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => { if (selectedId) void loadMessages(selectedId); else setMessages([]); }, [selectedId, loadMessages]);

  useEffect(() => {
    if (!selectedId) return;
    const interval = window.setInterval(() => { void loadMessages(selectedId); }, 10000);
    return () => window.clearInterval(interval);
  }, [selectedId, loadMessages]);

  useEffect(() => {
    const interval = window.setInterval(() => { void loadConversations(selectedId); }, 25000);
    return () => window.clearInterval(interval);
  }, [selectedId, loadConversations]);

  const selected = conversations.find((item) => item.id === selectedId) || null;

  const sendMessage = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    if (!selectedId && !isPlatformAdmin) {
      if (subject.trim().length < 4) {
        onNotify('error', 'Indique um assunto com pelo menos 4 caracteres.');
        return;
      }
      setSending(true);
      try {
        const response = await fetch('/api/support/conversations', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: subject.trim(), body }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Não foi possível abrir o pedido de suporte.');
        setDraft('');
        setSubject('');
        setCreating(false);
        await loadConversations(result.conversationId);
        onNotify('success', 'Pedido enviado ao suporte.');
      } catch (error: any) {
        onNotify('error', error.message || 'Falha ao enviar pedido.');
      } finally {
        setSending(false);
      }
      return;
    }
    if (!selectedId) return;
    setSending(true);
    try {
      const response = await fetch('/api/support/conversations/' + encodeURIComponent(selectedId) + '/messages', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível enviar a mensagem.');
      setDraft('');
      await Promise.all([loadMessages(selectedId), loadConversations(selectedId)]);
    } catch (error: any) {
      onNotify('error', error.message || 'Falha ao enviar mensagem.');
    } finally {
      setSending(false);
    }
  };

  const changeStatus = async () => {
    if (!selected) return;
    const status = selected.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      const response = await fetch('/api/support/conversations/' + encodeURIComponent(selected.id) + '/status', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível alterar o estado.');
      await loadConversations(selected.id);
      onNotify('success', status === 'CLOSED' ? 'Conversa encerrada.' : 'Conversa reaberta.');
    } catch (error: any) {
      onNotify('error', error.message || 'Falha ao alterar estado.');
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><MessageCircle className="h-4 w-4" /> {isPlatformAdmin ? 'Atendimento ao cliente' : 'Apoio ao cliente'}</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Chat de suporte</h1>
          <p className="mt-1 text-sm text-slate-500">{isPlatformAdmin ? 'Responda às solicitações privadas enviadas pelos clientes.' : 'Envie uma mensagem directamente à administração global. As respostas são actualizadas automaticamente.'}</p>
        </div>
        <button onClick={() => void loadConversations(selectedId)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700"><RefreshCw className="h-4 w-4" /> Actualizar</button>
      </header>

      <div className="grid min-h-[560px] gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-100 p-4">
            <div>
              <h2 className="font-bold text-slate-900">{isPlatformAdmin ? 'Pedidos recebidos' : 'As minhas conversas'}</h2>
              <p className="text-xs text-slate-500">{conversations.length} conversa(s)</p>
            </div>
            {!isPlatformAdmin && <button onClick={() => { setSelectedId(''); setMessages([]); setCreating(true); }} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Plus className="h-4 w-4" /> Novo</button>}
          </div>
          {loading ? <div className="p-6 text-center text-sm text-slate-500"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" />A carregar...</div> : conversations.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">Ainda não existem conversas.</p> : (
            <div className="max-h-[470px] overflow-y-auto">
              {conversations.map((item) => (
                <button key={item.id} onClick={() => { setSelectedId(item.id); setCreating(false); }} className={'block w-full border-b border-slate-100 p-4 text-left transition ' + (selectedId === item.id ? 'bg-emerald-50' : 'hover:bg-slate-50')}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-slate-800">{isPlatformAdmin ? item.companyName : item.subject}</span>
                    <span className={'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ' + (item.status === 'OPEN' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600')}>{item.status === 'OPEN' ? 'Aberta' : 'Encerrada'}</span>
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-600">{isPlatformAdmin ? item.customerName + (item.customerEmail ? ' · ' + item.customerEmail : '') : item.subject}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{new Date(item.lastMessageAt).toLocaleString('pt-AO')}</p>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="flex min-h-[560px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {creating && !isPlatformAdmin ? (
            <>
              <div className="border-b border-slate-100 p-4"><h2 className="font-bold text-slate-900">Novo pedido de suporte</h2><p className="text-xs text-slate-500">Descreva a sua dúvida ou problema.</p></div>
              <div className="flex flex-1 flex-col gap-3 p-4">
                <label className="text-sm font-semibold text-slate-700">Assunto<input value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={120} placeholder="Ex.: Problema ao registar produto" className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm font-normal" /></label>
                <label className="flex flex-1 flex-col text-sm font-semibold text-slate-700">Mensagem<textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={5000} rows={8} placeholder="Explique como podemos ajudar..." className="mt-1 min-h-[180px] flex-1 rounded-xl border border-slate-300 p-3 text-sm font-normal" /></label>
                <div className="flex justify-end"><button disabled={sending || !draft.trim() || subject.trim().length < 4} onClick={() => void sendMessage()} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" />{sending ? 'A enviar...' : 'Enviar pedido'}</button></div>
              </div>
            </>
          ) : selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                <div><h2 className="font-bold text-slate-900">{selected.subject}</h2><p className="text-xs text-slate-500">{isPlatformAdmin ? selected.companyName + ' · ' + selected.customerName + (selected.customerEmail ? ' · ' + selected.customerEmail : '') : 'Conversa com a administração global'}</p></div>
                {isPlatformAdmin && <button onClick={() => void changeStatus()} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">{selected.status === 'OPEN' ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}{selected.status === 'OPEN' ? 'Encerrar conversa' : 'Reabrir conversa'}</button>}
                {!isPlatformAdmin && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Suporte oficial</span>}
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4">
                {messagesLoading ? <p className="py-8 text-center text-sm text-slate-500"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" />A carregar mensagens...</p> : messages.map((message) => {
                  const own = isPlatformAdmin ? message.senderRole === 'ADMIN' : message.senderRole === 'CUSTOMER';
                  return <div key={message.id} className={'flex ' + (own ? 'justify-end' : 'justify-start')}><div className={'max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ' + (own ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-800')}><p className={'mb-1 text-[11px] font-bold ' + (own ? 'text-emerald-100' : 'text-slate-500')}>{message.senderName}</p><p className="whitespace-pre-wrap break-words text-sm">{message.body}</p><p className={'mt-2 text-right text-[10px] ' + (own ? 'text-emerald-100' : 'text-slate-400')}>{new Date(message.createdAt).toLocaleString('pt-AO')}</p></div></div>;
                })}
                {!messagesLoading && messages.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Ainda não existem mensagens nesta conversa.</p>}
              </div>
              {selected.status === 'OPEN' ? <div className="flex items-end gap-2 border-t border-slate-100 p-3"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={5000} placeholder="Escreva a sua mensagem..." className="min-h-[48px] flex-1 resize-y rounded-xl border border-slate-300 p-3 text-sm" /><button disabled={sending || !draft.trim()} onClick={() => void sendMessage()} className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4" /><span className="hidden sm:inline">{sending ? 'A enviar...' : 'Enviar'}</span></button></div> : <p className="border-t border-slate-100 bg-slate-50 p-4 text-center text-xs text-slate-500">Esta conversa está encerrada. {isPlatformAdmin ? 'Pode reabri-la para continuar o atendimento.' : 'Contacte o suporte caso precise de continuar.'}</p>}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-500"><MessageCircle className="mb-3 h-10 w-10 text-slate-300" /><p className="font-semibold">Seleccione uma conversa</p><p className="mt-1 text-sm">{isPlatformAdmin ? 'Escolha um pedido de cliente para responder.' : 'Abra um novo pedido para falar com o suporte.'}</p></div>
          )}
        </section>
      </div>
    </div>
  );
};
