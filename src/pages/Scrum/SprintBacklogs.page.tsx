import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import TrelloDescription from "@/components/scrum/TrelloDescription";
import {
  deleteSupabaseRows,
  getSupabaseRows,
  insertSupabaseRows,
  updateSupabaseRows,
} from "@/lib/supabase";
import { getMemberColor } from "@/lib/utils/memberColors.utils";
import {
  compareMembersByLastName,
  getTrelloBoardCustomFields,
  getTrelloBoardLists,
  getTrelloBoard,
  getTrelloCardCustomFieldItems,
  getTrelloCardDateCreated,
  getTrelloCustomFieldValueMap,
  getTrelloSprintCards,
  trelloApiRequest,
  trelloRequest,
  updateTrelloCardStoryPoints,
  type TrelloCustomField,
  type TrelloSprintCard,
} from "@/lib/utils";
import "@/assets/styles/SprintBacklogs.page.css";

type MemberRow = {
  id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  trello_username: string | null;
  trello_member_id: string | null;
};

const CARD_MEMBER_USERNAME = "janmichaelquisto1";
const ON_DECK_SPRINT_BACKLOG_LIST = "On-Deck Sprint Backlog";
const CURRENT_SPRINT_LIST = "Current Sprint";
const ON_DECK_BOARD_IDS = ["5oj0clmi", "l7BOmeGw"];
const DEVELOPER_FIELD_TO_TRELLO_USERNAME: Record<string, string> = {
  "michael q": "janmichaelquisto1",
  "joshua b": "joshuabalansa",
  "joshua p": "jpangs",
  "louie g": "louiefranzgualingco",
  "doer r": "doerrosales1",
  "thomas z": "thomasandrewzaragoza1",
};

type DeveloperOption = {
  id: string;
  label: string;
};

type DeveloperFieldChoice = {
  id: string;
  type: "list" | "text" | null;
  options: DeveloperOption[];
};

type StoredCustomFields = Record<string, string | number | boolean | null>;

type TaskRow = {
  id: string;
  assigned_to: string | null;
  trello_card_id: string | null;
  trello_board_id: string | null;
  title: string | null;
  description: string | null;
  story_points: number | null;
  project: string | null;
  trello_list_name: string | null;
  date_added: string | null;
  trello_card_url: string | null;
  custom_fields: StoredCustomFields | null;
  developer: string | null;
  developer_field_id: string | null;
  developer_field_type: "list" | "text" | null;
  developer_options: DeveloperOption[] | null;
};

type BacklogListRow = {
  id: string;
  trello_card_id: string;
  trello_board_id: string | null;
  trello_list_name: string;
  title: string;
  description: string | null;
  story_points: number | null;
  project: string | null;
  assigned_to: string | null;
  developer: string | null;
  date_added: string | null;
  trello_card_url: string | null;
  custom_fields: StoredCustomFields | null;
  developer_field_id: string | null;
  developer_field_type: string | null;
  developer_options: DeveloperOption[] | null;
  fetched_at: string;
};

type BacklogListInsert = {
  trello_card_id: string;
  trello_board_id: string | null;
  trello_list_name: string;
  title: string;
  description: string;
  story_points: number;
  project: string;
  assigned_to: string | null;
  developer: string | null;
  date_added: string | null;
  trello_card_url: string;
  custom_fields: StoredCustomFields;
  developer_field_id: string | null;
  developer_field_type: "list" | "text" | null;
  developer_options: DeveloperOption[];
  fetched_at: string;
};

type BacklogTask = {
  id: string;
  trelloCardId: string | null;
  trelloBoardId: string | null;
  title: string;
  description: string;
  storyPoints: number;
  projectName: string;
  dateAdded: string | null;
  trelloCardUrl: string | null;
  customFields: StoredCustomFields | null;
  developer: string | null;
  developerFieldId: string | null;
  developerFieldType: "list" | "text" | null;
  developerOptions: DeveloperOption[] | null;
};

type MemberBacklog = {
  memberId: string;
  name: string;
  lastName: string | null;
  firstName: string | null;
  fullName: string | null;
  color: string;
  tasks: BacklogTask[];
  storyPoints: number;
  projects: Array<{ name: string; count: number }>;
};

type CardDetails = {
  description: string;
  trelloUrl: string | null;
  developerFieldId: string | null;
  developerFieldType: "list" | "text" | null;
  developerOptions: DeveloperOption[];
  developerValue: string;
  customFields: Array<{ name: string; value: string }>;
};

const UNASSIGNED_MEMBER_ID = "__unassigned__";

function taskMemberId(task: { assigned_to: string | null }): string {
  return task.assigned_to ?? UNASSIGNED_MEMBER_ID;
}

function SelectionCheckbox({
  checked,
  indeterminate = false,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <input
      ref={(node) => {
        if (node) node.indeterminate = indeterminate && !checked;
      }}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      onChange={onChange}
    />
  );
}

function normalizeLabel(value: string): string {
  return value.trim().toLowerCase();
}

function isBacklogCardMember(member: MemberRow): boolean {
  return normalizeLabel(member.trello_username ?? "") === CARD_MEMBER_USERNAME;
}

function buildAssigneeLookup(members: MemberRow[]): Map<string, string> {
  const lookup = new Map<string, string>();
  const developerLabelByUsername = new Map(
    Object.entries(DEVELOPER_FIELD_TO_TRELLO_USERNAME).map(([label, username]) => [
      normalizeLabel(username),
      label,
    ]),
  );

  for (const member of members) {
    const keys = [
      member.trello_username,
      member.full_name,
      member.first_name,
      member.last_name,
      [member.first_name, member.last_name].filter(Boolean).join(" "),
    ];

    for (const key of keys) {
      if (key?.trim()) lookup.set(normalizeLabel(key), member.id);
    }

    const developerLabel = member.trello_username
      ? developerLabelByUsername.get(normalizeLabel(member.trello_username))
      : undefined;
    if (developerLabel) lookup.set(developerLabel, member.id);
  }

  return lookup;
}

function resolveAssignedTo(
  card: TrelloSprintCard,
  members: MemberRow[],
  assigneeLookup: Map<string, string>,
  requiredTrelloMemberId: string | null,
): string | null {
  const assigneeLabel = customFieldValue(card, "Assignee");
  if (assigneeLabel) {
    const fromAssignee = assigneeLookup.get(normalizeLabel(assigneeLabel));
    if (fromAssignee) return fromAssignee;
  }

  const assignedCardMembers = (card.members ?? []).filter(
    (member) => member.id !== requiredTrelloMemberId,
  );
  const matchedMembers = assignedCardMembers
    .map((cardMember) =>
      members.find(
        (member) =>
          (cardMember.id && member.trello_member_id === cardMember.id) ||
          (cardMember.username &&
            normalizeLabel(member.trello_username ?? "") === normalizeLabel(cardMember.username)),
      ),
    )
    .filter((member): member is MemberRow => Boolean(member));

  if (matchedMembers.length === 1) return matchedMembers[0].id;

  const developer = customFieldValue(card, "Developer");
  if (!developer) return null;

  const directMatch = assigneeLookup.get(normalizeLabel(developer));
  if (directMatch) return directMatch;

  const trelloUsername = DEVELOPER_FIELD_TO_TRELLO_USERNAME[normalizeLabel(developer)];
  if (!trelloUsername) return null;

  return assigneeLookup.get(normalizeLabel(trelloUsername)) ?? null;
}

function cardHasRequiredMember(
  card: { idMembers?: string[]; members?: Array<{ id: string; username?: string }> },
  memberId: string,
): boolean {
  if (memberId && card.idMembers?.includes(memberId)) return true;

  return (card.members ?? []).some(
    (member) =>
      (memberId && member.id === memberId) ||
      normalizeLabel(member.username ?? "") === CARD_MEMBER_USERNAME,
  );
}

