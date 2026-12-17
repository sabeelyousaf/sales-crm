import Dashboard from '@/components/crm/dashboard'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <Dashboard id={id} />
}
