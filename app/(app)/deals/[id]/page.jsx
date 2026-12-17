import DealDetail from '@/components/crm/deal-detail'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <DealDetail id={id} />
}
