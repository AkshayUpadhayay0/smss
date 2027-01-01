import { api } from './index';
import { upload } from './adminPeople';
import type { PickedFile } from './teacher';

// Transport, on the same endpoints smss-web uses. Only the School Admin writes; the server decides fees, dues and what may change.

const enc = encodeURIComponent;
const post = <T>(path: string, body?: unknown) => api.request<T>(path, { method: 'POST', body });
const put = <T>(path: string, body: unknown) => api.request<T>(path, { method: 'PUT', body });
type Query = Record<string, string | number | undefined>;
const get = <T>(path: string, query?: Query) => api.request<T>(path, { query });

export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface ListQuery { search?: string; status?: string; page: number; pageSize: number }
const params = (q: ListQuery): Query => ({ page: q.page, pageSize: q.pageSize, search: q.search || undefined, status: q.status || undefined });

// ---- areas and billing
export interface Area { areaId: number; areaName: string; distanceKm: number | null; transportFee: number; remarks: string | null; statusName: string; activeDriverCount: number }
export interface AreaRequest { areaName: string; distanceKm: number | null; transportFee: number; remarks: string | null }
export const listAreas = (q: ListQuery) => get<Paged<Area>>('/api/TransportAreas', params(q));
export const saveArea = (id: number | null, body: AreaRequest) => (id === null ? post<Area>('/api/TransportAreas', body) : put<Area>(`/api/TransportAreas/${id}`, body));
export const toggleArea = (id: number) => post<unknown>(`/api/TransportAreas/${id}/toggle-status`);
export const getBillingSetting = () => get<{ frequency: string; dueDay: number }>('/api/TransportBilling/setting');
export interface FeeChange { newFee: number; expectedCurrentFee: number; applyToExisting: boolean }
export interface FeeChangePreview {
  students: { studentId: string; studentName: string; academicYearName: string; status: 'WILL_CHANGE' | 'OVERRIDE_KEPT' | 'NOT_BILLED_YET' | 'NO_CHANGE'; duesCreated: number; duesKept: number }[];
  studentsAffected: number; duesAffected: number;
}
export const previewFeeChange = (areaId: number, body: FeeChange) => post<FeeChangePreview>(`/api/TransportBilling/areas/${areaId}/fee-change/preview`, body);
export const applyFeeChange = (areaId: number, body: FeeChange) => post<unknown>(`/api/TransportBilling/areas/${areaId}/fee-change/apply`, { ...body, confirm: true });
export interface BillPreview {
  students: { studentId: string; studentName: string; academicYearName: string; areaName: string; duesToCreate: number; skipReason: string | null }[];
  studentsToBill: number; skipped: number; duesToCreate: number; amountToCreate: number; frequency: string; dueDay: number;
}
export const previewBillExisting = () => post<BillPreview>('/api/TransportBilling/existing/preview');
export const applyBillExisting = () => post<{ studentsBilled: number; duesCreated: number }>('/api/TransportBilling/existing/apply', { confirm: true });

// ---- vehicles
export type Expiry = 'EXPIRED' | 'EXPIRING' | 'OK' | 'NOT_SET';
export interface Vehicle {
  vehicleId: number; vehicleLabel: string; registrationNumber: string; vehicleTypeId: number; vehicleTypeName: string; ownershipId: number; ownershipName: string;
  modelYear: number | null; seatingCapacity: number | null; ownerName: string | null; ownerContact: string | null; lastServiceDate: string | null;
  pucExpiryDate: string | null; pucStatus: Expiry; pucDaysLeft: number | null; insuranceExpiryDate: string | null; insuranceStatus: Expiry; insuranceDaysLeft: number | null;
  statusName: string; activeDriverCount: number;
}
export interface VehicleRequest {
  vehicleLabel: string; registrationNumber: string; vehicleTypeId: number; ownershipId: number; modelYear: number | null; seatingCapacity: number | null;
  ownerName: string | null; ownerContact: string | null; lastServiceDate: string | null; pucExpiryDate: string | null; insuranceExpiryDate: string | null;
}
export const vehicleLookups = () => get<{ vehicleTypes: { id: number; name: string }[]; ownerships: { id: number; name: string; isRented: boolean }[] }>('/api/Vehicles/lookups');
export const listVehicles = (q: ListQuery) => get<Paged<Vehicle>>('/api/Vehicles', params(q));
export const saveVehicle = (id: number | null, body: VehicleRequest) => (id === null ? post<Vehicle>('/api/Vehicles', body) : put<Vehicle>(`/api/Vehicles/${id}`, body));
export const toggleVehicle = (id: number) => post<unknown>(`/api/Vehicles/${id}/toggle-status`);

