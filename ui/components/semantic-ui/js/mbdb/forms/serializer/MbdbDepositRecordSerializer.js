import cloneDeep from "lodash/cloneDeep";
import get from "lodash/get";
import set from "lodash/set";
import {
  EmptyDepositRecordSerializer,
  OARepoDepositSerializer,
} from "@js/oarepo_ui/api";
import { ensureEntityIds } from "@js/mbdb/forms/building-blocks/DefaultsAndIds";
import { ENTITIES_OF_INTEREST_PATH } from "@js/mbdb/forms/sections/EntitiesOfInterest/path";
import { FUNDING_REFERENCES_PATH } from "@js/mbdb/forms/sections/RecordInformation/path";
import {
  fundingFromForm,
  fundingToForm,
} from "@js/mbdb/forms/sections/RecordInformation/fundingValues";

// Used only for its cleanup helpers (drops "__key", null, "", [] and {}).
const cleaner = new OARepoDepositSerializer([], ["__key"]);

/**
 * EmptyDepositRecordSerializer sends metadata as-is, including empty values.
 * The model has `minItems: 1` on many optional arrays, so empty values must be
 * removed before sending, otherwise the server rejects the draft.
 */
export class MbdbDepositRecordSerializer extends EmptyDepositRecordSerializer {
  serialize(record) {
    const serialized = super.serialize(record);
    // invenio's funding field edits a custom award's title and link in its own
    // shape (RecordInformation/fundingValues.js)
    const funding = get(serialized, FUNDING_REFERENCES_PATH);
    if (funding)
      set(serialized, FUNDING_REFERENCES_PATH, fundingFromForm(funding));
    if (serialized.metadata) {
      // metadata.title is synthetic (models/synthetic.py: added to the UI JSON
      // for the administration), not a model field: sent back, it is refused
      // as "Unknown field"
      // eslint-disable-next-line no-unused-vars
      const { title, ...metadata } = serialized.metadata;
      serialized.metadata = cleaner.serialize(metadata);
    }
    // The empty record's `parent` is a schema skeleton of "" values
    // (communities.default, workflow, review, ...). Sent as-is, the server
    // resolves community "" and rejects workflow "". Without it, the draft
    // gets the default (individual) workflow and needs no community.
    if (serialized.parent) {
      const parent = cleaner.serialize(serialized.parent);
      if (Object.keys(parent).length > 0) {
        serialized.parent = parent;
      } else {
        delete serialized.parent;
      }
    }
    return serialized;
  }

  /**
   * The load path, before Formik sees the record. Old records may have
   * entities without an `id` (`id` is not required by the model but the server
   * rejects an entity without one), so give each one an id here — the one
   * place with no value-writing effect (design EntitiesOfInterest.md,
   * "Legacy entities without id"). Returns the (deep-cloned) record
   * unchanged, without a second clone, when nothing needs an id.
   */
  deserialize(record) {
    const deserialized = super.deserialize(record);
    const entities = get(deserialized, ENTITIES_OF_INTEREST_PATH);
    const ensured = ensureEntityIds(entities);
    const funding = get(deserialized, FUNDING_REFERENCES_PATH);
    if (ensured === entities && !funding) return deserialized;
    // copy the paths so the input record is not mutated
    const next = cloneDeep(deserialized);
    if (ensured !== entities) set(next, ENTITIES_OF_INTEREST_PATH, ensured);
    // the funding field's shape (RecordInformation/fundingValues.js)
    if (funding) set(next, FUNDING_REFERENCES_PATH, fundingToForm(funding));
    return next;
  }
}
