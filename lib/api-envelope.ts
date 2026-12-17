export type ApiEnvelope<T = unknown> = {
  success: boolean
  statusCode?: number
  message?: string
  data?: T
  meta?: Record<string, unknown>
  error?: { code: string; details: Record<string, unknown> }
}

export class ApiClientError extends Error {
  code: string
  details: Record<string, unknown>
  status: number

  constructor(message: string, opts: { code: string; details: Record<string, unknown>; status: number }) {
    super(message)
    this.name = 'ApiClientError'
    this.code = opts.code
    this.details = opts.details
    this.status = opts.status
  }
}

/**
 * Parse JSON from a fetch response. Throws ApiClientError if HTTP error or envelope success is false.
 */
export async function readJsonEnvelope<T = unknown>(res: Response): Promise<{ data: T; meta?: Record<string, unknown> }> {
  let body: ApiEnvelope<T>
  try {
    body = (await res.json()) as ApiEnvelope<T>
  } catch {
    throw new ApiClientError('Invalid JSON response', {
      code: 'INVALID_JSON',
      details: {},
      status: res.status,
    })
  }

  if (!res.ok || body.success === false) {
    const message =
      typeof body.message === 'string' && body.message.length > 0
        ? body.message
        : `Request failed (${res.status})`
    const code = body.error?.code ?? 'HTTP_ERROR'
    const details = body.error?.details ?? {}
    throw new ApiClientError(message, { code, details, status: res.status })
  }

  if (body.success !== true) {
    throw new ApiClientError('Malformed API response', {
      code: 'MALFORMED_ENVELOPE',
      details: {},
      status: res.status,
    })
  }

  return { data: body.data as T, meta: body.meta }
}

/**
 * Same as readJsonEnvelope but returns only data (common case).
 */
export async function unwrapApiData<T = unknown>(res: Response): Promise<T> {
  const { data } = await readJsonEnvelope<T>(res)
  return data
}
