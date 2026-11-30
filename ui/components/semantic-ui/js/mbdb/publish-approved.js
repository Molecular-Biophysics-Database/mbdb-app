import axios from "axios";

const http = axios.create({
  withCredentials: true,
  xsrfCookieName: "csrftoken",
  xsrfHeaderName: "X-CSRFToken",
  headers: { "Content-Type": "application/json" },
});

// the owner's requests on an accepted draft: publish it, or return it to draft
for (const form of document.querySelectorAll(".mbdb-request-form")) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    const error = form.querySelector("[role=alert]");
    button.disabled = true;
    error.hidden = true;
    try {
      const created = await http.post(form.dataset.createUrl, {});
      await http.post(created.data.links.actions.submit, {});
      window.location.assign(form.dataset.nextUrl);
    } catch (e) {
      console.error("Error submitting the request", e);
      error.hidden = false;
      button.disabled = false;
    }
  });
}
