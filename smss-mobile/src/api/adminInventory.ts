import { api } from './index';
import { upload } from './adminPeople';
import type { PickedFile } from './teacher';

// The school store, on the same endpoints smss-web uses. The school comes from the token. Quantities change only through stock-in, adjustment, issue and return.

type Query = Record<string, string | number | boolean | undefined>;
const get = <T>(path: string, query?: Query) => api.request<T>(path, { query });
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });

export interface InvList<T> { canManage: boolean; items: T[] }
export interface InvPage<T> { canManage: boolean; items: T[]; totalCount: number; page: number; pageSize: number }

export interface Category { categoryId: number; categoryName: string; categoryCode: string; description: string | null; isActive: boolean; itemCount: number }
export interface SaveCategory { categoryName: string; categoryCode: string; description: string | null }
export interface Supplier { supplierId: number; supplierName: string; contactPerson: string | null; mobile: string | null; email: string | null; address: string | null; gstin: string | null; pan: string | null; isActive: boolean }
export type SaveSupplier = Omit<Supplier, 'supplierId' | 'isActive'>;
export interface Item {
  itemId: number; itemCode: string; barcode: string | null; itemName: string; description: string | null; categoryId: number; categoryName: string; unitId: number; unitName: string; unitCode: string;
  itemType: 'CONSUMABLE' | 'ASSET'; purchasePrice: number; sellingPrice: number | null; isSaleable: boolean; gstPercent: number; minStockLevel: number; currentQuantity: number; stockValue: number;
  expiryDate: string | null; hasPhoto: boolean; isActive: boolean; isLowStock: boolean; isExpired: boolean; isExpiringSoon: boolean;
}
export type SaveItem = Pick<Item, 'itemName' | 'barcode' | 'description' | 'categoryId' | 'unitId' | 'itemType' | 'purchasePrice' | 'sellingPrice' | 'isSaleable' | 'gstPercent' | 'minStockLevel' | 'expiryDate'>;
export interface Unit { unitId: number; unitName: string; unitCode: string }
export interface Reason { code: string; label: string }
export interface StockIn {
  stockInId: number; itemName: string; unitCode: string; supplierName: string | null; quantity: number; unitCost: number; totalCost: number; receivedDate: string; billNumber: string | null;
  remarks: string | null; status: 'Active' | 'Voided'; voidReason: string | null;
}
export interface NewStockIn { itemId: number; supplierId: number | null; quantity: number; unitCost: number; receivedDate: string; billNumber: string | null; expiryDate: string | null; remarks: string | null }
export interface Movement {
  movementId: number; itemName: string; unitCode: string; movementType: string; quantityChange: number; quantityAfter: number; reasonCode: string | null; remarks: string | null; createdByName: string | null; createdAt: string;
}
export interface NewAdjustment { itemId: number; reasonCode: string; quantityChange: number; remarks: string }
export interface IssueReturn { returnId: number; quantity: number; returnDate: string; condition: 'GOOD' | 'DAMAGED'; remarks: string | null }
export interface IssueLine { issueLineId: number; itemName: string; unitCode: string; quantity: number; returnedQuantity: number; outstandingQuantity: number; returns: IssueReturn[] }
export type RecipientType = 'STAFF' | 'STUDENT' | 'DEPARTMENT';
export interface Issue {
  issueId: number; issueNumber: string; recipientType: RecipientType; recipientName: string; issueDate: string; purpose: string | null; issuedByName: string | null;
  status: 'Outstanding' | 'Partially Returned' | 'Returned' | 'Voided'; totalQuantity: number; returnedQuantity: number; voidReason: string | null; lines: IssueLine[];
}
export interface NewIssue { recipientType: RecipientType; recipientId: string; issueDate: string; purpose: string | null; lines: { itemId: number; quantity: number }[] }
export interface NewReturn { returnDate: string; lines: { issueLineId: number; quantity: number; condition: 'GOOD' | 'DAMAGED'; remarks: string | null }[] }
export interface Recipient { id: string; name: string; detail: string | null }
export interface DashboardItem { itemId: number; itemName: string; unitCode: string; currentQuantity: number; minStockLevel: number; expiryDate: string | null }
/** A part may be null: it could not be loaded, and the screen says "Unavailable" instead of a false 0. */
export interface InvDashboard {
  canManage: boolean; expiringSoonDays: number; totalActiveItems: number | null; totalStockValue: number | null; lowStockCount: number | null; lowStock: DashboardItem[] | null;
  expiringSoonCount: number | null; expiringSoon: DashboardItem[] | null; expiredCount: number | null; expired: DashboardItem[] | null; issuedNotReturnedCount: number | null;
  recentMovements: Movement[] | null; stockInsLast30Days: number | null; issuesLast30Days: number | null;
}

