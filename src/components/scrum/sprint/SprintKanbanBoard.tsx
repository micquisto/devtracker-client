import { useEffect, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import TrelloDescription from "@/components/scrum/TrelloDescription";
import { TEAM_MEMBERS } from "@/data/Mock.data";
import { PROJECT_LABELS, SPRINT_BOARD_COLUMNS } from "@/data/SprintBoard.data";
import { Palette, PriorityColor, SeverityColor, StatusBg, StatusColor } from "@/lib/theme";
import { getSupabaseRows } from "@/lib/supabase";
import { getTrelloCardDateCreated } from "@/lib/utils/trello/trello.utils";
import {
  compareMembersByLastName,
  isScoreboardIncludedMemberRole,
} from "@/lib/utils/scrum/scoreboardMembers.utils";
import {
  NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME,
  NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME,
  canonicalizeTrelloListName,
  trelloListNameIncludes,
} from "@/lib/utils/trello/trello.listNames";
import "@/assets/styles/SprintKanbanBoard.css";
import "@/assets/styles/SprintBacklogs.page.css";

const SPRINT_KANBAN_COLUMNS = [
  SPRINT_BOARD_COLUMNS[0],
  { id: "adhoc", label: "Adhoc", color: "#ff9f43" },
  SPRINT_BOARD_COLUMNS[1],
  SPRINT_BOARD_COLUMNS.find((column) => column.id === "blocked") ?? SPRINT_BOARD_COLUMNS[6],
] as const;

const KANBAN_REMOVED_COLUMN_PHRASES = [
  "for dev deployment",
  "on dev environment",
  "for live deployment",
  "on live",
];

const KANBAN_HIDDEN_TRELLO_LIST_NAMES = [
  NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME,
  NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME,
  "planning",
  "project refinement",
  "on-deck sprint backlog",
  "backlog",
  "next sprint",
  "done qa",
  "done sprint",
  "donesprint",
];

function getBoardColumn(listName: string | null): BoardColumnId {
  if (trelloListNameIncludes(listName, "for live deployment")) return "for-live-deployment";
  if (trelloListNameIncludes(listName, "for dev deployment")) return "for-dev-deployment";
  if (trelloListNameIncludes(listName, "on dev environment")) return "on-dev-environment";
  if (
    trelloListNameIncludes(listName, "on live") ||
    canonicalizeTrelloListName(listName) === "live"
  ) {
    return "live";
  }
  if (
    trelloListNameIncludes(listName, "in development") ||
    trelloListNameIncludes(listName, "in dev")
  ) {
    return "in-dev";
  }
  if (trelloListNameIncludes(listName, "blocked")) return "blocked";

  return "planned";
}

function shouldShowOnKanban(listName: string | null): boolean {
  if (
    KANBAN_REMOVED_COLUMN_PHRASES.some((phrase) => trelloListNameIncludes(listName, phrase)) ||
    canonicalizeTrelloListName(listName) === "live"
  ) {
    return false;
  }

  const normalized = canonicalizeTrelloListName(listName);
  if (!normalized) return true;

  return !KANBAN_HIDDEN_TRELLO_LIST_NAMES.some(
    (hidden) => canonicalizeTrelloListName(hidden) === normalized,
  );
}

type BoardColumnId = (typeof SPRINT_BOARD_COLUMNS)[number]["id"];

type SprintRow = {
  id: string;
};

type SprintPointType = "planned" | "adhoc" | "done" | "blocked";

type TaskRow = {
  id?: string;
  sprint_id: string;
  project_type: string | null;
  assigned_to: string | null;
  trello_card_id: string;
  trello_short_id: number | null;
  trello_board_id: string;
  trello_card_url: string | null;
  trello_list_name: string | null;
  title: string;
  description: string | null;
  priority: string;
  status: string;
  story_points: number;
  completion_percentage: number | null;
  severity: number;
  sp_type: SprintPointType;
};

type MemberRow = {
  id: string | null;
  auth_user_id: string | null;
  trello_username: string | null;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  role: string | null;
};

type ProjectTypeRow = {
  id: string;
  name: string;
};

type KanbanTask = {
  id: string;
  displayId: string;
  title: string;
  description: string;
  trelloCardId: string;
  trelloCardUrl: string | null;
  trelloListName: string | null;
  assigneeId: string;
  assigneeInitials: string;
  assigneeName: string;
  assigneeColor: string;
  points: number;
  completionPercentage: number;
  severity: string;
  priority: string;
  status: string;
  boardColumn: BoardColumnId;
  spType: SprintPointType;
  project: {
    label: string;
    color: string;
  };
};

type KanbanMember = {
  id: string;
  name: string;
  color: string;
};

type ColumnMemberSummary = {
  member: KanbanMember;
  taskCount: number;
  storyPoints: number;
  plannedCount: number;
  adhocCount: number;
  projects: KanbanTask["project"][];
};

type SprintKanbanBoardProps = {
  sprintId?: string;
  selectedMemberId?: string;
  sprintStatus?: string | null;
};

const ASSIGNEE_COLORS = [
  Palette.cyan,
  Palette.green,
  Palette.gold,
  Palette.purple,
  Palette.pink,
  Palette.orange,
  Palette.indigo,
  Palette.redSoft,
];

const MOCK_MEMBER_COLOR_BY_NAME = new Map(
  TEAM_MEMBERS.map((member) => [member.name, member.color]),
);

const MOCK_MEMBER_NAME_BY_TRELLO_USERNAME: Record<string, string> = {
  joshuabalansa: "John Doe",
  doerrosales1: "Sarah Kim",
  louiefranzgualingco: "Alex Rivera",
  jpangs: "Mia Chen",
  thomasandrewzaragoza1: "Leo Santos",
};

const UNASSIGNED_COLOR = "#8a96a8";
const UNASSIGNED_MEMBER_ID = "__unassigned__";

const PROJECT_TYPE_FALLBACK_COLORS = [
  Palette.cyan,
  Palette.purple,
  Palette.gold,
  Palette.pink,
  Palette.green,
  Palette.orange,
  Palette.indigo,
  Palette.redSoft,
];

const SPRINT_BOARD_CONTAINER_STYLE: React.CSSProperties = {
  height: "calc(100vh - 170px)",
  minHeight: 420,
};

function isClosedSprintKanbanStatus(status: string | null | undefined): boolean {
  const normalized = status?.trim().toLowerCase() ?? "";

  return normalized === "completed" || normalized === "done";
}

function ClosedSprintKanbanMessage({ status }: { status: string }) {
  const displayStatus = status.trim().toLowerCase();

  return (
    <div className="sprint-kanban-closed" style={SPRINT_BOARD_CONTAINER_STYLE}>
      <div className="sprint-kanban-closed__panel">
        The selected sprint is {displayStatus}.
      </div>
    </div>
  );
}

function getAssigneeColor(member: MemberRow | undefined, fallbackName: string): string {
  if (!member || fallbackName === "Unassigned") return UNASSIGNED_COLOR;

  const mockMemberName = member.trello_username
    ? MOCK_MEMBER_NAME_BY_TRELLO_USERNAME[member.trello_username]
    : undefined;
  const mockColor = mockMemberName
    ? MOCK_MEMBER_COLOR_BY_NAME.get(mockMemberName)
    : undefined;

  if (mockColor) return mockColor;

  const seed = member.id ?? fallbackName;
  const hash = Array.from(seed).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );

  return ASSIGNEE_COLORS[hash % ASSIGNEE_COLORS.length];
}

