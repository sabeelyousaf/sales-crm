import { prisma } from '@/lib/db'
import { okJson } from '@/lib/api-response'
import { route } from '@/lib/api-handler'
import { syncZoomNumbers } from '@/lib/numbers'
import { isZoomConfigured } from '@/lib/zoom'

const person = { select: { id: true, displayName: true, email: true } }

/**
 * Admin: every company number. Manager: the ones assigned to them. Rep: the
 * ones given to them. `?sync=1` (admin) re-reads the list from Zoom.
 */
export const GET = route(async ({ request, user }) => {
  const sync = new URL(request.url).searchParams.get('sync') === '1'
  if (user.role === 'ADMIN' && isZoomConfigured() && (sync || (await prisma.phoneNumber.count()) === 0)) {
    await syncZoomNumbers()
  }
  const where = user.role === 'ADMIN' ? {} : user.role === 'SALES_MANAGER' ? { managerId: user.id } : { userId: user.id }
  const [numbers, counts, assignable] = await Promise.all([
    prisma.phoneNumber.findMany({ where, include: { manager: person, user: person }, orderBy: [{ label: 'asc' }, { number: 'asc' }] }),
    prisma.lead.groupBy({ by: ['companyNumber'], where: { companyNumber: { not: null } }, _count: true }),
    user.role === 'SALES_REP'
      ? []
      : prisma.user.findMany({
          where: {
            isActive: true,
            ...(user.role === 'ADMIN' ? { role: { in: ['SALES_MANAGER', 'SALES_REP'] } } : { managerId: user.id }),
          },
          select: { id: true, displayName: true, email: true, role: true },
          orderBy: { displayName: 'asc' },
        }),
  ])
  const leads = new Map(counts.map((c) => [c.companyNumber, c._count]))
  return okJson(request, { numbers: numbers.map((n) => ({ ...n, leadCount: leads.get(n.number) ?? 0 })), assignable })
})