function trelloCardLink(
  cardId: string | null | undefined,
  storedUrl?: string | null,
): string | null {
  const stored = storedUrl?.trim();
  if (stored && !isPartialTrelloCardLink(stored, cardId)) return stored;
  if (!cardId || !/^[a-f0-9]{24}$/i.test(cardId)) return null;
  return `https://trello.com/c/${cardId}`;
}

function isPartialTrelloCardLink(url: string, cardId: string | null | undefined): boolean {
  if (!cardId || cardId.length < 24) return false;
  const match = url.match(/^https?:\/\/(?:www\.)?trello\.com\/c\/([a-f0-9]{8})$/i);
  return match?.[1]?.toLowerCase() === cardId.slice(0, 8).toLowerCase();
}

function readCardCreatedDate(cardId: string | null | undefined): string | null {
  if (!cardId || !/^[a-f0-9]{8,}$/i.test(cardId)) return null;
  const created = getTrelloCardDateCreated(cardId);
  if (Number.isNaN(created.getTime())) return null;
  return created.toISOString();
}

function readDateAdded(card: TrelloSprintCard): string | null {
  const value = card.customFields["Date Added"];
  if (value !== null && value !== undefined && String(value).trim() !== "") {
    return String(value).trim();
  }
  return readCardCreatedDate(card.id);
}

function formatAddedDate(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return "—";
  }

  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(value);

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function customFieldValue(card: TrelloSprintCard, fieldName: string): string | null {
  const entry = Object.entries(card.customFields).find(
    ([name]) => normalizeLabel(name) === normalizeLabel(fieldName),
  );
  if (!entry || entry[1] === null || entry[1] === "") return null;
  const value = String(entry[1]).trim();
  return value || null;
}

function readProjectName(card: TrelloSprintCard): string {
  return customFieldValue(card, "Project") ?? "General";
}

function readDeveloperOptions(
  field: Awaited<ReturnType<typeof getTrelloBoardCustomFields>>[number] | undefined,
  currentValue: string,
): DeveloperOption[] {
  const options = (field?.options ?? [])
    .map((option) => ({
      id: option.id,
      label: Object.values(option.value)[0]?.trim() ?? "",
    }))
    .filter((option) => option.label)
    .sort((left, right) =>
      left.label.localeCompare(right.label, undefined, { sensitivity: "base" }),
    );

  if (
    currentValue &&
    !options.some((option) => normalizeLabel(option.label) === normalizeLabel(currentValue))
  ) {
    options.unshift({ id: `current:${currentValue}`, label: currentValue });
  }

  return options;
}

function realDeveloperOptions(options: DeveloperOption[] | null | undefined): DeveloperOption[] {
  return (options ?? []).filter((option) => option.id && !option.id.startsWith("current:"));
}

function developerChoices(
  options: DeveloperOption[],
  currentValue: string,
): DeveloperOption[] {
  const choices = [...options];
  if (
    currentValue &&
    !choices.some((option) => normalizeLabel(option.label) === normalizeLabel(currentValue))
  ) {
    choices.unshift({ id: `current:${currentValue}`, label: currentValue });
  }
  return choices;
}

function readStoryPoints(card: TrelloSprintCard): number {
  const entry = Object.entries(card.customFields).find(
    ([name]) => normalizeLabel(name) === "story points",
  );
  if (!entry || entry[1] === null || entry[1] === "") return 0;
  const parsed = Number(entry[1]);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function storyPointsFromStored(
  storyPoints: number | null,
  fields: StoredCustomFields | null,
): number {
  const entry = Object.entries(fields ?? {}).find(
    ([name]) => normalizeLabel(name) === "story points",
  );
  if (entry && entry[1] !== null && entry[1] !== "") {
    const parsed = Number(entry[1]);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  const fallback = Number(storyPoints);
  return Number.isFinite(fallback) && fallback >= 0 ? fallback : 0;
}

function withCustomFieldValue(
  fields: StoredCustomFields,
  fieldName: string,
  value: string | null,
): StoredCustomFields {
  const next = { ...fields };
  for (const key of Object.keys(next)) {
    if (normalizeLabel(key) === normalizeLabel(fieldName)) delete next[key];
  }
  if (value) next[fieldName] = value;
  return next;
}

function storyPointsFieldName(fields: StoredCustomFields | null): string {
  return (
    Object.keys(fields ?? {}).find((name) => normalizeLabel(name) === "story points") ??
    "Story Points"
  );
}

function parseStoryPointsDraft(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function readDeveloper(card: TrelloSprintCard): string | null {
  return customFieldValue(card, "Developer");
}

function displayCustomFields(
  fields: StoredCustomFields,
): Array<{ name: string; value: string }> {
  return Object.entries(fields)
    .map(([name, value]) => ({
      name,
      value:
        normalizeLabel(name) === "date added"
          ? formatAddedDate(value)
          : formatCustomFieldValue(value),
    }))
    .filter((field) => field.value !== "—")
    .sort((left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: "base" }),
    );
}

function cardDetailsFromStored(task: BacklogTask): CardDetails {
  const developerValue = task.developer ?? "";
  const developerOptions = task.developerOptions?.length
    ? task.developerOptions
    : readDeveloperOptions(undefined, developerValue);

  return {
    description: task.description,
    trelloUrl: trelloCardLink(task.trelloCardId, task.trelloCardUrl),
    developerFieldId: task.developerFieldId,
    developerFieldType: task.developerFieldType,
    developerOptions,
    developerValue,
    customFields: displayCustomFields(task.customFields ?? {}),
  };
}

function asCustomFields(value: unknown): StoredCustomFields | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as StoredCustomFields;
}

function asDeveloperOptions(value: unknown): DeveloperOption[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(
    (option): option is DeveloperOption =>
      Boolean(option) &&
      typeof option === "object" &&
      typeof (option as DeveloperOption).id === "string" &&
      typeof (option as DeveloperOption).label === "string",
  );
}

function readDeveloperFieldType(
  fieldType: string | null | undefined,
): "list" | "text" | null {
  if (fieldType === "list" || fieldType === "text") return fieldType;
  return null;
}

function mapBacklogRows(rows: BacklogListRow[]): TaskRow[] {
  return rows.map((row) => ({
    id: row.id,
    assigned_to: row.assigned_to,
    trello_card_id: row.trello_card_id,
    trello_board_id: row.trello_board_id,
    title: row.title,
    description: row.description,
    story_points: row.story_points,
    project: row.project,
    trello_list_name: row.trello_list_name,
    date_added: row.date_added,
    trello_card_url: row.trello_card_url,
    custom_fields: asCustomFields(row.custom_fields),
    developer: row.developer,
    developer_field_id: row.developer_field_id,
    developer_field_type: readDeveloperFieldType(row.developer_field_type),
    developer_options: asDeveloperOptions(row.developer_options),
  }));
}

function latestFetchedAt(rows: Array<{ fetched_at: string }>): string | null {
  return rows.reduce<string | null>((latest, row) => {
    if (!latest || row.fetched_at > latest) return row.fetched_at;
    return latest;
  }, null);
}

function formatFetchedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function mergeCustomFieldValues(
  existing: TrelloSprintCard["customFields"],
  fetched: Record<string, string | number | boolean | null>,
): TrelloSprintCard["customFields"] {
  const merged: TrelloSprintCard["customFields"] = { ...existing };
  for (const [name, value] of Object.entries(fetched)) {
    if (value !== null && value !== "") merged[name] = value;
  }
  return merged;
}

async function ensureListFieldOptions(fields: TrelloCustomField[]): Promise<TrelloCustomField[]> {
  return Promise.all(
    fields.map(async (field) => {
      if (field.type !== "list" || (field.options && field.options.length > 0)) return field;
      try {
        const options = await trelloRequest<NonNullable<TrelloCustomField["options"]>>(
          `/customFields/${field.id}/options`,
        );
        return { ...field, options: Array.isArray(options) ? options : field.options };
      } catch {
        return field;
      }
    }),
  );
}

async function loadBoardCustomFields(): Promise<Map<string, TrelloCustomField[]>> {
  const fieldsByBoardId = new Map<string, TrelloCustomField[]>();
  await Promise.all(
    ON_DECK_BOARD_IDS.map(async (boardId) => {
      const [board, fields] = await Promise.all([
        getTrelloBoard(boardId),
        getTrelloBoardCustomFields(boardId),
      ]);
      const fieldsWithOptions = await ensureListFieldOptions(fields);
      fieldsByBoardId.set(boardId, fieldsWithOptions);
      if (board.id) fieldsByBoardId.set(board.id, fieldsWithOptions);
    }),
  );
  return fieldsByBoardId;
}

function storedCustomFields(fields: TrelloSprintCard["customFields"]): StoredCustomFields {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== null && value !== ""),
  );
}

