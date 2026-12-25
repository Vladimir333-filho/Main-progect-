import React, { useState, useEffect } from 'react';
import { 
  DBData, 
  StoreConfig as StoreConfigType, 
  Product, 
  Category, 
  Supplier, 
  Movement, 
  AppUser 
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

export default function App() {
  const [currentTab, setCurrentTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // DB State
  const [storeConfig, setStoreConfig] = useState<StoreConfigType>({
    name: "Minha Loja Comercial",
    location: "Insira a localização da loja",
    manager: "Administrador",
    conferenceDate: new Date().toISOString().split('T')[0],
    phone: "",
    email: "",
    mainSupplier: "",
    supplierContact: "",
    defaultProfitMargin: 30,
    currency: "MZN"
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [currentUser, setCurrentUser] = useState<AppUser>({
    id: 'usr-1',
    name: 'Administrador',
    email: 'admin@estoque.pro',
    role: 'ADMINISTRADOR',
    active: true
  });

  const fetchData = async () => {
    try {
      const res = await fetch('/api/store');
      const data: DBData = await res.json();
      setStoreConfig(data.config);
      setProducts(data.products);
      setCategories(data.categories);
      setSuppliers(data.suppliers);
      setMovements(data.movements);
      setAuditLogs(data.auditLogs);
      setUsers(data.users);
      if (data.users.length > 0 && !data.users.some(u => u.id === currentUser.id)) {
        setCurrentUser(data.users[0]);
      }
    } catch (err) {
      console.error('Error fetching store data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleLogin = (user: AppUser) => {
    setCurrentUser(user);
    setIsLoggedIn(true);
  };

  const handleLogout = () => {
    setIsLoggedIn(false);
  };

  const handleRegisterUser = async (user: { name: string; email: string; password?: string; role: 'ADMINISTRADOR' | 'OPERADOR' }) => {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(user)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao registar utilizador');
    }
    const newUser: AppUser = await res.json();
    await fetchData();
    return newUser;
  };

  const handlePerformLogin = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Credenciais inválidas.');
    }
    const user: AppUser = await res.json();
    return user;
  };

  // API Actions
  const handleSaveConfig = async (newConfig: StoreConfigType) => {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        'x-user': `${currentUser.name} (${currentUser.role})`
      },
      body: JSON.stringify(newConfig)
    });
    if (res.ok) {
      await fetchData();
    }
  };

  const handleAddProduct = async (prod: Partial<Product>) => {
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-user': `${currentUser.name} (${currentUser.role})`
      },
      body: JSON.stringify(prod)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao cadastrar produto');
    }
    await fetchData();
  };

  const handleEditProduct = async (id: string, prod: Partial<Product>) => {
    const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        'x-user': `${currentUser.name} (${currentUser.role})`
      },
      body: JSON.stringify(prod)
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao editar produto');
    }
    await fetchData();
  };

  const handleDeleteProduct = async (id: string) => {
    const res = await fetch(`/api/products/${id}`, {
      method: 'DELETE',
      headers: { 'x-user': `${currentUser.name} (${currentUser.role})` }
    });
    if (res.ok) {
      await fetchData();
    }
  };

  const handleImportProducts = async (importedProducts: Partial<Product>[]) => {
    const res = await fetch('/api/products/import', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'x-user': `${currentUser.name} (${currentUser.role})`
      },
      body: JSON.stringify({ products: importedProducts })
    });
    if (res.ok) {
      await fetchData();
    }
  };

  const handleRegisterMovement = async (data: any) => {
    const res = await fetch('/api/movements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, responsible: `${currentUser.name} (${currentUser.role})` })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao registar movimentação');
    }
    await fetchData();
  };

  const handleAddCategory = async (cat: { name: string; description: string }) => {
    await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cat)
    });
    await fetchData();
  };

  const handleEditCategory = async (id: string, cat: { name: string; description: string }) => {
    await fetch(`/api/categories/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cat)
    });
    await fetchData();
  };

  const handleDeleteCategory = async (id: string) => {
    await fetch(`/api/categories/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const handleAddSupplier = async (sup: Omit<Supplier, 'id'>) => {
    await fetch('/api/suppliers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sup)
    });
    await fetchData();
  };

  const handleEditSupplier = async (id: string, sup: Omit<Supplier, 'id'>) => {
    await fetch(`/api/suppliers/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sup)
    });
    await fetchData();
  };

  const handleDeleteSupplier = async (id: string) => {
    await fetch(`/api/suppliers/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const handleAddUser = async (user: { name: string; email: string; role: 'ADMINISTRADOR' | 'OPERADOR' }) => {
    await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(user)
    });
    await fetchData();
  };

  const handleDeleteUser = async (id: string) => {
    await fetch(`/api/users/${id}`, { method: 'DELETE' });
    await fetchData();
  };

  const lowStockCount = products.filter(p => p.status === 'BAIXO' || p.status === 'FORA').length;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold tracking-wider">A carregar Gestão de Estoque Pro...</p>
        </div>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <AuthScreen
        users={users}
        storeConfig={storeConfig}
        onLogin={handleLogin}
        onRegisterUser={handleRegisterUser}
        onPerformLogin={handlePerformLogin}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex font-sans text-slate-900 overflow-x-hidden">
      {/* Sidebar */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        currentUser={currentUser}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        lowStockCount={lowStockCount}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-72 min-w-0">
        <Navbar
          setSidebarOpen={setSidebarOpen}
          currentUser={currentUser}
          onLogout={handleLogout}
          storeConfig={storeConfig}
          lowStockCount={lowStockCount}
          onNavigate={setCurrentTab}
        />

        <main className="flex-1 p-4 sm:p-6 md:p-8 max-w-7xl w-full mx-auto">
          {currentTab === 'dashboard' && (
            <Dashboard
              products={products}
              movements={movements}
              storeConfig={storeConfig}
              onNavigate={setCurrentTab}
            />
          )}

          {currentTab === 'config' && currentUser.role === 'ADMINISTRADOR' && (
            <StoreConfig
              config={storeConfig}
              onSave={handleSaveConfig}
            />
          )}

          {currentTab === 'inventory' && (
            <Inventory
              products={products}
              categories={categories}
              storeConfig={storeConfig}
              currentUser={currentUser}
              onAddProduct={handleAddProduct}
              onEditProduct={handleEditProduct}
              onDeleteProduct={handleDeleteProduct}
              onImportProducts={handleImportProducts}
            />
          )}

          {currentTab === 'movements' && (
            <Movements
              products={products}
              movements={movements}
              storeConfig={storeConfig}
              currentUser={currentUser}
              onRegisterMovement={handleRegisterMovement}
            />
          )}

          {currentTab === 'categories' && (
            <Categories
              categories={categories}
              products={products}
              onAddCategory={handleAddCategory}
              onEditCategory={handleEditCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {currentTab === 'suppliers' && (
            <Suppliers
              suppliers={suppliers}
              onAddSupplier={handleAddSupplier}
              onEditSupplier={handleEditSupplier}
              onDeleteSupplier={handleDeleteSupplier}
            />
          )}

          {currentTab === 'reports' && (
            <Reports
              products={products}
              movements={movements}
              categories={categories}
              storeConfig={storeConfig}
            />
          )}

          {currentTab === 'users' && currentUser.role === 'ADMINISTRADOR' && (
            <UsersModule
              users={users}
              onAddUser={handleAddUser}
              onDeleteUser={handleDeleteUser}
            />
          )}

          {currentTab === 'guide' && <UserGuide />}
        </main>
      </div>
    </div>
  );
}
