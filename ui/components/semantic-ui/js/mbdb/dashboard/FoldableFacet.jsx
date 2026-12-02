import React from "react";
import PropTypes from "prop-types";
import { FoldableBucketAggregationElement } from "@js/oarepo_ui/search";

// react-searchkit passes no containerCmp for a facet without values; the foldable
// element would still render its header, so method-specific facets of other methods
// would sit empty in the side panel
export const FoldableFacet = (props) =>
  props.containerCmp ? <FoldableBucketAggregationElement {...props} /> : null;

FoldableFacet.propTypes = {
  containerCmp: PropTypes.node,
};
