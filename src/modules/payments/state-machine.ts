import { PaymentSubmissionStatus, TeamStatus } from "@prisma/client";

/**
 * Pure monotonic state transitions for manual UPI payment verification.
 * Only a SUPER_ADMIN review (APPROVE) marks a paid event's team as PAID.
 */
export function canSubmitUpiPayment(teamStatus: TeamStatus): boolean {
  return teamStatus === TeamStatus.INCOMPLETE;
}

export function resolveTeamStatusAfterUpiSubmit(current: TeamStatus): TeamStatus {
  if (current === TeamStatus.INCOMPLETE) {
    return TeamStatus.PAYMENT_PENDING;
  }
  return current;
}

export function resolveTeamStatusAfterAdminReview(
  current: TeamStatus,
  action: "APPROVE" | "REJECT",
): TeamStatus {
  if (action === "APPROVE") {
    if (
      current === TeamStatus.ON_HOLD ||
      current === TeamStatus.REJECTED ||
      current === TeamStatus.REFUNDED
    ) {
      return current;
    }
    return TeamStatus.PAID;
  }
  if (current === TeamStatus.PAID) {
    return current;
  }
  return TeamStatus.INCOMPLETE;
}

export function isSubmissionReviewable(status: PaymentSubmissionStatus): boolean {
  return status === PaymentSubmissionStatus.SUBMITTED;
}