// ---- drivers
export interface DriverItem {
  driverId: string; fullName: string; isWorking: boolean; mobileNumber: string; dlNumber: string; dlStatus: Expiry; dlDaysLeft: number | null;
  vehicleLabel: string | null; areaNames: string[]; statusName: string; hasLogin: boolean;
}
export interface DriverAreaTimes { areaId: number; morningPickupTime: string | null; afternoonDropTime: string | null }
export interface Driver {
  driverId: string; fullName: string; firstName: string; middleName: string | null; lastName: string; dateOfBirth: string; dateOfJoining: string; mobileNumber: string;
  email: string | null; address: string; dlNumber: string; dlValidUpto: string; vehicleId: number | null; areas: (DriverAreaTimes & { areaName: string; isActive: boolean })[];
  statusName: string; photoUrl: string | null; hasLogin: boolean; loginId: string | null;
}
export interface DriverRequest {
  firstName: string; middleName: string | null; lastName: string; dateOfBirth: string; dateOfJoining: string; mobileNumber: string; email: string | null; address: string;
  dlNumber: string; dlValidUpto: string; vehicleId: number | null; areas: DriverAreaTimes[];
  /** Add Driver only, write-only. */
  monthlySalary?: number; salaryEffectiveFrom?: string;
}
const driver = (id: string) => `/api/Drivers/${enc(id)}`;
export const driverLookups = () => get<{ vehicles: { id: number; name: string }[]; areas: { id: number; name: string }[] }>('/api/Drivers/lookups');
export const listDrivers = (q: ListQuery) => get<Paged<DriverItem>>('/api/Drivers', params(q));
export const getDriver = (id: string) => get<Driver>(driver(id));
export const saveDriver = (id: string | null, body: DriverRequest) => (id === null ? post<Driver>('/api/Drivers', body) : put<Driver>(driver(id), body));
export const toggleDriver = (id: string) => post<unknown>(`${driver(id)}/toggle-status`);
export const uploadDriverPhoto = (id: string, file: PickedFile) => upload<unknown>(`${driver(id)}/photo`, file);
export const removeDriverPhoto = (id: string) => post<unknown>(`${driver(id)}/photo/remove`);
export const createDriverLogin = (id: string) => post<{ orgUserId: string; temporaryPassword: string; displayName: string; emailSent: boolean; emailSentTo: string | null }>(`${driver(id)}/create-login`);

// ---- which bus each student uses
export interface BusList {
  academicYearName: string; isClosedYear: boolean; withoutBus: number;
  vehicles: { vehicleId: number; vehicleLabel: string; registrationNumber: string }[];
  students: { studentId: string; studentName: string; areaId: number; areaName: string; vehicleId: number | null; vehicleLabel: string | null; areaVehicleIds: number[] }[];
}
export const getStudentBuses = () => get<BusList>('/api/StudentBuses');
export const setStudentBus = (studentIds: string[], vehicleId: number) => post<{ changed: number }>('/api/StudentBuses', { studentIds, vehicleId });

// ---- a student's transport area
export interface StudentTransport {
  academicYearName: string; isClosedYear?: boolean; academicYearStart?: string; academicYearEnd?: string;
  assignment: { areaId: number; areaName: string; areaIsActive: boolean; startDate?: string; overrideAmount?: number | null; overrideReason?: string | null; effectiveFee?: number } | null;
}
export interface TransportRequest { areaId: number; startDate?: string; overrideAmount?: number; overrideReason?: string; clearOverride?: boolean }
export interface TransportDue { dueDate: string; amountDue: number; note: string }
export interface TransportPreview {
  action: string; feeAmount: number | null; effectiveFee: number | null; startDate: string | null; frequency: string; dueDay: number;
  create: TransportDue[]; remove: TransportDue[]; keep: TransportDue[]; createTotal: number; removeTotal: number; message: string | null;
}
const own = (id: string) => `/api/StudentTransport/${enc(id)}`;
export const getStudentTransport = (id: string) => get<StudentTransport>(own(id));
export const previewAssign = (id: string, body: TransportRequest) => post<TransportPreview>(`${own(id)}/preview-assign`, body);
export const assignTransport = (id: string, body: TransportRequest) => put<unknown>(own(id), body);
export const previewStop = (id: string) => post<TransportPreview>(`${own(id)}/preview-remove`);
export const stopTransport = (id: string) => post<unknown>(`${own(id)}/remove`);
