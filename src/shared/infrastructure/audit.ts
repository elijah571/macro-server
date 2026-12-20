import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';
import { logger } from '../../config/logger.js';

/**
 * Append-only audit logging (§17, §19). Records security- and admin-relevant
 * events to the audit_logs table. Writes are best-effort: an audit failure is
 * logged but never breaks the originating request.
 */
export interface AuditEntry {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}

export async function writeAudit(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        metadata: (entry.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });
  } catch (err) {
    logger.error({ err, action: entry.action }, 'Failed to write audit log');
  }
}
