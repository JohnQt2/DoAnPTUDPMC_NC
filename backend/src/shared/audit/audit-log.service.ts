import { Request } from 'express';
import { prisma } from '../database/prisma.client';

export interface AdminAuditPayload {
  req?: Request;
  userId?: number | null;
  actionType: string;
  targetEntity: string;
  targetId?: string | number | null;
  oldValue?: unknown;
  newValue?: unknown;
}

function serializeAuditValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') return value.slice(0, 1000);
  try {
    return JSON.stringify(value).slice(0, 1000);
  } catch {
    return String(value).slice(0, 1000);
  }
}

/**
 * Ghi nhật ký hoạt động quản trị vào bảng audit_logs (best-effort, không làm fail request chính)
 */
export async function recordAdminAuditLog(payload: AdminAuditPayload): Promise<void> {
  try {
    const reqUser = (payload.req as any)?.user;
    const actorId = payload.userId ?? reqUser?.userId ?? reqUser?.user_id ?? null;
    const ipHeader = payload.req?.headers?.['x-forwarded-for'];
    const ipAddress =
      (Array.isArray(ipHeader) ? ipHeader[0] : ipHeader)?.split(',')[0]?.trim() ||
      payload.req?.ip ||
      null;

    await prisma.auditLogs.create({
      data: {
        user_id: typeof actorId === 'number' ? actorId : null,
        action_type: payload.actionType,
        target_entity: payload.targetEntity,
        target_id: payload.targetId !== undefined && payload.targetId !== null ? String(payload.targetId) : '',
        old_value: serializeAuditValue(payload.oldValue),
        new_value: serializeAuditValue(payload.newValue),
        ip_address: ipAddress,
      },
    });
  } catch (err) {
    console.warn('[AuditLog] Failed to record admin activity:', err);
  }
}
