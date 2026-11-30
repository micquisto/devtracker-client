import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import TrelloDescription from "@/components/scrum/TrelloDescription";
import {
  getTrelloBoardCustomFields,
  getTrelloCardCustomFieldItems,
  getTrelloCardDetails,
  getTrelloPluginStoryPoints,
  getTrelloSprintCards,
  trelloApiRequest,
  trelloRequest,
  canonicalizeTrelloListName,
  type TrelloCustomField,
  type TrelloCustomFieldItem,
  type TrelloLabel,
  type TrelloMember,
  type TrelloSprintCard,
} from "@/lib/utils";
import "@/assets/styles/SprintBacklogs.page.css";
import "@/assets/styles/SprintIncompletes.page.css";

const BOARD_IDS = ["5oj0clmi", "l7BOmeGw"];
const LIST_FILTER_OPTIONS = [
  "Epics",
  "Backlog",
  "Project Refinement",
  "On-Deck Sprint Backlog",
  "Current Sprint",
  "In Development",
  "For Dev Deployment",
  "On Dev Environment",
  "For Live Deployment",
  "On Live🎉",
  "Blocked",
  "Done Sprint",
] as const;
const TRACKED_CUSTOM_FIELDS = [
  "Developer",
  "Assignee",
  "Story Points",
  "Story Point",
  "Points",
  "SP",
  "RICE Score",
  "RICE",
  "T-Shirt Size",
  "T Shirt Size",
  "Tshirt Size",
  "Type",
];

const EDITABLE_FIELDS = [
  { key: "developer", label: "Developer", aliases: ["Developer"], dropdown: false },
  { key: "assignee", label: "Assignee", aliases: ["Assignee"], dropdown: true },
  {
    key: "storyPoints",
    label: "Story Points",
    aliases: ["Story Points", "Story Point", "Points", "SP"],
    dropdown: false,
  },
  { key: "riceScore", label: "RICE Score", aliases: ["RICE Score", "RICE"], dropdown: false },
  {
    key: "tshirtSize",
    label: "T-Shirt Size",
    aliases: ["T-Shirt Size", "T Shirt Size", "Tshirt Size"],
    dropdown: false,
  },
  { key: "cardType", label: "Type", aliases: ["Type"], dropdown: true },
] as const;

type EditableFieldKey = (typeof EDITABLE_FIELDS)[number]["key"];
type FieldDraft = Record<EditableFieldKey, string>;

const FILTERS = [
  { id: "developer", label: "No Developer" },
  { id: "assignee", label: "No Assignee" },
  { id: "storyPoints", label: "No Story Points" },
  { id: "riceScore", label: "No RICE Score" },
  { id: "tshirtSize", label: "No T-Shirt Size" },
  { id: "cardType", label: "No Type" },
] as const;

const LISTED_INCOMPLETE_FIELDS = [
  "developer",
  "assignee",
  "storyPoints",
  "riceScore",
  "tshirtSize",
] as const;

const PAGE_SIZE_OPTIONS = ["20", "40", "60", "80", "100", "all"] as const;

type IncompleteFilter = (typeof FILTERS)[number]["id"];

type CardAttachment = {
  id: string;
  name?: string;
  url: string;
  mimeType?: string | null;
  previews?: Array<{ url?: string; width?: number; height?: number }>;
};

type CardDetailPayload = {
  desc?: string;
  url?: string;
  shortUrl?: string;
  labels?: TrelloLabel[];
  members?: TrelloMember[];
  attachments?: CardAttachment[];
  pluginData?: Array<{
    id: string;
    idPlugin: string;
    scope: "board" | "card" | "member" | "organization";
    value: string;
  }>;
};

type IncompleteCard = {
  id: string;
  cardNumber: string;
  title: string;
  listName: string;
  dateCreated: Date;
  url: string | null;
  description: string;
  labels: TrelloLabel[];
  members: TrelloMember[];
  boardId: string;
  developer: string | null;
  assignee: string | null;
  storyPoints: number | null;
  powerUpStoryPoints: number | null;
  riceScore: string | null;
  tshirtSize: string | null;
  cardType: string | null;
  customFieldItems: TrelloCustomFieldItem[];
  missing: Record<IncompleteFilter, boolean>;
};

const LABEL_COLORS: Record<string, string> = {
  green: "#61bd4f",
  yellow: "#f2d600",
  orange: "#ff9f1a",
  red: "#eb5a46",
  purple: "#c377e0",
  blue: "#0079bf",
  sky: "#00c2e0",
  lime: "#51e898",
  pink: "#ff78cb",
  black: "#344563",
};

