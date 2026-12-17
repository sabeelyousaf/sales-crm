import ContactsPage from '@/components/crm/contacts-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <ContactsPage id={id} />
}
