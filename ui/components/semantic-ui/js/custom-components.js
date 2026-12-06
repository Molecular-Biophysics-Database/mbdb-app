import "@less/components/custom-components.less";

// Landing page search: the select chooses where the query is sent
const landingSearch = document.getElementById("mbdb-landing-search");
landingSearch?.addEventListener("submit", () => {
  landingSearch.action = landingSearch.querySelector("select").value;
});

// Header side panel on mobile and tablet: burger opens it; close, overlay and Escape close it
const header = document.querySelector(".mbdb-header");
const burger = header?.querySelector(".mbdb-header-burger");
const setMenuOpen = (open) => {
  header.classList.toggle("open", open);
  burger.setAttribute("aria-expanded", open);
  (open ? header.querySelector(".mbdb-header-close") : burger).focus();
};
burger?.addEventListener("click", () => setMenuOpen(true));
header?.querySelector(".mbdb-header-close").addEventListener("click", () => setMenuOpen(false));
header?.querySelector(".mbdb-header-overlay").addEventListener("click", () => setMenuOpen(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && header?.classList.contains("open")) setMenuOpen(false);
});
