import TasksPage from '@/components/crm/tasks-page'

export default async function Page({ params }) {
  const { id } = (await params) ?? {}
  return <TasksPage id={id} />
}
