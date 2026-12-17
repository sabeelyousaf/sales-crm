import LeadDetail from '@/components/crm/lead-detail'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <LeadDetail id={id} />
}
