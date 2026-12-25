import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_FILE = path.join(__dirname, 'data', 'store.json');

interface StoreConfig {
  name: string;
  location: string;
  manager: string;
  conferenceDate: string;
  phone: string;
  email: string;
  mainSupplier: string;
  supplierContact: string;
  defaultProfitMargin: number;
  currency: string;
}

interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  costPrice: number;
  profitMargin: number; // percentage
  sellingPrice: number;
  totalCost: number;
  totalSale: number;
  status: 'OK' | 'BAIXO' | 'FORA';
  updatedAt: string;
}

interface Category {
  id: string;
  name: string;
  description: string;
}

interface Supplier {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
}

interface Movement {
  id: string;
  date: string;
  type: 'ENTRADA' | 'SAIDA';
  subType: string; // Compra, Reposição, Venda, Perdas, Ajuste, etc.
  productId: string;
  productCode: string;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  totalValue: number;
  responsible: string;
  observation: string;
}

interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

interface AppUser {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: 'ADMINISTRADOR' | 'OPERADOR';
  active: boolean;
}

interface DBData {
  config: StoreConfig;
  products: Product[];
  categories: Category[];
  suppliers: Supplier[];
  movements: Movement[];
  auditLogs: AuditLog[];
  users: AppUser[];
}

const initialData: DBData = {
  config: {
    name: "Loja Comercial - Luanda",
    location: "Luanda, Angola",
    manager: "Administrador",
    conferenceDate: new Date().toISOString().split('T')[0],
    phone: "",
    email: "",
    mainSupplier: "",
    supplierContact: "",
    defaultProfitMargin: 30,
    currency: "Kz"
  },
  categories: [
    { id: 'cat-1', name: 'Geral', description: 'Categoria padrão de produtos' }
  ],
  suppliers: [],
  products: [],
  movements: [],
  auditLogs: [
    {
      id: 'log-1',
      timestamp: new Date().toISOString(),
      user: 'Administrador',
      action: 'SISTEMA INICIALIZADO',
      details: 'Base de dados limpa e pronta para receber dados reais.'
    }
  ],
  users: []
};

function readDB(): DBData {
  try {
    if (!fs.existsSync(path.dirname(DATA_FILE))) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(initialData, null, 2), 'utf-8');
      return initialData;
    }
    const data = fs.readFileSync(DATA_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (err) {
    console.error('Error reading DB:', err);
    return initialData;
  }
}

function writeDB(data: DBData) {
  try {
    if (!fs.existsSync(path.dirname(DATA_FILE))) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing DB:', err);
  }
}

