import { useState, useEffect, useRef } from "react";
import { useSprintSync } from "@/contexts";
import type { FilterState } from "../interfaces";
import { getFilterLabel } from "@/lib/utils";
import { getSupabaseRows, getSupabaseSession } from "@/lib/supabase";
import { resolvePerformanceScoreGrade } from "@/lib/utils/scrum/evaluateMemberPerformance.utils";
import { isScoreboardIncludedMemberRole } from "@/lib/utils/scrum/scoreboardMembers.utils";
import {
  buildSkillRadarValues,
  type MemberSprintCriteriaScoreRow,
  type MemberSprintPerformanceVelocityRow,
} from "@/lib/utils/scrum/statisticsRadar.utils";
import {
  getSprintListingMonth,
  getSprintListingQuarter,
  getSprintListingSortTimestamp,
  getSprintListingYear,
  getSprintMonthShortLabel,
} from "@/lib/utils/scrum/sprintListing.utils";
import {
  NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME,
  NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME,
} from "@/lib/utils/trello/trello.listNames";
import {
  isTrackerStatus,
  trackerStatusFromTrelloList,
  type TrackerStatus,
} from "@/lib/utils/trello/trackerStatus.utils";
import {
  ScoreKPI,
  getPerformanceGradeColor,
  TeamLineChart,
  PerformanceScoresBySprintLineChart,
  TeamMetricsLineChart,
  SprintComparison, 
  ContributionDoughnut,
  VelocityChart,
  SprintStackedColumnChart,
  SprintFilterBar,
} from "../components/dashboard";
import type { PerformanceScoresBySprintPoint } from "../components/dashboard";

import { Title } from "@/components/shared/page";
import { Card } from "@/components/shared/Containers";
import { SectionTitle } from "@/components/shared/Sections";
import { Palette, Text } from "@/lib/theme";
import {
  SPRINT_BOARD_BLOCKED_TASKS,
  SPRINT_BOARD_COLUMNS,
  SPRINT_BOARD_COMPLETED_STORY_POINTS,
  SPRINT_BOARD_COMPLETED_TASKS,
  SPRINT_BOARD_COMPLETION_RATE,
  SPRINT_BOARD_TASKS,
  SPRINT_BOARD_TOTAL_STORY_POINTS,
} from "@/data/SprintBoard.data";
import "@/assets/styles/Dashboard.page.css";

const DASHBOARD_HIDDEN_TRELLO_LIST_NAMES = new Set([
  NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME,
  NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME,
  "planning",
  "project refinement",
  "on-deck sprint backlog",
  "backlog",
  "next sprint",
  "done qa",
  "done sprint",
]);

type DashboardTaskCountRow = {
  trello_list_name: string | null;
  sp_type: "planned" | "adhoc" | "done" | "blocked" | null;
  story_points: number | null;
};

const OUTSTANDING_MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

type DashboardSprintRow = {
  id: string;
  name?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  sprint_year?: number | null;
  sprint_quarter?: number | null;
  sprint_month?: number | null;
  month?: number | null;
  is_current?: number | boolean | null;
};

type DashboardMemberRow = {
  id: string;
  role: string | null;
};

type DashboardPerformanceRow = {
  member_id: string | null;
  sprint_id?: string | null;
  average_score: number | null;
};

type MonthRankComparison = {
  previousLabel: string;
  previousRank: number | null;
  currentLabel: string;
  currentRank: number | null;
};

const METRICS_PASSING_THRESHOLD = 75;

type MemberOutputRow = {
  sprint_id: string | null;
  completed_story_points: number | null;
  accumulated_hours: number | null;
};

type YearPerformanceStat = {
  label: string;
  value: number;
};

type MemberSprintDeliverableRow = {
  sprint_id?: string | null;
  planned_story_points: number | null;
  completed_story_points: number | null;
  adhoc_story_points: number | null;
  planned_tasks_count: number | null;
  completed_tasks_count: number | null;
  total_adhoc_count: number | null;
};

type MemberBlockedSummary = {
  count: number;
  delta: number | null;
};

type MemberBlockedTaskRow = {
  sprint_id: string | null;
  trello_list_name: string | null;
  sp_type: string | null;
};

type MemberCurrentSprintTask = {
  id: string;
  title: string | null;
  trello_short_id: number | null;
  trello_list_name: string | null;
  story_points: number | null;
  sp_type: string | null;
  is_completed: string | null;
  trello_last_synced_at: string | null;
  tracker_status: string | null;
};

type MemberCurrentSprintBoard = {
  name: string;
  startDate: string | null;
  endDate: string | null;
  tasks: MemberCurrentSprintTask[];
};

const MEMBER_SPRINT_EXCLUDED_LISTS = new Set([
  "for planning",
  "planning",
  "project refinement",
  "on-deck sprint backlog",
  "backlog",
  "next sprint",
  "epics",
  "done qa",
]);

function memberSprintTaskStatus(task: MemberCurrentSprintTask): TrackerStatus | null {
  if (isTrackerStatus(task.tracker_status)) return task.tracker_status;
  return trackerStatusFromTrelloList(task.trello_list_name);
}

function memberSprintTaskPoints(task: MemberCurrentSprintTask): number {
  const value = Number(task.story_points);
  return Number.isFinite(value) ? value : 0;
}

