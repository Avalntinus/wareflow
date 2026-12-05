import { db } from "@/lib/db";

type AuditInput = {
  workspaceId: string;
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  detail: string;
};

/** Catat aktivitas tanpa menggagalkan aksi utama jika logging error. */
export function logAudit(input: AuditInput) {
  return db.auditLog.create({ data: input }).catch(() => undefined);
}

export function canManage(role: string) {
  return role !== "STAFF";
}
