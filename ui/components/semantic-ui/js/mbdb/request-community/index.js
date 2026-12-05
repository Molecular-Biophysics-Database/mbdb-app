import React from "react";
import ReactDOM from "react-dom";
import { InstitutionField } from "./InstitutionField";

const root = document.getElementById("institution-picker");
if (root) {
  const nameInput = document.getElementById("institution");
  const idInput = document.getElementById("institution_id");
  ReactDOM.render(
    <InstitutionField
      initialName={nameInput.value}
      initialId={idInput.value}
      nameInput={nameInput}
      idInput={idInput}
    />,
    root
  );
}
