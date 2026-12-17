import ContactDetail from '@/components/crm/contact-detail'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <ContactDetail id={id} />
}
