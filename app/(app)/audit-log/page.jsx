import AuditLogPage from '@/components/crm/audit-log-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <AuditLogPage id={id} />
}
