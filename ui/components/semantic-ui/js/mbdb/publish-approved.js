import axios from "axios";

const http = axios.create({
  withCredentials: true,
  xsrfCookieName: "csrftoken",
  xsrfHeaderName: "X-CSRFToken",
  headers: { "Content-Type": "application/json" },
});

// the owner's requests: publish an accepted draft, return it to draft, or delete a published record;
// the form's named fields are the request payload
for (const form of document.querySelectorAll(".mbdb-request-form")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const error = form.querySelector("[role=alert]");
    button.disabled = true;
    error.hidden = true;
    try {
      const payload = Object.fromEntries(new FormData(form));
      const created = await http.post(form.dataset.createUrl, Object.keys(payload).length ? { payload } : {});
      await http.post(created.data.links.actions.submit, {});
      if (form.dataset.nextUrl) window.location.assign(form.dataset.nextUrl);
      else window.location.reload();
    } catch (e) {
      console.error("Error submitting the request", e);
      error.hidden = false;
      button.disabled = false;
    }
  });
}

for (const button of document.querySelectorAll("[data-open-dialog]")) {
  button.addEventListener("click", () => document.getElementById(button.dataset.openDialog).showModal());
}
for (const button of document.querySelectorAll("[data-close-dialog]")) {
  button.addEventListener("click", () => button.closest("dialog").close());
}
