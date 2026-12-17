import { NextResponse } from 'next/server'
import { randomUUID } from 'crypto'

export type ApiErrorBody = {
  success: false
  message: string
  error: {
    code: string
    details: Record<string, unknown>
  }
}

export type ApiSuccessBody<T> = {
  success: true
  statusCode: number
  message: string
  data: T
  meta: Record<string, unknown>
}

export function getRequestMeta(request: Request) {
  const timestamp = new Date().toISOString()
  const requestId = request.headers.get('x-request-id') ?? randomUUID()
  return { timestamp, requestId }
}

export function okJson<T>(
  request: Request,
  data: T,
  options?: {
    message?: string
    statusCode?: number
    extraMeta?: Record<string, unknown>
  },
): NextResponse<ApiSuccessBody<T>> {
  const statusCode = options?.statusCode ?? 200
  const message = options?.message ?? 'Success'
  const baseMeta = getRequestMeta(request)
  const meta = { ...baseMeta, ...(options?.extraMeta ?? {}) }

  return NextResponse.json(
    {
      success: true as const,
      statusCode,
      message,
      data,
      meta,
    },
    { status: statusCode },
  )
}

export function okPaginated<T>(
  request: Request,
  items: T[],
  pagination: { page: number; limit: number; total: number },
  options?: { message?: string; statusCode?: number; extraMeta?: Record<string, unknown> },
): NextResponse<ApiSuccessBody<T[]>> {
  const statusCode = options?.statusCode ?? 200
  const message = options?.message ?? 'List fetched successfully'
  const { page, limit, total } = pagination
  const hasNextPage = page * limit < total
  const baseMeta = getRequestMeta(request)
  const meta = {
    ...baseMeta,
    page,
    limit,
    total,
    hasNextPage,
    ...(options?.extraMeta ?? {}),
  }

  return NextResponse.json(
    {
      success: true as const,
      statusCode,
      message,
      data: items,
      meta,
    },
    { status: statusCode },
  )
}

export function failJson(
  request: Request,
  statusCode: number,
  message: string,
  error?: { code?: string; details?: Record<string, unknown> },
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = {
    success: false,
    message,
    error: {
      code: error?.code ?? 'ERROR',
      details: error?.details ?? {},
    },
  }
  return NextResponse.json(body, { status: statusCode })
}