function normalizeName(value: string): string {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function customFieldValue(
  card: TrelloSprintCard,
  names: string[],
): string | number | boolean | null {
  const aliases = new Set(names.map(normalizeName));
  const match = Object.entries(card.customFields).find(([name]) =>
    aliases.has(normalizeName(name)),
  );
  return match ? match[1] : null;
}

function isListedIncomplete(missing: Record<IncompleteFilter, boolean>): boolean {
  return LISTED_INCOMPLETE_FIELDS.some((field) => missing[field]);
}

function textValue(value: string | number | boolean | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = String(value).trim();
  return text ? text : null;
}

function customFieldItemHasValue(item: TrelloCustomFieldItem | undefined): boolean {
  if (!item) return false;
  if (item.idValue) return true;
  const value = item.value;
  if (!value) return false;
  if (value.checked === "true") return true;
  return [value.text, value.number, value.date].some((entry) => Boolean(entry?.trim()));
}

function typeLabelFromItem(
  field: TrelloCustomField | undefined,
  item: TrelloCustomFieldItem | undefined,
): string | null {
  if (!customFieldItemHasValue(item) || !item) return null;
  if (field?.type === "list" && item.idValue) {
    const option = field.options?.find((entry) => entry.id === item.idValue);
    return option ? textValue(optionLabel(option)) : null;
  }
  if (item.value?.checked === "true") return "Yes";
  return textValue(item.value?.text ?? item.value?.number ?? item.value?.date ?? null);
}

function toIncompleteCard(
  card: TrelloSprintCard,
  fields: TrelloCustomField[] = [],
): IncompleteCard | null {
  const developer = textValue(customFieldValue(card, ["Developer"]));
  const assignee = textValue(customFieldValue(card, ["Assignee"]));
  const riceScore = textValue(customFieldValue(card, ["RICE Score", "RICE"]));
  const tshirtSize = textValue(
    customFieldValue(card, ["T-Shirt Size", "T Shirt Size", "Tshirt Size"]),
  );
  const typeField = findBoardField(fields, ["Type"]);
  const typeItem = typeField
    ? card.customFieldItems?.find((item) => item.idCustomField === typeField.id)
    : undefined;
  const cardType = typeField
    ? typeLabelFromItem(typeField, typeItem) ?? textValue(customFieldValue(card, ["Type"]))
    : textValue(customFieldValue(card, ["Type"]));
  const storyPoints =
    card.storyPoints !== null && Number.isFinite(card.storyPoints) ? card.storyPoints : null;
  const powerUpStoryPoints = getTrelloPluginStoryPoints(card.pluginData);
  const partialCard = {
    cardType,
    developer,
    assignee,
    riceScore,
    tshirtSize,
    storyPoints,
    customFieldItems: card.customFieldItems ?? [],
  } as IncompleteCard;
  const typeEmpty = typeColumnIsEmpty(buildFieldDraft(partialCard, fields).cardType, fields);
  const missing = {
    developer: !developer,
    assignee: !assignee,
    storyPoints: storyPoints === null,
    riceScore: !riceScore,
    tshirtSize: !tshirtSize,
    cardType: typeEmpty,
  };

  if (!isListedIncomplete(missing) && !missing.cardType) return null;

  return {
    id: card.id,
    cardNumber: card.idShort ? String(card.idShort) : card.id,
    title: card.name?.trim() || "Untitled card",
    listName: card.list.name,
    dateCreated: card.dateCreated,
    url: card.shortUrl ?? card.url ?? null,
    description: card.desc?.trim() || "",
    labels: card.labels ?? [],
    members: card.members ?? [],
    boardId: card.board.id,
    developer,
    assignee,
    storyPoints,
    powerUpStoryPoints,
    riceScore,
    tshirtSize,
    cardType,
    customFieldItems: card.customFieldItems ?? [],
    missing,
  };
}

function findBoardField(
  fields: TrelloCustomField[],
  aliases: readonly string[],
): TrelloCustomField | undefined {
  for (const alias of aliases) {
    const match = fields.find((field) => normalizeName(field.name) === normalizeName(alias));
    if (match) return match;
  }
  return undefined;
}

function optionLabel(option: { value: Record<string, string> }): string {
  return Object.values(option.value)[0]?.trim() ?? "";
}

function fieldText(card: IncompleteCard, key: EditableFieldKey): string | null {
  if (key === "developer") return card.developer;
  if (key === "assignee") return card.assignee;
  if (key === "riceScore") return card.riceScore;
  if (key === "tshirtSize") return card.tshirtSize;
  if (key === "cardType") return card.cardType;
  return card.storyPoints === null ? null : String(card.storyPoints);
}

function isDropdownField(spec: (typeof EDITABLE_FIELDS)[number], field?: TrelloCustomField): boolean {
  return spec.dropdown || field?.type === "list";
}

function buildFieldDraft(
  card: IncompleteCard,
  fields: TrelloCustomField[],
  customFieldItems: TrelloCustomFieldItem[] = card.customFieldItems,
): FieldDraft {
  return EDITABLE_FIELDS.reduce((draft, spec) => {
    const field = findBoardField(fields, spec.aliases);
    const current = fieldText(card, spec.key);
    if (isDropdownField(spec, field)) {
      const options = field?.options ?? [];
      const savedItem = customFieldItems.find((item) => item.idCustomField === field?.id);
      const selectedOption = savedItem?.idValue
        ? options.find((option) => option.id === savedItem.idValue)
        : undefined;
      const labelMatch = current
        ? options.find(
            (option) => normalizeName(optionLabel(option)) === normalizeName(current),
          )
        : undefined;
      const matched = labelMatch ?? selectedOption;
      draft[spec.key] = matched?.id ?? (current ? `current:${current}` : "");
    } else {
      draft[spec.key] = current ?? "";
    }
    return draft;
  }, {} as FieldDraft);
}

function draftChanged(draft: FieldDraft, baseline: FieldDraft): boolean {
  return EDITABLE_FIELDS.some((spec) => draft[spec.key] !== baseline[spec.key]);
}

function typeColumnIsEmpty(draftValue: string | undefined, fields: TrelloCustomField[]): boolean {
  const value = draftValue?.trim() ?? "";
  if (!value) return true;
  if (value.startsWith("current:")) return !value.slice("current:".length).trim();
  const field = findBoardField(fields, ["Type"]);
  const option = field?.options?.find((item) => item.id === value);
  return !textValue(option ? optionLabel(option) : null);
}

function displayValueFromDraft(
  spec: (typeof EDITABLE_FIELDS)[number],
  field: TrelloCustomField | undefined,
  draftValue: string,
): string | null {
  if (!draftValue) return null;
  if (draftValue.startsWith("current:")) return draftValue.slice("current:".length);
  if (isDropdownField(spec, field)) {
    const option = field?.options?.find((item) => item.id === draftValue);
    return option ? optionLabel(option) || null : null;
  }
  const text = draftValue.trim();
  return text || null;
}

async function loadBoardCustomFields(boardId: string): Promise<TrelloCustomField[]> {
  const fields = await getTrelloBoardCustomFields(boardId);
  return Promise.all(
    fields.map(async (field) => {
      if (field.type !== "list" || (field.options && field.options.length > 0)) return field;
      try {
        const options = await trelloRequest<NonNullable<TrelloCustomField["options"]>>(
          `/customFields/${field.id}/options`,
        );
        return { ...field, options: Array.isArray(options) ? options : [] };
      } catch {
        return field;
      }
    }),
  );
}

async function clearCustomFieldItem(cardId: string, fieldId: string): Promise<void> {
  try {
    await trelloApiRequest({
      path: `/cards/${cardId}/customField/${fieldId}/item`,
      method: "DELETE",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.includes("404")) throw error;
  }
}

async function writeCustomFieldItem(
  cardId: string,
  field: TrelloCustomField,
  draftValue: string,
): Promise<void> {
  if (draftValue.startsWith("current:")) return;
  if (!draftValue) {
    await clearCustomFieldItem(cardId, field.id);
    return;
  }

  const path = `/cards/${cardId}/customField/${field.id}/item`;
  if (field.type === "list") {
    await trelloApiRequest({ path, method: "PUT", body: { idValue: draftValue } });
    return;
  }
  if (field.type === "number") {
    await trelloApiRequest({ path, method: "PUT", body: { value: { number: draftValue } } });
    return;
  }
  if (field.type === "checkbox") {
    await trelloApiRequest({
      path,
      method: "PUT",
      body: { value: { checked: draftValue === "true" ? "true" : "false" } },
    });
    return;
  }
  if (field.type === "date") {
    await trelloApiRequest({ path, method: "PUT", body: { value: { date: draftValue } } });
    return;
  }

  await trelloApiRequest({ path, method: "PUT", body: { value: { text: draftValue } } });
}

async function writeEditableField(
  card: IncompleteCard,
  spec: (typeof EDITABLE_FIELDS)[number],
  draftValue: string,
  fields: TrelloCustomField[],
): Promise<void> {
  const field = findBoardField(fields, spec.aliases);
  if (spec.key === "storyPoints" && field?.type !== "list") {
    if (!field) {
      throw new Error(`Card ${card.cardNumber} has no Story Points custom field.`);
    }
    const trimmed = draftValue.trim();
    if (!trimmed) {
      throw new Error(`Enter story points for card ${card.cardNumber}. Use 0 if this card has no points.`);
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`Story points for card ${card.cardNumber} must be a non-negative number.`);
    }
    await writeCustomFieldItem(card.id, field, trimmed);
    return;
  }

  if (!field) {
    throw new Error(`No ${spec.label} custom field was found for card ${card.cardNumber}.`);
  }
  if (draftValue.startsWith("current:")) {
    throw new Error(`Choose a ${spec.label} option for card ${card.cardNumber}.`);
  }
  await writeCustomFieldItem(card.id, field, draftValue);
}

function formatCreatedDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function labelColor(color: string | null): string {
  if (!color) return "#8aa0b8";
  return LABEL_COLORS[color] ?? "#8aa0b8";
}

function isImageAttachment(attachment: CardAttachment): boolean {
  if (attachment.mimeType?.startsWith("image/")) return true;
  return /\.(png|jpe?g|gif|webp|bmp|svg)(\?|$)/i.test(attachment.name || attachment.url);
}

function attachmentPreviewUrl(attachment: CardAttachment): string {
  const preview = [...(attachment.previews ?? [])].sort(
    (left, right) => (right.width ?? 0) - (left.width ?? 0),
  )[0];
  return preview?.url || attachment.url;
}

async function loadIncompleteCards(): Promise<{
  cards: IncompleteCard[];
  fieldsByBoard: Map<string, TrelloCustomField[]>;
}> {
  const cards = await getTrelloSprintCards({
    boardIds: BOARD_IDS,
    listNames: [...LIST_FILTER_OPTIONS],
    listNameMatch: "exact",
    memberIds: "all",
    customFieldNames: TRACKED_CUSTOM_FIELDS,
    storyPointFieldNames: ["Story Points"],
    storyPointSource: "customFieldOnly",
  });
  const boardIds = [...new Set(cards.map((card) => card.board.id).filter(Boolean))];
  const fieldsByBoard = new Map<string, TrelloCustomField[]>();
  await Promise.all(
    boardIds.map(async (boardId) => {
      fieldsByBoard.set(boardId, await loadBoardCustomFields(boardId));
    }),
  );

  return {
    fieldsByBoard,
    cards: cards
    .map((card) => toIncompleteCard(card, fieldsByBoard.get(card.board.id) ?? []))
    .filter((card): card is IncompleteCard => card !== null)
    .sort(
      (left, right) =>
        right.dateCreated.getTime() - left.dateCreated.getTime() ||
        left.title.localeCompare(right.title),
    ),
  };
}

export default function SprintIncompletesPage() {
  const [cards, setCards] = useState<IncompleteCard[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<IncompleteFilter>>(new Set());
  const [listFilters, setListFilters] = useState<Set<string>>(new Set());
  const [listMenuOpen, setListMenuOpen] = useState(false);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZE_OPTIONS)[number]>("20");
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedCard, setSelectedCard] = useState<IncompleteCard | null>(null);
  const [details, setDetails] = useState<CardDetailPayload | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [boardFields, setBoardFields] = useState<TrelloCustomField[] | null>(null);
  const [fieldsLoading, setFieldsLoading] = useState(false);
  const [fieldsError, setFieldsError] = useState<string | null>(null);
  const [fieldDraft, setFieldDraft] = useState<FieldDraft | null>(null);
  const [fieldBaseline, setFieldBaseline] = useState<FieldDraft | null>(null);
  const [savingFields, setSavingFields] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [fieldsByBoard, setFieldsByBoard] = useState<Record<string, TrelloCustomField[]>>({});
  const [tableDrafts, setTableDrafts] = useState<Record<string, FieldDraft>>({});
  const [tableBaselines, setTableBaselines] = useState<Record<string, FieldDraft>>({});
  const [tableSaving, setTableSaving] = useState(false);
  const [tableProgress, setTableProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);
  const [tableError, setTableError] = useState<string | null>(null);
  const [tableMessage, setTableMessage] = useState<string | null>(null);
  const fieldsCache = useRef(new Map<string, TrelloCustomField[]>());
  const loadRequest = useRef(0);
  const listFilterRef = useRef<HTMLDivElement>(null);
  const tableDraftsRef = useRef(tableDrafts);
  const tableBaselinesRef = useRef(tableBaselines);
  tableDraftsRef.current = tableDrafts;
  tableBaselinesRef.current = tableBaselines;

  const loadListing = useCallback(async () => {
    const requestId = loadRequest.current + 1;
    loadRequest.current = requestId;
    setLoading(true);
    setError(null);

    try {
      const loaded = await loadIncompleteCards();
      if (loadRequest.current !== requestId) return;
      const loadedFields = loaded.fieldsByBoard;
      for (const [boardId, fields] of loadedFields) {
        fieldsCache.current.set(boardId, fields);
      }
      if (loadRequest.current !== requestId) return;
      const drafts: Record<string, FieldDraft> = {};
      const nextCards = loaded.cards.map((card) => {
        const fields = loadedFields.get(card.boardId) ?? [];
        const draft = buildFieldDraft(card, fields);
        drafts[card.id] = draft;
        return {
          ...card,
          missing: {
            ...card.missing,
            cardType: typeColumnIsEmpty(draft.cardType, fields),
          },
        };
      });
      setCards(nextCards);
      setFieldsByBoard(Object.fromEntries(loadedFields));
      setTableDrafts(drafts);
      setTableBaselines(drafts);
      setHasLoaded(true);
      setSelectedCard((current) => {
        if (!current) return current;
        return nextCards.find((card) => card.id === current.id) ?? current;
      });
    } catch (loadError) {
      if (loadRequest.current !== requestId) return;
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load incomplete Trello cards.",
      );
    } finally {
      if (loadRequest.current === requestId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedCard) return;

    let cancelled = false;
    setDetails(null);
    setDetailsError(null);
    setDetailsLoading(true);

    void getTrelloCardDetails(selectedCard.id)
      .then((card) => {
        if (cancelled) return;
        const payload = card as CardDetailPayload;
        setDetails(payload);
        if (!payload.pluginData) return;
        const powerUpStoryPoints = getTrelloPluginStoryPoints(payload.pluginData);
        setSelectedCard((current) =>
          current && current.id === selectedCard.id
            ? { ...current, powerUpStoryPoints }
            : current,
        );
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setDetailsError(
          loadError instanceof Error ? loadError.message : "Unable to load this card.",
        );
      })
      .finally(() => {
        if (!cancelled) setDetailsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCard?.id]);

  useEffect(() => {
    if (!selectedCard?.boardId) {
      setBoardFields(null);
      setFieldDraft(null);
      setFieldBaseline(null);
      return;
    }

    const card = selectedCard;
    let cancelled = false;
    setFieldsError(null);
    setSaveError(null);
    setSaveMessage(null);

    async function loadFields() {
      setFieldsLoading(true);
      try {
        const cached = fieldsCache.current.get(card.boardId);
        const [fields, customFieldItems] = await Promise.all([
          cached ?? loadBoardCustomFields(card.boardId),
          getTrelloCardCustomFieldItems(card.id),
        ]);
        if (!cached) fieldsCache.current.set(card.boardId, fields);
        if (cancelled) return;
        const built = buildFieldDraft(card, fields, customFieldItems);
        const currentDraft = tableDraftsRef.current[card.id];
        const currentBaseline = tableBaselinesRef.current[card.id];
        const hasTableEdits = Boolean(
          currentDraft && currentBaseline && draftChanged(currentDraft, currentBaseline),
        );
        const draft = hasTableEdits ? currentDraft : built;
        const baseline = hasTableEdits ? currentBaseline : built;
        setBoardFields(fields);
        setFieldsByBoard((current) => ({ ...current, [card.boardId]: fields }));
        setFieldDraft(draft);
        setFieldBaseline(baseline);
        if (!hasTableEdits) {
          setTableDrafts((current) => ({ ...current, [card.id]: built }));
          setTableBaselines((current) => ({ ...current, [card.id]: built }));
        }
        setSelectedCard((current) =>
          current && current.id === card.id ? { ...current, customFieldItems } : current,
        );
      } catch (loadError) {
        if (cancelled) return;
        setBoardFields(null);
        setFieldDraft(null);
        setFieldBaseline(null);
        setFieldsError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load Trello custom field options.",
        );
      } finally {
        if (!cancelled) setFieldsLoading(false);
      }
    }

    void loadFields();
    return () => {
      cancelled = true;
    };
  }, [selectedCard?.id]);

  const visibleCards = useMemo(() => {
    const matchesFilter = (card: IncompleteCard, filter: IncompleteFilter) => {
      if (filter !== "cardType") return card.missing[filter];
      const savedType = tableBaselines[card.id]?.cardType;
      return typeColumnIsEmpty(savedType, fieldsByBoard[card.boardId] ?? []);
    };
    const missingCards =
      activeFilters.size === 0
        ? cards.filter((card) => isListedIncomplete(card.missing))
        : cards.filter((card) => [...activeFilters].some((filter) => matchesFilter(card, filter)));
    if (listFilters.size === 0) return missingCards;
    const selectedLists = new Set([...listFilters].map((listName) => canonicalizeTrelloListName(listName)));
    return missingCards.filter((card) =>
      selectedLists.has(canonicalizeTrelloListName(card.listName)),
    );
  }, [activeFilters, cards, fieldsByBoard, listFilters, tableBaselines]);

  const resolvedPageSize =
    pageSize === "all" ? Math.max(visibleCards.length, 1) : Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(visibleCards.length / resolvedPageSize));
  const activePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (activePage - 1) * resolvedPageSize;
  const pageCards = visibleCards.slice(pageStartIndex, pageStartIndex + resolvedPageSize);
  const pageEndIndex = Math.min(pageStartIndex + pageCards.length, visibleCards.length);
  const selectedListNames = LIST_FILTER_OPTIONS.filter((listName) => listFilters.has(listName));
  const listFilterLabel =
    selectedListNames.length === 0
      ? "All Lists"
      : selectedListNames.length === 1
        ? selectedListNames[0]
        : `${selectedListNames.length} lists`;

  useEffect(() => {
    if (!listMenuOpen) return;

    function closeOnOutsideClick(event: MouseEvent) {
      if (!listFilterRef.current?.contains(event.target as Node)) {
        setListMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [listMenuOpen]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  function toggleListFilter(listName: string) {
    setCurrentPage(1);
    setListFilters((current) => {
      const next = new Set(current);
      if (next.has(listName)) next.delete(listName);
      else next.add(listName);
      return next;
    });
  }

  function updateFieldDraft(key: EditableFieldKey, value: string) {
    setSaveMessage(null);
    setSaveError(null);
    setTableMessage(null);
    setFieldDraft((current) => (current ? { ...current, [key]: value } : current));
    if (!selectedCard) return;
    setTableDrafts((current) => {
      const draft = current[selectedCard.id];
      if (!draft) return current;
      return { ...current, [selectedCard.id]: { ...draft, [key]: value } };
    });
  }

  function updateTableDraft(cardId: string, key: EditableFieldKey, value: string) {
    setTableMessage(null);
    setTableError(null);
    setTableDrafts((current) => {
      const draft = current[cardId];
      if (!draft) return current;
      return { ...current, [cardId]: { ...draft, [key]: value } };
    });
    if (selectedCard?.id === cardId) {
      setSaveMessage(null);
      setSaveError(null);
      setFieldDraft((current) => (current ? { ...current, [key]: value } : current));
    }
  }

  async function saveFields() {
    if (!selectedCard || !fieldDraft || !fieldBaseline || savingFields || fieldsLoading) return;
    if (!draftChanged(fieldDraft, fieldBaseline)) return;
    if (!selectedCard.boardId) {
      setSaveError("This card has no Trello board, so its fields cannot be updated.");
      return;
    }

    const pendingFields = EDITABLE_FIELDS.filter(
      (spec) => fieldDraft[spec.key] !== fieldBaseline[spec.key],
    );
    setSavingFields(true);
    setSaveProgress({
      done: 0,
      total: pendingFields.length,
      label: pendingFields[0]?.label ?? "fields",
    });
    setSaveError(null);
    setSaveMessage(null);

    try {
      let storyPoints = selectedCard.storyPoints;
      const fields = boardFields ?? [];
      const nextValues: Partial<Pick<IncompleteCard, EditableFieldKey>> = {};
      let completedFields = 0;

      for (const spec of EDITABLE_FIELDS) {
        const nextDraft = fieldDraft[spec.key];
        if (nextDraft === fieldBaseline[spec.key]) continue;

        setSaveProgress({
          done: completedFields,
          total: pendingFields.length,
          label: spec.label,
        });

        const field = findBoardField(fields, spec.aliases);
        if (spec.key === "storyPoints" && field?.type !== "list") {
          const trimmed = nextDraft.trim();
          if (!field) {
            throw new Error("No Story Points custom field was found on this Trello board.");
          }
          if (!trimmed) {
            throw new Error("Enter a story point value. Use 0 if this card has no points.");
          }
          const parsed = Number(trimmed);
          if (!Number.isFinite(parsed) || parsed < 0) {
            throw new Error("Story points must be a non-negative number.");
          }
          await writeCustomFieldItem(selectedCard.id, field, trimmed);
          storyPoints = parsed;
          completedFields += 1;
          setSaveProgress({
            done: completedFields,
            total: pendingFields.length,
            label: spec.label,
          });
          continue;
        }

        if (!field) {
          throw new Error(`No ${spec.label} custom field was found on this Trello board.`);
        }
        if (nextDraft.startsWith("current:")) {
          throw new Error(`Choose a ${spec.label} option from the Trello list.`);
        }

        await writeCustomFieldItem(selectedCard.id, field, nextDraft);
        const displayValue = displayValueFromDraft(spec, field, nextDraft);
        if (spec.key === "storyPoints") {
          storyPoints =
            displayValue !== null && Number.isFinite(Number(displayValue))
              ? Number(displayValue)
              : displayValue
                ? storyPoints
                : null;
        } else if (spec.key === "developer") {
          nextValues.developer = displayValue;
        } else if (spec.key === "assignee") {
          nextValues.assignee = displayValue;
        } else if (spec.key === "riceScore") {
          nextValues.riceScore = displayValue;
        } else if (spec.key === "tshirtSize") {
          nextValues.tshirtSize = displayValue;
        } else if (spec.key === "cardType") {
          nextValues.cardType = displayValue;
        }
        completedFields += 1;
        setSaveProgress({
          done: completedFields,
          total: pendingFields.length,
          label: spec.label,
        });
      }

      const developer = "developer" in nextValues ? nextValues.developer ?? null : selectedCard.developer;
      const assignee = "assignee" in nextValues ? nextValues.assignee ?? null : selectedCard.assignee;
      const riceScore = "riceScore" in nextValues ? nextValues.riceScore ?? null : selectedCard.riceScore;
      const tshirtSize =
        "tshirtSize" in nextValues ? nextValues.tshirtSize ?? null : selectedCard.tshirtSize;
      const cardType = "cardType" in nextValues ? nextValues.cardType ?? null : selectedCard.cardType;
      const nextCard: IncompleteCard = {
        ...selectedCard,
        developer,
        assignee,
        riceScore,
        tshirtSize,
        cardType,
        storyPoints,
        missing: {
          developer: !developer,
          assignee: !assignee,
          storyPoints: storyPoints === null,
          riceScore: !riceScore,
          tshirtSize: !tshirtSize,
          cardType: !cardType,
        },
      };
      const nextDraft = buildFieldDraft(nextCard, fields);
      setSelectedCard(nextCard);
      setFieldDraft(nextDraft);
      setFieldBaseline(nextDraft);
      setCards((current) => {
        if (isListedIncomplete(nextCard.missing)) {
          return current.map((card) => (card.id === nextCard.id ? nextCard : card));
        }
        return current.filter((card) => card.id !== nextCard.id);
      });
      setSaveMessage("Saved to Trello.");
      void loadListing();
    } catch (saveFailure) {
      setSaveError(
        saveFailure instanceof Error ? saveFailure.message : "Unable to save these fields.",
      );
    } finally {
      setSavingFields(false);
      setSaveProgress(null);
    }
  }

  const tableDirty = useMemo(
    () =>
      cards.some((card) => {
        const draft = tableDrafts[card.id];
        const baseline = tableBaselines[card.id];
        return Boolean(draft && baseline && draftChanged(draft, baseline));
      }),
    [cards, tableBaselines, tableDrafts],
  );

  async function updateTable() {
    if (tableSaving || loading) return;
    const jobs = cards.flatMap((card) => {
      const draft = tableDrafts[card.id];
      const baseline = tableBaselines[card.id];
      if (!draft || !baseline) return [];
      return EDITABLE_FIELDS.filter((spec) => draft[spec.key] !== baseline[spec.key]).map(
        (spec) => ({ card, spec, value: draft[spec.key] }),
      );
    });
    if (jobs.length === 0) return;

    setTableSaving(true);
    setTableError(null);
    setTableMessage(null);
    setTableProgress({ done: 0, total: jobs.length, label: jobs[0].spec.label });

    try {
      let completed = 0;
      for (const job of jobs) {
        setTableProgress({
          done: completed,
          total: jobs.length,
          label: `#${job.card.cardNumber} ${job.spec.label}`,
        });
        await writeEditableField(
          job.card,
          job.spec,
          job.value,
          fieldsByBoard[job.card.boardId] ?? [],
        );
        completed += 1;
        setTableProgress({
          done: completed,
          total: jobs.length,
          label: `#${job.card.cardNumber} ${job.spec.label}`,
        });
      }
      setTableMessage("Saved to Trello.");
      await loadListing();
    } catch (saveFailure) {
      setTableError(
        saveFailure instanceof Error ? saveFailure.message : "Unable to update the table.",
      );
    } finally {
      setTableSaving(false);
      setTableProgress(null);
    }
  }

  function toggleFilter(filter: IncompleteFilter) {
    setCurrentPage(1);
    setActiveFilters((current) => {
      const next = new Set(current);
      if (next.has(filter)) next.delete(filter);
      else next.add(filter);
      return next;
    });
  }

  const dialogLabels = details?.labels?.length ? details.labels : selectedCard?.labels ?? [];
  const dialogMembers = details?.members?.length
    ? details.members
    : selectedCard?.members ?? [];
  const dialogDescription = details?.desc?.trim() || selectedCard?.description || "";
  const dialogUrl = details?.shortUrl ?? details?.url ?? selectedCard?.url ?? null;
  const attachments = details?.attachments ?? [];

  return (
    <div className="sprint-backlogs-page sprint-incompletes-page">
      <header className="sprint-incompletes-header">
        <div className="sprint-incompletes-header-top">
          <div className="sprint-backlogs-kicker">Scrum</div>
        <div className="sprint-incompletes-header-actions">
          <button
            type="button"
            className="sprint-incompletes-update-table"
            onClick={() => void updateTable()}
            disabled={loading || tableSaving || !tableDirty}
          >
            {tableSaving ? "Updating..." : "Update Table"}
          </button>
          <button
            type="button"
            className="sprint-backlogs-fetch"
            onClick={() => void loadListing()}
            disabled={loading || tableSaving}
          >
            {loading ? "Loading..." : "Load from Trello"}
          </button>
        </div>
        </div>
        <h1>Sprint Incompletes</h1>
        <p className="sprint-backlogs-subtitle">
          Cards on the sprint lists that are missing Developer, Assignee, Story Points, RICE Score, or T-Shirt Size.
        </p>
      </header>

      <div className="sprint-incompletes-controls">
        <div className="sprint-incompletes-list-filter" ref={listFilterRef}>
          <span>List</span>
          <button
            type="button"
            aria-expanded={listMenuOpen}
            aria-haspopup="listbox"
            title={selectedListNames.join(", ") || "All Lists"}
            onClick={() => setListMenuOpen((open) => !open)}
          >
            {listFilterLabel}
          </button>
          {listMenuOpen ? (
            <div className="sprint-incompletes-list-menu" role="listbox" aria-multiselectable="true">
              {LIST_FILTER_OPTIONS.map((listName) => {
                const checked = listFilters.has(listName);
                return (
                  <label key={listName}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleListFilter(listName)}
                    />
                    <span>{listName}</span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </div>
        <div className="sprint-incompletes-filters" role="group" aria-label="Missing data filters">
          {FILTERS.map((filter) => {
            const pressed = activeFilters.has(filter.id);
            return (
              <button
                key={filter.id}
                type="button"
                className={`sprint-incompletes-filter${pressed ? " is-active" : ""}`}
                aria-pressed={pressed}
                onClick={() => toggleFilter(filter.id)}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        <div className="sprint-incompletes-page-size">
          <label>
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(event.target.value as (typeof PAGE_SIZE_OPTIONS)[number]);
                setCurrentPage(1);
              }}
            >
              {PAGE_SIZE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option === "all" ? "All" : option}
                </option>
              ))}
            </select>
          </label>
          <span className="sprint-backlogs-fetch-status">
            {loading
              ? "Loading cards..."
              : hasLoaded
                ? `${visibleCards.length} of ${cards.length} cards`
                : "Not loaded"}
          </span>
        </div>
      </div>

      {tableProgress ? (
        <>
          <p className="sprint-incompletes-table-status">
            Updating {tableProgress.label} ({tableProgress.done} of {tableProgress.total})
          </p>
          <div
            className={`sprint-incompletes-progress${tableProgress.done === 0 ? " is-busy" : ""}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              tableProgress.total === 0
                ? 0
                : Math.round((tableProgress.done / tableProgress.total) * 100)
            }
            aria-label={`Updating ${tableProgress.label}`}
          >
            <span
              style={{
                width: `${
                  tableProgress.total === 0
                    ? 0
                    : Math.max(8, Math.round((tableProgress.done / tableProgress.total) * 100))
                }%`,
              }}
            />
          </div>
        </>
      ) : null}
      {tableMessage ? <p className="sprint-incompletes-table-status">{tableMessage}</p> : null}
      {tableError ? <div className="sprint-backlogs-error">{tableError}</div> : null}
      {error ? <div className="sprint-backlogs-error">{error}</div> : null}

      {loading ? (
        <div className="sprint-backlogs-empty">Loading incomplete cards...</div>
      ) : !hasLoaded ? (
        <div className="sprint-backlogs-empty">
          Choose Load from Trello to fetch incomplete cards.
        </div>
      ) : visibleCards.length === 0 ? (
        <div className="sprint-backlogs-empty">
          {activeFilters.size === 0 && listFilters.size === 0
            ? "No cards are missing Developer, Assignee, Story Points, RICE Score, or T-Shirt Size."
            : "No cards match the selected filters."}
        </div>
      ) : (
        <div className="sprint-incompletes-table-wrap">
          <table className="sprint-incompletes-table">
            <thead>
              <tr>
                <th>Card ID</th>
                <th>Title</th>
                <th>List Name</th>
                <th>Date Created</th>
                <th>Developer</th>
                <th>Assignee</th>
                <th>
                  Story Points
                  <span className="sprint-incompletes-powerup-points">(Power-Up)</span>
                </th>
                <th>RICE Score</th>
                <th>T-Shirt Size</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {pageCards.map((card) => {
                const draft = tableDrafts[card.id];
                const boardFieldList = fieldsByBoard[card.boardId] ?? [];
                return (
                  <tr key={card.id} onClick={() => setSelectedCard(card)}>
                    <td>{card.cardNumber}</td>
                    <td>{card.title}</td>
                    <td>{card.listName}</td>
                    <td>{formatCreatedDate(card.dateCreated)}</td>
                    {EDITABLE_FIELDS.map((spec) => {
                      const field = findBoardField(boardFieldList, spec.aliases);
                      const dropdown = isDropdownField(spec, field);
                      const value = draft?.[spec.key] ?? "";
                      const options = field?.options ?? [];
                      const unmatched = value.startsWith("current:")
                        ? value.slice("current:".length)
                        : "";
                      return (
                        <td
                          key={spec.key}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div className="sprint-incompletes-cell">
                            {dropdown ? (
                              <select
                                value={value}
                                disabled={tableSaving || !field}
                                onChange={(event) =>
                                  updateTableDraft(card.id, spec.key, event.target.value)
                                }
                              >
                                <option value="">—</option>
                                {unmatched ? <option value={value}>{unmatched}</option> : null}
                                {options.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {optionLabel(option) || "Untitled option"}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={
                                  field?.type === "number" || spec.key === "storyPoints"
                                    ? "number"
                                    : "text"
                                }
                                min={spec.key === "storyPoints" ? 0 : undefined}
                                step={
                                  field?.type === "number" || spec.key === "storyPoints"
                                    ? "any"
                                    : undefined
                                }
                                value={value}
                                disabled={tableSaving || (!field && spec.key !== "storyPoints")}
                                onChange={(event) =>
                                  updateTableDraft(card.id, spec.key, event.target.value)
                                }
                              />
                            )}
                            {spec.key === "storyPoints" ? (
                              <span className="sprint-incompletes-powerup-points">
                                ({card.powerUpStoryPoints ?? "—"})
                              </span>
                            ) : null}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loading && visibleCards.length > 0 ? (
        <div className="sprint-incompletes-pagination">
          <span>
            Showing {pageStartIndex + 1}-{pageEndIndex} of {visibleCards.length}
          </span>
          <div className="sprint-incompletes-pagination-actions">
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              disabled={activePage === 1}
            >
              Previous
            </button>
            <strong>
              {activePage} / {totalPages}
            </strong>
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
              disabled={activePage === totalPages}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}

      {selectedCard
        ? createPortal(
            <div
              className="sprint-backlogs-backdrop"
              role="presentation"
              onClick={() => setSelectedCard(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="sprint-incompletes-dialog-title"
                className="sprint-incompletes-dialog"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="sprint-backlogs-modal-header">
                  <div>
                    <div className="sprint-backlogs-kicker">
                      #{selectedCard.cardNumber} · {selectedCard.listName}
                    </div>
                    <h2 id="sprint-incompletes-dialog-title">{selectedCard.title}</h2>
                  </div>
                  <div className="sprint-backlogs-detail-actions">
                    {dialogUrl ? (
                      <a
                        className="sprint-backlogs-trello-link"
                        href={dialogUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open in Trello
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="sprint-backlogs-close"
                      aria-label="Close card"
                      onClick={() => setSelectedCard(null)}
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div className="sprint-incompletes-dialog-body">
                  <section>
                    <h3>Labels</h3>
                    {dialogLabels.length === 0 ? (
                      <p className="sprint-backlogs-muted">No labels</p>
                    ) : (
                      <div className="sprint-incompletes-chips">
                        {dialogLabels.map((label) => (
                          <span
                            key={label.id}
                            className="sprint-incompletes-label"
                            style={{ background: labelColor(label.color) }}
                          >
                            {label.name?.trim() || label.color || "Label"}
                          </span>
                        ))}
                      </div>
                    )}
                  </section>

                  <section>
                    <h3>Members</h3>
                    {dialogMembers.length === 0 ? (
                      <p className="sprint-backlogs-muted">No members</p>
                    ) : (
                      <div className="sprint-incompletes-chips">
                        {dialogMembers.map((member) => (
                          <span key={member.id} className="sprint-incompletes-member">
                            {member.fullName || member.username}
                          </span>
                        ))}
                      </div>
                    )}
                  </section>

                  <section>
                    <h3>Description</h3>
                    <TrelloDescription
                      content={dialogDescription}
                      emptyLabel="No description on this card."
                    />
                  </section>

                  <section>
                    <h3>Attachments</h3>
                    {detailsLoading ? (
                      <p className="sprint-backlogs-muted">Loading attachments...</p>
                    ) : detailsError ? (
                      <p className="sprint-backlogs-error">{detailsError}</p>
                    ) : attachments.length === 0 ? (
                      <p className="sprint-backlogs-muted">No attachments</p>
                    ) : (
                      <div className="sprint-incompletes-attachments">
                        {attachments.map((attachment) =>
                          isImageAttachment(attachment) ? (
                            <a
                              key={attachment.id}
                              href={attachment.url}
                              target="_blank"
                              rel="noreferrer"
                              className="sprint-incompletes-image"
                            >
                              <img
                                src={attachmentPreviewUrl(attachment)}
                                alt={attachment.name || "Card attachment"}
                              />
                            </a>
                          ) : (
                            <a
                              key={attachment.id}
                              href={attachment.url}
                              target="_blank"
                              rel="noreferrer"
                              className="sprint-incompletes-file"
                            >
                              {attachment.name || "Attachment"}
                            </a>
                          ),
                        )}
                      </div>
                    )}
                  </section>

                  <form
                    id="sprint-incompletes-fields"
                    className="sprint-incompletes-fields"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveFields();
                    }}
                  >
                    {fieldsLoading ? (
                      <p className="sprint-backlogs-muted sprint-incompletes-field-status">
                        Loading field options...
                      </p>
                    ) : null}
                    {fieldsError ? (
                      <p className="sprint-backlogs-error sprint-incompletes-field-status">{fieldsError}</p>
                    ) : null}
                    {EDITABLE_FIELDS.map((spec) => {
                      const field = boardFields
                        ? findBoardField(boardFields, spec.aliases)
                        : undefined;
                      const dropdown = isDropdownField(spec, field);
                      const value = fieldDraft?.[spec.key] ?? "";
                      const options = field?.options ?? [];
                      const unmatched =
                        value.startsWith("current:") ? value.slice("current:".length) : "";

                      return (
                        <label key={spec.key} className="sprint-incompletes-field">
                          <span>
                            {spec.label}
                            {spec.key === "storyPoints" ? (
                              <span className="sprint-incompletes-powerup-points">
                                ({selectedCard.powerUpStoryPoints ?? "—"})
                              </span>
                            ) : null}
                          </span>
                          {dropdown ? (
                            <select
                              value={value}
                              disabled={fieldsLoading || savingFields || !field}
                              onChange={(event) => updateFieldDraft(spec.key, event.target.value)}
                            >
                              <option value="">—</option>
                              {unmatched ? (
                                <option value={value}>{unmatched}</option>
                              ) : null}
                              {options.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {optionLabel(option) || "Untitled option"}
                                </option>
                              ))}
                            </select>
                          ) : field?.type === "checkbox" ? (
                            <select
                              value={value}
                              disabled={fieldsLoading || savingFields || !field}
                              onChange={(event) => updateFieldDraft(spec.key, event.target.value)}
                            >
                              <option value="">—</option>
                              <option value="true">Yes</option>
                              <option value="false">No</option>
                            </select>
                          ) : (
                            <input
                              type={field?.type === "number" || spec.key === "storyPoints" ? "number" : field?.type === "date" ? "date" : "text"}
                              min={spec.key === "storyPoints" ? 0 : undefined}
                              step={field?.type === "number" || spec.key === "storyPoints" ? "any" : undefined}
                              value={value}
                              disabled={fieldsLoading || savingFields || (!field && spec.key !== "storyPoints")}
                              onChange={(event) => updateFieldDraft(spec.key, event.target.value)}
                            />
                          )}
                        </label>
                      );
                    })}
                  </form>
                </div>
                <div className="sprint-incompletes-dialog-footer">
                  {saveProgress ? (
                    <div
                      className={`sprint-incompletes-progress${saveProgress.done === 0 ? " is-busy" : ""}`}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={
                        saveProgress.total === 0
                          ? 0
                          : Math.round((saveProgress.done / saveProgress.total) * 100)
                      }
                      aria-label={`Updating ${saveProgress.label}`}
                    >
                      <span
                        style={{
                          width: `${
                            saveProgress.total === 0
                              ? 0
                              : Math.max(
                                  8,
                                  Math.round((saveProgress.done / saveProgress.total) * 100),
                                )
                          }%`,
                        }}
                      />
                    </div>
                  ) : null}
                  <div className="sprint-incompletes-dialog-footer-row">
                    {saveProgress ? (
                      <span>
                        Updating {saveProgress.label} ({saveProgress.done} of {saveProgress.total})
                      </span>
                    ) : null}
                    {saveMessage ? <span>{saveMessage}</span> : null}
                    {saveError ? <span className="is-error">{saveError}</span> : null}
                    <button
                      type="submit"
                      form="sprint-incompletes-fields"
                      disabled={
                        fieldsLoading ||
                        savingFields ||
                        !fieldDraft ||
                        !fieldBaseline ||
                        !draftChanged(fieldDraft, fieldBaseline)
                      }
                    >
                      {savingFields ? "Updating..." : "Update"}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