function getInitials(name: string): string {
  if (name === "Unassigned") return "UA";

  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();
}

function getMemberDisplayName(member: MemberRow): string {
  return (
    member.full_name?.trim() ||
    [member.first_name, member.last_name].filter(Boolean).join(" ").trim() ||
    "Unnamed member"
  );
}

function formatAddedDate(value: string | null | undefined): string {
  if (!value) return "—";
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function readCardCreatedDate(cardId: string | null | undefined): string | null {
  if (!cardId || !/^[a-f0-9]{8,}$/i.test(cardId)) return null;
  const created = getTrelloCardDateCreated(cardId);
  if (Number.isNaN(created.getTime())) return null;
  return created.toISOString();
}

function trelloCardHref(url: string | null, cardId: string): string | null {
  const trimmed = url?.trim() ?? "";
  const partial = trimmed.match(/^https?:\/\/(?:www\.)?trello\.com\/c\/([a-f0-9]{8})$/i);
  if (trimmed && !(partial && cardId.toLowerCase().startsWith(partial[1].toLowerCase()))) {
    return trimmed;
  }
  if (/^[a-f0-9]{24}$/i.test(cardId)) return `https://trello.com/c/${cardId}`;
  return trimmed || null;
}

function getSeverityLabel(value: number): string {
  if (value === 1.3) return "P1";
  if (value === 1.2) return "P2";
  if (value === 1.1) return "P3";
  return "P4";
}

function getSprintPointTypeLabel(spType: SprintPointType): string {
  if (spType === "adhoc") return "Adhoc";
  if (spType === "done") return "Done";
  if (spType === "blocked") return "Blocked";
  return "Planned";
}

function getSprintPointTypeColor(spType: SprintPointType): string {
  if (spType === "adhoc") return "#ff9f43";
  if (spType === "done") return "#00e5a0";
  if (spType === "blocked") return "#ff4757";
  return "#00c8ff";
}

function getCompletionPercentageColor(percentage: number): string {
  if (percentage >= 100) return Palette.green;
  if (percentage >= 50) return Palette.orange;
  return Palette.cyan;
}

function DetailsArrow() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
      <path
        d="M3 8h10M9 4l4 4-4 4"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.6"
      />
    </svg>
  );
}

function TrelloCardLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      className="sprint-backlogs-trello-link"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
    >
      Trello Card
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 3h6v6" />
        <path d="M10 14 21 3" />
        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      </svg>
    </a>
  );
}

function formatStoryPoints(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function getProjectTypeColor(projectTypeName: string): string {
  const existingProjectLabel = PROJECT_LABELS.find(
    (item) => item.label === projectTypeName,
  );

  if (existingProjectLabel) return existingProjectLabel.color;
  if (projectTypeName === "General") return UNASSIGNED_COLOR;

  const hash = Array.from(projectTypeName).reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0,
  );

  return PROJECT_TYPE_FALLBACK_COLORS[hash % PROJECT_TYPE_FALLBACK_COLORS.length];
}

function mapTask(
  task: TaskRow,
  membersById: Map<string, MemberRow>,
  projectTypesById: Map<string, ProjectTypeRow>,
): KanbanTask {
  const member = task.assigned_to ? membersById.get(task.assigned_to) : undefined;
  const assigneeName = member ? getMemberDisplayName(member) : "Unassigned";
  const projectTypeName = task.project_type
    ? projectTypesById.get(task.project_type)?.name ?? "General"
    : "General";

  return {
    id: task.id ?? task.trello_card_id,
    displayId: task.trello_short_id ? String(task.trello_short_id) : task.trello_card_id,
    title: task.title?.trim() || "Untitled card",
    description: task.description?.trim() ?? "",
    trelloCardId: task.trello_card_id,
    trelloCardUrl: task.trello_card_url,
    trelloListName: task.trello_list_name,
    assigneeId: task.assigned_to ?? UNASSIGNED_MEMBER_ID,
    assigneeInitials: getInitials(assigneeName),
    assigneeName,
    assigneeColor: getAssigneeColor(member, assigneeName),
    points: task.story_points,
    completionPercentage: task.completion_percentage ?? 0,
    severity: getSeverityLabel(task.severity),
    priority: task.priority,
    status: task.status,
    boardColumn: getBoardColumn(task.trello_list_name),
    spType: task.sp_type,
    project: {
      label: projectTypeName,
      color: getProjectTypeColor(projectTypeName),
    },
  };
}

function taskMatchesColumn(task: KanbanTask, columnId: string): boolean {
  if (columnId === "adhoc") {
    return task.boardColumn === "planned" && task.spType === "adhoc";
  }

  if (columnId === "planned") {
    return task.boardColumn === "planned" && task.spType === "planned";
  }

  return task.boardColumn === columnId;
}

function buildBoardMembers(
  memberRows: MemberRow[],
  taskRows: TaskRow[],
  selectedMemberId: string,
): KanbanMember[] {
  const visibleTasks = taskRows.filter((task) => shouldShowOnKanban(task.trello_list_name));
  const visibleAssignees = new Set(
    visibleTasks.flatMap((task) => (task.assigned_to ? [task.assigned_to] : [])),
  );
  const hasUnassigned = visibleTasks.some((task) => !task.assigned_to);
  const membersById = new Map(
    memberRows
      .filter((member): member is MemberRow & { id: string } => Boolean(member.id))
      .map((member) => [member.id, member]),
  );
  const includedIds = new Set<string>();

  if (selectedMemberId) {
    if (membersById.has(selectedMemberId)) includedIds.add(selectedMemberId);
  } else {
    for (const member of membersById.values()) {
      if (isScoreboardIncludedMemberRole(member.role) || visibleAssignees.has(member.id)) {
        includedIds.add(member.id);
      }
    }

    for (const assigneeId of visibleAssignees) {
      if (!membersById.has(assigneeId)) includedIds.add(assigneeId);
    }
  }

  const members = [...includedIds]
    .map((id) => {
      const member = membersById.get(id);
      const name = member ? getMemberDisplayName(member) : "Unknown member";

      return {
        id,
        name,
        color: getAssigneeColor(member, name),
        last_name: member?.last_name,
        first_name: member?.first_name,
        full_name: member?.full_name,
      };
    })
    .sort(compareMembersByLastName)
    .map(({ id, name, color }) => ({ id, name, color }));

  if (!selectedMemberId && hasUnassigned) {
    members.push({
      id: UNASSIGNED_MEMBER_ID,
      name: "Unassigned",
      color: UNASSIGNED_COLOR,
    });
  }

  return members;
}