function hasStoredCustomFields(fields: StoredCustomFields | null): boolean {
  if (!fields) return false;
  return Object.values(fields).some((value) => value !== null && value !== "");
}

function snapshotNeedsDetailRefresh(rows: BacklogListRow[]): boolean {
  if (rows.some((row) => row.custom_fields == null || !row.trello_card_url?.trim())) return true;
  const populated = rows.filter((row) => hasStoredCustomFields(row.custom_fields)).length;
  return populated > 0 && populated < rows.length;
}

async function fetchOnDeckBacklogRows(members: MemberRow[]): Promise<BacklogListInsert[]> {
  const cardMember = members.find(isBacklogCardMember);
  const requiredMemberId = cardMember?.trello_member_id ?? null;
  if (!requiredMemberId) {
    throw new Error(`No member found with Trello username "${CARD_MEMBER_USERNAME}".`);
  }

  const [cardBatches, customFieldsByBoard] = await Promise.all([
    Promise.all(
      ON_DECK_BOARD_IDS.map((boardId) =>
        getTrelloSprintCards({
          boardIds: [boardId],
          listNames: [ON_DECK_SPRINT_BACKLOG_LIST],
          memberIds: "all",
        }),
      ),
    ),
    loadBoardCustomFields(),
  ]);
  const memberCards = cardBatches
    .flat()
    .filter((card) => cardHasRequiredMember(card, requiredMemberId));
  const cardsById = new Map(memberCards.map((card) => [card.id, card]));
  const customFieldItems = await Promise.all(
    Array.from(cardsById.values()).map(async (card) => {
      const items = await getTrelloCardCustomFieldItems(card.id);
      return [card.id, items] as const;
    }),
  );
  const customFieldItemsByCard = new Map(customFieldItems);
  const assigneeLookup = buildAssigneeLookup(members);
  const fetchedAt = new Date().toISOString();
  const rowsByCardId = new Map<string, BacklogListInsert>();

  for (const card of cardsById.values()) {
    const boardFields = customFieldsByBoard.get(card.board.id) ?? [];
    const fetchedCustomFields = getTrelloCustomFieldValueMap(
      boardFields,
      customFieldItemsByCard.get(card.id) ?? [],
    );
    const customFields = mergeCustomFieldValues(card.customFields, fetchedCustomFields);
    const cardWithFields = { ...card, customFields };
    const developerField = boardFields.find((field) => normalizeLabel(field.name) === "developer");
    const developerValue = readDeveloper(cardWithFields);
    rowsByCardId.set(card.id, {
      trello_card_id: card.id,
      trello_board_id: card.board.id ?? null,
      trello_list_name: ON_DECK_SPRINT_BACKLOG_LIST,
      title: card.name?.trim() || "Untitled card",
      description: card.desc?.trim() || "",
      story_points: readStoryPoints(cardWithFields),
      project: readProjectName(cardWithFields),
      assigned_to: resolveAssignedTo(
        cardWithFields,
        members,
        assigneeLookup,
        requiredMemberId,
      ),
      developer: developerValue,
      date_added: readDateAdded(cardWithFields),
      trello_card_url: trelloCardLink(card.id, card.url ?? card.shortUrl) ?? "",
      custom_fields: storedCustomFields(customFields),
      developer_field_id: developerField?.id ?? null,
      developer_field_type: readDeveloperFieldType(developerField?.type),
      developer_options: readDeveloperOptions(developerField, developerValue ?? ""),
      fetched_at: fetchedAt,
    });
  }

  return Array.from(rowsByCardId.values());
}

async function updateTrelloCardAssignee(
  cardId: string,
  nextMember: MemberRow | undefined,
  previousMember: MemberRow | undefined,
  requiredMemberId: string | null,
): Promise<void> {
  const nextTrelloId = nextMember?.trello_member_id ?? null;
  const previousTrelloId = previousMember?.trello_member_id ?? null;

  if (nextMember && !nextTrelloId) {
    throw new Error(`${getMemberName(nextMember)} has no Trello member id.`);
  }

  if (nextTrelloId && nextTrelloId !== previousTrelloId) {
    await trelloApiRequest({
      path: `/cards/${cardId}/idMembers`,
      method: "POST",
      params: { value: nextTrelloId },
    });
  }

  if (
    previousTrelloId &&
    previousTrelloId !== nextTrelloId &&
    previousTrelloId !== requiredMemberId
  ) {
    await trelloApiRequest({
      path: `/cards/${cardId}/idMembers/${previousTrelloId}`,
      method: "DELETE",
    });
  }
}

async function updateTrelloAssigneeCustomField(
  cardId: string,
  boardId: string,
  username: string | null,
): Promise<string> {
  const fields = await getTrelloBoardCustomFields(boardId);
  const field = fields.find((item) => normalizeLabel(item.name) === "assignee");
  if (!field) {
    throw new Error("No Assignee custom field found on this Trello board.");
  }

  const itemPath = `/cards/${cardId}/customField/${field.id}/item`;

  if (!username) {
    try {
      await trelloApiRequest({ path: itemPath, method: "DELETE" });
    } catch (clearError) {
      const message = clearError instanceof Error ? clearError.message : "";
      if (!message.includes("404")) throw clearError;
    }
    return field.name;
  }

  if (field.type === "list") {
    const option = (field.options ?? []).find(
      (item) => normalizeLabel(Object.values(item.value)[0] ?? "") === normalizeLabel(username),
    );
    if (!option) {
      throw new Error(`The Assignee custom field has no option for ${username}.`);
    }
    await trelloApiRequest({
      path: itemPath,
      method: "PUT",
      body: { idValue: option.id },
    });
    return field.name;
  }

  if (field.type === "text") {
    await trelloApiRequest({
      path: itemPath,
      method: "PUT",
      body: { value: { text: username } },
    });
    return field.name;
  }

  throw new Error("The Assignee custom field must be a list or text field.");
}

async function moveCardToCurrentSprint(
  cardId: string,
  boardId: string,
  listIds: Map<string, string>,
): Promise<void> {
  let listId = listIds.get(boardId);
  if (!listId) {
    const lists = await getTrelloBoardLists(boardId);
    const currentSprint = lists.find(
      (list) => normalizeLabel(list.name) === normalizeLabel(CURRENT_SPRINT_LIST),
    );
    if (!currentSprint) {
      throw new Error(`No ${CURRENT_SPRINT_LIST} list was found for this card.`);
    }
    listId = currentSprint.id;
    listIds.set(boardId, listId);
  }

  await trelloApiRequest({
    path: `/cards/${cardId}/idList`,
    method: "PUT",
    params: { value: listId },
  });
}

