import React from "react";
import PropTypes from "prop-types";
import deburrText from "lodash/deburr";
import escapeRegExp from "lodash/escapeRegExp";
import { Dropdown as SemanticDropdown } from "semantic-ui-react";

// "*" or only spaces typed into a field with choices lists all of them
export const isShowAllQuery = (query) => /^\s*\*?\s*$/.test(query ?? "");

// Semantic's own filter for search={true} (Dropdown.getMenuOptions)
const textFilter = (deburr) => (options, query) => {
  const strip = (text) => (deburr ? deburrText(text) : text);
  const re = new RegExp(escapeRegExp(strip(query)), "i");
  return options.filter((option) => re.test(strip(option.text)));
};

// Semantic's Dropdown, whose search shows every option for "*" or spaces
export const Dropdown = ({ search, deburr, ...props }) => {
  const filter =
    typeof search === "function" ? search : search && textFilter(deburr);
  return (
    <SemanticDropdown
      {...props}
      deburr={deburr}
      search={
        filter
          ? (options, query) =>
              isShowAllQuery(query) ? options : filter(options, query)
          : search
      }
    />
  );
};
Dropdown.propTypes = {
  search: PropTypes.oneOfType([PropTypes.bool, PropTypes.func]),
  deburr: PropTypes.bool,
};
// its parts: Dropdown.Menu, Dropdown.Item, ...
["Divider", "Header", "Item", "Menu", "SearchInput", "Text"].forEach((part) => {
  Dropdown[part] = SemanticDropdown[part];
});
