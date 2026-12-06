// The funding references between the record and invenio's funding field
// (FundingReferences.jsx). The record stores RDM's funding: a custom award's
// title is a multilingual {en: ...} and its link an identifier {scheme: "url"};
// the field edits the title as a string and the link as `url`, as invenio-app-rdm's
// own deposit serializer converts them. A picked award is stored by its id
// (the server keeps only the id, common/vocabularies.py AutoCreateFundingSchema),
// its other keys are for the field's cards only. Records imported from rdm12
// (common/samples/convert_production.py) have the same shape.

const titleText = (title) =>
  title && typeof title === "object"
    ? title.en ?? Object.values(title).find(Boolean)
    : title;

// record -> form
export const fundingToForm = (references) =>
  Array.isArray(references)
    ? references.map((reference) => {
        if (!reference?.award) return reference;
        const { title, identifiers, ...award } = reference.award;
        const url = (identifiers ?? []).find(
          (i) => i?.scheme === "url"
        )?.identifier;
        const others = (identifiers ?? []).filter((i) => i?.scheme !== "url");
        return {
          ...reference,
          award: {
            ...award,
            ...(title !== undefined && { title: titleText(title) }),
            ...(url && { url }),
            ...(others.length > 0 && { identifiers: others }),
          },
        };
      })
    : references;

// form -> record
export const fundingFromForm = (references) =>
  Array.isArray(references)
    ? references.map((reference) => {
        if (!reference?.award) return reference;
        const { title, url, ...award } = reference.award;
        if (award.id) {
          // a picked award: the server reads only its id
          return { ...reference, award: { id: award.id } };
        }
        const identifiers = [
          ...(award.identifiers ?? []),
          ...(url ? [{ scheme: "url", identifier: url }] : []),
        ];
        return {
          ...reference,
          award: {
            ...award,
            ...(title && {
              title: typeof title === "string" ? { en: title } : title,
            }),
            ...(identifiers.length > 0 && { identifiers }),
          },
        };
      })
    : references;
