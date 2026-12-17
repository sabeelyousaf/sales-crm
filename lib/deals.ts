import { ownerSelect } from './entities'

export const dealInclude = {
  owner: ownerSelect,
  stage: true,
  contact: { select: { id: true, firstName: true, lastName: true, company: true, email: true, phone: true } },
}

/** Deal status / closedAt implied by a pipeline stage. */
export function stageOutcome(stage: { isWon: boolean; isLost: boolean }, previousClosedAt?: Date | null) {
  if (stage.isWon) return { status: 'WON', closedAt: previousClosedAt ?? new Date(), lostReason: null }
  if (stage.isLost) return { status: 'LOST', closedAt: previousClosedAt ?? new Date() }
  return { status: 'OPEN', closedAt: null, lostReason: null }
}
