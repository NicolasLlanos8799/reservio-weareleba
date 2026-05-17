export type Plan = 'STARTER' | 'PRO' | 'ENTERPRISE';
export type UserRole = 'OWNER' | 'ADMIN' | 'RECEPTIONIST' | 'STAFF';

export interface TenantContext {
  tenantId: string;
  userId: string;
  role: UserRole;
}
