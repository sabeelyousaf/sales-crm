/* Seeds pipeline stages, one user per role and a little sample data.
 * Idempotent: safe to run more than once.
 *   SEED_PASSWORD   password for the seeded users (default below - change after first login)
 *   SEED_SAMPLE=0   skip sample leads / contacts / deals / tasks
 */
require('dotenv/config')
const { PrismaClient } = require('@prisma/client')
const { PrismaPg } = require('@prisma/adapter-pg')
const { Pool } = require('pg')
const bcrypt = require('bcryptjs')

const prisma = new PrismaClient({ adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL })) })

const STAGES = [
  { name: 'Prospecting', position: 1, probability: 10 },
  { name: 'Qualification', position: 2, probability: 25 },
  { name: 'Proposal', position: 3, probability: 50 },
  { name: 'Negotiation', position: 4, probability: 75 },
  { name: 'Closed Won', position: 5, probability: 100, isWon: true },
  { name: 'Closed Lost', position: 6, probability: 0, isLost: true },
]

const daysFromNow = (n) => new Date(Date.now() + n * 86400000)

async function main() {
  for (const s of STAGES) {
    await prisma.pipelineStage.upsert({ where: { name: s.name }, update: s, create: s })
  }
  const stages = Object.fromEntries((await prisma.pipelineStage.findMany()).map((s) => [s.name, s]))

  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD || 'ChangeMe123!', 10)
  const user = (email, role, displayName, managerId = null) =>
    prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, role, displayName, managerId, passwordHash },
    })

  const admin = await user('admin@salescrm.local', 'ADMIN', 'Alex Admin')
  const manager = await user('manager@salescrm.local', 'SALES_MANAGER', 'Morgan Manager')
  const rep1 = await user('rep1@salescrm.local', 'SALES_REP', 'Riley Rep', manager.id)
  const rep2 = await user('rep2@salescrm.local', 'SALES_REP', 'Sam Seller', manager.id)
  console.log('Users ready:', [admin, manager, rep1, rep2].map((u) => `${u.email} (${u.role})`).join(', '))

  if (process.env.SEED_SAMPLE === '0' || (await prisma.deal.count()) > 0) return

  const contact = (firstName, lastName, company, ownerId) =>
    prisma.contact.create({
      data: { firstName, lastName, company, ownerId, email: `${firstName}.${lastName}@${company.replace(/\W/g, '')}.example`.toLowerCase() },
    })
  const c1 = await contact('Dana', 'Whitfield', 'Northwind Traders', rep1.id)
  const c2 = await contact('Omar', 'Haddad', 'Blue Harbor Logistics', rep1.id)
  const c3 = await contact('Priya', 'Nair', 'Summit Analytics', rep2.id)
  const c4 = await contact('Lucas', 'Meyer', 'Meyer & Sons', rep2.id)
  const c5 = await contact('Grace', 'Okafor', 'Brightline Health', manager.id)

  const deal = (title, value, stageName, owner, contactRow, extra = {}) => {
    const stage = stages[stageName]
    const closed = stage.isWon || stage.isLost
    return prisma.deal.create({
      data: {
        title,
        value,
        stageId: stage.id,
        ownerId: owner.id,
        contactId: contactRow.id,
        status: stage.isWon ? 'WON' : stage.isLost ? 'LOST' : 'OPEN',
        closedAt: closed ? daysFromNow(extra.closedDaysAgo ? -extra.closedDaysAgo : -3) : null,
        lostReason: stage.isLost ? 'Chose a competitor' : null,
        expectedCloseDate: closed ? null : daysFromNow(extra.closeIn || 30),
        stageHistory: { create: { toStageId: stage.id, changedById: owner.id } },
      },
    })
  }
  const d1 = await deal('Northwind annual licence', 24000, 'Proposal', rep1, c1, { closeIn: 21 })
  await deal('Blue Harbor fleet rollout', 58000, 'Negotiation', rep1, c2, { closeIn: 10 })
  await deal('Blue Harbor pilot', 9000, 'Closed Won', rep1, c2, { closedDaysAgo: 12 })
  const d4 = await deal('Summit analytics add-on', 15500, 'Qualification', rep2, c3, { closeIn: 45 })
  await deal('Meyer & Sons onboarding', 7200, 'Closed Won', rep2, c4, { closedDaysAgo: 40 })
  await deal('Meyer & Sons expansion', 18000, 'Closed Lost', rep2, c4, { closedDaysAgo: 5 })
  await deal('Brightline enterprise plan', 96000, 'Prospecting', manager, c5, { closeIn: 60 })

  await prisma.lead.createMany({
    data: [
      { name: 'Hannah Brooks', company: 'Cedar Retail', email: 'hannah@cedarretail.example', source: 'Website', status: 'New', estimatedValue: 12000, ownerId: rep1.id },
      { name: 'Victor Lin', company: 'Lin Manufacturing', phone: '+1 555 0142', source: 'Referral', status: 'Contacted', estimatedValue: 30000, ownerId: rep1.id },
      { name: 'Amara Diallo', company: 'Diallo Consulting', source: 'Event', status: 'Qualified', estimatedValue: 8000, ownerId: rep2.id },
      { name: 'Tom Becker', company: 'Becker Foods', source: 'Cold Call', status: 'Unqualified', ownerId: rep2.id },
      { name: 'Sofia Rossi', company: 'Rossi Design', source: 'Social Media', status: 'New', estimatedValue: 5000, ownerId: manager.id },
    ],
  })

  await prisma.task.createMany({
    data: [
      { title: 'Send revised proposal', type: 'Email', priority: 'high', dueDate: daysFromNow(1), assigneeId: rep1.id, createdById: manager.id, dealId: d1.id },
      { title: 'Follow up on pricing questions', type: 'Call', priority: 'medium', dueDate: daysFromNow(-2), assigneeId: rep1.id, createdById: rep1.id, dealId: d1.id },
      { title: 'Book discovery meeting', type: 'Meeting', priority: 'medium', dueDate: daysFromNow(3), assigneeId: rep2.id, createdById: rep2.id, dealId: d4.id },
      { title: 'Review team pipeline', type: 'Other', priority: 'low', dueDate: daysFromNow(0), assigneeId: manager.id, createdById: manager.id },
    ],
  })
  await prisma.note.create({ data: { content: 'Budget approved for this quarter. Decision maker is the COO.', authorId: rep1.id, dealId: d1.id } })
  console.log('Sample data created.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