async function replaceSprintBacklogList(rows: BacklogListInsert[]): Promise<BacklogListRow[]> {
  await deleteSupabaseRows<BacklogListRow>("sprint_backlog_list", {
    eq: { trello_list_name: ON_DECK_SPRINT_BACKLOG_LIST },
  });

  if (rows.length === 0) return [];

  return insertSupabaseRows<BacklogListRow, BacklogListInsert>("sprint_backlog_list", rows);
}

function getMemberName(member: Pick<MemberRow, "full_name" | "first_name" | "last_name">): string {
  return (
    member.full_name?.trim() ||
    [member.first_name, member.last_name].filter(Boolean).join(" ").trim() ||
    "Unnamed member"
  );
}

function formatPoints(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function formatCustomFieldValue(value: string | number | boolean | null): string {
  if (value === null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function buildMemberBacklogs(tasks: TaskRow[], members: MemberRow[]): MemberBacklog[] {
  const membersById = new Map(members.map((member) => [member.id, member]));
  const tasksByMember = new Map<string, BacklogTask[]>();

  for (const task of tasks) {
    const memberId = task.assigned_to ?? UNASSIGNED_MEMBER_ID;
    const list = tasksByMember.get(memberId) ?? [];
    list.push({
      id: task.id,
      trelloCardId: task.trello_card_id,
      trelloBoardId: task.trello_board_id,
      title: task.title?.trim() || "Untitled card",
      description: task.description?.trim() || "",
      storyPoints: storyPointsFromStored(task.story_points, task.custom_fields),
      projectName: task.project?.trim() || "General",
      dateAdded: task.date_added,
      trelloCardUrl: task.trello_card_url,
      customFields: task.custom_fields,
      developer: task.developer,
      developerFieldId: task.developer_field_id,
      developerFieldType: task.developer_field_type,
      developerOptions: task.developer_options,
    });
    tasksByMember.set(memberId, list);
  }

  const backlogs = Array.from(tasksByMember.entries()).map(([memberId, memberTasks]) => {
    const member = membersById.get(memberId);
    const name = member ? getMemberName(member) : "Unassigned";
    const projectCounts = new Map<string, number>();
    for (const task of memberTasks) {
      projectCounts.set(task.projectName, (projectCounts.get(task.projectName) ?? 0) + 1);
    }

    const sortedTasks = [...memberTasks].sort((left, right) =>
      left.title.localeCompare(right.title, undefined, { sensitivity: "base" }),
    );

    return {
      memberId,
      name,
      color: getMemberColor(
        member ? { id: member.id, trello_username: member.trello_username } : undefined,
        name,
      ),
      lastName: member?.last_name ?? null,
      firstName: member?.first_name ?? null,
      fullName: member?.full_name ?? (member ? null : "Unassigned"),
      tasks: sortedTasks,
      storyPoints: sortedTasks.reduce((sum, task) => sum + task.storyPoints, 0),
      projects: Array.from(projectCounts.entries())
        .map(([name, count]) => ({ name, count }))
        .sort(
          (left, right) =>
            right.count - left.count ||
            left.name.localeCompare(right.name, undefined, { sensitivity: "base" }),
        ),
    };
  });

  return backlogs.sort((left, right) => {
    if (left.memberId === UNASSIGNED_MEMBER_ID) return 1;
    if (right.memberId === UNASSIGNED_MEMBER_ID) return -1;
    return compareMembersByLastName(
      {
        last_name: left.lastName,
        first_name: left.firstName,
        full_name: left.fullName,
      },
      {
        last_name: right.lastName,
        first_name: right.firstName,
        full_name: right.fullName,
      },
    );
  });
}

function TrelloCardLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      className="sprint-backlogs-trello-link"
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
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

export default function SprintBacklogsPage() {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moveProgress, setMoveProgress] = useState<{ done: number; total: number } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moveSelection, setMoveSelection] = useState<Set<string>>(() => new Set());
  const [selectedMoveMemberIds, setSelectedMoveMemberIds] = useState<Set<string>>(() => new Set());
  const [selectedMoveCardIds, setSelectedMoveCardIds] = useState<Set<string>>(() => new Set());
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openMemberId, setOpenMemberId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detailsTaskId, setDetailsTaskId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [developerDraft, setDeveloperDraft] = useState("");
  const [assigneeDraft, setAssigneeDraft] = useState("");
  const [storyPointsDraft, setStoryPointsDraft] = useState("");
  const [developerSaving, setDeveloperSaving] = useState(false);
  const [developerError, setDeveloperError] = useState<string | null>(null);
  const [developerFieldsByBoard, setDeveloperFieldsByBoard] = useState<
    Record<string, DeveloperFieldChoice>
  >({});

  useEffect(() => {
    let cancelled = false;

    async function loadFilters() {
      try {
        const memberRows = await getSupabaseRows<MemberRow>("members", {
          select: "id,full_name,first_name,last_name,trello_username,trello_member_id",
        });

        if (cancelled) return;

        setMembers(memberRows.filter((member) => Boolean(member.id)));
        setFiltersLoaded(true);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load sprint backlogs.",
          );
          setLoading(false);
        }
      }
    }

    void loadFilters();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadTasks() {
      if (!filtersLoaded) return;

      setLoading(true);
      setError(null);

      try {
        const savedRows = await getSupabaseRows<BacklogListRow>("sprint_backlog_list", {
          select:
            "id,trello_card_id,trello_board_id,trello_list_name,title,description,story_points,project,assigned_to,developer,date_added,trello_card_url,custom_fields,developer_field_id,developer_field_type,developer_options,fetched_at",
          eq: { trello_list_name: ON_DECK_SPRINT_BACKLOG_LIST },
        });

        if (cancelled) return;

        if (savedRows.length === 0) {
          const rows = await fetchOnDeckBacklogRows(members);
          const insertedRows = await replaceSprintBacklogList(rows);
          if (cancelled) return;
          setTasks(mapBacklogRows(insertedRows));
          setLastFetchedAt(latestFetchedAt(insertedRows) ?? new Date().toISOString());
          return;
        }

        setTasks(mapBacklogRows(savedRows));
        setLastFetchedAt(latestFetchedAt(savedRows));

        if (!snapshotNeedsDetailRefresh(savedRows)) return;

        const rows = await fetchOnDeckBacklogRows(members);
        const refreshedRows = await replaceSprintBacklogList(rows);
        if (cancelled) return;
        setTasks(mapBacklogRows(refreshedRows));
        setLastFetchedAt(latestFetchedAt(refreshedRows) ?? new Date().toISOString());
      } catch (loadError) {
        if (!cancelled) {
          setTasks([]);
          setError(
            loadError instanceof Error ? loadError.message : "Unable to load tasks.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadTasks();
    return () => {
      cancelled = true;
    };
  }, [filtersLoaded, members]);

  const backlogs = useMemo(
    () => buildMemberBacklogs(tasks, members),
    [members, tasks],
  );
  const backlogTotals = useMemo(() => {
    const points = tasks.reduce(
      (total, task) => total + storyPointsFromStored(task.story_points, task.custom_fields),
      0,
    );
    return { tasks: tasks.length, points };
  }, [tasks]);
  const moveCards = useMemo(
    () =>
      tasks
        .filter((task) => {
          const memberId = taskMemberId(task);
          return selectedMoveMemberIds.has(memberId) || selectedMoveCardIds.has(task.id);
        })
        .sort((left, right) =>
          (left.title ?? "").localeCompare(right.title ?? "", undefined, { sensitivity: "base" }),
        ),
    [selectedMoveCardIds, selectedMoveMemberIds, tasks],
  );
  const checkedMoveSummary = useMemo(() => {
    const checked = moveCards.filter((task) => moveSelection.has(task.id));
    const points = checked.reduce(
      (total, task) => total + storyPointsFromStored(task.story_points, task.custom_fields),
      0,
    );
    return `${formatPoints(points)}sp/${checked.length}t`;
  }, [moveCards, moveSelection]);
  const openBacklog =
    backlogs.find((backlog) => backlog.memberId === openMemberId) ?? null;
  const detailsTask =
    openBacklog?.tasks.find((task) => task.id === detailsTaskId) ?? null;
  const selectedCardDetails = useMemo(() => {
    if (!detailsTask) return null;
    const details = cardDetailsFromStored(detailsTask);
    const boardField = detailsTask.trelloBoardId
      ? developerFieldsByBoard[detailsTask.trelloBoardId]
      : undefined;
    const storedOptions = realDeveloperOptions(detailsTask.developerOptions);
    const options = storedOptions.length ? storedOptions : (boardField?.options ?? []);

    return {
      ...details,
      developerFieldId: details.developerFieldId ?? boardField?.id ?? null,
      developerFieldType: details.developerFieldType ?? boardField?.type ?? null,
      developerOptions: developerChoices(options, details.developerValue),
    };
  }, [detailsTask, developerFieldsByBoard]);
  const selectedDeveloper = selectedCardDetails?.developerOptions.find(
    (option) => option.id === developerDraft,
  );
  const developerUnchanged =
    !selectedDeveloper ||
    selectedDeveloper.id.startsWith("current:") ||
    normalizeLabel(selectedDeveloper.label) ===
      normalizeLabel(selectedCardDetails?.developerValue ?? "");
  const savedAssigneeId =
    !openBacklog || openBacklog.memberId === UNASSIGNED_MEMBER_ID ? "" : openBacklog.memberId;
  const assigneeUnchanged = assigneeDraft === savedAssigneeId;
  const developerChangeBlocked =
    !developerUnchanged &&
    (!selectedCardDetails?.developerFieldId ||
      !selectedDeveloper ||
      selectedDeveloper.id.startsWith("current:"));
  const assigneeOptions = [...members].sort((left, right) =>
    compareMembersByLastName(left, right),
  );
  const parsedStoryPoints = parseStoryPointsDraft(storyPointsDraft);
  const storyPointsUnchanged =
    parsedStoryPoints !== null &&
    parsedStoryPoints === Math.round((detailsTask?.storyPoints ?? 0) * 100) / 100;
  const storyPointsChangeBlocked =
    !storyPointsUnchanged &&
    (parsedStoryPoints === null || !detailsTask?.trelloBoardId || !detailsTask.trelloCardId);

  useEffect(() => {
    const boardId = detailsTask?.trelloBoardId;
    if (!boardId || developerFieldsByBoard[boardId]) return;
    const alreadyStored = tasks.some(
      (task) =>
        task.trello_board_id === boardId && realDeveloperOptions(task.developer_options).length > 0,
    );
    if (alreadyStored) return;

    let cancelled = false;

    async function loadDeveloperOptions() {
      const fields = await getTrelloBoardCustomFields(boardId as string);
      const field = fields.find((item) => normalizeLabel(item.name) === "developer");
      const snapshot: DeveloperFieldChoice = {
        id: field?.id ?? "",
        type: readDeveloperFieldType(field?.type),
        options: readDeveloperOptions(field, ""),
      };
      if (cancelled) return;

      setDeveloperFieldsByBoard((current) => ({ ...current, [boardId as string]: snapshot }));
      if (!snapshot.id) return;

      const rowsToUpdate = tasks.filter((task) => task.trello_board_id === boardId);
      setTasks((current) =>
        current.map((task) =>
          task.trello_board_id === boardId
            ? {
                ...task,
                developer_field_id: snapshot.id,
                developer_field_type: snapshot.type,
                developer_options: snapshot.options,
              }
            : task,
        ),
      );
      await Promise.all(
        rowsToUpdate.map((task) =>
          updateSupabaseRows<
            BacklogListRow,
            {
              developer_field_id: string;
              developer_field_type: "list" | "text" | null;
              developer_options: DeveloperOption[];
            }
          >(
            "sprint_backlog_list",
            {
              developer_field_id: snapshot.id,
              developer_field_type: snapshot.type,
              developer_options: snapshot.options,
            },
            { eq: { id: task.id } },
          ),
        ),
      );
    }

    void loadDeveloperOptions().catch((loadError) => {
      if (!cancelled) {
        setDeveloperError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load Developer options from Trello.",
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [detailsTask?.trelloBoardId, developerFieldsByBoard, tasks]);

  useEffect(() => {
    if (!selectedCardDetails) {
      setDeveloperDraft("");
      return;
    }

    const match = selectedCardDetails.developerOptions.find(
      (option) =>
        normalizeLabel(option.label) === normalizeLabel(selectedCardDetails.developerValue),
    );
    setDeveloperDraft(match?.id ?? "");
  }, [detailsTaskId, selectedCardDetails]);

  useEffect(() => {
    setAssigneeDraft(savedAssigneeId);
  }, [detailsTaskId, savedAssigneeId]);

  useEffect(() => {
    setStoryPointsDraft(detailsTask ? formatPoints(detailsTask.storyPoints) : "");
  }, [detailsTaskId, detailsTask?.storyPoints]);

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
    const memberIds = new Set(backlogs.map((backlog) => backlog.memberId));
    const taskIds = new Set(tasks.map((task) => task.id));

    setSelectedMoveMemberIds((current) => {
      let changed = false;
      const next = new Set<string>();
      for (const memberId of current) {
        if (memberIds.has(memberId)) next.add(memberId);
        else changed = true;
      }
      return changed ? next : current;
    });
    setSelectedMoveCardIds((current) => {
      let changed = false;
      const next = new Set<string>();
      for (const taskId of current) {
        if (taskIds.has(taskId)) next.add(taskId);
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [backlogs, tasks]);

  useEffect(() => {
    if (!openMemberId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || moveOpen) return;
      if (selectedTaskId) {
        setSelectedTaskId(null);
        return;
      }
      setOpenMemberId(null);
      setDetailsTaskId(null);
      setDetailsOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [openMemberId, selectedTaskId, moveOpen]);

  useEffect(() => {
    if (!moveOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || moving) return;
      event.preventDefault();
      setMoveOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [moveOpen, moving]);

  const closeBacklog = () => {
    setOpenMemberId(null);
    setSelectedTaskId(null);
    setDetailsTaskId(null);
    setDetailsOpen(false);
  };

  const openMember = (memberId: string) => {
    setOpenMemberId(memberId);
    setSelectedTaskId(null);
    setDetailsTaskId(null);
    setDetailsOpen(false);
  };

  const updateDeveloper = async () => {
    if (
      developerSaving ||
      developerChangeBlocked ||
      storyPointsChangeBlocked ||
      (developerUnchanged && assigneeUnchanged && storyPointsUnchanged) ||
      !detailsTask?.trelloCardId
    ) {
      return;
    }

    setDeveloperSaving(true);
    setDeveloperError(null);

    try {
      const nextAssigneeId = assigneeDraft || null;
      const previousAssigneeId = savedAssigneeId || null;
      let customFields = detailsTask.customFields ?? {};

      if (!developerUnchanged && selectedDeveloper) {
        const fieldId = selectedCardDetails?.developerFieldId;
        if (!fieldId || selectedDeveloper.id.startsWith("current:")) {
          throw new Error("Choose a Developer option from the Trello Developer field.");
        }
        await trelloApiRequest({
          path: `/cards/${detailsTask.trelloCardId}/customField/${fieldId}/item`,
          method: "PUT",
          body:
            selectedCardDetails?.developerFieldType === "text"
              ? { value: { text: selectedDeveloper.label } }
              : { idValue: selectedDeveloper.id },
        });
        customFields = withCustomFieldValue(customFields, "Developer", selectedDeveloper.label);
      }

      if (!storyPointsUnchanged && parsedStoryPoints !== null) {
        if (!detailsTask.trelloBoardId) {
          throw new Error("This card has no Trello board, so story points cannot be updated.");
        }
        await updateTrelloCardStoryPoints({
          cardId: detailsTask.trelloCardId,
          boardId: detailsTask.trelloBoardId,
          storyPoints: parsedStoryPoints,
          source: "customField",
          fieldNames: ["Story Points"],
        });
        const fieldName = storyPointsFieldName(customFields);
        const remainingFields = { ...customFields };
        delete remainingFields[fieldName];
        customFields = {
          ...remainingFields,
          "Story Points": parsedStoryPoints,
        };
      }

      if (!assigneeUnchanged) {
        if (!detailsTask.trelloBoardId) {
          throw new Error("This card has no Trello board, so the assignee cannot be updated.");
        }
        const nextMember = members.find((member) => member.id === nextAssigneeId);
        const assigneeUsername = nextMember?.trello_username?.trim() || null;
        if (nextMember && !assigneeUsername) {
          throw new Error(`${getMemberName(nextMember)} has no Trello username.`);
        }
        const assigneeFieldName = await updateTrelloAssigneeCustomField(
          detailsTask.trelloCardId,
          detailsTask.trelloBoardId,
          assigneeUsername,
        );
        customFields = withCustomFieldValue(customFields, assigneeFieldName, assigneeUsername);
        const requiredMember = members.find(isBacklogCardMember);
        await updateTrelloCardAssignee(
          detailsTask.trelloCardId,
          nextMember,
          members.find((member) => member.id === previousAssigneeId),
          requiredMember?.trello_member_id ?? null,
        );
      }

      const customFieldsChanged =
        (!developerUnchanged && Boolean(selectedDeveloper)) ||
        (!storyPointsUnchanged && parsedStoryPoints !== null) ||
        !assigneeUnchanged;

      const databasePatch: {
        developer?: string;
        assigned_to?: string | null;
        custom_fields?: StoredCustomFields;
        story_points?: number;
      } = {};
      if (!developerUnchanged && selectedDeveloper) {
        databasePatch.developer = selectedDeveloper.label;
      }
      if (!storyPointsUnchanged && parsedStoryPoints !== null) {
        databasePatch.story_points = parsedStoryPoints;
      }
      if (customFieldsChanged) {
        databasePatch.custom_fields = customFields;
      }
      if (!assigneeUnchanged) databasePatch.assigned_to = nextAssigneeId;

      await updateSupabaseRows<BacklogListRow, typeof databasePatch>(
        "sprint_backlog_list",
        databasePatch,
        { eq: { id: detailsTask.id } },
      );

      setTasks((current) =>
        current.map((task) =>
          task.id === detailsTask.id
            ? {
                ...task,
                assigned_to: assigneeUnchanged ? task.assigned_to : nextAssigneeId,
                developer: selectedDeveloper && !developerUnchanged
                  ? selectedDeveloper.label
                  : task.developer,
                story_points:
                  !storyPointsUnchanged && parsedStoryPoints !== null
                    ? parsedStoryPoints
                    : task.story_points,
                custom_fields: customFieldsChanged ? customFields : task.custom_fields,
              }
            : task,
        ),
      );
      if (!assigneeUnchanged) {
        setOpenMemberId(nextAssigneeId ?? UNASSIGNED_MEMBER_ID);
      }
    } catch (updateError) {
      setDeveloperError(
        updateError instanceof Error ? updateError.message : "Unable to update the card.",
      );
    } finally {
      setDeveloperSaving(false);
    }
  };

  const fetchBacklogs = async () => {
    if (fetching || !filtersLoaded) return;

    setFetching(true);
    setError(null);

    try {
      const rows = await fetchOnDeckBacklogRows(members);
      const savedRows = await replaceSprintBacklogList(rows);
      setTasks(mapBacklogRows(savedRows));
      setLastFetchedAt(latestFetchedAt(savedRows) ?? new Date().toISOString());
      setOpenMemberId(null);
      setSelectedTaskId(null);
      setDetailsTaskId(null);
      setDetailsOpen(false);
      setSelectedMoveMemberIds(new Set());
      setSelectedMoveCardIds(new Set());
    } catch (fetchError) {
      setError(
        fetchError instanceof Error ? fetchError.message : "Unable to fetch backlogs.",
      );
    } finally {
      setFetching(false);
    }
  };

  const cardsForMember = (memberId: string) =>
    tasks.filter((task) => taskMemberId(task) === memberId).map((task) => task.id);

  const moveCheckState = (memberId: string): "all" | "some" | "none" => {
    if (selectedMoveMemberIds.has(memberId)) return "all";
    const ids = cardsForMember(memberId);
    const selectedCount = ids.filter((id) => selectedMoveCardIds.has(id)).length;
    if (selectedCount === 0) return "none";
    if (selectedCount === ids.length) return "all";
    return "some";
  };

  const cardMoveChecked = (memberId: string, taskId: string) =>
    selectedMoveMemberIds.has(memberId) || selectedMoveCardIds.has(taskId);

  const toggleMoveMember = (memberId: string) => {
    const ids = cardsForMember(memberId);
    const fullySelected =
      selectedMoveMemberIds.has(memberId) ||
      (ids.length > 0 && ids.every((id) => selectedMoveCardIds.has(id)));

    setSelectedMoveCardIds((current) => {
      const next = new Set(current);
      for (const id of ids) next.delete(id);
      return next;
    });
    setSelectedMoveMemberIds((current) => {
      const next = new Set(current);
      if (fullySelected) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  };

  const toggleBacklogCardSelection = (memberId: string, taskId: string) => {
    const ids = cardsForMember(memberId);

    if (selectedMoveMemberIds.has(memberId)) {
      setSelectedMoveMemberIds((current) => {
        const next = new Set(current);
        next.delete(memberId);
        return next;
      });
      setSelectedMoveCardIds((current) => {
        const next = new Set(current);
        for (const id of ids) {
          if (id !== taskId) next.add(id);
        }
        next.delete(taskId);
        return next;
      });
      return;
    }

    const nextCards = new Set(selectedMoveCardIds);
    if (nextCards.has(taskId)) nextCards.delete(taskId);
    else nextCards.add(taskId);

    if (ids.length > 0 && ids.every((id) => nextCards.has(id))) {
      for (const id of ids) nextCards.delete(id);
      setSelectedMoveMemberIds((current) => {
        const next = new Set(current);
        next.add(memberId);
        return next;
      });
    }
    setSelectedMoveCardIds(nextCards);
  };

  const openMoveModal = () => {
    if (moveCards.length === 0) return;
    setMoveSelection(new Set(moveCards.map((task) => task.id)));
    setMoveError(null);
    setMoveProgress(null);
    setMoveOpen(true);
  };

  const closeMoveModal = () => {
    if (moving) return;
    setMoveOpen(false);
  };

  const toggleMoveCard = (taskId: string) => {
    setMoveSelection((current) => {
      const next = new Set(current);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  };

  const toggleAllMoveCards = () => {
    setMoveSelection((current) =>
      current.size === moveCards.length ? new Set() : new Set(moveCards.map((task) => task.id)),
    );
  };

  const moveSelectedToCurrentSprint = async () => {
    const chosen = moveCards.filter((task) => moveSelection.has(task.id));
    if (!chosen.length || moving) return;

    setMoving(true);
    setMoveError(null);
    setMoveProgress({ done: 0, total: chosen.length });
    const movedIds: string[] = [];
    const listIds = new Map<string, string>();

    try {
      for (const task of chosen) {
        if (!task.trello_card_id || !task.trello_board_id) {
          throw new Error(`${task.title?.trim() || "A card"} is missing its Trello board.`);
        }
        await moveCardToCurrentSprint(task.trello_card_id, task.trello_board_id, listIds);
        await deleteSupabaseRows<BacklogListRow>("sprint_backlog_list", {
          eq: { id: task.id },
        });
        movedIds.push(task.id);
        setMoveProgress({ done: movedIds.length, total: chosen.length });
      }
      setMoveOpen(false);
    } catch (moveFailure) {
      setMoveError(
        moveFailure instanceof Error ? moveFailure.message : "Unable to move the selected cards.",
      );
    } finally {
      if (movedIds.length > 0) {
        const movedSet = new Set(movedIds);
        const confirmedIds = chosen.map((task) => task.id);
        const confirmedSet = new Set(confirmedIds);
        setTasks((current) => current.filter((task) => !movedSet.has(task.id)));
        setMoveSelection((current) => {
          const next = new Set(current);
          for (const id of movedIds) next.delete(id);
          return next;
        });
        setSelectedMoveCardIds((current) => {
          const next = new Set<string>();
          for (const id of current) {
            if (!movedSet.has(id) && !confirmedSet.has(id)) next.add(id);
          }
          for (const id of confirmedIds) {
            if (!movedSet.has(id)) next.add(id);
          }
          return next;
        });
        setSelectedMoveMemberIds((current) => {
          const next = new Set(current);
          for (const memberId of current) {
            const memberTaskIds = tasks
              .filter((task) => taskMemberId(task) === memberId)
              .map((task) => task.id);
            const fullyConfirmed =
              memberTaskIds.length > 0 && memberTaskIds.every((id) => confirmedSet.has(id));
            const anyMoved = memberTaskIds.some((id) => movedSet.has(id));
            if (fullyConfirmed && !anyMoved) continue;
            if (anyMoved || memberTaskIds.some((id) => confirmedSet.has(id))) {
              next.delete(memberId);
            }
          }
          return next;
        });
      }
      setMoveProgress(null);
      setMoving(false);
    }
  };

  return (
    <div className="sprint-backlogs-page">
      <div className="sprint-backlogs-toolbar">
        <div>
          <div className="sprint-backlogs-kicker">Scrum</div>
          <h1>Sprint Backlogs</h1>
          <p className="sprint-backlogs-subtitle">
            {backlogTotals.tasks} {backlogTotals.tasks === 1 ? "task" : "tasks"} ·{" "}
            {formatPoints(backlogTotals.points)} story points
          </p>
        </div>
        <div className="sprint-backlogs-fetch-wrap">
          {fetching ? (
            <span className="sprint-backlogs-fetch-status">Fetching backlogs...</span>
          ) : lastFetchedAt ? (
            <span className="sprint-backlogs-fetch-status">
              Last fetched {formatFetchedAt(lastFetchedAt)}
            </span>
          ) : null}
          <button
            type="button"
            className="sprint-backlogs-fetch"
            onClick={() => void fetchBacklogs()}
            disabled={!filtersLoaded || loading || fetching || moving}
          >
            Fetch Backlogs
          </button>
          <button
            type="button"
            className="sprint-backlogs-move"
            onClick={openMoveModal}
            disabled={!filtersLoaded || loading || fetching || moving || moveCards.length === 0}
          >
            Move to Current Sprint
          </button>
        </div>
      </div>

      {error ? <div className="sprint-backlogs-error">{error}</div> : null}

      {loading ? (
        <div className="sprint-backlogs-empty">Loading sprint backlog...</div>
      ) : backlogs.length === 0 ? (
        <div className="sprint-backlogs-empty">
          No saved {ON_DECK_SPRINT_BACKLOG_LIST} cards yet. Fetch Backlogs to load them.
        </div>
      ) : (
        <div className="sprint-backlogs-grid">
          {backlogs.map((backlog) => (
            <article
              key={backlog.memberId}
              className={`sprint-backlogs-card${
                moveCheckState(backlog.memberId) === "none" ? "" : " is-move-selected"
              }`}
              style={{ "--member-color": backlog.color } as CSSProperties}
            >
              <div className="sprint-backlogs-card-heading">
                <label className="sprint-backlogs-member-check">
                  <SelectionCheckbox
                    checked={moveCheckState(backlog.memberId) === "all"}
                    indeterminate={moveCheckState(backlog.memberId) === "some"}
                    disabled={moving || fetching}
                    label={`Select ${backlog.name} cards for Current Sprint`}
                    onChange={() => toggleMoveMember(backlog.memberId)}
                  />
                </label>
                <h2>{backlog.name}</h2>
              </div>
              <dl>
                <div>
                  <dt>Tasks:</dt>
                  <dd>{backlog.tasks.length}</dd>
                </div>
                <div>
                  <dt>Story Points:</dt>
                  <dd>{formatPoints(backlog.storyPoints)}</dd>
                </div>
                <div className="sprint-backlogs-projects">
                  <dt>Projects:</dt>
                  <dd>
                    {backlog.projects.length === 0 ? (
                      <span>None</span>
                    ) : (
                      <ul>
                        {backlog.projects.map((project) => (
                          <li key={project.name}>
                            {project.name}: {project.count}
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                className="sprint-backlogs-details"
                onClick={() => openMember(backlog.memberId)}
              >
                Details
                <DetailsArrow />
              </button>
            </article>
          ))}
        </div>
      )}

      {openBacklog
        ? createPortal(
            <div
              className="sprint-backlogs-backdrop"
              role="presentation"
              onClick={closeBacklog}
            >
              <div
                aria-labelledby="sprint-backlogs-modal-title"
                aria-modal="true"
                className={`sprint-backlogs-modal${
                  detailsOpen ? " is-split" : ""
                }`}
                style={{ "--member-color": openBacklog.color } as CSSProperties}
                role="dialog"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="sprint-backlogs-modal-pane">
                  <div className="sprint-backlogs-modal-header">
                    <div>
                      <div className="sprint-backlogs-kicker">Sprint Backlog</div>
                      <h2 id="sprint-backlogs-modal-title">{openBacklog.name}</h2>
                    </div>
                    <button
                      type="button"
                      className="sprint-backlogs-close"
                      aria-label="Close backlog"
                      onClick={closeBacklog}
                    >
                      ×
                    </button>
                  </div>
                  <dl className="sprint-backlogs-modal-summary">
                    <div>
                      <dt>Tasks:</dt>
                      <dd>{openBacklog.tasks.length}</dd>
                    </div>
                    <div>
                      <dt>Story Points:</dt>
                      <dd>{formatPoints(openBacklog.storyPoints)}</dd>
                    </div>
                    <div>
                      <dt>Projects:</dt>
                      <dd>
                        {openBacklog.projects
                          .map((project) => `${project.name}: ${project.count}`)
                          .join(", ") || "None"}
                      </dd>
                    </div>
                  </dl>
                  <div className="sprint-backlogs-task-grid" role="table">
                    <div className="sprint-backlogs-task-line is-head">
                      <span className="sprint-backlogs-task-check" role="columnheader">
                        <SelectionCheckbox
                          checked={moveCheckState(openBacklog.memberId) === "all"}
                          indeterminate={moveCheckState(openBacklog.memberId) === "some"}
                          disabled={moving || fetching || openBacklog.tasks.length === 0}
                          label={`Select all ${openBacklog.name} cards`}
                          onChange={() => toggleMoveMember(openBacklog.memberId)}
                        />
                      </span>
                      <div className="sprint-backlogs-task-row is-head" role="row">
                        <span role="columnheader">Trello Card</span>
                        <span role="columnheader">Date Added</span>
                        <span role="columnheader">Story Points</span>
                        <span role="columnheader">Project</span>
                      </div>
                    </div>
                    {openBacklog.tasks.map((task) => (
                      <div key={task.id} className="sprint-backlogs-task-line" role="row">
                        <span className="sprint-backlogs-task-check" role="cell">
                          <SelectionCheckbox
                            checked={cardMoveChecked(openBacklog.memberId, task.id)}
                            disabled={moving || fetching}
                            label={`Select ${task.title} for Current Sprint`}
                            onChange={() =>
                              toggleBacklogCardSelection(openBacklog.memberId, task.id)
                            }
                          />
                        </span>
                        <button
                          type="button"
                          className={`sprint-backlogs-task-row${
                            selectedTaskId === task.id ? " is-selected" : ""
                          }`}
                          onClick={() => {
                            setDetailsTaskId(task.id);
                            setSelectedTaskId(task.id);
                          }}
                        >
                          <span role="cell">{task.title}</span>
                          <span role="cell">
                            {formatAddedDate(task.dateAdded || readCardCreatedDate(task.trelloCardId))}
                          </span>
                          <span role="cell">{formatPoints(task.storyPoints)}</span>
                          <span role="cell">{task.projectName}</span>
                          {selectedTaskId === task.id ? (
                            <span className="sprint-backlogs-task-arrow">
                              <DetailsArrow />
                            </span>
                          ) : null}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {detailsTask ? (
                  <aside className="sprint-backlogs-card-details">
                    <div className="sprint-backlogs-modal-header">
                      <h3>{detailsTask.title}</h3>
                      <div className="sprint-backlogs-detail-actions">
                        {selectedCardDetails?.trelloUrl ? (
                          <TrelloCardLink
                            href={selectedCardDetails.trelloUrl}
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
                    <section className="sprint-backlogs-developer">
                      <label>
                        <span>Developer</span>
                        <select
                          value={developerDraft}
                          onChange={(event) => setDeveloperDraft(event.target.value)}
                          disabled={
                            developerSaving ||
                            !selectedCardDetails?.developerOptions.length
                          }
                        >
                          <option value="">Select developer</option>
                          {selectedCardDetails?.developerOptions.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Assignee</span>
                        <select
                          value={assigneeDraft}
                          onChange={(event) => setAssigneeDraft(event.target.value)}
                          disabled={developerSaving}
                        >
                          <option value="">Unassigned</option>
                          {assigneeOptions.map((member) => (
                            <option key={member.id} value={member.id}>
                              {getMemberName(member)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Story Points</span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          value={storyPointsDraft}
                          onChange={(event) => setStoryPointsDraft(event.target.value)}
                          disabled={developerSaving}
                        />
                      </label>
                      <button
                        type="button"
                        className="sprint-backlogs-update"
                        onClick={() => void updateDeveloper()}
                        disabled={
                          developerSaving ||
                          developerChangeBlocked ||
                          storyPointsChangeBlocked ||
                          (developerUnchanged && assigneeUnchanged && storyPointsUnchanged)
                        }
                      >
                        Update
                      </button>
                    </section>
                    {developerError ? (
                      <p className="sprint-backlogs-muted">{developerError}</p>
                    ) : null}
                    <section>
                      <h4>Description</h4>
                      <TrelloDescription
                        content={
                          selectedCardDetails?.description || detailsTask.description
                        }
                      />
                    </section>
                    <section>
                      <h4>Custom Fields</h4>
                      {selectedCardDetails && selectedCardDetails.customFields.length > 0 ? (
                        <dl className="sprint-backlogs-fields">
                          {selectedCardDetails.customFields.map((field) => (
                            <div key={field.name}>
                              <dt>{field.name}</dt>
                              <dd>{field.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="sprint-backlogs-muted">No custom fields on this card.</p>
                      )}
                    </section>
                  </aside>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}

      {moveOpen
        ? createPortal(
            <div
              className="sprint-backlogs-backdrop"
              role="presentation"
              onClick={closeMoveModal}
            >
              <div
                aria-busy={moving}
                aria-labelledby="sprint-backlogs-move-title"
                aria-modal="true"
                className="sprint-backlogs-move-modal"
                role="dialog"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="sprint-backlogs-modal-header">
                  <h2 id="sprint-backlogs-move-title">Move to Current Sprint</h2>
                  <div className="sprint-backlogs-move-summary-wrap">
                    {moveSelection.size > 0 ? (
                      <span className="sprint-backlogs-move-summary" aria-live="polite">
                        {checkedMoveSummary}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="sprint-backlogs-close"
                      aria-label="Close"
                      onClick={closeMoveModal}
                      disabled={moving}
                    >
                      ×
                    </button>
                  </div>
                </div>
                <p className="sprint-backlogs-move-note">
                  Only checked members and cards are listed. A checked member includes every card
                  assigned to them. Uncheck a card to leave it on the backlog.
                </p>
                <div className="sprint-backlogs-move-grid" role="table">
                  <div className="sprint-backlogs-move-row is-head" role="row">
                    <span role="columnheader">
                      <input
                        type="checkbox"
                        checked={moveCards.length > 0 && moveSelection.size === moveCards.length}
                        onChange={toggleAllMoveCards}
                        disabled={moving || moveCards.length === 0}
                        aria-label="Select all cards"
                      />
                    </span>
                    <span role="columnheader">Card</span>
                    <span role="columnheader">Story Points</span>
                    <span role="columnheader">Developer</span>
                  </div>
                  {moveCards.map((task) => (
                    <label key={task.id} className="sprint-backlogs-move-row" role="row">
                      <span role="cell">
                        <input
                          type="checkbox"
                          checked={moveSelection.has(task.id)}
                          onChange={() => toggleMoveCard(task.id)}
                          disabled={moving}
                          aria-label={`Select ${task.title?.trim() || "card"}`}
                        />
                      </span>
                      <span role="cell">{task.title?.trim() || "Untitled card"}</span>
                      <span role="cell">
                        {formatPoints(storyPointsFromStored(task.story_points, task.custom_fields))}
                      </span>
                      <span role="cell">{task.developer?.trim() || "—"}</span>
                    </label>
                  ))}
                </div>
                {moving && moveProgress ? (
                  <div className="sprint-backlogs-move-progress">
                    <div className="sprint-backlogs-move-progress-label">
                      Moving {moveProgress.done} of {moveProgress.total}
                    </div>
                    <div
                      aria-label="Transfer progress"
                      aria-valuemax={moveProgress.total}
                      aria-valuemin={0}
                      aria-valuenow={moveProgress.done}
                      className="sprint-backlogs-move-progress-track"
                      role="progressbar"
                    >
                      <div
                        className="sprint-backlogs-move-progress-fill"
                        style={{
                          width: `${
                            moveProgress.total === 0
                              ? 0
                              : (moveProgress.done / moveProgress.total) * 100
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                ) : null}
                {moveError ? <p className="sprint-backlogs-error">{moveError}</p> : null}
                <div className="sprint-backlogs-move-actions">
                  <button
                    type="button"
                    className="sprint-backlogs-move"
                    onClick={closeMoveModal}
                    disabled={moving}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    className="sprint-backlogs-fetch"
                    onClick={() => void moveSelectedToCurrentSprint()}
                    disabled={moving || moveSelection.size === 0}
                  >
                    To Current Sprint
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
