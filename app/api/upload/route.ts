import { writeFile, mkdir } from 'fs/promises'
import path from 'path'
import { requireUserFromRequest } from '@/lib/auth'
import { failJson, okJson } from '@/lib/api-response'

export async function POST(request: Request) {
  try {
    try {
      await requireUserFromRequest(request)
    } catch {
      return failJson(request, 401, 'Unauthorized', { code: 'UNAUTHENTICATED', details: {} })
    }

    const formData = await request.formData()
    const file = formData.get('file') as File | null
    if (!file || typeof file === 'string') {
      return failJson(request, 400, 'No file provided', {
        code: 'VALIDATION_ERROR',
        details: {},
      })
    }

    const bytes = await file.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const sanitized = (file.name || 'file').replace(/[^a-zA-Z0-9.-]/g, '_')
    const filename = `${Date.now()}-${sanitized}`
    const uploadDir = path.join(process.cwd(), 'public', 'uploads')
    await mkdir(uploadDir, { recursive: true })
    const filePath = path.join(uploadDir, filename)
    await writeFile(filePath, buffer)

    const fileKey = `uploads/${filename}`
    const mimeType = file.type || 'application/octet-stream'
    return okJson(request, { fileKey, mimeType }, { message: 'Upload successful' })
  } catch (err) {
    console.error('Upload error:', err)
    return failJson(request, 500, 'Upload failed', { code: 'INTERNAL_ERROR', details: {} })
  }
}
