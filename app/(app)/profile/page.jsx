import ProfilePage from '@/components/crm/profile-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <ProfilePage id={id} />
}
