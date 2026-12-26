import { dateParam, enumParam, firstParam, pageParam, type SearchParamValue } from "@/features/platform/lib/search-params";

export const ROSTERS_PATH = "/dashboard/platform/rosters";
const STATES = ["all", "upcoming", "full", "started", "cancelled"] as const;
const SORTS = ["soonest", "latest", "fullest"] as const;

/** The roster list's filters, order and page. Anything else in the URL is ignored. */
export function rosterListState(params: Record<string, SearchParamValue>) {
  return {
    q: firstParam(params.q, 100),
    state: enumParam(params.state, STATES, "all") as string,
    sort: enumParam(params.sort, SORTS, "soonest") as string,
    from: dateParam(params.from),
    to: dateParam(params.to),
    skip: pageParam(params.skip, 1_000_000),
  };
}

/** The same list state as URL parameters, without defaults. */
export function rosterListSearch({ q, state, sort, from, to, skip }: ReturnType<typeof rosterListState>) {
  const search = new URLSearchParams();
  if (q) search.set("q", q);
  if (state !== "all") search.set("state", state);
  if (sort !== "soonest") search.set("sort", sort);
  if (from) search.set("from", from);
  if (to) search.set("to", to);
  if (skip) search.set("skip", String(skip));
  return search;
}

export function rosterHref(path: string, search: URLSearchParams) {
  return search.size ? `${path}?${search}` : path;
}
