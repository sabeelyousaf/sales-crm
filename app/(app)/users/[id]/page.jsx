import MemberDetail from '@/components/crm/member-detail'

export default async function Page({ params }) {
  const { id } = await params
  return <MemberDetail id={id} />
}
