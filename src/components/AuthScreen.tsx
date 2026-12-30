import React, { useState } from 'react';
import {
  Lock,
  ArrowRight,
  UserPlus,
  CheckCircle2,
  User,
  KeyRound,
  ArrowLeft,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { AppUser, BootstrapInfo } from '../types';

interface AuthScreenProps {
  bootstrapInfo: BootstrapInfo;
  onLoginSuccess: (token: string, user: AppUser) => void;
}

type AuthView =
  | 'login'
  | 'register'
  | 'verify-email'
  | 'recover'
  | 'verify-recovery-code'
  | 'reset'
  | 'platform-setup';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  bootstrapInfo,
  onLoginSuccess,
}) => {
  const [view, setView] = useState<AuthView>('login');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register ADM state
  const [storeName, setStoreName] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [recoveryPin, setRecoveryPin] = useState('');

  // Email verification state
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verificationCode, setVerificationCode] = useState('');

  // Recovery state
  const [recoverMode, setRecoverMode] = useState<'email' | 'pin'>(
    bootstrapInfo.emailConfigured ? 'email' : 'pin'
  );
  const [recoverEmail, setRecoverEmail] = useState('');
  const [recoverPinInput, setRecoverPinInput] = useState('');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [platformSetupToken, setPlatformSetupToken] = useState('');
  const [platformAdminName, setPlatformAdminName] = useState('Vladimiro Suzana Laurindo');
  const [platformAdminPassword, setPlatformAdminPassword] = useState('');
  const [platformAdminConfirm, setPlatformAdminConfirm] = useState('');

  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [noUsersError, setNoUsersError] = useState(false);
  const [loading, setLoading] = useState(false);

  const switchView = (next: AuthView) => {
    setErrorMsg('');
    setSuccessMsg('');
    setNoUsersError(false);
    setView(next);
  };


  const handlePlatformSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (platformAdminPassword.length < 12) {
      setErrorMsg('A senha deve ter pelo menos 12 caracteres.');
      return;
    }
    if (platformAdminPassword !== platformAdminConfirm) {
      setErrorMsg('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/platform/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          setupToken: platformSetupToken.trim(),
          name: platformAdminName.trim(),
          email: 'vladimirolaurindo@outlook.com',
          password: platformAdminPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível configurar o acesso administrativo.');
      setLoginEmail('vladimirolaurindo@outlook.com');
      setLoginPassword('');
      setPlatformSetupToken('');
      setPlatformAdminPassword('');
      setPlatformAdminConfirm('');
      setSuccessMsg(data.message || 'Acesso criado. Entre com o email e a senha definidos.');
      setView('login');
    } catch (err: any) {
      setErrorMsg(err.message || 'Falha ao configurar o acesso administrativo.');
    } finally {
      setLoading(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNoUsersError(false);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === 'NO_USERS') {
          setNoUsersError(true);
        }
        if (data.code === 'EMAIL_NOT_VERIFIED' && data.email) {
          setVerifyEmail(data.email);
          setVerificationCode('');
          setView('verify-email');
          setErrorMsg(data.error);
          return;
        }
        throw new Error(data.error || 'Credenciais inválidas.');
      }
      onLoginSuccess(data.token, data.user);
    } catch (err: any) {
      setErrorMsg(err.message || 'Credenciais inválidas. Verifique o usuário e a senha.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!password || password.length < 8) {
      setErrorMsg('A senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('As senhas não coincidem. Por favor, verifique.');
      return;
    }
    if (!recoveryPin || recoveryPin.trim().length < 8) {
      setErrorMsg('Defina um PIN de recuperação com pelo menos 8 caracteres/dígitos.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName,
          name,
          email,
          phone,
          address,
          password,
          recoveryPin: recoveryPin.trim(),
          role: 'ADMINISTRADOR',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao criar conta de Administrador.');

      if (data.requiresEmailVerification) {
        setVerifyEmail(data.email || email);
        setVerificationCode('');
        setSuccessMsg(
          data.message || `Enviámos um código de confirmação para ${data.email || email}.`
        );
        setView('verify-email');
        return;
      }

      setSuccessMsg(data.message || 'Conta de Administrador criada com sucesso!');
      setTimeout(() => {
        onLoginSuccess(data.token, data.user);
      }, 900);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao criar conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: verifyEmail, code: verificationCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Código inválido.');
      setSuccessMsg('Email confirmado com sucesso!');
      setTimeout(() => {
        onLoginSuccess(data.token, data.user);
      }, 600);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao confirmar email.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: verifyEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível reenviar o email.');
      setSuccessMsg(data.message || 'Novo código enviado para o seu email.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao reenviar código.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: recoverEmail,
          mode: recoverMode,
          recoveryPin: recoverMode === 'pin' ? recoverPinInput : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.emailNotConfigured) {
          setRecoverMode('pin');
        }
        throw new Error(data.error || 'Dados de recuperação inválidos.');
      }

      if (data.method === 'email') {
        setRecoverEmail(data.email || recoverEmail);
        setRecoveryCodeInput('');
        setSuccessMsg(data.message || 'Código enviado para o seu email!');
        setView('verify-recovery-code');
        return;
      }

      setResetToken(data.resetToken);
      setRecoverEmail(data.email || recoverEmail);
      setSuccessMsg('Identidade confirmada! Defina a sua nova senha.');
      setTimeout(() => {
        setSuccessMsg('');
        setView('reset');
      }, 700);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao verificar conta.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyRecoveryCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/verify-recovery-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoverEmail, code: recoveryCodeInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Código incorreto.');
      setResetToken(data.resetToken);
      setSuccessMsg('Código confirmado! Defina a sua nova senha.');
      setTimeout(() => {
        setSuccessMsg('');
        setView('reset');
      }, 600);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao validar código.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendRecoveryCode = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoverEmail, mode: 'email' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao reenviar código.');
      setSuccessMsg(data.message || 'Novo código enviado para o seu email.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao reenviar código.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPassword.length < 8) {
      setErrorMsg('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('As senhas não coincidem.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recoverEmail, newPassword, resetToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao redefinir senha.');
      setSuccessMsg('Senha redefinida com sucesso! Faça login com a nova senha.');
      setTimeout(() => {
        setSuccessMsg('');
        setView('login');
        setLoginEmail(recoverEmail);
        setLoginPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setRecoverPinInput('');
        setRecoveryCodeInput('');
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao redefinir senha.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-900 px-5 py-6 sm:px-6 sm:py-8 text-white text-center relative overflow-hidden">
          <div className="absolute -right-10 -top-10 w-40 h-40 bg-emerald-500/20 rounded-full blur-2xl pointer-events-none" />
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-400 mx-auto flex items-center justify-center text-slate-950 text-2xl font-black shadow-lg shadow-emerald-500/30 mb-3 sm:mb-4">
            📦
          </div>
          <h1 className="text-lg sm:text-2xl font-black tracking-tight break-words px-2">
            {bootstrapInfo.storeName}
          </h1>
          <p className="text-[11px] sm:text-xs text-emerald-400 font-semibold uppercase tracking-wider mt-1">
            Gestão de Estoque Pro • Moeda: {bootstrapInfo.currency}
          </p>
        </div>

        {/* Form area */}
        <div className="p-5 sm:p-8">
          {successMsg && (
            <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-start gap-2.5 text-emerald-800 text-xs font-semibold animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-semibold leading-relaxed animate-fadeIn space-y-2">
              <p>{errorMsg}</p>
              {noUsersError && (
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Criar Conta de Administrador Agora
                </button>
              )}
            </div>
          )}

          {/* VIEW: LOGIN */}
          {view === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <h2 className="text-lg font-bold text-slate-900">Iniciar Sessão</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Introduza o seu usuário ou email e senha para aceder
                </p>
              </div>

              {!bootstrapInfo.hasUsers && !noUsersError && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-2">
                  <p className="font-semibold leading-relaxed">
                    Nenhuma conta registada ainda. Crie primeiro a conta do Administrador para começar.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchView('register')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Criar Conta de Administrador
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Usuário ou Email
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="ex: admin@loja.ao ou nome"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl pl-10 pr-4 py-3 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Senha
                  </label>
                  <button
                    type="button"
                    onClick={() => switchView('recover')}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 transition-colors cursor-pointer"
                  >
                    Esqueceu a senha?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl pl-10 pr-4 py-3 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-50"
              >
                <span>{loading ? 'A entrar...' : 'Entrar no Sistema'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-4 text-center border-t border-slate-100">
                <p className="text-xs text-slate-500">Ainda não tem conta?</p>
                <button
                  type="button"
                  onClick={() => switchView('register')}
                  className="mt-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  {bootstrapInfo.hasUsers ? 'Criar Conta' : 'Criar Conta de Administrador'}
                </button>
                <button
                  type="button"
                  onClick={() => switchView('platform-setup')}
                  className="mt-3 text-[11px] font-semibold text-slate-500 hover:text-emerald-700 cursor-pointer"
                >
                  Configurar acesso de administração da plataforma
                </button>
              </div>
            </form>
          )}

          {/* VIEW: PLATFORM ADMIN SETUP */}
          {view === 'platform-setup' && (
            <form onSubmit={handlePlatformSetupSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><Lock className="h-6 w-6" /></div>
                <h2 className="text-lg font-bold text-slate-900">Configurar administração global</h2>
                <p className="mt-1 text-xs text-slate-500">Acesso reservado ao email autorizado. O código de configuração é de utilização única.</p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Código de configuração</label>
                <input type="password" autoComplete="one-time-code" required value={platformSetupToken} onChange={(e) => setPlatformSetupToken(e.target.value)} className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm" placeholder="Introduza o código recebido" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Nome do administrador</label>
                <input type="text" required minLength={2} maxLength={100} value={platformAdminName} onChange={(e) => setPlatformAdminName(e.target.value)} className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Email autorizado</label>
                <input type="email" readOnly value="vladimirolaurindo@outlook.com" className="w-full rounded-2xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-600" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Criar senha (mínimo 12 caracteres)</label>
                <input type="password" required minLength={12} autoComplete="new-password" value={platformAdminPassword} onChange={(e) => setPlatformAdminPassword(e.target.value)} className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-600">Confirmar senha</label>
                <input type="password" required minLength={12} autoComplete="new-password" value={platformAdminConfirm} onChange={(e) => setPlatformAdminConfirm(e.target.value)} className="w-full rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm" />
              </div>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={() => switchView('login')} className="flex-1 rounded-2xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">Voltar</button>
                <button type="submit" disabled={loading} className="flex-1 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{loading ? 'A configurar...' : 'Criar acesso seguro'}</button>
              </div>
            </form>
          )}

          {/* VIEW: REGISTER */}
          {view === 'register' && (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                <div className="text-center mb-4">
                  <h2 className="text-lg font-bold text-slate-900">Criar Conta de Administrador</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Crie o acesso principal e identifique a empresa. Cada loja deve ter a sua própria conta.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Nome da Loja / Empresa
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="Ex.: Mini Mercado Central"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">Esta loja terá os seus próprios produtos, fornecedores, movimentos e utilizadores.</p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex.: Carlos Manuel Silva"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Email ou Usuário
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="admin@loja.ao"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Número de telefone</label>
                    <input type="tel" required maxLength={24} placeholder="+244 9XX XXX XXX" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Endereço completo</label>
                    <input type="text" required minLength={5} maxLength={250} placeholder="Rua, bairro, município e província" value={address} onChange={(e) => setAddress(e.target.value)} className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Senha de acesso
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Mín. 8 caracteres"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                      Confirmar Senha
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Repita a senha"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    PIN de Recuperação (para esquecimento)
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Crie um código secreto com pelo menos 8 caracteres"
                    value={recoveryPin}
                    onChange={(e) => setRecoveryPin(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <p className="text-[11px] text-slate-500">O PIN é usado para confirmar a sua identidade na recuperação da senha. Não use uma data pública e não partilhe este código.</p>

                <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="flex-1 py-3 rounded-2xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Já tenho conta
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all disabled:opacity-50 cursor-pointer"
                  >
                    {loading ? 'A criar...' : 'Criar Conta ADM'}
                  </button>
                </div>
              </form>
          )}

          {/* VIEW: VERIFY REGISTRATION EMAIL */}
          {view === 'verify-email' && (
            <form onSubmit={handleVerifyEmailSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Mail className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">Confirmar Email</h2>
                <p className="text-xs text-slate-500 mt-1 break-all">
                  Introduza o código de 6 dígitos enviado para <strong>{verifyEmail}</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Código de Confirmação
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-3 text-center tracking-[0.4em] text-lg font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'A confirmar...' : 'Confirmar Email e Entrar'}
              </button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className="text-slate-600 hover:text-slate-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Voltar
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendVerification}
                  className="text-emerald-600 hover:text-emerald-700 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reenviar Código
                </button>
              </div>
            </form>
          )}

          {/* VIEW: RECOVER PASSWORD */}
          {view === 'recover' && (
            <form onSubmit={handleRecoverSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <KeyRound className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">Recuperar Senha</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {bootstrapInfo.emailConfigured
                    ? 'Escolha receber um código por email ou validar pelo seu PIN de segurança.'
                    : 'O envio de emails está temporariamente desativado. Utilize o PIN de recuperação que definiu no cadastro.'}
                </p>
              </div>

              {bootstrapInfo.emailConfigured ? (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setRecoverMode('email');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      recoverMode === 'email'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Por Email
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setRecoverMode('pin');
                    }}
                    className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      recoverMode === 'pin'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Por PIN
                  </button>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Usuário ou Email da Conta
                </label>
                <input
                  type="text"
                  required
                  placeholder="seu.email@loja.ao ou usuário"
                  value={recoverEmail}
                  onChange={(e) => setRecoverEmail(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-3 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {recoverMode === 'pin' && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                    PIN de Recuperação
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Código PIN definido no cadastro"
                    value={recoverPinInput}
                    onChange={(e) => setRecoverPinInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-3 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => switchView('login')}
                  className="flex-1 py-3 rounded-2xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" /> Voltar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-600/20 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'A processar...'
                    : recoverMode === 'email'
                    ? 'Enviar Código por Email'
                    : 'Verificar PIN'}
                </button>
              </div>
            </form>
          )}

          {/* VIEW: VERIFY RECOVERY CODE FROM EMAIL */}
          {view === 'verify-recovery-code' && (
            <form onSubmit={handleVerifyRecoveryCodeSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <Mail className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">Código de Recuperação</h2>
                <p className="text-xs text-slate-500 mt-1 break-all">
                  Introduza o código de 6 dígitos enviado para <strong>{recoverEmail}</strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Código Recebido no Email
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="000000"
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-3 text-center tracking-[0.4em] text-lg font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'A validar...' : 'Validar Código'}
              </button>

              <div className="flex items-center justify-between pt-2 text-xs">
                <button
                  type="button"
                  onClick={() => switchView('recover')}
                  className="text-slate-600 hover:text-slate-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Voltar
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendRecoveryCode}
                  className="text-indigo-600 hover:text-indigo-800 font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reenviar Email
                </button>
              </div>
            </form>
          )}

          {/* VIEW: RESET PASSWORD */}
          {view === 'reset' && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div className="text-center mb-5">
                <h2 className="text-lg font-bold text-slate-900">Definir Nova Senha</h2>
                <p className="text-xs text-slate-500 mt-1 break-all">
                  Nova senha para {recoverEmail}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Nova Senha
                </label>
                <input
                  type="password"
                  required
                  placeholder="Mínimo 8 caracteres"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                  Confirmar Nova Senha
                </label>
                <input
                  type="password"
                  required
                  placeholder="Repita a nova senha"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-2xl px-4 py-2.5 text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all disabled:opacity-50 cursor-pointer"
                >
                  {loading ? 'A atualizar...' : 'Atualizar Senha'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