function calculateProductStatusAndTotals(prod: Partial<Product>, defaultMargin: number): Product {
  const costPrice = Number(prod.costPrice) || 0;
  const profitMargin = prod.profitMargin !== undefined ? Number(prod.profitMargin) : defaultMargin;
  const sellingPrice = costPrice * (1 + profitMargin / 100);
  const quantity = Number(prod.quantity) || 0;
  const minQuantity = Number(prod.minQuantity) || 0;

  let status: 'OK' | 'BAIXO' | 'FORA' = 'OK';
  if (quantity <= 0) {
    status = 'FORA';
  } else if (quantity <= minQuantity) {
    status = 'BAIXO';
  } else {
    status = 'OK';
  }

  return {
    id: prod.id || 'prod-' + Date.now(),
    code: prod.code || 'REF-000',
    name: prod.name || 'Produto Sem Nome',
    category: prod.category || 'Geral',
    description: prod.description || '',
    unit: prod.unit || 'Un',
    quantity,
    minQuantity,
    costPrice,
    profitMargin,
    sellingPrice: Number(sellingPrice.toFixed(2)),
    totalCost: Number((quantity * costPrice).toFixed(2)),
    totalSale: Number((quantity * sellingPrice).toFixed(2)),
    status,
    updatedAt: new Date().toISOString()
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // API Routes
  app.get('/api/store', (req, res) => {
    const db = readDB();
    res.json(db);
  });

  // Config
  app.put('/api/config', (req, res) => {
    const db = readDB();
    db.config = { ...db.config, ...req.body };
    // Recalculate selling prices if default margin changed
    db.products = db.products.map(p => calculateProductStatusAndTotals(p, db.config.defaultProfitMargin));
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: req.headers['x-user'] as string || 'Administrador',
      action: 'ATUALIZAR CONFIGURAÇÃO',
      details: `Configuração da loja atualizada: ${db.config.name}`
    });
    writeDB(db);
    res.json(db.config);
  });

  // Products CRUD
  app.post('/api/products', (req, res) => {
    const db = readDB();
    const newProd = calculateProductStatusAndTotals(req.body, db.config.defaultProfitMargin);
    // Check if code exists
    if (db.products.some(p => p.code.toLowerCase() === newProd.code.toLowerCase())) {
      return res.status(400).json({ error: 'Já existe um produto com este código/referência.' });
    }
    db.products.push(newProd);
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: req.headers['x-user'] as string || 'Administrador',
      action: 'CADASTRAR PRODUTO',
      details: `Produto cadastrado: ${newProd.code} - ${newProd.name} (Qtd: ${newProd.quantity})`
    });
    writeDB(db);
    res.json(newProd);
  });

  app.put('/api/products/:id', (req, res) => {
    const db = readDB();
    const index = db.products.findIndex(p => p.id === req.params.id);
    if (index === -1) return res.status(404).json({ error: 'Produto não encontrado' });

    const updated = calculateProductStatusAndTotals({ ...db.products[index], ...req.body, id: req.params.id }, db.config.defaultProfitMargin);
    db.products[index] = updated;
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: req.headers['x-user'] as string || 'Administrador',
      action: 'EDITAR PRODUTO',
      details: `Produto atualizado: ${updated.code} - ${updated.name}`
    });
    writeDB(db);
    res.json(updated);
  });

  app.delete('/api/products/:id', (req, res) => {
    const db = readDB();
    const prod = db.products.find(p => p.id === req.params.id);
    if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });

    db.products = db.products.filter(p => p.id !== req.params.id);
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: req.headers['x-user'] as string || 'Administrador',
      action: 'ELIMINAR PRODUTO',
      details: `Produto eliminado: ${prod.code} - ${prod.name}`
    });
    writeDB(db);
    res.json({ success: true });
  });

  // Categories CRUD
  app.post('/api/categories', (req, res) => {
    const db = readDB();
    const cat = {
      id: 'cat-' + Date.now(),
      name: req.body.name,
      description: req.body.description || ''
    };
    db.categories.push(cat);
    writeDB(db);
    res.json(cat);
  });

  app.put('/api/categories/:id', (req, res) => {
    const db = readDB();
    const idx = db.categories.findIndex(c => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Categoria não encontrada' });
    db.categories[idx] = { ...db.categories[idx], ...req.body };
    writeDB(db);
    res.json(db.categories[idx]);
  });

  app.delete('/api/categories/:id', (req, res) => {
    const db = readDB();
    db.categories = db.categories.filter(c => c.id !== req.params.id);
    writeDB(db);
    res.json({ success: true });
  });

  // Suppliers CRUD
  app.post('/api/suppliers', (req, res) => {
    const db = readDB();
    const sup = {
      id: 'sup-' + Date.now(),
      name: req.body.name,
      company: req.body.company,
      phone: req.body.phone,
      email: req.body.email,
      address: req.body.address
    };
    db.suppliers.push(sup);
    writeDB(db);
    res.json(sup);
  });

  app.put('/api/suppliers/:id', (req, res) => {
    const db = readDB();
    const idx = db.suppliers.findIndex(s => s.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Fornecedor não encontrado' });
    db.suppliers[idx] = { ...db.suppliers[idx], ...req.body };
    writeDB(db);
    res.json(db.suppliers[idx]);
  });

  app.delete('/api/suppliers/:id', (req, res) => {
    const db = readDB();
    db.suppliers = db.suppliers.filter(s => s.id !== req.params.id);
    writeDB(db);
    res.json({ success: true });
  });

  // Movements (Entrada / Saída)
  app.post('/api/movements', (req, res) => {
    const db = readDB();
    const { type, subType, productId, quantity, responsible, observation } = req.body;
    
    const prodIndex = db.products.findIndex(p => p.id === productId);
    if (prodIndex === -1) return res.status(404).json({ error: 'Produto não encontrado.' });

    const prod = db.products[prodIndex];
    const qty = Number(quantity);
    if (isNaN(qty) || qty <= 0) {
      return res.status(400).json({ error: 'Quantidade inválida.' });
    }

    if (type === 'SAIDA') {
      if (prod.quantity < qty) {
        return res.status(400).json({ 
          error: `Estoque insuficiente para saída. Disponível atual: ${prod.quantity} ${prod.unit}.` 
        });
      }
      prod.quantity -= qty;
    } else if (type === 'ENTRADA') {
      prod.quantity += qty;
    } else {
      return res.status(400).json({ error: 'Tipo de movimentação inválido.' });
    }

    // Recalculate product status and financial totals
    db.products[prodIndex] = calculateProductStatusAndTotals(prod, db.config.defaultProfitMargin);

    const unitPrice = type === 'ENTRADA' ? prod.costPrice : prod.sellingPrice;
    const movement: Movement = {
      id: 'mov-' + Date.now(),
      date: new Date().toISOString(),
      type,
      subType: subType || (type === 'ENTRADA' ? 'Compra de Mercadoria' : 'Venda de Produtos'),
      productId: prod.id,
      productCode: prod.code,
      productName: prod.name,
      category: prod.category,
      quantity: qty,
      unitPrice,
      totalValue: Number((qty * unitPrice).toFixed(2)),
      responsible: responsible || 'Utilizador',
      observation: observation || ''
    };

    db.movements.unshift(movement);
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: responsible || 'Utilizador',
      action: `MOVIMENTAÇÃO DE ${type}`,
      details: `${type} de ${qty} ${prod.unit} do produto ${prod.code} - ${prod.name}. Novo estoque: ${prod.quantity}`
    });

    writeDB(db);
    res.json({ movement, product: db.products[prodIndex] });
  });

  // Auth Login
  app.post('/api/auth/login', (req, res) => {
    const db = readDB();
    const { email, password } = req.body;
    const user = db.users.find(u => 
      (u.email.toLowerCase() === email.toLowerCase() || u.name.toLowerCase() === email.toLowerCase()) && 
      (u.password === password || (!u.password && !password))
    );
    if (!user) {
      return res.status(401).json({ error: 'Credenciais inválidas. Verifique o usuário e a senha.' });
    }
    res.json(user);
  });

  // Users CRUD
  app.post('/api/users', (req, res) => {
    const db = readDB();
    const { name, email, password, role } = req.body;
    if (db.users.some(u => u.email.toLowerCase() === email.toLowerCase())) {
      return res.status(400).json({ error: 'Já existe um utilizador com este email.' });
    }
    const user = {
      id: 'usr-' + Date.now(),
      name,
      email,
      password: password || '1234',
      role: role || 'OPERADOR',
      active: true
    };
    db.users.push(user);
    writeDB(db);
    res.json(user);
  });

  app.put('/api/users/:id', (req, res) => {
    const db = readDB();
    const idx = db.users.findIndex(u => u.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Utilizador não encontrado' });
    db.users[idx] = { ...db.users[idx], ...req.body };
    writeDB(db);
    res.json(db.users[idx]);
  });

  app.delete('/api/users/:id', (req, res) => {
    const db = readDB();
    db.users = db.users.filter(u => u.id !== req.params.id);
    writeDB(db);
    res.json({ success: true });
  });

  // Batch import products
  app.post('/api/products/import', (req, res) => {
    const db = readDB();
    const items: Partial<Product>[] = req.body.products || [];
    let count = 0;
    for (const item of items) {
      if (!item.code || !item.name) continue;
      const existingIdx = db.products.findIndex(p => p.code.toLowerCase() === item.code!.toLowerCase());
      const newProd = calculateProductStatusAndTotals({
        ...(existingIdx >= 0 ? db.products[existingIdx] : {}),
        ...item
      }, db.config.defaultProfitMargin);

      if (existingIdx >= 0) {
        db.products[existingIdx] = newProd;
      } else {
        db.products.push(newProd);
      }
      count++;
    }

    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: req.headers['x-user'] as string || 'Administrador',
      action: 'IMPORTAÇÃO DE PRODUTOS',
      details: `${count} produtos importados/atualizados com sucesso.`
    });

    writeDB(db);
    res.json({ success: true, count, products: db.products });
  });

  // Vite integration for dev
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
  });
}

startServer();