function formatSprintDay(value: string | null): string {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatSprintDaysLeft(endDate: string | null): string {
  if (!endDate) return "";
  const end = new Date(endDate.length === 10 ? `${endDate}T00:00:00` : endDate);
  if (Number.isNaN(end.getTime())) return "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((end.getTime() - today.getTime()) / 86400000);
  if (days > 1) return `${days} days left`;
  if (days === 1) return "1 day left";
  if (days === 0) return "Last day";
  return "Ended";
}

function formatUpdatedAgo(value: string | null): string {
  if (!value) return "";
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hr ago" : `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

const MEMBER_SPRINT_STATUS_ORDER: Record<TrackerStatus, number> = {
  "In Progress": 0,
  "To Do": 1,
  Pending: 2,
  "For Dev Deployment": 3,
  "On Dev Environment": 4,
  "For Live Deployment": 5,
  Review: 6,
  "On Live": 7,
  Done: 8,
};

function memberSprintStatusColor(status: TrackerStatus | null): string {
  if (status === "In Progress") return "#6cb6ff";
  if (status === "Done" || status === "On Live") return Palette.green;
  if (status === "Pending" || status === "Review") return Palette.gold;
  if (status === "To Do" || status === null) return Text.muted;
  return "#9ec5ff";
}

function isMemberBlockedTask(task: MemberBlockedTaskRow): boolean {
  return (
    task.trello_list_name?.trim().toLowerCase() === "blocked" ||
    task.sp_type === "blocked"
  );
}

type DeliverableCounts = {
  tasks: string;
  tasksColor: string;
  storyPoints: string;
  storyPointsColor: string;
  completion: string;
  completionColor: string;
  storyPointsDelta: number | null;
};

function countDeliverable(value: number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function totalDeliverablePoints(
  row: MemberSprintDeliverableRow | undefined,
): number {
  return (
    countDeliverable(row?.planned_story_points) +
    countDeliverable(row?.adhoc_story_points)
  );
}

function yearToDateContributionPercent(
  memberId: string,
  members: DashboardMemberRow[],
  rows: Array<{ member_id: string | null; completed_story_points: number | null }>,
): number | null {
  const averageFor = (id: string): number | null => {
    const values = rows
      .filter(
        (row) =>
          row.member_id === id &&
          row.completed_story_points !== null &&
          Number.isFinite(Number(row.completed_story_points)),
      )
      .map((row) => Number(row.completed_story_points));
    if (values.length === 0) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  const averages = members
    .filter((member) => isScoreboardIncludedMemberRole(member.role))
    .map((member) => averageFor(member.id))
    .filter((value): value is number => value !== null && value > 0);
  const total = averages.reduce((sum, value) => sum + value, 0);
  const mine = averageFor(memberId);
  if (mine === null) return null;
  if (mine <= 0 || total <= 0) return 0;
  return Math.round((mine / total) * 10000) / 100;
}

function storyPointsChangePercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function mixHexColor(from: string, to: string, amount: number): string {
  const channels = (hex: string) => {
    const value = hex.replace("#", "");
    return [
      Number.parseInt(value.slice(0, 2), 16),
      Number.parseInt(value.slice(2, 4), 16),
      Number.parseInt(value.slice(4, 6), 16),
    ];
  };
  const [red, green, blue] = channels(from);
  const [nextRed, nextGreen, nextBlue] = channels(to);
  const mix = (start: number, end: number) =>
    Math.round(start + (end - start) * amount)
      .toString(16)
      .padStart(2, "0");

  return `#${mix(red, nextRed)}${mix(green, nextGreen)}${mix(blue, nextBlue)}`;
}

function formatCompletionRate(completed: number, total: number): string {
  if (total <= 0) return "—";
  return `${Math.round((completed / total) * 100)}%`;
}

function completionColor(completed: number, total: number): string {
  if (total <= 0) return Text.muted;
  const ratio = Math.min(1, Math.max(0, completed / total));
  if (ratio <= 0.5) return mixHexColor(Palette.red, Palette.gold, ratio / 0.5);
  return mixHexColor(Palette.gold, Palette.green, (ratio - 0.5) / 0.5);
}

type OutstandingScorePeriod = {
  label: string;
  value: string;
  grade?: string;
  emphasized?: boolean;
  color?: string;
};

function formatOutstandingScore(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

function isDashboardCurrentSprint(sprint: DashboardSprintRow): boolean {
  return sprint.is_current === 1 || sprint.is_current === true;
}

function toOutstandingPeriod(
  label: string,
  score: number | null,
  emphasized = false,
): OutstandingScorePeriod {
  return {
    label,
    value: formatOutstandingScore(score),
    grade:
      score === null
        ? undefined
        : resolvePerformanceScoreGrade(score, METRICS_PASSING_THRESHOLD),
    emphasized,
    color:
      score === null
        ? undefined
        : getPerformanceGradeColor(score, METRICS_PASSING_THRESHOLD),
  };
}

function finiteScoresForMember(
  scores: DashboardPerformanceRow[],
  memberId: string,
): number[] {
  return scores
    .filter(
      (row) =>
        row.member_id === memberId &&
        row.average_score !== null &&
        Number.isFinite(Number(row.average_score)),
    )
    .map((row) => Number(row.average_score));
}

function getOutstandingScore(
  memberId: string | null,
  members: DashboardMemberRow[],
  scores: DashboardPerformanceRow[],
  sprintIds: string[],
): number | null {
  const periodScores = scoresForSprints(scores, sprintIds);
  if (memberId) {
    return averageScores(finiteScoresForMember(periodScores, memberId));
  }

  return averageScores(
    members
      .filter((member) => isScoreboardIncludedMemberRole(member.role))
      .map((member) =>
        averageScores(finiteScoresForMember(periodScores, member.id)),
      )
      .filter((value): value is number => value !== null),
  );
}

function averageScores(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function getMemberRank(
  memberId: string,
  members: DashboardMemberRow[],
  scores: DashboardPerformanceRow[],
  requireScore = false,
): number | null {
  const ranked = members
    .filter((member) => isScoreboardIncludedMemberRole(member.role))
    .map((member) => ({
      id: member.id,
      score: averageScores(
        scores
          .filter(
            (row) =>
              row.member_id === member.id &&
              row.average_score !== null &&
              Number.isFinite(Number(row.average_score)),
          )
          .map((row) => Number(row.average_score)),
      ),
    }))
    .filter((member) => !requireScore || member.score !== null)
    .sort((left, right) => {
      if (left.score === null && right.score === null) return 0;
      if (left.score === null) return 1;
      if (right.score === null) return -1;
      return right.score - left.score;
    });
  const index = ranked.findIndex((member) => member.id === memberId);
  return index === -1 ? null : index + 1;
}

function scoresForSprints(
  scores: DashboardPerformanceRow[],
  sprintIds: string[],
): DashboardPerformanceRow[] {
  const ids = new Set(sprintIds);
  return scores.filter((row) => row.sprint_id != null && ids.has(row.sprint_id));
}

function normalizeListName(value: string | null): string {
  return value?.trim().toLowerCase() ?? "";
}

function getDashboardBoardColumn(listName: string | null): string {
  const normalized = normalizeListName(listName);

  if (normalized === "in development" || normalized === "in dev") return "in-dev";
  if (normalized === "for dev deployment") return "for-dev-deployment";
  if (normalized === "on dev environment") return "on-dev-environment";
  if (normalized === "for live deployment") return "for-live-deployment";
  if (normalized === "on live" || normalized === "on live🎉" || normalized === "live") {
    return "live";
  }
  if (normalized === "blocked") return "blocked";

  return "planned";
}

function shouldCountOnDashboardKanban(listName: string | null): boolean {
  const normalized = normalizeListName(listName);

  return !normalized || !DASHBOARD_HIDDEN_TRELLO_LIST_NAMES.has(normalized);
}

function sumDashboardStoryPoints(
  tasks: Array<{ story_points?: number | null; points?: number | null }>,
): number {
  return tasks.reduce((sum, task) => {
    const value = Number(task.story_points ?? task.points ?? 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
}

function chartNumber(value: number | null | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function buildMemberMonthlyTrend(
  sprints: DashboardSprintRow[],
  scores: DashboardPerformanceRow[],
  outputRows: MemberOutputRow[],
  members: DashboardMemberRow[],
  memberId: string,
  currentMonth: number,
  activeSprintId: string | null,
): PerformanceScoresBySprintPoint[] {
  const ordered = sprints
    .filter((sprint) => sprint.id !== activeSprintId)
    .sort(
      (left, right) =>
        getSprintListingSortTimestamp(left) - getSprintListingSortTimestamp(right),
    );
  const outputBySprint = new Map(
    outputRows
      .filter((row) => row.sprint_id)
      .map((row) => [row.sprint_id as string, row]),
  );
  const scoreBySprint = new Map(
    scores
      .filter((row) => row.member_id === memberId && row.sprint_id)
      .map((row) => [row.sprint_id as string, chartNumber(row.average_score)]),
  );
  const months = [
    ...new Set(
      ordered
        .map((sprint) => getSprintListingMonth(sprint))
        .filter(
          (month): month is number =>
            month !== null && month >= 1 && month <= currentMonth,
        ),
    ),
  ].sort((left, right) => left - right);
  const monthly = months.map((month) => {
    const monthSprints = ordered.filter(
      (sprint) => getSprintListingMonth(sprint) === month,
    );
    const scoreValues = monthSprints
      .map((sprint) => scoreBySprint.get(sprint.id))
      .filter((value): value is number => value !== undefined);
    const hours = monthSprints.reduce(
      (sum, sprint) =>
        sum + chartNumber(outputBySprint.get(sprint.id)?.accumulated_hours),
      0,
    );
    const points = monthSprints.reduce(
      (sum, sprint) =>
        sum + chartNumber(outputBySprint.get(sprint.id)?.completed_story_points),
      0,
    );
    const score =
      scoreValues.length === 0
        ? 0
        : scoreValues.reduce((sum, value) => sum + value, 0) / scoreValues.length;
    const rank = getMemberRank(
      memberId,
      members,
      scoresForSprints(
        scores,
        monthSprints.map((sprint) => sprint.id),
      ),
      true,
    );

    return {
      id: `month-${month}`,
      label: getSprintMonthShortLabel(month),
      productivity: 0,
      efficiency: 0,
      quality: 0,
      collaboration: 0,
      velocity: 0,
      professionalism: 0,
      overallScore: Math.round(score * 100) / 100,
      hoursAccumulated: Math.round(hours * 100) / 100,
      storyPoints: Math.round(points * 100) / 100,
      rank,
    };
  });

  return monthly;
}

const YEAR_CRITERIA_STATS = [
  ["productivity", "Productivity"],
  ["efficiency", "Efficiency"],
  ["quality", "Quality"],
  ["collaboration", "Collaboration"],
  ["professionalism", "Professionalism"],
  ["velocity", "Velocity"],
] as const;

function buildYearCriteriaStats(
  memberId: string,
  criteriaScores: MemberSprintCriteriaScoreRow[],
  performanceRows: MemberSprintPerformanceVelocityRow[],
  professionalismItems: Array<{ id: string; value: number | null }>,
  professionalismScores: Array<{
    member_id: string;
    sprint_id: string;
    item_id: string;
    score: number | null;
  }>,
): YearPerformanceStat[] {
  const values = buildSkillRadarValues({
    criteriaScoreRows: criteriaScores,
    performanceRows,
    memberIds: [memberId],
    selectedMemberId: memberId,
    professionalismScoreRows: professionalismScores,
    professionalismItems,
  });

  return YEAR_CRITERIA_STATS.map(([key, label]) => ({
    label,
    value: values[key],
  }));
}

function YearPerformanceBar({
  stat,
  index,
}: {
  stat: YearPerformanceStat;
  index: number;
}) {
  const [width, setWidth] = useState(0);
  const percent = Math.min(100, Math.max(0, stat.value));
  const color = getPerformanceGradeColor(percent, METRICS_PASSING_THRESHOLD);

  useEffect(() => {
    const timeout = setTimeout(() => setWidth(percent), 200 + index * 60);
    return () => clearTimeout(timeout);
  }, [percent, index]);

  return (
    <div style={{ marginBottom: 12 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 4,
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: "rgba(180, 210, 240, 0.8)",
            fontFamily: "'DM Sans',sans-serif",
          }}
        >
          {stat.label}
        </span>
        <span
          style={{
            fontSize: 12,
            fontFamily: "'DM Mono',monospace",
            fontWeight: 700,
            color,
            flexShrink: 0,
          }}
        >
          {Number((Math.round(stat.value * 100) / 100).toFixed(2))}%
        </span>
      </div>
      <div
        style={{
          height: 5,
          background: "rgba(255, 255, 255, 0.06)",
          borderRadius: 99,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${width}%`,
            height: "100%",
            borderRadius: 99,
            background: `linear-gradient(90deg,${color}88,${color})`,
            transition: "width 0.9s cubic-bezier(0.23, 1, 0.32, 1)",
          }}
        />
      </div>
    </div>
  );
}

function MemberCurrentSprintPanel({
  board,
}: {
  board: MemberCurrentSprintBoard | null;
}) {
  const tasks = (board?.tasks ?? [])
    .filter((task) => {
      const listName = task.trello_list_name?.trim().toLowerCase() ?? "";
      return !listName || !MEMBER_SPRINT_EXCLUDED_LISTS.has(listName);
    })
    .sort((left, right) => {
      const leftStatus = memberSprintTaskStatus(left);
      const rightStatus = memberSprintTaskStatus(right);
      const statusDelta =
        (leftStatus ? MEMBER_SPRINT_STATUS_ORDER[leftStatus] : 9) -
        (rightStatus ? MEMBER_SPRINT_STATUS_ORDER[rightStatus] : 9);
      if (statusDelta !== 0) return statusDelta;
      const leftTime = new Date(left.trello_last_synced_at ?? 0).getTime();
      const rightTime = new Date(right.trello_last_synced_at ?? 0).getTime();
      return rightTime - leftTime;
    });
  const totalPoints = tasks.reduce(
    (sum, task) => sum + memberSprintTaskPoints(task),
    0,
  );
  const donePoints = tasks.reduce(
    (sum, task) =>
      sum +
      (memberSprintTaskStatus(task) === "Done" ? memberSprintTaskPoints(task) : 0),
    0,
  );
  const doneRatio = totalPoints > 0 ? Math.min(1, donePoints / totalPoints) : 0;
  const activeTasks = tasks.filter(
    (task) => memberSprintTaskStatus(task) === "In Progress",
  );
  const range = [formatSprintDay(board?.startDate ?? null), formatSprintDay(board?.endDate ?? null)]
    .filter(Boolean)
    .join(" – ");
  const daysLeft = formatSprintDaysLeft(board?.endDate ?? null);

  return (
    <Card style={{ minWidth: 0, maxWidth: "100%", textAlign: "left" }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 10,
          flexWrap: "wrap",
          marginBottom: 16,
        }}
      >
        <span
          style={{
            fontSize: 18,
            fontWeight: 800,
            color: Palette.cyan,
            letterSpacing: "-0.02em",
          }}
        >
          {board?.name || "Current Sprint"}
        </span>
        <span style={{ fontSize: 13, color: Text.muted }}>{range}</span>
        {daysLeft ? (
          <span
            style={{
              fontSize: 13,
              fontWeight: 700,
              color:
                daysLeft === "Ended"
                  ? Palette.redSoft
                  : daysLeft === "Last day" || daysLeft === "1 day left"
                    ? Palette.gold
                    : Palette.green,
            }}
          >
            {daysLeft}
          </span>
        ) : null}
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(220px, 280px) minmax(0, 1fr)",
          gap: 14,
          marginBottom: 16,
        }}
        className="dash-sprint-focus"
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              ["Story points", String(totalPoints), Palette.gold],
              ["Tasks", String(tasks.length), Palette.cyan],
            ].map(([label, value, color]) => (
              <div
                key={label}
                style={{
                  background: "rgba(255,255,255,0.04)",
                  border: `1px solid ${color}33`,
                  borderRadius: 12,
                  padding: "12px 14px",
                }}
              >
                <div style={{ fontSize: 12, color, marginBottom: 4 }}>
                  {label}
                </div>
                <div
                  style={{
                    fontSize: 28,
                    fontWeight: 800,
                    fontFamily: "'DM Mono',monospace",
                    color,
                    lineHeight: 1,
                  }}
                >
                  {value}
                </div>
              </div>
            ))}
          </div>
          <div
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.06)",
              borderRadius: 12,
              padding: "12px 14px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 8,
                fontSize: 13,
              }}
            >
              <span style={{ color: Palette.green, fontWeight: 700 }}>Done</span>
              <span style={{ fontFamily: "'DM Mono',monospace" }}>
                <span style={{ color: Palette.green }}>{donePoints}</span>
                <span style={{ color: Text.muted }}> / </span>
                <span style={{ color: Palette.gold }}>{totalPoints} pts</span>
              </span>
            </div>
            <div
              style={{
                height: 6,
                borderRadius: 99,
                background: "rgba(255,255,255,0.08)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${doneRatio * 100}%`,
                  height: "100%",
                  borderRadius: 99,
                  background: Palette.green,
                }}
              />
            </div>
          </div>
        </div>
        <div
          style={{
            minWidth: 0,
            background: "rgba(18, 48, 92, 0.72)",
            border: "1px solid rgba(90, 150, 220, 0.28)",
            borderRadius: 14,
            padding: "16px 18px",
            minHeight: 112,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "#8ec5ff",
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            <span aria-hidden="true">▸</span>
            <span>Working on now</span>
          </div>
          {activeTasks.length === 0 ? (
            <div style={{ fontSize: 14, color: Text.muted }}>
              Nothing in progress this sprint.
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "stretch", minWidth: 0 }}>
              {activeTasks.map((task, index) => {
                const updatedAgo = formatUpdatedAgo(task.trello_last_synced_at);
                const points = memberSprintTaskPoints(task);
                return (
                  <div
                    key={task.id}
                    style={{
                      flex: "1 1 0",
                      minWidth: 0,
                      textAlign: "left",
                      paddingLeft: index === 0 ? 0 : 16,
                      paddingRight: index === activeTasks.length - 1 ? 0 : 16,
                      borderLeft:
                        index === 0 ? "none" : "1px solid rgba(142, 197, 255, 0.35)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: "#d7ebff",
                        marginBottom: 6,
                        textAlign: "left",
                      }}
                    >
                      {task.trello_short_id ? (
                        <span style={{ color: Palette.cyan }}>
                          {task.trello_short_id}
                          {" · "}
                        </span>
                      ) : null}
                      {task.title?.trim() || "Untitled task"}
                    </div>
                    <div style={{ fontSize: 13 }}>
                      <span style={{ color: Palette.gold, fontWeight: 700 }}>
                        {points} {points === 1 ? "pt" : "pts"}
                      </span>
                      <span style={{ color: "rgba(190, 214, 240, 0.78)" }}> · </span>
                      <span style={{ color: "#6cb6ff", fontWeight: 700 }}>
                        In Progress
                      </span>
                      {updatedAgo ? (
                        <span style={{ color: "rgba(190, 214, 240, 0.78)" }}>
                          {" · updated "}
                          {updatedAgo}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <div>
        {tasks.length === 0 ? (
          <div style={{ fontSize: 13, color: Text.muted }}>
            No tasks on the current sprint.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {tasks.map((task) => {
            const status = memberSprintTaskStatus(task);
            const statusColor = memberSprintStatusColor(status);
            const highlighted = status === "In Progress";
            const rowBackground =
              status === "In Progress"
                ? "rgba(24, 58, 112, 0.72)"
                : status === "Done" || status === "On Live"
                  ? "rgba(0, 229, 160, 0.08)"
                  : status === "Pending" || status === "Review"
                    ? "rgba(245, 200, 66, 0.08)"
                    : "rgba(255,255,255,0.03)";
            return (
              <div
                key={task.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "168px minmax(72px, auto) minmax(0, 1fr) auto",
                  gap: 14,
                  alignItems: "center",
                  padding: "11px 14px",
                  borderRadius: 8,
                  background: rowBackground,
                }}
              >
                <span
                  style={{
                    color: statusColor,
                    fontSize: 13,
                    fontWeight: 650,
                  }}
                >
                  {status ?? "—"}
                </span>
                <span
                  style={{
                    color: Palette.cyan,
                    fontFamily: "'DM Mono',monospace",
                    fontSize: 13,
                  }}
                >
                  {task.trello_short_id ? String(task.trello_short_id) : "—"}
                </span>
                <span
                  style={{
                    color: highlighted ? "#d7ebff" : Text.primary,
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: "left",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {task.title?.trim() || "Untitled task"}
                </span>
                <span
                  style={{
                    color: Palette.gold,
                    fontFamily: "'DM Mono',monospace",
                    fontSize: 14,
                    fontWeight: 700,
                  }}
                >
                  {memberSprintTaskPoints(task)}
                </span>
              </div>
            );
          })}
          </div>
        )}
      </div>
    </Card>
  );
}

const MEMBER_DASHBOARD_LOADING_MESSAGES = [
  "Pulling latest metrics...",
  "Crunching your numbers...",
  "Syncing live data...",
  "Building your charts...",
  "Aggregating reports...",
];

function nextMemberDashboardLoadingMessage(current: string): string {
  const choices = MEMBER_DASHBOARD_LOADING_MESSAGES.filter(
    (item) => item !== current,
  );
  return (
    choices[Math.floor(Math.random() * choices.length)] ??
    MEMBER_DASHBOARD_LOADING_MESSAGES[0]
  );
}

function MemberDashboardLoadingText() {
  const [typed, setTyped] = useState("");

  useEffect(() => {
    const typeDurationMs = 700;
    let timeoutId = 0;
    let cancelled = false;
    let message =
      MEMBER_DASHBOARD_LOADING_MESSAGES[
        Math.floor(Math.random() * MEMBER_DASHBOARD_LOADING_MESSAGES.length)
      ] ?? MEMBER_DASHBOARD_LOADING_MESSAGES[0];
    let index = 0;
    let startedAt = performance.now();

    const schedule = (delay: number) => {
      timeoutId = window.setTimeout(tick, delay);
    };

    const tick = () => {
      if (cancelled) return;

      index += 1;
      setTyped(message.slice(0, index));

      if (index >= message.length) {
        message = nextMemberDashboardLoadingMessage(message);
        index = 0;
        timeoutId = window.setTimeout(() => {
          if (cancelled) return;
          startedAt = performance.now();
          setTyped("");
          schedule(typeDurationMs / Math.max(message.length, 1));
        }, 0);
        return;
      }

      const nextAt = startedAt + (typeDurationMs * (index + 1)) / message.length;
      schedule(Math.max(0, nextAt - performance.now()));
    };

    schedule(typeDurationMs / Math.max(message.length, 1));

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, []);

  return (
    <div className="member-dashboard-loading__text" aria-live="polite">
      <span>{typed}</span>
      <span className="member-dashboard-loading__caret" aria-hidden="true" />
    </div>
  );
}

/* ─── MAIN DASHBOARD PAGE ───────────────────── */
export default function DashboardPage() {
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState<FilterState>({ mode: "current" });
  const [taskCountRows, setTaskCountRows] = useState<DashboardTaskCountRow[] | null>(
    null,
  );
  const [dashboardTitle, setDashboardTitle] = useState("Team Dashboard");
  const [dashboardReady, setDashboardReady] = useState(false);
  const [memberDashboardLoading, setMemberDashboardLoading] = useState(false);
  const [yearRank, setYearRank] = useState<number | null>(null);
  const [monthRankComparison, setMonthRankComparison] =
    useState<MonthRankComparison | null>(null);
  const [outstandingScores, setOutstandingScores] = useState<
    OutstandingScorePeriod[] | null
  >(null);
  const [deliverables, setDeliverables] = useState<DeliverableCounts | null>(null);
  const [memberBlocked, setMemberBlocked] = useState<MemberBlockedSummary | null>(null);
  const [teamContribution, setTeamContribution] = useState<number | null>(null);
  const [memberMonthlyTrend, setMemberMonthlyTrend] = useState<
    PerformanceScoresBySprintPoint[]
  >([]);
  const [yearPerformanceStats, setYearPerformanceStats] = useState<
    YearPerformanceStat[]
  >([]);
  const [memberCurrentSprint, setMemberCurrentSprint] =
    useState<MemberCurrentSprintBoard | null>(null);
  const { runSync } = useSprintSync();
  const runSyncRef = useRef(runSync);
  runSyncRef.current = runSync;

  useEffect(() => {
    setTimeout(() => setMounted(true), 80);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadDashboardTitle(syncAfterLoad = false) {
      try {
        const session = await getSupabaseSession();
        if (cancelled) return;
        if (!session?.user) {
          setDashboardReady(true);
          return;
        }

        const [memberByEmail] = session.user.email
          ? await getSupabaseRows<DashboardMemberRow>("members", {
              select: "id,role",
              eq: { email: session.user.email },
              limit: 1,
            })
          : [];
        const [memberByAuthUserId] =
          !memberByEmail && session.user.id
            ? await getSupabaseRows<DashboardMemberRow>("members", {
                select: "id,role",
                eq: { auth_user_id: session.user.id },
                limit: 1,
              })
            : [];
        const member = memberByEmail ?? memberByAuthUserId ?? null;
        const isMemberDashboard = Boolean(
          member?.id && isScoreboardIncludedMemberRole(member.role),
        );

        if (syncAfterLoad && isMemberDashboard && !cancelled) {
          setMemberDashboardLoading(true);
        }

        const now = new Date();
        const year = now.getFullYear();
        const currentMonth = now.getMonth() + 1;
        const currentQuarter = Math.ceil(currentMonth / 3);
        const lastQuarter = currentQuarter === 1 ? 4 : currentQuarter - 1;
        const lastQuarterYear = currentQuarter === 1 ? year - 1 : year;
        const previousMonth = currentMonth === 1 ? 12 : currentMonth - 1;
        const previousMonthYear = currentMonth === 1 ? year - 1 : year;
        const today = `${year}-${String(currentMonth).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const sprintSelect =
          "id,name,start_date,end_date,sprint_year,sprint_quarter,sprint_month,month,is_current";
        const [yearSprints, previousYearSprints, members] = await Promise.all([
          getSupabaseRows<DashboardSprintRow>("sprints", {
            select: sprintSelect,
            eq: { sprint_year: year },
          }),
          getSupabaseRows<DashboardSprintRow>("sprints", {
            select: sprintSelect,
            eq: { sprint_year: year - 1 },
          }),
          getSupabaseRows<DashboardMemberRow>("members", {
            select: "id,role",
          }),
        ]);
        const startedThisYear = yearSprints.filter(
          (sprint) => !sprint.start_date || sprint.start_date <= today,
        );
        const sprintIdsForMonth = (
          sprints: DashboardSprintRow[],
          month: number,
          sprintYear: number,
        ) =>
          sprints
            .filter((sprint) => {
              const sprintYearValue = Number(sprint.sprint_year ?? sprintYear);
              return (
                sprintYearValue === sprintYear &&
                getSprintListingMonth(sprint) === month &&
                (!sprint.start_date || sprint.start_date <= today)
              );
            })
            .map((sprint) => sprint.id);
        const yearSprintIds = startedThisYear.map((sprint) => sprint.id);
        const currentMonthSprintIds = sprintIdsForMonth(
          yearSprints,
          currentMonth,
          year,
        );
        const previousMonthSprintIds = sprintIdsForMonth(
          previousMonthYear === year ? yearSprints : previousYearSprints,
          previousMonth,
          previousMonthYear,
        );
        const lastQuarterSprintIds = (
          lastQuarterYear === year ? yearSprints : previousYearSprints
        )
          .filter((sprint) => {
            const sprintYearValue = Number(sprint.sprint_year ?? lastQuarterYear);
            return (
              sprintYearValue === lastQuarterYear &&
              getSprintListingQuarter(sprint) === lastQuarter &&
              (!sprint.start_date || sprint.start_date <= today)
            );
          })
          .map((sprint) => sprint.id);
        const loadedSprints = [...yearSprints, ...previousYearSprints];
        const metricsSprints = loadedSprints.filter(
          (sprint) => !isDashboardCurrentSprint(sprint),
        );
        const metricsYearSprintIds = metricsSprints
          .filter((sprint) => getSprintListingYear(sprint) === year)
          .map((sprint) => sprint.id);
        const metricsQuarterSprintIds = metricsSprints
          .filter(
            (sprint) =>
              getSprintListingYear(sprint) === lastQuarterYear &&
              getSprintListingQuarter(sprint) === lastQuarter,
          )
          .map((sprint) => sprint.id);
        const latestMetricsMonth = loadedSprints.reduce<{
          year: number;
          month: number;
        } | null>((latest, sprint) => {
          const sprintYear = getSprintListingYear(sprint);
          const sprintMonth = getSprintListingMonth(sprint);
          if (sprintYear <= 0 || sprintMonth === null) return latest;
          if (
            !latest ||
            sprintYear > latest.year ||
            (sprintYear === latest.year && sprintMonth > latest.month)
          ) {
            return { year: sprintYear, month: sprintMonth };
          }
          return latest;
        }, null);
        const metricsLatestMonthSprintIds = latestMetricsMonth
          ? metricsSprints
              .filter(
                (sprint) =>
                  getSprintListingYear(sprint) === latestMetricsMonth.year &&
                  getSprintListingMonth(sprint) === latestMetricsMonth.month,
              )
              .map((sprint) => sprint.id)
          : [];
        const scoreSprintIds = [
          ...new Set([
            ...yearSprintIds,
            ...currentMonthSprintIds,
            ...previousMonthSprintIds,
            ...lastQuarterSprintIds,
            ...metricsYearSprintIds,
            ...metricsQuarterSprintIds,
            ...metricsLatestMonthSprintIds,
          ]),
        ];
        const scores =
          scoreSprintIds.length === 0
            ? []
            : await getSupabaseRows<DashboardPerformanceRow>(
                "members_performance_scores",
                {
                  select: "member_id,sprint_id,average_score",
                  in: { sprint_id: scoreSprintIds },
                },
              );

        const scoreSubjectId = isMemberDashboard ? member?.id ?? null : null;
        const outstanding = [
          toOutstandingPeriod(
            `Q${lastQuarter}`,
            getOutstandingScore(
              scoreSubjectId,
              members,
              scores,
              metricsQuarterSprintIds,
            ),
          ),
          toOutstandingPeriod(
            "Overall",
            getOutstandingScore(
              scoreSubjectId,
              members,
              scores,
              metricsYearSprintIds,
            ),
            true,
          ),
          toOutstandingPeriod(
            latestMetricsMonth
              ? getSprintMonthShortLabel(latestMetricsMonth.month)
              : (OUTSTANDING_MONTH_LABELS[currentMonth - 1] ?? "Month"),
            getOutstandingScore(
              scoreSubjectId,
              members,
              scores,
              metricsLatestMonthSprintIds,
            ),
          ),
        ];

        let nextDeliverables: DeliverableCounts | null = null;
        let nextContribution: number | null = null;
        let nextMonthly: PerformanceScoresBySprintPoint[] = [];
        let nextYearPerformance: YearPerformanceStat[] = [];
        let nextCurrentSprint: MemberCurrentSprintBoard | null = null;
        if (isMemberDashboard && member?.id) {
          const [currentSprint] = await getSupabaseRows<DashboardSprintRow>("sprints", {
            select: "id,name,start_date,end_date",
            eq: { is_current: 1 },
            limit: 1,
          });
          const sprintPool = [...yearSprints, ...previousYearSprints];
          if (
            currentSprint &&
            !sprintPool.some((sprint) => sprint.id === currentSprint.id)
          ) {
            sprintPool.push(currentSprint);
          }
          const orderedSprints = sprintPool.sort(
            (left, right) =>
              getSprintListingSortTimestamp(left) - getSprintListingSortTimestamp(right),
          );
          const currentIndex = currentSprint
            ? orderedSprints.findIndex((sprint) => sprint.id === currentSprint.id)
            : -1;
          const previousSprint = currentIndex > 0 ? orderedSprints[currentIndex - 1] : null;
          const deliverableSprintIds = [currentSprint?.id, previousSprint?.id].filter(
            (sprintId): sprintId is string => Boolean(sprintId),
          );
          const memberScores =
            deliverableSprintIds.length === 0
              ? []
              : await getSupabaseRows<MemberSprintDeliverableRow>("members_sprint_scores", {
                  select:
                    "sprint_id,planned_story_points,completed_story_points,adhoc_story_points,planned_tasks_count,completed_tasks_count,total_adhoc_count",
                  eq: { member_id: member.id },
                  in: { sprint_id: deliverableSprintIds },
                });
          const memberScore = memberScores.find((row) => row.sprint_id === currentSprint?.id);
          const previousScore = memberScores.find(
            (row) => row.sprint_id === previousSprint?.id,
          );
          const blockedTaskRows =
            deliverableSprintIds.length === 0
              ? []
              : await getSupabaseRows<MemberBlockedTaskRow>("tasks", {
                  select: "sprint_id,trello_list_name,sp_type",
                  eq: { assigned_to: member.id },
                  in: { sprint_id: deliverableSprintIds },
                });
          const blockedCountFor = (sprintId: string | undefined) =>
            blockedTaskRows.filter(
              (task) => task.sprint_id === sprintId && isMemberBlockedTask(task),
            ).length;
          const currentBlocked = blockedCountFor(currentSprint?.id);
          const previousBlocked = previousSprint
            ? blockedCountFor(previousSprint.id)
            : null;
          if (!cancelled) {
            setMemberBlocked({
              count: currentBlocked,
              delta:
                previousBlocked === null ? null : currentBlocked - previousBlocked,
            });
          }
          const completedTasks = countDeliverable(memberScore?.completed_tasks_count);
          const totalTasks =
            countDeliverable(memberScore?.planned_tasks_count) +
            countDeliverable(memberScore?.total_adhoc_count);
          const completedPoints = countDeliverable(memberScore?.completed_story_points);
          const totalPoints = totalDeliverablePoints(memberScore);
          nextDeliverables = {
            tasks: `${completedTasks}/${totalTasks}`,
            tasksColor: completionColor(completedTasks, totalTasks),
            storyPoints: `${completedPoints}/${totalPoints}`,
            storyPointsColor: completionColor(completedPoints, totalPoints),
            completion:
              completedTasks <= 0 || totalPoints <= 0
                ? "0%"
                : formatCompletionRate(completedPoints, totalPoints),
            completionColor:
              completedTasks <= 0 || totalPoints <= 0
                ? completionColor(0, 1)
                : completionColor(completedPoints, totalPoints),
            storyPointsDelta: storyPointsChangePercent(
              completedPoints,
              countDeliverable(previousScore?.completed_story_points),
            ),
          };
          const contributionRows =
            yearSprintIds.length === 0
              ? []
              : await getSupabaseRows<{
                  member_id: string | null;
                  completed_story_points: number | null;
                }>("members_sprint_scores", {
                  select: "member_id,completed_story_points",
                  in: { sprint_id: yearSprintIds },
                });
          nextContribution = yearToDateContributionPercent(
            member.id,
            members,
            contributionRows,
          );
          const completedYearSprints = startedThisYear.filter((sprint) => {
            if (sprint.id === currentSprint?.id) return false;
            return !sprint.end_date || sprint.end_date <= today;
          });
          const completedYearSprintIds = completedYearSprints.map((sprint) => sprint.id);
          const memberOutputRows =
            completedYearSprintIds.length === 0
              ? []
              : await getSupabaseRows<MemberOutputRow>("members_sprint_scores", {
                  select: "sprint_id,completed_story_points,accumulated_hours",
                  eq: { member_id: member.id },
                  in: { sprint_id: completedYearSprintIds },
                });
          nextMonthly = buildMemberMonthlyTrend(
            completedYearSprints,
            scores,
            memberOutputRows,
            members,
            member.id,
            currentMonth,
            currentSprint?.id ?? null,
          );
          const [
            criteriaScoreRows,
            yearPerformanceRows,
            professionalismItems,
            professionalismScoreRows,
          ] = await Promise.all([
            yearSprintIds.length === 0
              ? Promise.resolve([] as MemberSprintCriteriaScoreRow[])
              : getSupabaseRows<MemberSprintCriteriaScoreRow>(
                  "member_sprint_criteria_scores",
                  {
                    select: "member_id,sprint_id,rate,criteria:criteria_id(type)",
                    in: { sprint_id: yearSprintIds },
                  },
                ),
            yearSprintIds.length === 0
              ? Promise.resolve([] as MemberSprintPerformanceVelocityRow[])
              : getSupabaseRows<MemberSprintPerformanceVelocityRow>(
                  "members_performance_scores",
                  {
                    select:
                      "member_id,sprint_id,total_story_points,assigned_story_points",
                    in: { sprint_id: yearSprintIds },
                  },
                ),
            getSupabaseRows<{ id: string; value: number | null }>(
              "professionalism_items",
              {
                select: "id,value",
              },
            ),
            yearSprintIds.length === 0
              ? Promise.resolve(
                  [] as Array<{
                    member_id: string;
                    sprint_id: string;
                    item_id: string;
                    score: number | null;
                  }>,
                )
              : getSupabaseRows<{
                  member_id: string;
                  sprint_id: string;
                  item_id: string;
                  score: number | null;
                }>("member_sprint_professionalism_scores", {
                  select: "member_id,sprint_id,item_id,score",
                  in: { sprint_id: yearSprintIds },
                }),
          ]);
          const currentSprintTasks = currentSprint?.id
            ? await getSupabaseRows<MemberCurrentSprintTask>("tasks", {
                select:
                  "id,title,trello_short_id,trello_list_name,story_points,sp_type,is_completed,trello_last_synced_at,tracker_status",
                eq: { assigned_to: member.id, sprint_id: currentSprint.id },
              })
            : [];
          nextCurrentSprint = {
            name: currentSprint?.name?.trim() || "Current Sprint",
            startDate: currentSprint?.start_date ?? null,
            endDate: currentSprint?.end_date ?? null,
            tasks: currentSprintTasks,
          };
          nextYearPerformance = buildYearCriteriaStats(
            member.id,
            criteriaScoreRows,
            yearPerformanceRows,
            professionalismItems,
            professionalismScoreRows,
          );
        }

        if (!cancelled) {
          setOutstandingScores(outstanding);
          setDeliverables(nextDeliverables);
          if (!isMemberDashboard || !member?.id) {
            setDashboardTitle("Team Dashboard");
            setYearRank(null);
            setMonthRankComparison(null);
            setMemberBlocked(null);
            setTeamContribution(null);
            setMemberMonthlyTrend([]);
            setYearPerformanceStats([]);
            setMemberCurrentSprint(null);
            setDashboardReady(true);
            return;
          }

          setTeamContribution(nextContribution);
          setMemberMonthlyTrend(nextMonthly);
          setYearPerformanceStats(nextYearPerformance);
          setMemberCurrentSprint(nextCurrentSprint);

          setDashboardTitle("My Dashboard");
          setYearRank(
            getMemberRank(
              member.id,
              members,
              scoresForSprints(scores, yearSprintIds),
            ),
          );
          setMonthRankComparison({
            previousLabel: getSprintMonthShortLabel(previousMonth),
            previousRank: getMemberRank(
              member.id,
              members,
              scoresForSprints(scores, previousMonthSprintIds),
              true,
            ),
            currentLabel: getSprintMonthShortLabel(currentMonth),
            currentRank: getMemberRank(
              member.id,
              members,
              scoresForSprints(scores, currentMonthSprintIds),
              true,
            ),
          });
          setDashboardReady(true);
          if (syncAfterLoad && member?.id) {
            const memberId = member.id;
            void (async () => {
              try {
                await runSyncRef.current({
                  memberId,
                  scopeToMember: true,
                  progressPlacement: "header",
                  trigger: "manual",
                });
              } catch {
                return;
              }
              if (!cancelled) {
                await loadDashboardTitle(false);
              }
            })();
          }
        }
      } catch {
        if (!cancelled) {
          setDashboardTitle("Team Dashboard");
          setYearRank(null);
          setMonthRankComparison(null);
          setOutstandingScores(null);
          setDeliverables(null);
          setMemberBlocked(null);
          setTeamContribution(null);
          setMemberMonthlyTrend([]);
          setYearPerformanceStats([]);
          setMemberCurrentSprint(null);
          setDashboardReady(true);
        }
      }
    }

    void loadDashboardTitle(true);

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (dashboardReady) setMemberDashboardLoading(false);
  }, [dashboardReady]);

  useEffect(() => {
    if (!dashboardReady || dashboardTitle === "My Dashboard") return;

    let cancelled = false;

    async function loadTaskCounts() {
      try {
        const [currentSprint] = await getSupabaseRows<DashboardSprintRow>("sprints", {
          select: "id",
          eq: { is_current: 1 },
          limit: 1,
        });

        if (!currentSprint) {
          if (!cancelled) setTaskCountRows([]);
          return;
        }

        const tasks = await getSupabaseRows<DashboardTaskCountRow>("tasks", {
          select: "trello_list_name,sp_type,story_points",
          eq: { sprint_id: currentSprint.id },
        });

        if (!cancelled) setTaskCountRows(tasks);
      } catch {
        if (!cancelled) setTaskCountRows(null);
      }
    }

    void loadTaskCounts();

    return () => {
      cancelled = true;
    };
  }, [dashboardReady, dashboardTitle]);

  const anim = (d: number): React.CSSProperties => ({
    animation: mounted ? `fadeUp 0.55s ease ${d}s both` : "none",
  });

  const doneCount = SPRINT_BOARD_COMPLETED_TASKS.length;
  const blockedCount = SPRINT_BOARD_BLOCKED_TASKS.length;
  const completionRate = `${SPRINT_BOARD_COMPLETION_RATE}%`;
  const totalSP = SPRINT_BOARD_TOTAL_STORY_POINTS;
  const doneSP = SPRINT_BOARD_COMPLETED_STORY_POINTS;
  const countedTaskRows =
    taskCountRows?.filter((task) =>
      shouldCountOnDashboardKanban(task.trello_list_name),
    ) ?? null;
  const isMemberDashboard = dashboardTitle === "My Dashboard";
  const taskCountTotal =
    countedTaskRows?.length ?? (isMemberDashboard ? 0 : SPRINT_BOARD_TASKS.length);
  const taskStoryPointsTotal = countedTaskRows
    ? sumDashboardStoryPoints(countedTaskRows)
    : isMemberDashboard
      ? 0
      : sumDashboardStoryPoints(SPRINT_BOARD_TASKS);
  const kanbanTaskCountColumns = [
    SPRINT_BOARD_COLUMNS[0],
    { id: "adhoc", label: "Adhoc", color: "#ff9f43" },
    ...SPRINT_BOARD_COLUMNS.slice(1),
  ];
  const sprintTaskCountCards = [
    {
      id: "all",
      label: "Tasks Count",
      color: Palette.cyan,
      count: taskCountTotal,
      storyPoints: taskStoryPointsTotal,
    },
    ...kanbanTaskCountColumns.map((column) => {
      const liveColumnTasks = countedTaskRows
        ? countedTaskRows.filter((task) => {
            const boardColumn = getDashboardBoardColumn(task.trello_list_name);

            if (column.id === "adhoc") {
              return boardColumn === "planned" && task.sp_type === "adhoc";
            }

            if (column.id === "planned") {
              return boardColumn === "planned" && task.sp_type === "planned";
            }

            return boardColumn === column.id;
          })
        : null;
      const fallbackColumnTasks = SPRINT_BOARD_TASKS.filter((task) =>
        column.id === "adhoc"
          ? task.boardColumn === "planned" && task.isAdhoc
          : column.id === "planned"
            ? task.boardColumn === "planned" && !task.isAdhoc
            : task.boardColumn === column.id,
      );
      const columnTasks =
        liveColumnTasks ?? (isMemberDashboard ? [] : fallbackColumnTasks);

      return {
        id: column.id,
        label: column.id === "planned" ? "Pending" : column.label,
        color: column.color,
        count: columnTasks.length,
        storyPoints: sumDashboardStoryPoints(columnTasks),
      };
    }),
  ];

  const activeLabel = getFilterLabel(filter);

  if (memberDashboardLoading && !dashboardReady) {
    return (
      <div className="member-dashboard-loading" aria-live="polite">
        <MemberDashboardLoadingText />
      </div>
    );
  }

  return (
    <div style={{ padding: "20px 0 40px" }}>
      {/* ── Top header row: title + sprint filter ── */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap" as const,
          gap: 12,
          marginBottom: 20,
          ...anim(0),
        }}
      >
        <Title
          title={dashboardReady ? dashboardTitle : ""}
          subtitle={
            !dashboardReady
              ? undefined
              : dashboardTitle === "My Dashboard"
                ? "Year to Date"
                : activeLabel
          }
        />
        {dashboardReady && dashboardTitle !== "My Dashboard" ? (
          <SprintFilterBar filter={filter} setFilter={setFilter} />
        ) : null}
      </div>

      {dashboardReady && (
      <div
        style={{
          display: "flex",
          gap: 14,
          flexWrap: "wrap" as const,
          marginBottom: 20,
          ...anim(0.05),
        }}
      >
        <ScoreKPI
          label={dashboardTitle === "My Dashboard" ? "Rank" : "Overall Team Score"}
          value={
            dashboardTitle === "My Dashboard"
              ? yearRank === null
                ? "—"
                : String(yearRank)
              : "8,742"
          }
          color={Palette.cyan}
          sub={dashboardTitle === "My Dashboard" ? undefined : activeLabel}
          delta={dashboardTitle === "My Dashboard" ? undefined : 6.2}
          rankMonths={
            dashboardTitle === "My Dashboard" ? monthRankComparison : null
          }
        />
        {dashboardTitle === "My Dashboard" ? (
          <ScoreKPI
            label="Outstanding Score"
            value=""
            color={Text.primary}
            periods={
              outstandingScores ?? [
                { label: "Overall", value: "—" },
                { label: "—", value: "—" },
                { label: "—", value: "—" },
              ]
            }
          />
        ) : (
          <ScoreKPI
            label="Tasks Done / Sprint"
            value={`${doneCount}/${SPRINT_BOARD_TASKS.length}`}
            color={Palette.green}
            sub="Current Sprint 22"
            delta={9}
            deltaLabel="vs Sprint 21"
          />
        )}
        <ScoreKPI
          label={
            dashboardTitle === "My Dashboard"
              ? "Deliverables (Current Sprint)"
              : "Story Points Done"
          }
          value={dashboardTitle === "My Dashboard" ? "" : `${doneSP}/${totalSP}`}
          color={Palette.gold}
          sub={dashboardTitle === "My Dashboard" ? undefined : "SP delivered"}
          delta={
            dashboardTitle === "My Dashboard"
              ? (deliverables?.storyPointsDelta ?? undefined)
              : -4.3
          }
          deltaLabel={
            dashboardTitle === "My Dashboard" ? "vs last sprint" : "vs Sprint 21"
          }
          periods={
            dashboardTitle === "My Dashboard"
              ? [
                  {
                    label: "Tasks",
                    value: deliverables?.tasks ?? "—",
                    color: deliverables?.tasksColor,
                    valueSize: 30,
                  },
                  {
                    label: "Story Points",
                    value: deliverables?.storyPoints ?? "—",
                    color: deliverables?.storyPointsColor,
                    valueSize: 30,
                  },
                  {
                    label: "Completion",
                    value: deliverables?.completion ?? "—",
                    color: deliverables?.completionColor,
                    valueSize: 30,
                  },
                ]
              : null
          }
        />
        <ScoreKPI
          label="Blocked Tasks"
          value={
            dashboardTitle === "My Dashboard"
              ? (memberBlocked?.count ?? "—")
              : blockedCount
          }
          color={Palette.redSoft}
          centered={dashboardTitle === "My Dashboard"}
          sub={dashboardTitle === "My Dashboard" ? undefined : "Needs attention"}
          delta={
            dashboardTitle === "My Dashboard"
              ? (memberBlocked?.delta ?? undefined)
              : -1
          }
          deltaLabel="vs last sprint"
          deltaSuffix={dashboardTitle === "My Dashboard" ? "" : "%"}
          deltaLowerIsBetter={dashboardTitle === "My Dashboard"}
        />
        {dashboardTitle === "My Dashboard" ? (
          <ScoreKPI
            label="Overall Team Contribution"
            value=""
            color={
              teamContribution === null
                ? Text.muted
                : completionColor(teamContribution, 100)
            }
            centered
            dial={{ percent: teamContribution, caption: "Year to Date" }}
          />
        ) : (
          <ScoreKPI
            label="Completion Rate"
            value={completionRate}
            color={Palette.indigo}
            sub="Needs attention"
            delta={-1}
            deltaLabel="vs last sprint"
          />
        )}
      </div>
      )}

      {dashboardReady && dashboardTitle === "My Dashboard" && (
        <div
          className="dash-member-trend"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 3fr) minmax(0, 2fr)",
            gap: 14,
            marginBottom: 20,
            alignItems: "stretch",
            ...anim(0.08),
          }}
        >
          <Card style={{ minWidth: 0, maxWidth: "100%", height: "100%" }}>
            <SectionTitle>Monthly Trend</SectionTitle>
            <div
              style={{
                marginTop: -8,
                marginBottom: 14,
                fontSize: 12,
                color: Text.muted,
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Year to Date
            </div>
            <PerformanceScoresBySprintLineChart
              entries={memberMonthlyTrend}
              glowFilterId="memberMonthlyTrendGlow"
              includeOverallScore
              includeHoursAccumulated
              includeStoryPoints
              includeRank
              includeSkillSeries={false}
              overallScoreLabel="Score"
              overallScoreColor={Palette.pink}
              hoursAccumulatedLabel="Hours Spent"
              hoursAccumulatedColor={Palette.cyan}
              storyPointsColor={Palette.gold}
              emptyEntriesLabel="No completed monthly data for this year."
              verticalLabels
            />
          </Card>
          <Card style={{ minWidth: 0, maxWidth: "100%", height: "100%" }}>
            <SectionTitle>Performance Scores Overall</SectionTitle>
            <div
              style={{
                marginTop: -8,
                marginBottom: 14,
                fontSize: 12,
                color: Text.muted,
                fontFamily: "'DM Sans',sans-serif",
              }}
            >
              Year to Date
            </div>
            {yearPerformanceStats.map((performanceStat, index) => (
              <YearPerformanceBar
                key={performanceStat.label}
                stat={performanceStat}
                index={index}
              />
            ))}
          </Card>
        </div>
      )}

      {dashboardReady && dashboardTitle === "My Dashboard" && (
        <div style={{ marginBottom: 20, minWidth: 0, maxWidth: "100%", ...anim(0.12) }}>
          <MemberCurrentSprintPanel board={memberCurrentSprint} />
        </div>
      )}

      {dashboardReady && dashboardTitle !== "My Dashboard" && (
        <>
          <div style={{ marginBottom: 20, minWidth: 0, maxWidth: "100%", ...anim(0.08) }}>
            <TeamLineChart />
          </div>
          <div style={{ marginBottom: 20, minWidth: 0, maxWidth: "100%", ...anim(0.095) }}>
            <TeamMetricsLineChart />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 16,
              marginBottom: 20,
              ...anim(0.11),
            }}
            className="dash-2col"
          >
            <SprintComparison />
            <VelocityChart />
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 16,
              marginBottom: 20,
              ...anim(0.14),
            }}
            className="dash-2col"
          >
            <ContributionDoughnut />
            <SprintStackedColumnChart />
          </div>
        </>
      )}

      {dashboardReady && dashboardTitle !== "My Dashboard" && filter.mode === "current" && (
        <div style={{ marginBottom: 20, ...anim(0.17) }}>
          <SectionTitle>Sprint Task Flow</SectionTitle>
          <div
            className="task-count-row"
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${sprintTaskCountCards.length}, minmax(0, 1fr))`,
              gap: 10,
              overflowX: "visible",
              paddingBottom: 4,
            }}
          >
            {sprintTaskCountCards.map((item) => (
              <div
                key={item.id}
                style={{
                  minWidth: 0,
                  padding: "12px 11px",
                  borderRadius: 14,
                  border: `1px solid ${item.color}33`,
                  background: `linear-gradient(135deg, ${item.color}14, rgba(6,13,31,0.48))`,
                  boxShadow: `0 0 18px ${item.color}12`,
                }}
              >
                <div
                  style={{
                    color: Text.faint,
                    fontFamily: "'DM Mono',monospace",
                    fontSize: 8,
                    fontWeight: 900,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    marginBottom: 7,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.label}
                </div>
                <div
                  style={{
                    color: item.color,
                    fontFamily: "'DM Mono',monospace",
                    fontSize: 22,
                    fontWeight: 900,
                    lineHeight: 1.1,
                    textShadow: `0 0 12px ${item.color}44`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.count} : {item.storyPoints}SP
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