export const getDashboard = () => get<InvDashboard>('/api/InventoryDashboard/summary');

export const getCategories = () => get<InvList<Category>>('/api/InventoryCategory', { includeInactive: true });
export const saveCategory = (id: number | null, body: SaveCategory) => (id === null ? post<Category>('/api/InventoryCategory', body) : put<Category>(`/api/InventoryCategory/${id}`, body));
export const toggleCategory = (id: number) => post<Category>(`/api/InventoryCategory/${id}/toggle-status`);

export const getSuppliers = (includeInactive: boolean) => get<InvList<Supplier>>('/api/InventorySupplier', { includeInactive });
export const saveSupplier = (id: number | null, body: SaveSupplier) => (id === null ? post<Supplier>('/api/InventorySupplier', body) : put<Supplier>(`/api/InventorySupplier/${id}`, body));
export const toggleSupplier = (id: number) => post<Supplier>(`/api/InventorySupplier/${id}/toggle-status`);

export interface ItemQuery { search?: string; categoryId?: number; status?: 'active' | 'inactive' | 'all'; lowStock?: boolean; expiring?: boolean; page: number; pageSize: number }
export const getItems = (q: ItemQuery) =>
  get<InvPage<Item>>('/api/InventoryItem', {
    search: q.search || undefined, categoryId: q.categoryId, status: q.status ?? 'active', lowStock: q.lowStock || undefined, expiring: q.expiring || undefined, page: q.page, pageSize: q.pageSize,
  });
export const saveItem = (id: number | null, body: SaveItem) => (id === null ? post<Item>('/api/InventoryItem', body) : put<Item>(`/api/InventoryItem/${id}`, body));
export const toggleItem = (id: number) => post<Item>(`/api/InventoryItem/${id}/toggle-status`);
export const itemPhotoPath = (id: number) => `/api/InventoryItem/${id}/photo`;
export const uploadItemPhoto = (id: number, file: PickedFile) => upload<Item>(itemPhotoPath(id), file);
export const removeItemPhoto = (id: number) => post<Item>(`${itemPhotoPath(id)}/remove`);

export const getStockIns = (q: { includeVoided: boolean; page: number; pageSize: number }) => get<InvPage<StockIn>>('/api/InventoryStockIn', { ...q, includeVoided: q.includeVoided || undefined });
export const createStockIn = (body: NewStockIn) => post<StockIn>('/api/InventoryStockIn', body);
export const voidStockIn = (id: number, reason: string) => post<StockIn>(`/api/InventoryStockIn/${id}/void`, { reason });

export const getAdjustments = (q: { reasonCode?: string; page: number; pageSize: number }) => get<InvPage<Movement>>('/api/InventoryStockAdjustment', { ...q });
export const createAdjustment = (body: NewAdjustment) => post<Movement>('/api/InventoryStockAdjustment', body);
export const getMovements = (itemId: number, page: number, pageSize: number) => get<InvPage<Movement>>('/api/InventoryStockMovement', { itemId, page, pageSize });

export const getIssues = (q: { search?: string; status?: string; recipientType?: string; page: number; pageSize: number }) =>
  get<InvPage<Issue>>('/api/InventoryIssue', { search: q.search || undefined, status: q.status || undefined, recipientType: q.recipientType || undefined, page: q.page, pageSize: q.pageSize });
export const getIssue = (id: number) => get<Issue>(`/api/InventoryIssue/${id}`);
export const createIssue = (body: NewIssue) => post<Issue>('/api/InventoryIssue', body);
export const returnIssue = (id: number, body: NewReturn) => post<Issue>(`/api/InventoryIssue/${id}/return`, body);
export const voidIssue = (id: number, reason: string) => post<Issue>(`/api/InventoryIssue/${id}/void`, { reason });

export const getUnits = () => get<Unit[]>('/api/InventoryLookup/units');
export const getReasons = () => get<Reason[]>('/api/InventoryLookup/adjustment-reasons');
export const getRecipients = (type: RecipientType, q: string) => get<Recipient[]>('/api/InventoryLookup/recipients', { type, q: q || undefined });
