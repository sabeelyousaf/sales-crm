'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { api } from '@/lib/api-client'
import { downloadFile, parseCsv, toCsv } from '@/lib/csv'
import { LEAD_SOURCES, LEAD_STATUSES } from '@/lib/crm'
import { NativeSelect } from './controls'
import { useAssignableUsers, useCurrentUser } from './hooks'
import { personName } from './format'

const TEMPLATE_HEADERS = ['Name', 'Company', 'Email', 'Phone', 'Source', 'Status', 'Estimated Value', 'Owner Email']

// Header text in the file (any case / spacing) → field name the API expects
const HEADER_MAP = {
  name: 'name', fullname: 'name', leadname: 'name', contactname: 'name',
  company: 'company', companyname: 'company', organization: 'company', organisation: 'company',
  email: 'email', emailaddress: 'email',
  phone: 'phone', phonenumber: 'phone', mobile: 'phone',
  source: 'source', leadsource: 'source',
  status: 'status', leadstatus: 'status',
  estimatedvalue: 'estimatedValue', value: 'estimatedValue', dealvalue: 'estimatedValue', estvalue: 'estimatedValue',
  owneremail: 'ownerEmail', owner: 'ownerEmail', assignedto: 'ownerEmail',
}
const norm = (h) => h.toLowerCase().replace(/[^a-z]/g, '')

function downloadTemplate(me) {
  const owner = me?.email ?? ''
  downloadFile(
    'leads-import-template.csv',
    toCsv([
      TEMPLATE_HEADERS,
      ['Jane Cooper', 'Acme Corp', 'jane.cooper@acme.example', '+1 555 0100', 'Website', 'New', '15000', owner],
      ['Liam Patel', 'Northstar Ltd', 'liam@northstar.example', '+44 20 7946 0000', 'Referral', 'Contacted', '8000', ''],
    ]),
  )
}

export default function ImportLeadsDialog({ open, onOpenChange, onImported }) {
  const me = useCurrentUser()
  const users = useAssignableUsers()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null) // { name, rows, preview }
  const [parseError, setParseError] = useState('')
  const [defaultOwnerId, setDefaultOwnerId] = useState('')
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [dragging, setDragging] = useState(false)

  const reset = () => {
    setFile(null)
    setParseError('')
    setResult(null)
    setDefaultOwnerId('')
    if (inputRef.current) inputRef.current.value = ''
  }
  const close = (o) => {
    if (importing) return
    if (!o) reset()
    onOpenChange(o)
  }

  const readFile = async (f) => {
    setParseError('')
    setResult(null)
    setFile(null)
    if (!f) return
    if (!/\.csv$/i.test(f.name)) return setParseError('Please choose a .csv file. In Excel, use File › Save As › CSV.')
    if (f.size > 5 * 1024 * 1024) return setParseError('The file is larger than 5 MB.')
    const table = parseCsv(await f.text())
    if (table.length < 2) return setParseError('The file has no lead rows under the header.')
    const fields = table[0].map((h) => HEADER_MAP[norm(h)] ?? null)
    if (!fields.includes('name')) return setParseError('The file needs a "Name" column. Download the template to see the expected columns.')
    const rows = table.slice(1).map((cells, i) => {
      const row = { __row: i + 2 }
      fields.forEach((field, c) => {
        if (field && cells[c] !== undefined) row[field] = cells[c]
      })
      return row
    })
    setFile({ name: f.name, rows, ignored: table[0].filter((_, c) => !fields[c]) })
  }

  const runImport = async () => {
    setImporting(true)
    try {
      const res = await api('/api/leads/import', { method: 'POST', body: { rows: file.rows, defaultOwnerId: defaultOwnerId || me?.id } })
      setResult(res)
      if (res.created) {
        toast.success(`${res.created} lead(s) imported`)
        onImported?.()
      }
    } catch (err) {
      toast.error(err.message || 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  const problems = result ? [...result.errors.map((e) => ({ ...e, kind: 'error' })), ...result.skipped.map((e) => ({ ...e, kind: 'skipped' }))].sort((a, b) => a.row - b.row) : []

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>Upload a CSV file. Use the template so the columns match.</DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4">
            <div className="bg-muted/60 flex items-center gap-3 rounded-lg border p-3">
              <FileSpreadsheet className="text-accent size-8 shrink-0 dark:text-[#a9c4d2]" aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">CSV template</p>
                <p className="text-muted-foreground text-xs">
                  Only Name is required. Source: {LEAD_SOURCES.join(', ')}. Status: {LEAD_STATUSES.filter((s) => s !== 'Converted').join(', ')}.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => downloadTemplate(me)}>
                <Download /> Template
              </Button>
            </div>

            <label
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                readFile(e.dataTransfer.files?.[0])
              }}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
                dragging ? 'border-accent bg-accent/5' : 'hover:border-accent/60 border-slate-300 dark:border-white/20'
              }`}
            >
              <Upload className="text-muted-foreground size-7" aria-hidden="true" />
              {file ? (
                <>
                  <span className="text-sm font-semibold">{file.name}</span>
                  <span className="text-muted-foreground text-xs">
                    {file.rows.length} lead row(s) found · click to choose a different file
                  </span>
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold">Drop your CSV here, or click to choose</span>
                  <span className="text-muted-foreground text-xs">Up to 2,000 leads, 5 MB</span>
                </>
              )}
              <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => readFile(e.target.files?.[0])} />
            </label>

            {file?.ignored?.length > 0 && (
              <p className="text-muted-foreground text-xs">Columns not recognised and ignored: {file.ignored.join(', ')}</p>
            )}
            {parseError && (
              <p role="alert" className="flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {parseError}
              </p>
            )}

            {users.length > 1 && (
              <div>
                <Label htmlFor="import-owner" className="mb-1.5">
                  Assign to (when a row has no Owner Email)
                </Label>
                <NativeSelect id="import-owner" value={defaultOwnerId || String(me?.id ?? '')} onChange={(e) => setDefaultOwnerId(e.target.value)}>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.id === me?.id ? `Me (${personName(u)})` : personName(u)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
              <CheckCircle2 className="size-5 shrink-0" />
              <p className="text-sm">
                <span className="font-semibold">{result.created} lead(s) imported.</span>
                {result.skipped.length > 0 && ` ${result.skipped.length} duplicate(s) skipped.`}
                {result.errors.length > 0 && ` ${result.errors.length} row(s) had problems.`}
              </p>
            </div>
            {problems.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-lg border">
                {problems.map((p) => (
                  <div key={`${p.kind}-${p.row}`} className="flex gap-3 border-b px-3 py-2 text-sm last:border-0">
                    <span className="text-muted-foreground w-14 shrink-0">Row {p.row}</span>
                    <span className={p.kind === 'error' ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground'}>{p.message}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {!result ? (
            <>
              <Button variant="outline" onClick={() => close(false)} disabled={importing}>
                Cancel
              </Button>
              <Button onClick={runImport} disabled={!file || importing}>
                {importing && <Loader2 className="animate-spin" />}
                {file ? `Import ${file.rows.length} lead(s)` : 'Import'}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={reset}>
                Import another file
              </Button>
              <Button onClick={() => close(false)}>Done</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