function buildColumnMemberSummaries(
  columnTasks: KanbanTask[],
  boardMembers: KanbanMember[],
): ColumnMemberSummary[] {
  return boardMembers.map((member) => {
    const memberTasks = columnTasks.filter((task) => task.assigneeId === member.id);
    const projects = new Map<string, KanbanTask["project"]>();

    for (const task of memberTasks) {
      if (task.project.label && !projects.has(task.project.label)) {
        projects.set(task.project.label, task.project);
      }
    }

    return {
      member,
      taskCount: memberTasks.length,
      storyPoints: memberTasks.reduce(
        (sum, task) => sum + (Number.isFinite(task.points) ? task.points : 0),
        0,
      ),
      plannedCount: memberTasks.filter((task) => task.spType === "planned").length,
      adhocCount: memberTasks.filter((task) => task.spType === "adhoc").length,
      projects: [...projects.values()].sort((left, right) =>
        left.label.localeCompare(right.label, undefined, { sensitivity: "base" }),
      ),
    };
  }).sort((left, right) => {
    const leftEmpty = left.taskCount === 0 ? 1 : 0;
    const rightEmpty = right.taskCount === 0 ? 1 : 0;
    return leftEmpty - rightEmpty;
  });
}

function SprintTaskCard({
  task,
  columnColor,
  animationDelay,
}: {
  task: KanbanTask;
  columnColor: string;
  animationDelay: string;
}) {
  const assigneeColor = task.assigneeColor;
  const severityColor = SeverityColor[task.severity] ?? Palette.green;
  const priorityColor =
    PriorityColor[task.priority] ??
    {
      critical: Palette.red,
      high: Palette.orange,
      medium: Palette.gold,
      low: Palette.green,
    }[task.priority] ??
    Palette.cyan;
  const statusColor = StatusColor[task.status] ?? Palette.cyan;
  const statusBg = StatusBg[task.status] ?? "rgba(0,200,255,0.1)";
  const spTypeColor = getSprintPointTypeColor(task.spType);
  const completionPercentageColor = getCompletionPercentageColor(task.completionPercentage);
  const isWorkInProgressList = ["current sprint", "in development"].includes(
    task.trelloListName?.trim().toLowerCase() ?? "",
  );
  const project = task.project;
  const cardUrl = trelloCardHref(task.trelloCardUrl, task.trelloCardId);

  return (
    <article
      className="sprint-kanban-card"
      style={{
        padding: "10px 11px 10px 13px",
        borderRadius: 12,
        border: `1px solid ${severityColor}38`,
        borderLeft: `4px solid ${assigneeColor}`,
        background: `linear-gradient(135deg, ${assigneeColor}12, ${severityColor}0f 42%, rgba(6,13,31,0.58))`,
        boxShadow: `0 8px 24px rgba(0,0,0,0.16), 0 0 18px ${severityColor}16`,
        animationDelay,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <span
          style={{
            color: columnColor,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 900,
            fontSize: 10,
          }}
        >
          {task.displayId}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span
            style={{
              color: "#00e5a0",
              background: "linear-gradient(135deg, rgba(0,229,160,0.18), rgba(0,200,255,0.08))",
              border: "1px solid rgba(0,229,160,0.45)",
              borderRadius: 10,
              padding: "4px 8px",
              fontFamily: "'DM Mono', monospace",
              fontWeight: 900,
              fontSize: 15,
              lineHeight: 1,
              letterSpacing: "-0.05em",
              boxShadow: "0 0 14px rgba(0,229,160,0.16)",
            }}
          >
            {task.points > 0 ? (
              <>
                {task.points}
                <span
                  style={{
                    color: "rgba(160,210,255,0.7)",
                    fontSize: 9,
                    letterSpacing: "0",
                    marginLeft: 3,
                  }}
                >
                  SP
                </span>
              </>
            ) : null}
          </span>
          <span
            title="Completion percentage"
            style={{
              color: isWorkInProgressList ? Palette.cyan : completionPercentageColor,
              background: isWorkInProgressList
                ? "rgba(0,200,255,0.12)"
                : `${completionPercentageColor}1f`,
              border: isWorkInProgressList
                ? "1px solid rgba(0,200,255,0.48)"
                : `1px solid ${completionPercentageColor}66`,
              borderRadius: 10,
              padding: "4px 7px",
              fontFamily: "'DM Mono', monospace",
              fontWeight: 900,
              fontSize: 11,
              lineHeight: 1,
              boxShadow: isWorkInProgressList
                ? "0 0 12px rgba(0,200,255,0.18)"
                : `0 0 12px ${completionPercentageColor}24`,
            }}
          >
            {isWorkInProgressList ? (
              <svg
                aria-label="Work in progress"
                role="img"
                width="13"
                height="13"
                viewBox="0 0 13 13"
                fill="none"
              >
                <circle
                  cx="6.5"
                  cy="6.5"
                  r="5"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeDasharray="2 1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M6.5 3.7v3l2.2 1.3"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              `${task.completionPercentage}%`
            )}
          </span>
        </span>
      </div>

      <div
        style={{
          color: "#e8f4ff",
          fontFamily: "'DM Sans', sans-serif",
          fontSize: 14,
          fontWeight: 900,
          lineHeight: 1.25,
          letterSpacing: "-0.01em",
          marginBottom: 8,
          padding: "6px 7px",
          borderRadius: 9,
          background: `linear-gradient(135deg, ${assigneeColor}1f, rgba(255,255,255,0.035))`,
          border: `1px solid ${assigneeColor}2f`,
          boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.025), 0 0 12px ${assigneeColor}10`,
        }}
      >
        {cardUrl ? (
          <a href={cardUrl} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
            {task.title}
          </a>
        ) : (
          task.title
        )}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          padding: "6px 7px",
          borderRadius: 9,
          background: `${assigneeColor}14`,
          border: `1px solid ${assigneeColor}26`,
          marginBottom: 8,
        }}
      >
        <span
          style={{
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: assigneeColor,
            color: "#060d1f",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "'DM Mono', monospace",
            fontWeight: 900,
            fontSize: 9,
            flexShrink: 0,
            boxShadow: `0 0 10px ${assigneeColor}66`,
          }}
        >
          {task.assigneeInitials}
        </span>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              color: "rgba(230,245,255,0.9)",
              fontFamily: "'DM Sans', sans-serif",
              fontSize: 11,
              fontWeight: 800,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {task.assigneeName}
          </div>
          <div
            style={{
              color: assigneeColor,
              fontFamily: "'DM Mono', monospace",
              fontSize: 8,
              fontWeight: 900,
              marginTop: 1,
            }}
          >
            Assignee
          </div>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: 6,
          alignSelf: "stretch",
          width: "100%",
          boxSizing: "border-box",
          padding: "4px 8px",
          borderRadius: 9,
          background: `${project.color}14`,
          border: `1px solid ${project.color}44`,
          color: project.color,
          fontSize: 9,
          fontFamily: "'DM Mono', monospace",
          fontWeight: 900,
          lineHeight: 1.25,
          marginBottom: 8,
          textAlign: "left",
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: project.color,
            boxShadow: `0 0 8px ${project.color}88`,
            flexShrink: 0,
          }}
        />
        <span style={{ minWidth: 0, textAlign: "left" }}>{project.label}</span>
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
        <span
          style={{
            padding: "3px 8px",
            borderRadius: 99,
            background: `${severityColor}1f`,
            border: `1px solid ${severityColor}66`,
            color: severityColor,
            fontSize: 9,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {task.severity}
        </span>
        <span
          style={{
            padding: "3px 8px",
            borderRadius: 99,
            background: statusBg,
            border: `1px solid ${statusColor}44`,
            color: statusColor,
            fontSize: 9,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {task.status}
        </span>
        <span
          style={{
            padding: "3px 8px",
            borderRadius: 99,
            background: `${spTypeColor}1f`,
            border: `1px solid ${spTypeColor}66`,
            color: spTypeColor,
            fontSize: 9,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 900,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            boxShadow: `0 0 10px ${spTypeColor}24`,
          }}
        >
          {getSprintPointTypeLabel(task.spType)}
        </span>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <span
          style={{
            padding: "2px 7px",
            borderRadius: 99,
            background: `${priorityColor}16`,
            border: `1px solid ${priorityColor}44`,
            color: priorityColor,
            fontSize: 9,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 800,
          }}
        >
          {task.priority}
        </span>
        <span
          style={{
            padding: "2px 7px",
            borderRadius: 99,
            background: "rgba(255,255,255,0.045)",
            color: "rgba(140,185,230,0.72)",
            fontSize: 9,
            fontFamily: "'DM Mono', monospace",
            fontWeight: 800,
          }}
        >
          {task.assigneeInitials}
        </span>
      </div>
    </article>
  );
}

function SprintMemberColumnCard({
  summary,
  columnColor,
  animationDelay,
  onOpen,
}: {
  summary: ColumnMemberSummary;
  columnColor: string;
  animationDelay: string;
  onOpen: () => void;
}) {
  const { member, taskCount, storyPoints, plannedCount, adhocCount, projects } = summary;
  const isEmpty = taskCount === 0;

  return (
    <button
      type="button"
      className={`sprint-kanban-card sprint-kanban-member-card${isEmpty ? " is-empty" : ""}`}
      style={{
        borderLeftColor: isEmpty ? undefined : member.color,
        background: isEmpty
          ? undefined
          : `linear-gradient(135deg, ${member.color}16, rgba(6,13,31,0.58))`,
        animationDelay,
      }}
      onClick={onOpen}
    >
      <div className="sprint-kanban-member-name">{member.name}</div>
      <div className="sprint-kanban-member-stats">
        <span style={{ color: columnColor }}>
          {taskCount} {taskCount === 1 ? "task" : "tasks"}
        </span>
        <span>{formatStoryPoints(storyPoints)} SP</span>
      </div>
      <div className="sprint-kanban-member-split">
        <span className="is-planned">Planned {plannedCount}</span>
        <span className="is-adhoc">Adhoc {adhocCount}</span>
      </div>
      <div className="sprint-kanban-member-projects">
        {projects.length > 0 ? (
          projects.map((project) => (
            <span
              key={project.label}
              className="sprint-kanban-member-project"
              style={{
                background: `${project.color}18`,
                borderColor: `${project.color}55`,
                color: project.color,
              }}
            >
              {project.label}
            </span>
          ))
        ) : (
          <span className="sprint-kanban-member-empty">No projects</span>
        )}
      </div>
      <span
        className="sprint-kanban-member-more"
        style={isEmpty ? undefined : { color: member.color }}
        aria-hidden="true"
      >
        <DetailsArrow />
      </span>
    </button>
  );
}

function SprintMemberTasksModal({
  member,
  columnLabel,
  tasks,
  summary,
  onClose,
}: {
  member: KanbanMember;
  columnLabel: string;
  tasks: KanbanTask[];
  summary: ColumnMemberSummary;
  onClose: () => void;
}) {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detailsTaskId, setDetailsTaskId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsTask = tasks.find((task) => task.id === detailsTaskId) ?? null;
  const detailsUrl = detailsTask
    ? trelloCardHref(detailsTask.trelloCardUrl, detailsTask.trelloCardId)
    : null;

  useEffect(() => {
    if (selectedTaskId) {
      const frame = window.requestAnimationFrame(() => setDetailsOpen(true));
      return () => window.cancelAnimationFrame(frame);
    }

    setDetailsOpen(false);
    const timeout = window.setTimeout(() => setDetailsTaskId(null), 440);
    return () => window.clearTimeout(timeout);
  }, [selectedTaskId]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (selectedTaskId) {
        setSelectedTaskId(null);
        return;
      }
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, selectedTaskId]);

  return createPortal(
    <div className="sprint-backlogs-backdrop" role="presentation" onClick={onClose}>
      <div
        aria-labelledby="sprint-kanban-modal-title"
        aria-modal="true"
        className={`sprint-backlogs-modal${detailsOpen ? " is-split" : ""}`}
        style={{ "--member-color": member.color } as CSSProperties}
        role="dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sprint-backlogs-modal-pane">
          <div className="sprint-backlogs-modal-header">
            <div>
              <div className="sprint-backlogs-kicker">{columnLabel}</div>
              <h2 id="sprint-kanban-modal-title">{member.name}</h2>
            </div>
            <button
              type="button"
              className="sprint-backlogs-close"
              aria-label="Close"
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <dl className="sprint-backlogs-modal-summary">
            <div>
              <dt>Tasks:</dt>
              <dd>{summary.taskCount}</dd>
            </div>
            <div>
              <dt>Story Points:</dt>
              <dd>{formatStoryPoints(summary.storyPoints)}</dd>
            </div>
            <div>
              <dt>Planned:</dt>
              <dd>{summary.plannedCount}</dd>
            </div>
            <div>
              <dt>Adhoc:</dt>
              <dd>{summary.adhocCount}</dd>
            </div>
            <div>
              <dt>Projects:</dt>
              <dd>
                {summary.projects.map((project) => project.label).join(", ") || "None"}
              </dd>
            </div>
          </dl>
          <div className="sprint-backlogs-task-grid sprint-kanban-task-grid" role="table">
            <div className="sprint-backlogs-task-row is-head" role="row">
              <span role="columnheader">Trello Card</span>
              <span role="columnheader">Date Added</span>
              <span role="columnheader">Story Points</span>
              <span role="columnheader">Project</span>
            </div>
            {tasks.length === 0 ? (
              <p className="sprint-backlogs-muted">No tasks in this column.</p>
            ) : (
              tasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className={`sprint-backlogs-task-row${
                    selectedTaskId === task.id ? " is-selected" : ""
                  }`}
                  role="row"
                  onClick={() => {
                    setDetailsTaskId(task.id);
                    setSelectedTaskId(task.id);
                  }}
                >
                  <span role="cell">{task.title}</span>
                  <span role="cell">
                    {formatAddedDate(readCardCreatedDate(task.trelloCardId))}
                  </span>
                  <span role="cell">{formatStoryPoints(task.points)}</span>
                  <span role="cell">{task.project.label}</span>
                  {selectedTaskId === task.id ? (
                    <span className="sprint-backlogs-task-arrow">
                      <DetailsArrow />
                    </span>
                  ) : null}
                </button>
              ))
            )}
          </div>
        </div>

        {detailsTask ? (
          <aside className="sprint-backlogs-card-details">
            <div className="sprint-backlogs-modal-header">
              <h3>{detailsTask.title}</h3>
              <div className="sprint-backlogs-detail-actions">
                {detailsUrl ? (
                  <TrelloCardLink
                    href={detailsUrl}
                    label={`Open ${detailsTask.title} in Trello`}
                  />
                ) : null}
                <button
                  type="button"
                  className="sprint-backlogs-close"
                  aria-label="Close card details"
                  onClick={() => setSelectedTaskId(null)}
                >
                  ×
                </button>
              </div>
            </div>
            <dl className="sprint-backlogs-fields">
              <div>
                <dt>List</dt>
                <dd>{detailsTask.trelloListName?.trim() || columnLabel}</dd>
              </div>
              <div>
                <dt>Type</dt>
                <dd>{getSprintPointTypeLabel(detailsTask.spType)}</dd>
              </div>
              <div>
                <dt>Story Points</dt>
                <dd>{formatStoryPoints(detailsTask.points)}</dd>
              </div>
              <div>
                <dt>Project</dt>
                <dd>{detailsTask.project.label}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{detailsTask.status || "—"}</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{detailsTask.priority || "—"}</dd>
              </div>
              <div>
                <dt>Severity</dt>
                <dd>{detailsTask.severity}</dd>
              </div>
              <div>
                <dt>Completion</dt>
                <dd>{detailsTask.completionPercentage}%</dd>
              </div>
            </dl>
            <section>
              <h4>Description</h4>
              {detailsTask.description ? (
                <TrelloDescription content={detailsTask.description} />
              ) : (
                <p className="sprint-backlogs-muted">No description on this card.</p>
              )}
            </section>
          </aside>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

const MOBILE_KANBAN_QUERY = "(max-width: 640px)";

function useMobileKanban(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_KANBAN_QUERY).matches : false,
  );

  useEffect(() => {
    const media = window.matchMedia(MOBILE_KANBAN_QUERY);
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isMobile;
}

export default function SprintKanbanBoard({
  sprintId = "",
  selectedMemberId = "",
  sprintStatus = null,
}: SprintKanbanBoardProps) {
  const [tasks, setTasks] = useState<KanbanTask[]>([]);
  const [boardMembers, setBoardMembers] = useState<KanbanMember[]>([]);
  const [openCard, setOpenCard] = useState<{ columnId: string; memberId: string } | null>(
    null,
  );
  const isMobileKanban = useMobileKanban();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isClosedSprint = isClosedSprintKanbanStatus(sprintStatus);

  useEffect(() => {
    if (!isMobileKanban) setOpenCard(null);
  }, [isMobileKanban]);

  useEffect(() => {
    if (isClosedSprint) {
      setLoading(false);
      setError(null);
      setTasks([]);
      setBoardMembers([]);
      return;
    }

    let cancelled = false;

    async function loadTasks() {
      setLoading(true);
      setError(null);

      try {
        const [currentSprint] = sprintId
          ? [{ id: sprintId }]
          : await getSupabaseRows<SprintRow>("sprints", {
              select: "id",
              eq: { is_current: 1 },
              limit: 1,
            });

        if (!currentSprint) {
          if (!cancelled) {
            setTasks([]);
            setBoardMembers([]);
          }
          return;
        }

        const [taskRows, memberRows, projectTypeRows] = await Promise.all([
          getSupabaseRows<TaskRow>("tasks", {
            select:
              "id,sprint_id,project_type,assigned_to,trello_card_id,trello_short_id,trello_board_id,trello_card_url,trello_list_name,title,description,priority,status,story_points,completion_percentage,severity,sp_type",
            eq: selectedMemberId
              ? { sprint_id: currentSprint.id, assigned_to: selectedMemberId }
              : { sprint_id: currentSprint.id },
          }),
          getSupabaseRows<MemberRow>("members", {
            select: "id,auth_user_id,trello_username,full_name,first_name,last_name,role",
          }),
          getSupabaseRows<ProjectTypeRow>("project_type", {
            select: "id,name",
          }),
        ]);

        const projectTypesById = new Map(
          projectTypeRows.map((projectType) => [projectType.id, projectType]),
        );
        const membersById = new Map(
          memberRows
            .filter((member): member is MemberRow & { id: string } => Boolean(member.id))
            .map((member) => [member.id, member]),
        );

        if (!cancelled) {
          setTasks(
            taskRows
              .filter((task) => shouldShowOnKanban(task.trello_list_name))
              .map((task) => mapTask(task, membersById, projectTypesById)),
          );
          setBoardMembers(buildBoardMembers(memberRows, taskRows, selectedMemberId));
        }
      } catch (error) {
        if (!cancelled) {
          setError(error instanceof Error ? error.message : "Unable to load tasks.");
          setTasks([]);
          setBoardMembers([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadTasks();

    return () => {
      cancelled = true;
    };
  }, [isClosedSprint, selectedMemberId, sprintId]);

  if (isClosedSprint) {
    return <ClosedSprintKanbanMessage status={sprintStatus ?? "closed"} />;
  }

  if (loading) {
    return (
      <div
        style={{
          ...SPRINT_BOARD_CONTAINER_STYLE,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
          color: "rgba(160,210,255,0.7)",
          fontFamily: "'DM Mono', monospace",
          fontSize: 12,
          fontWeight: 900,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        <span className="sprint-kanban-loader" aria-hidden="true" />
        Fetching Data
      </div>
    );
  }

  if (error) {
    return (
      <div
        style={{
          ...SPRINT_BOARD_CONTAINER_STYLE,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#ff8d8d",
          padding: 16,
          textAlign: "center",
        }}
      >
        {error}
      </div>
    );
  }

  const openColumn =
    SPRINT_KANBAN_COLUMNS.find((column) => column.id === openCard?.columnId) ?? null;
  const openMember = boardMembers.find((member) => member.id === openCard?.memberId) ?? null;
  const openTasks =
    openCard && openColumn
      ? tasks
          .filter(
            (task) =>
              task.assigneeId === openCard.memberId && taskMatchesColumn(task, openColumn.id),
          )
          .sort((left, right) =>
            left.title.localeCompare(right.title, undefined, { sensitivity: "base" }),
          )
      : [];
  const openSummary = openMember
    ? buildColumnMemberSummaries(openTasks, [openMember])[0]
    : null;

  return (
    <>
    <div
      className="sprint-board-grid"
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${SPRINT_KANBAN_COLUMNS.length}, minmax(300px, 1fr))`,
        gap: 12,
        ...SPRINT_BOARD_CONTAINER_STYLE,
        overflowX: "auto",
        paddingBottom: 8,
      }}
    >
      {SPRINT_KANBAN_COLUMNS.map((column, columnIndex) => {
        const columnTasks = tasks.filter((task) => taskMatchesColumn(task, column.id));
        const memberSummaries = buildColumnMemberSummaries(columnTasks, boardMembers);
        const columnStoryPoints = columnTasks.reduce(
          (sum, task) => sum + (Number.isFinite(task.points) ? task.points : 0),
          0,
        );

        return (
          <section
            className="sprint-board-column"
            key={column.id}
            style={{
              minHeight: "100%",
              borderRadius: 16,
              border: "1px solid rgba(100,180,255,0.1)",
              background: "rgba(255,255,255,0.025)",
              padding: 12,
              display: "flex",
              flexDirection: "column",
              minWidth: 300,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                marginBottom: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: column.color,
                    boxShadow: `0 0 10px ${column.color}66`,
                  }}
                />
                <span
                  style={{
                    color: "#e8f4ff",
                    fontFamily: "'DM Sans', sans-serif",
                    fontWeight: 800,
                    fontSize: 12,
                  }}
                >
                  {column.label}
                </span>
              </div>
              <span
                style={{
                  color: column.color,
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 10,
                  fontWeight: 900,
                  whiteSpace: "nowrap",
                }}
              >
                {columnTasks.length} : {columnStoryPoints}SP
              </span>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                overflowX: "hidden",
                overflowY: "auto",
                paddingRight: 2,
              }}
            >
              {isMobileKanban
                ? memberSummaries.map((summary, memberIndex) => (
                    <SprintMemberColumnCard
                      key={summary.member.id}
                      summary={summary}
                      columnColor={column.color}
                      animationDelay={`${0.04 + columnIndex * 0.02 + memberIndex * 0.03}s`}
                      onOpen={() =>
                        setOpenCard({ columnId: column.id, memberId: summary.member.id })
                      }
                    />
                  ))
                : columnTasks.map((task, taskIndex) => (
                    <SprintTaskCard
                      key={task.id}
                      task={task}
                      columnColor={column.color}
                      animationDelay={`${0.06 + columnIndex * 0.035 + taskIndex * 0.055}s`}
                    />
                  ))}
            </div>
          </section>
        );
      })}
    </div>
    {isMobileKanban && openColumn && openMember && openSummary ? (
      <SprintMemberTasksModal
        member={openMember}
        columnLabel={openColumn.label}
        tasks={openTasks}
        summary={openSummary}
        onClose={() => setOpenCard(null)}
      />
    ) : null}
    </>
  );
}
