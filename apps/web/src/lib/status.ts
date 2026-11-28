export const STATUS_LABEL: Record<string, { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }> = {
  QUEUED: { label: "Queued", tone: "neutral" },
  READY: { label: "Ready for you", tone: "warning" },
  NEEDS_USER: { label: "Needs you", tone: "warning" },
  SUBMITTING: { label: "Submitting", tone: "info" },
  APPLIED: { label: "Applied", tone: "info" },
  VIEWED: { label: "Viewed", tone: "info" },
  IN_REVIEW: { label: "In review", tone: "info" },
  INTERVIEW: { label: "Interview", tone: "success" },
  OFFER: { label: "Offer", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
  FAILED: { label: "Failed", tone: "danger" },
};

export const SUBMITTED = ["APPLIED", "VIEWED", "IN_REVIEW", "INTERVIEW", "OFFER", "REJECTED"] as const;
