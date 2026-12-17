import UsersPage from '@/components/crm/users-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <UsersPage id={id} />
}
