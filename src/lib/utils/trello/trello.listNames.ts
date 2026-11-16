export const TRELLO_FOR_PLANNING_LIST_NAME = "For Planning";
export const TRELLO_MIKE_HOLD_LIST_NAME = "Mike Hold";

/** Lists fetched from every configured Trello board when present. */
export const TRELLO_ALL_BOARDS_LIST_NAMES = [TRELLO_MIKE_HOLD_LIST_NAME] as const;

export function normalizeTrelloListName(value?: string | null): string {
  return value?.trim().toLowerCase() ?? "";
}

/** Ignore emoji, punctuation, and extra spacing so list titles still match. */
export function canonicalizeTrelloListName(value?: string | null): string {
  return (value ?? "")
    .normalize("NFKC")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/[\uFE0E\uFE0F\u200D]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function trelloListNameIncludes(listName: string | null | undefined, phrase: string): boolean {
  const normalized = canonicalizeTrelloListName(listName);
  const target = canonicalizeTrelloListName(phrase);
  if (!normalized || !target) return false;
  if (normalized === target) return true;
  return ` ${normalized} `.includes(` ${target} `);
}

export function isForPlanningTrelloList(listName?: string | null): boolean {
  const normalized = normalizeTrelloListName(listName);

  return (
    normalized === NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME ||
    normalized === "planning"
  );
}

export function isMikeHoldTrelloList(listName?: string | null): boolean {
  return normalizeTrelloListName(listName) === NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME;
}

export const NORMALIZED_TRELLO_FOR_PLANNING_LIST_NAME = normalizeTrelloListName(
  TRELLO_FOR_PLANNING_LIST_NAME,
);

export const NORMALIZED_TRELLO_MIKE_HOLD_LIST_NAME = normalizeTrelloListName(
  TRELLO_MIKE_HOLD_LIST_NAME,
);
