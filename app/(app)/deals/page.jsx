import DealsBoard from '@/components/crm/deals-board'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <DealsBoard id={id} />
}
