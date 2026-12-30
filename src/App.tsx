import React, { useState, useEffect, useCallback } from 'react';
import {
  DBData,
  StoreConfig as StoreConfigType,
  Product,
  Category,
  Supplier,
  Movement,
  AppUser,
  BootstrapInfo,
  AccountStore,
} from './types';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { StoreConfig } from './components/StoreConfig';
import { Inventory } from './components/Inventory';
import { Movements } from './components/Movements';
import { Categories } from './components/Categories';
import { Suppliers } from './components/Suppliers';
import { Reports } from './components/Reports';
import { UsersModule } from './components/UsersModule';
import { UserGuide } from './components/UserGuide';
import { BillingModule } from './components/BillingModule';
import { PlatformBillingModule } from './components/PlatformBillingModule';
import { SupportChatModule } from './components/SupportChatModule';
import { ToastContainer, ToastMessage } from './components/Toast';

const TOKEN_STORAGE_KEY = 'estoque_pro_token';

export default function App() {
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [authToken, setAuthToken] = useState<string>(
    () => localStorage.getItem(TOKEN_STORAGE_KEY) || ''
  );

  const [bootstrapInfo, setBootstrapInfo] = useState<BootstrapInfo>({
    hasUsers: false,
    storeName: 'Loja Online',
    currency: 'Kz',
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // DB State
  const [storeConfig, setStoreConfig] = useState<StoreConfigType>({
    name: 'Loja Online',
    location: 'Luanda, Angola',
    manager: 'Administrador',
    conferenceDate: new Date().toISOString().split('T')[0],
    phone: '',
    email: '',
    mainSupplier: '',
    supplierContact: '',
    defaultProfitMargin: 30,
    currency: 'Kz',
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [availableStores, setAvailableStores] = useState<AccountStore[]>([]);
  const [currentUser, setCurrentUser] = useState<AppUser>({
    id: '',
    name: 'Utilizador',
    email: '',
    role: 'OPERADOR',
    active: true,
  });

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = 'toast-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/bootstrap');
      if (res.ok) {
        const info: BootstrapInfo = await res.json();
        setBootstrapInfo(info);
      }
    } catch (err) {
      console.error('Error fetching bootstrap:', err);
    }
  }, []);

  const fetchData = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? authToken;
      if (!token) {
        setIsLoggedIn(false);
        setLoading(false);
        return;
      }

      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [meRes, storeRes, storesRes] = await Promise.all([
          fetch('/api/auth/me', { headers }),
          fetch('/api/store', { headers }),
          fetch('/api/account/stores', { headers }),
        ]);

        if (meRes.status === 401 || storeRes.status === 401) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setAuthToken('');
          setIsLoggedIn(false);
          await fetchBootstrap();
          return;
        }

        if (!meRes.ok || !storeRes.ok || !storesRes.ok) {
          throw new Error('Erro ao carregar dados da loja.');
        }

        const meData = await meRes.json();
        const data: DBData = await storeRes.json();
        const storesData: { stores: AccountStore[] } = await storesRes.json();
        setAvailableStores(storesData.stores || []);

        setCurrentUser(meData.user);
        if (String(meData.user.email || '').trim().toLowerCase() === 'vladimirolaurindo@outlook.com') {
          setCurrentTab('platform-payments');
        }
        setStoreConfig(data.config);
        setProducts(data.products);
        setCategories(data.categories);
        setSuppliers(data.suppliers);
        setMovements(data.movements);
        setUsers(data.users);
        setBootstrapInfo({
          hasUsers: true,
          storeName: data.config.name,
          currency: data.config.currency,
        });
        setIsLoggedIn(true);
      } catch (err) {
        console.error('Error fetching store data:', err);
      } finally {
        setLoading(false);
      }
    },
    [authToken, fetchBootstrap]
  );

  useEffect(() => {
    const init = async () => {
      await fetchBootstrap();
      const savedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (savedToken) {
        setAuthToken(savedToken);
        await fetchData(savedToken);
      } else {
        setLoading(false);
      }
    };
    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLoginSuccess = async (token: string, user: AppUser) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    setAuthToken(token);
    setCurrentUser(user);
    setCurrentTab(user.email.trim().toLowerCase() === 'vladimirolaurindo@outlook.com' ? 'platform-payments' : 'dashboard');
    setIsLoggedIn(true);
    await fetchData(token);
    notify('success', `Bem-vindo, ${user.name}!`);
  };

  const handleLogout = async () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken('');
    setIsLoggedIn(false);
    setCurrentTab('dashboard');
    setProducts([]);
    setMovements([]);
    setUsers([]);
    setAvailableStores([]);
    await fetchBootstrap();
  };

  const handleSwitchStore = async (storeId: string) => {
    if (!storeId || availableStores.length < 2) return;
    try {
      const res = await fetch('/api/auth/switch-store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ storeId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível mudar de loja.');
      localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
      setAuthToken(data.token);
      setCurrentTab('dashboard');
      setLoading(true);
      await fetchData(data.token);
      notify('success', 'Loja alterada com segurança.');
    } catch (err: any) {
      notify('error', err.message || 'Erro ao mudar de loja.');
    }
  };

  const handleCreateStore = async (name: string) => {
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      notify('error', 'Introduza um nome de loja com pelo menos 2 caracteres.');
      return;
    }
    try {
      const res = await fetch('/api/account/stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Não foi possível criar a loja.');
      await fetchData();
      notify('success', `Loja "${cleanName}" criada na sua conta.`);
    } catch (err: any) {
      notify('error', err.message || 'Erro ao criar loja.');
    }
  };

  const authFetch = async (url: string, options: RequestInit = {}) => {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
        ...(options.headers || {}),
      },
    });
    if (res.status === 401) {
      await handleLogout();
      throw new Error('Sessão expirada. Inicie sessão novamente.');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(body.error || 'Ocorreu um erro na operação.');
    }
    return body;
  };

  // API Actions
  const handleSaveConfig = async (newConfig: StoreConfigType) => {
    await authFetch('/api/config', {
      method: 'PUT',
      body: JSON.stringify(newConfig),
    });
    await fetchData();
    notify('success', 'Configuração da loja guardada com sucesso!');
  };

  const handleAddProduct = async (prod: Partial<Product>) => {
    await authFetch('/api/products', {
      method: 'POST',
      body: JSON.stringify(prod),
    });
    await fetchData();
  };

  const handleEditProduct = async (id: string, prod: Partial<Product>) => {
    await authFetch(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(prod),
    });
    await fetchData();
  };

  const handleDeleteProduct = async (id: string) => {
    await authFetch(`/api/products/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const handleImportProducts = async (importedProducts: Partial<Product>[]) => {
    await authFetch('/api/products/import', {
      method: 'POST',
      body: JSON.stringify({ products: importedProducts }),
    });
    await fetchData();
  };

  const handleRegisterMovement = async (data: {
    type: 'ENTRADA' | 'SAIDA';
    subType: string;
    productId: string;
    quantity: number;
    observation: string;
  }) => {
    await authFetch('/api/movements', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    await fetchData();
  };

  const handleReverseMovement = async (id: string) => {
    try {
      await authFetch(`/api/movements/${id}/reverse`, { method: 'POST' });
      await fetchData();
      return;
    } catch (operationError) {
      // The transaction may have committed even if its response was lost.
      try {
        const verifyRes = await fetch('/api/store', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (verifyRes.ok) {
          const snapshot: DBData = await verifyRes.json();
          const original = snapshot.movements.find((movement) => movement.id === id);
          const reversalExists = snapshot.movements.some((movement) => movement.reversesId === id);
          if (original?.reversed || reversalExists) {
            setProducts(snapshot.products);
            setMovements(snapshot.movements);
            return;
          }
        }
      } catch {
        // Keep the original operation error if verification is also unavailable.
      }
      throw operationError;
    }
  };

  const handleAddCategory = async (cat: { name: string; description: string }) => {
    await authFetch('/api/categories', {
      method: 'POST',
      body: JSON.stringify(cat),
    });
    await fetchData();
  };

  const handleEditCategory = async (id: string, cat: { name: string; description: string }) => {
    await authFetch(`/api/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(cat),
    });
    await fetchData();
  };

  const handleDeleteCategory = async (id: string) => {
    await authFetch(`/api/categories/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const handleAddSupplier = async (sup: Omit<Supplier, 'id'>) => {
    await authFetch('/api/suppliers', {
      method: 'POST',
      body: JSON.stringify(sup),
    });
    await fetchData();
  };

  const handleEditSupplier = async (id: string, sup: Omit<Supplier, 'id'>) => {
    await authFetch(`/api/suppliers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(sup),
    });
    await fetchData();
  };

  const handleDeleteSupplier = async (id: string) => {
    await authFetch(`/api/suppliers/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const handleAddUser = async (user: {
    name: string;
    email: string;
    password: string;
    recoveryPin?: string;
    role: 'OPERADOR';
  }) => {
    const res = await authFetch('/api/users', {
      method: 'POST',
      body: JSON.stringify(user),
    });
    await fetchData();
    if (res.emailSent) {
      notify('info', `Email de boas-vindas enviado para ${user.email}.`);
    }
  };

  const handleUpdateUser = async (
    id: string,
    updates: { active?: boolean; password?: string; recoveryPin?: string }
  ) => {
    await authFetch(`/api/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
    await fetchData();
  };

  const handleDeleteUser = async (id: string) => {
    await authFetch(`/api/users/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const isPlatformAdmin = currentUser.email.trim().toLowerCase() === 'vladimirolaurindo@outlook.com';
  const lowStockCount = products.filter((p) => p.status === 'BAIXO' || p.status === 'FORA').length;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white p-4">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold tracking-wider">
            A carregar Gestão de Estoque Pro...
          </p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <>
        <AuthScreen bootstrapInfo={bootstrapInfo} onLoginSuccess={handleLoginSuccess} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex font-sans text-slate-900 overflow-x-hidden">
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentUser={currentUser}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        lowStockCount={lowStockCount}
        isPlatformAdmin={isPlatformAdmin}
      />

      <div className="flex-1 flex flex-col lg:pl-72 min-w-0">
        <Navbar
          setSidebarOpen={setSidebarOpen}
          currentUser={currentUser}
          onLogout={handleLogout}
          storeConfig={storeConfig}
          lowStockCount={lowStockCount}
          onNavigate={setCurrentTab}
          onNotify={notify}
          availableStores={availableStores}
          onSwitchStore={handleSwitchStore}
          activeStoreId={currentUser.storeId || ''}
          onCreateStore={handleCreateStore}
        />

        <main className="desktop-workspace flex-1 p-3 sm:p-6 md:p-8 2xl:p-10 max-w-[1600px] w-full mx-auto min-w-0">
          {!isPlatformAdmin && currentTab === 'dashboard' && (
            <Dashboard
              products={products}
              movements={movements}
              storeConfig={storeConfig}
              onNavigate={setCurrentTab}
            />
          )}

          {!isPlatformAdmin && currentTab === 'config' && currentUser.role === 'ADMINISTRADOR' && (
            <StoreConfig config={storeConfig} onSave={handleSaveConfig} />
          )}

          {!isPlatformAdmin && currentTab === 'inventory' && (
            <Inventory
              products={products}
              categories={categories}
              storeConfig={storeConfig}
              currentUser={currentUser}
              onAddProduct={handleAddProduct}
              onEditProduct={handleEditProduct}
              onDeleteProduct={handleDeleteProduct}
              onImportProducts={handleImportProducts}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'movements' && (
            <Movements
              products={products}
              movements={movements}
              storeConfig={storeConfig}
              onRegisterMovement={handleRegisterMovement}
              onReverseMovement={handleReverseMovement}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'categories' && (
            <Categories
              categories={categories}
              products={products}
              currentUser={currentUser}
              onAddCategory={handleAddCategory}
              onEditCategory={handleEditCategory}
              onDeleteCategory={handleDeleteCategory}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'suppliers' && (
            <Suppliers
              suppliers={suppliers}
              currentUser={currentUser}
              onAddSupplier={handleAddSupplier}
              onEditSupplier={handleEditSupplier}
              onDeleteSupplier={handleDeleteSupplier}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'reports' && (
            <Reports
              products={products}
              movements={movements}
              categories={categories}
              storeConfig={storeConfig}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'users' && currentUser.role === 'ADMINISTRADOR' && (
            <UsersModule
              users={users}
              currentUser={currentUser}
              onAddUser={handleAddUser}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
              onNotify={notify}
            />
          )}

          {!isPlatformAdmin && currentTab === 'guide' && <UserGuide />}

          {!isPlatformAdmin && currentTab === 'billing' && currentUser.role === 'ADMINISTRADOR' && currentUser.isAccountOwner === true && (
            <BillingModule token={authToken} onNotify={notify} />
          )}

          {isPlatformAdmin && currentTab === 'platform-customers' && (
            <PlatformBillingModule token={authToken} onNotify={notify} section="customers" />
          )}

          {isPlatformAdmin && currentTab === 'platform-payments' && (
            <PlatformBillingModule token={authToken} onNotify={notify} section="payments" />
          )}

          {currentTab === 'support' && (
            <SupportChatModule token={authToken} isPlatformAdmin={isPlatformAdmin} onNotify={notify} />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
