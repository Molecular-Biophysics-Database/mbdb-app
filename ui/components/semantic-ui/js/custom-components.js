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

// Supported methods page opened from a landing page card (?method=MST): start at the top, then glide
// to the method. Not a #MST link: the browser would jump there before any script could animate it.
const methodSection = document.getElementById(
  new URLSearchParams(window.location.search).get("method")
);
if (methodSection?.parentElement.matches(".mbdb-supported-methods")) {
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  window.addEventListener("load", () =>
    methodSection.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })
  );
}
