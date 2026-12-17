'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { NativeSelect } from './controls'

/**
 * Generic create / edit dialog.
 * fields: [{ name, label, type?: 'text'|'email'|'tel'|'number'|'date'|'password'|'textarea'|'select'|'checkbox',
 *            options?: [{ value, label }], required?, placeholder?, full?, hint? }]
 * onSubmit(values) should throw on failure; its error message is shown inline.
 */
export default function FormDialog({ open, onOpenChange, title, description, fields, initial, submitLabel = 'Save', onSubmit }) {
  const [values, setValues] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    const start = {}
    for (const f of fields) start[f.name] = initial?.[f.name] ?? (f.type === 'checkbox' ? false : '')
    setValues(start)
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }))

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSubmit(values)
      onOpenChange(false)
    } catch (err) {
      setError(err.message || 'Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className={description ? '' : 'sr-only'}>{description || title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => {
            const id = `field-${f.name}`
            const common = { id, required: f.required, value: values[f.name] ?? '', onChange: (e) => set(f.name, e.target.value) }
            return (
              <div key={f.name} className={f.full || f.type === 'textarea' ? 'sm:col-span-2' : ''}>
                {f.type === 'checkbox' ? (
                  <label className="flex items-center gap-2 pt-1 text-sm">
                    <input type="checkbox" className="size-4" checked={Boolean(values[f.name])} onChange={(e) => set(f.name, e.target.checked)} />
                    {f.label}
                  </label>
                ) : (
                  <>
                    <Label htmlFor={id} className="mb-1.5">
                      {f.label}
                      {f.required && <span className="text-red-600">*</span>}
                    </Label>
                    {f.type === 'textarea' ? (
                      <Textarea rows={3} placeholder={f.placeholder} {...common} />
                    ) : f.type === 'select' ? (
                      <NativeSelect {...common}>
                        {!f.required && <option value="">{f.placeholder ?? '—'}</option>}
                        {f.options.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </NativeSelect>
                    ) : (
                      <Input type={f.type ?? 'text'} placeholder={f.placeholder} min={f.type === 'number' ? 0 : undefined} step={f.type === 'number' ? 'any' : undefined} autoComplete="off" {...common} />
                    )}
                  </>
                )}
                {f.hint && <p className="text-muted-foreground mt-1 text-xs">{f.hint}</p>}
              </div>
            )
          })}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Helper: turn a user list into select options. */
export function userOptions(users) {
  return users.map((u) => ({ value: String(u.id), label: u.displayName ? `${u.displayName} (${u.email})` : u.email }))
}

export function notifySaved(message) {
  toast.success(message)
}
