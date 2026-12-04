import React from "react";
import { useSelector } from "react-redux";

// The work community of the draft (common/workflows/community.py), from RDM's deposit state
export const CommunityLabel = () => {
  const community = useSelector(
    (state) => state.deposit.editorState?.selectedCommunity
  );
  const title = community?.metadata?.title;
  if (!title) return null;
  return (
    <a className="ui label mbdb-form-community" href={`/communities/${community.slug}`}>
      Community: {title}
    </a>
  );
};
