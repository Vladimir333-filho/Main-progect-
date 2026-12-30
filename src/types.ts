export interface StoreConfig {
  name: string;
  location: string;
  manager: string;
  conferenceDate: string;
  phone: string;
  email: string;
  mainSupplier: string;
  supplierContact: string;
  defaultProfitMargin: number;
  inventoryCostMethod?: 'FIFO' | 'LIFO';
  currency: string;
}

export interface ProductUnitOption {
  name: string;
  factor: number;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  purchaseUnits?: ProductUnitOption[];
  saleUnits?: ProductUnitOption[];
  pricingMode?: 'MARGIN' | 'MANUAL';
  quantity: number;
  minQuantity: number;
  costPrice: number;
  profitMargin: number;
  sellingPrice: number;
  totalCost: number;
  totalSale: number;
  status: 'OK' | 'BAIXO' | 'FORA';
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
}

export interface Supplier {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
}

export interface Movement {
  id: string;
  date: string;
  type: 'ENTRADA' | 'SAIDA';
  subType: string;
  productId: string;
  productCode: string;
  productName: string;
  category: string;
  quantity: number;
  transactionQuantity?: number;
  transactionUnit?: string;
  unitPrice: number;
  totalValue: number;
  responsible: string;
  observation: string;
  reversed?: boolean;
  reversesId?: string;
  costOfGoodsSold?: number | null;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

export interface AppUser {
  id: string;
  storeId?: string;
  accountId?: string;
  name: string;
  email: string;
  role: 'ADMINISTRADOR' | 'OPERADOR';
  active: boolean;
  emailVerified?: boolean;
  isAccountOwner?: boolean;
}

export interface DBData {
  config: StoreConfig;
  products: Product[];
  categories: Category[];
  suppliers: Supplier[];
  movements: Movement[];
  auditLogs: AuditLog[];
  users: AppUser[];
}

export interface BootstrapInfo {
  hasUsers: boolean;
  storeName: string;
  currency: string;
  emailConfigured?: boolean;
}

export interface AccountStore {
  id: string;
  name: string;
  role: 'ADMINISTRADOR' | 'OPERADOR';
}
