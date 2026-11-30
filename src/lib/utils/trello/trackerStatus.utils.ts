export const TRACKER_STATUSES = [
  "To Do",
  "In Progress",
  "Pending",
  "For Dev Deployment",
  "On Dev Environment",
  "For Live Deployment",
  "Review",
  "On Live",
  "Done",
] as const;

export type TrackerStatus = (typeof TRACKER_STATUSES)[number];

const TRACKER_STATUS_SET = new Set<string>(TRACKER_STATUSES);

export function isTrackerStatus(
  value: string | null | undefined,
): value is TrackerStatus {
  return Boolean(value && TRACKER_STATUS_SET.has(value));
}

export function trackerStatusFromTrelloList(
  listName: string | null | undefined,
): TrackerStatus | null {
  const normalized = listName?.trim().toLowerCase() ?? "";
  if (normalized === "current sprint") return "To Do";
  if (normalized === "in development" || normalized === "in dev") {
    return "In Progress";
  }
  if (normalized === "for dev deployment") return "For Dev Deployment";
  if (normalized === "on dev environment") return "On Dev Environment";
  if (normalized === "for live deployment") return "For Live Deployment";
  if (
    normalized === "on live" ||
    normalized === "on live🎉" ||
    normalized === "live"
  ) {
    return "On Live";
  }
  if (
    normalized === "done sprint" ||
    normalized === "donesprint" ||
    normalized === "done"
  ) {
    return "Done";
  }
  return null;
}
