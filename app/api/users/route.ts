import { randomBytes } from 'crypto'
import { prisma } from '@/lib/db'
import { hashPassword } from '@/lib/auth'
import { okJson, okPaginated } from '@/lib/api-response'
import { route, readBody, pagination, str, oneOf } from '@/lib/api-handler'
import { HttpError, visibleUserIds } from '@/lib/access'
import { ROLES } from '@/lib/crm'
import { audit } from '@/lib/audit'
import { mailer, buildUserCredentialsEmailHtml } from '@/lib/email'
import { userSelect, assertValidManager } from '@/lib/users'

// Everyone can list the users inside their scope (needed for assignment dropdowns);
// only admins see the whole organisation. Managers may add reps to their own team.
export const GET = route(async ({ request, user }) => {
  const { sp, page, limit, skip } = pagination(request)
  const ids = await visibleUserIds(user)
  const where: Record<string, unknown> = ids ? { id: { in: ids } } : {}
  const search = sp.get('search')?.trim()
  if (search) {
    where.OR = [
      { email: { contains: search, mode: 'insensitive' } },
      { displayName: { contains: search, mode: 'insensitive' } },
    ]
  }
  const role = sp.get('role')
  if (role && (ROLES as readonly string[]).includes(role)) where.role = role
  const status = sp.get('status')
  if (status === 'active') where.isActive = true
  if (status === 'inactive') where.isActive = false

  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: userSelect, orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }], skip, take: limit }),
    prisma.user.count({ where }),
  ])
  return okPaginated(request, items, { page, limit, total })
})

export const POST = route(async ({ request, user }) => {
  const body = await readBody(request)
  const email = str(body.email)?.toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'A valid email is required', 'VALIDATION_ERROR')
  // A manager always creates a rep under themselves, whatever the request says
  const isManager = user.role === 'SALES_MANAGER'
  const role = isManager ? 'SALES_REP' : oneOf(body.role ?? 'SALES_REP', ROLES, 'Role')
  const managerId = isManager ? user.id : body.managerId ? Number(body.managerId) : null
  await assertValidManager(managerId)

  const generated = !body.password
  const password = generated ? randomBytes(9).toString('base64url') : String(body.password)
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters', 'VALIDATION_ERROR')

  const created = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      role,
      managerId: role === 'ADMIN' ? null : managerId,
      displayName: str(body.displayName),
      phone: str(body.phone),
      jobTitle: str(body.jobTitle),
    },
    select: userSelect,
  })
  await audit(user, 'create', 'User', created.id, `Created ${role} ${email}`)

  let emailed = false
  if (mailer) {
    try {
      const loginUrl = `${new URL(request.url).origin}/login`
      await mailer.sendMail({
        from: process.env.EMAIL,
        to: email,
        subject: 'Your Insurance CareRCM account',
        html: buildUserCredentialsEmailHtml(email, password, loginUrl),
      })
      emailed = true
    } catch (err) {
      console.error('Failed to send credentials email', err)
    }
  }

  // The generated password is returned once so whoever added the user can pass it on if email is not configured.
  return okJson(
    request,
    { user: created, emailed, temporaryPassword: generated && !emailed ? password : undefined },
    { statusCode: 201, message: 'User created' },
  )
}, ['ADMIN', 'SALES_MANAGER'])
