import AppShell from '@/components/app-shell'

// Shared frame for every signed-in page: the sidebar and header stay mounted
// while moving between pages, so only the page content changes.
export default function AppLayout({ children }) {
  return <AppShell>{children}</AppShell>
}
