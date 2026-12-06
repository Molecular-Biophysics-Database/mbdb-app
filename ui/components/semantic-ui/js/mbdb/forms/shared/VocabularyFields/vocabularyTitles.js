import { useEffect, useState } from "react";
import axios from "axios";

// Item cache for vocabulary values. The server stores just { id } in the
// record and its ui serialization carries no titles, so a freshly loaded
// draft would show the raw id in the dropdown. rememberItem stores the
// whole item ({ title, customFields }) of every option the user picked
// during this session; for ids the cache does not know (a reload),
// useVocabularyItem does one GET per id (plus one registry fallback GET,
// see FALLBACK_URLS) and caches the result.
// Module-level Maps: the cache survives remounts.
//
// The request needs Invenio's `Accept: application/vnd.inveniordm.v1+json`
// header: without it the item comes back with only `title.en` — no
// `title_l10n` and no `custom_fields`. Plain axios (already an app
// dependency) so this module keeps no import that Jest cannot load
// (the alias index would pull oarepo's forms package through fields.jsx).

// Vocabularies whose ids come from a live registry and may not be in the
// local dump yet: when the vocabulary GET fails, the item is read from the
// registry proxy instead (same title_l10n shape). Affiliations are ROR ids
// (picked from /api/ror/affiliations or prefilled from ORCID), funders are ROR
// ids too, awards are OpenAIRE projects (/api/openaire/awards) and chemicals
// may be PubChem compounds; they are created in the vocabulary only when the
// record is saved.
const FALLBACK_URLS = {
  affiliations: (id) => `/api/ror/affiliations/${encodeURIComponent(id)}`,
  funders: (id) => `/api/ror/funders/${encodeURIComponent(id)}`,
  awards: (id) => `/api/openaire/awards/${encodeURIComponent(id)}`,
  // chemicals picked from PubChem (/api/pubchem/chemicals)
  chemicals: (id) => `/api/pubchem/chemicals/${encodeURIComponent(id)}`,
};

// Invenio's built-in vocabularies have their own services and endpoints
// (/api/affiliations/<id>, …); /api/vocabularies/<type>/<id> serves only the
// generic ones and answers 404 for these.
const BUILT_IN_TYPES = new Set(["affiliations", "funders", "awards"]);

const itemUrl = (type, id) =>
  BUILT_IN_TYPES.has(type)
    ? `/api/${encodeURIComponent(type)}/${encodeURIComponent(id)}`
    : `/api/vocabularies/${encodeURIComponent(type)}/${encodeURIComponent(
        id
      )}`;

const items = new Map();
const pending = new Map();

const cacheKey = (type, id) => `${type}/${id}`;

// The display text of a vocabulary item, from any of its shapes (the item
// API response, a list suggestion, or the value the server stored in the
// record). It carries title_l10n on newer oarepo and the localized title
// object otherwise. Built-in affiliations and funders have no title, only
// their `name`. An award shows its number — the form's "Award number" —
// followed by the project title: "24-10700S – Where sugars meet antibiotics".
const titleOf = (record) => {
  const title = record?.title_l10n ?? record?.title?.en ?? record?.title;
  return typeof title === "string" && title !== "" ? title : undefined;
};

export const itemLabel = (type, record) => {
  if (type === "awards" && record?.number) {
    const title = titleOf(record);
    return title ? `${record.number} – ${title}` : record.number;
  }
  return (
    titleOf(record) ??
    (typeof record?.name === "string" ? record.name : undefined)
  );
};

// custom_fields may be absent entirely.
const extractItem = (type, record) => ({
  title: itemLabel(type, record),
  customFields: record?.custom_fields ?? undefined,
});

// Merges into the cache entry without clobbering parts the caller does
// not pass (rememberTitle's entry must not wipe a fetched customFields).
// rememberItem only merges fields the caller passes; even manual
// repetition of the same id is safe (the later call simply re-merges).
// It also drops an in-flight GET: a pick remembers the item from the
// list response, so a GET still in flight for that id resolves into a
// cache that already knows the item — dropping it keeps one item = one
// GET maximum. A superseded fetch must never re-register itself, so
// fetchItem's own .then skips the re-remember when the cache already
// holds the item (below).
export const rememberItem = (type, id, { title, customFields } = {}) => {
  if (!type || !id) return;
  const key = cacheKey(type, id);
  pending.delete(key);
  const stored = items.get(key) ?? {};
  items.set(key, {
    title: typeof title === "string" && title !== "" ? title : stored.title,
    customFields: customFields ?? stored.customFields,
  });
};

export const rememberTitle = (type, id, title) =>
  rememberItem(type, id, { title });

// One in-flight request per id: concurrent hooks for the same id share it.
const fetchItem = (type, id) => {
  const key = cacheKey(type, id);
  if (!pending.has(key)) {
    pending.set(
      key,
      axios
        .get(itemUrl(type, id), {
          headers: { Accept: "application/vnd.inveniordm.v1+json" },
        })
        .catch((error) => {
          const fallbackUrl = FALLBACK_URLS[type];
          if (!fallbackUrl) throw error;
          return axios.get(fallbackUrl(id));
        })
        .then((response) => {
          const item = extractItem(type, response?.data);
          // The fetch may resolve after a pick already remembered the
          // item: the cache wins and the pending slot must NOT be
          // re-registered (that would resurrect this promise for every
          // later wait on the id and re-deliver it forever).
          const superseded = items.get(key) !== undefined;
          pending.delete(key);
          if (
            !superseded &&
            (item.title !== undefined || item.customFields !== undefined)
          )
            rememberItem(type, id, item);
          return item;
        })
        .catch(() => {
          // A failed lookup shows the id; a later mount retries.
          pending.delete(key);
          return undefined;
        })
    );
  }
  return pending.get(key);
};

// The cached item for a vocabulary id ({ title, customFields }), both
// undefined while the item is not known yet. State is keyed by (type, id):
// on an id change the old id's item is never returned — the cache is read
// synchronously on every render and the state is applied only when its
// key still matches the current props.
export const useVocabularyItem = (type, id) => {
  const key = id ? cacheKey(type, id) : undefined;
  const [state, setState] = useState(() => ({
    key,
    item: key ? items.get(key) : undefined,
  }));

  useEffect(() => {
    if (!id) return undefined;
    const k = cacheKey(type, id);
    const cached = items.get(k);
    if (cached !== undefined) {
      setState({ key: k, item: cached });
      return undefined;
    }
    // No cache entry and no dropped pending fetch: the id is genuinely
    // unknown (a freshly loaded draft), so one GET goes out. A pick
    // never reaches this line — rememberItem cached the item first.
    let cancelled = false;
    fetchItem(type, id).then((fetched) => {
      if (!cancelled && fetched !== undefined)
        setState({ key: k, item: fetched });
    });
    return () => {
      cancelled = true;
    };
  }, [type, id]);

  const item =
    state.key === key ? state.item : key ? items.get(key) : undefined;
  return { title: item?.title, customFields: item?.customFields };
};

// The title for a vocabulary id, or undefined while it is not known yet.
export const useVocabularyTitle = (type, id) =>
  useVocabularyItem(type, id).title;
