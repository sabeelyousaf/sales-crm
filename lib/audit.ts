import { prisma } from './db'
import type { SessionUser } from './auth'

/** Best-effort audit trail entry; never throws into the caller. */
export async function audit(
  user: SessionUser | null,
  action: string,
  entity: string,
  entityId?: number | null,
  summary?: string,
) {
  try {
    await prisma.auditLog.create({
      data: { userId: user?.id ?? null, userEmail: user?.email ?? null, action, entity, entityId: entityId ?? null, summary },
    })
  } catch (err) {
    console.error('[audit] failed to write entry', err)
  }
}

export async function notify(userId: number, type: string, message: string, linkUrl?: string) {
  try {
    await prisma.notification.create({ data: { userId, type, message, linkUrl } })
  } catch (err) {
    console.error('[notify] failed', err)
  }
}
