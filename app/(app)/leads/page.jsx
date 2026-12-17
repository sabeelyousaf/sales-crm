import LeadsPage from '@/components/crm/leads-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <LeadsPage id={id} />
}
