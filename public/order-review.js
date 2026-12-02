// The page a review request links to (/order-review/#r=<token>), on the shop's own website. It reads the token from
// the address (and takes it out of the address at once), loads what the buyer bought, and posts their reviews through
// the website's own server (/api/order-review/..., scripts/commerce/review-runtime.mjs). With &stop=1 it offers a button
// that stops the shop's review requests; opening the link alone never does, since mail programs open links to check them.
(() => {
  const root = document.querySelector("[data-ww-review]");
  if (!root) return;
  const fromLink = new URLSearchParams(location.hash.slice(1));
  let token = /^[0-9a-f]{64}$/.test(fromLink.get("r") || "") ? fromLink.get("r") : "";
  let stopping = fromLink.get("stop") === "1";
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  // A reload of this tab keeps working once the token is out of the address.
  try {
    if (token) sessionStorage.setItem("ww-review", JSON.stringify({ token, stopping }));
    else ({ token = "", stopping = false } = JSON.parse(sessionStorage.getItem("ww-review") || "{}"));
  } catch { /* storage may be unavailable */ }

  const node = (tag, text = "", props = {}) => {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    for (const [key, value] of Object.entries(props)) {
      if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
      else if (value === true) element.setAttribute(key, "");
      else if (value !== false && value != null) element.setAttribute(key, value);
    }
    return element;
  };
  const show = (...children) => { root.replaceChildren(...children.filter(Boolean)); };
  const message = (text, error = false) => node("p", text, { role: error ? "alert" : "status" });
  async function api(action, body = {}) {
    const response = await fetch("/api/order-review/" + action, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { status: response.status });
    return data;
  }
  const storeLink = () => { const line = node("p"); line.append(node("a", "Visit the store", { href: "/shop/" })); return line; };

  function unavailable(text) {
    show(node("h1", "Review your order"), message(text, true), storeLink());
  }

  function stopView(shop) {
    const button = node("button", "Stop review requests", { type: "button", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api("stop");
        try { sessionStorage.removeItem("ww-review"); } catch { /* ignore */ }
        show(node("h1", "Review requests stopped"), message(`${shop} won't ask you for reviews again.`), storeLink());
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; }
    });
    show(node("h1", "Stop review requests?"), node("p", `${shop} asks each buyer once for a review of what they bought. Press the button and ${shop} won't ask you again.`), button, status);
  }

  // Five stars as radio buttons: the arrow keys move between them, and each says its number.
  function starPicker(product, index, chosen) {
    const fieldset = node("fieldset", "", { class: "ww-review-stars" });
    // "Your rating" under the product's own heading; a screen reader hears which product, as the stars have no heading.
    const legend = node("legend", "Your rating");
    legend.append(node("span", ` for ${product.title}`, { class: "ww-review-hidden" }));
    fieldset.append(legend);
    const row = node("div", "", { class: "ww-review-star-row" });
    const said = node("span", "", { class: "ww-review-star-words", "aria-hidden": "true" });
    const labels = [];
    const paint = (value) => {
      labels.forEach((label, at) => label.classList.toggle("on", at < value));
      said.textContent = value ? `${value} out of 5` : "Not rated";
    };
    for (let value = 1; value <= 5; value += 1) {
      const input = node("input", "", { type: "radio", name: `rating-${index}`, value: String(value), id: `rating-${index}-${value}`, checked: chosen === value });
      const label = node("label", "", { for: input.id });
      label.append(node("span", "★", { "aria-hidden": "true" }), node("span", value === 1 ? "1 star" : `${value} stars`, { class: "ww-review-hidden" }));
      input.addEventListener("change", () => paint(value));
      labels.push(label);
      row.append(input, label);
    }
    fieldset.append(row, said);
    paint(chosen || 0);
    return fieldset;
  }

  function formView(data) {
    const form = node("form", "", { class: "ww-review-form", novalidate: true });
    const sections = data.products.map((product, index) => {
      const section = node("section", "", { class: "ww-review-product", "aria-labelledby": `product-${index}` });
      const head = node("div", "", { class: "ww-review-product-head" });
      if (product.image) head.append(node("img", "", { src: product.image, alt: "", width: "72", height: "72", loading: "lazy" }));
      head.append(node("h2", product.title, { id: `product-${index}` }));
      const title = node("input", "", { type: "text", name: `title-${index}`, maxlength: "150", autocomplete: "off", value: product.review?.title || "" });
      const words = node("textarea", "", { name: `body-${index}`, maxlength: "5000", rows: "4" });
      words.value = product.review?.body || "";
      const titleLabel = node("label", "Headline (optional)"); titleLabel.append(title);
      const wordsLabel = node("label", "Your review (optional)"); wordsLabel.append(words);
      section.append(head, starPicker(product, index, product.review?.rating || 0), titleLabel, wordsLabel);
      return section;
    });
    const name = node("input", "", { type: "text", name: "name", maxlength: "60", autocomplete: "name", value: data.name || "" });
    const nameLabel = node("label", "Your name as it shows"); nameLabel.append(name);
    const already = data.products.some((product) => product.review);
    const button = node("button", already ? "Save changes" : data.products.length > 1 ? "Post your reviews" : "Post your review", { type: "submit", class: "ww-review-primary" });
    const status = node("p", "", { role: "status" });
    form.append(...sections, nameLabel,
      node("p", "Leave the name empty to show “A customer”.", { class: "ww-review-help" }),
      node("p", `Your stars, words and name show on ${data.shop}'s website, marked “Verified buyer”. Your email address is never shown. A product you don't rate isn't reviewed.`, { class: "ww-review-help" }),
      button, status);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const reviews = data.products.map((product, index) => ({
        key: product.key, rating: Number(form.querySelector(`input[name="rating-${index}"]:checked`)?.value || 0),
        title: form.elements[`title-${index}`].value, body: form.elements[`body-${index}`].value
      })).filter((review) => review.rating);
      if (!reviews.length) { status.textContent = "Choose the stars for at least one product."; status.setAttribute("role", "alert"); form.querySelector('input[type="radio"]')?.focus(); return; }
      button.disabled = true; status.setAttribute("role", "status"); status.textContent = "Saving…";
      try {
        const result = await api("save", { reviews, name: name.value });
        doneView(data, result);
      } catch (error) { status.textContent = error.message; status.setAttribute("role", "alert"); button.disabled = false; }
    });
    show(node("h1", "Review your order"), node("p", `Thank you for buying from ${data.shop}. Tell other shoppers what you think: honest reviews are welcome, good or bad.`), form,
      node("p", `You can come back to this page from the email to change what you wrote until ${new Date(data.until).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.`, { class: "ww-review-help" }));
  }

  function doneView(data, result) {
    const list = node("ul", "", { class: "ww-review-done" });
    for (const page of result.pages || []) {
      const item = node("li");
      item.append(node("a", `See your review of ${page.title}`, { href: page.key }));
      list.append(item);
    }
    const heading = node("h1", "Thank you", { tabindex: "-1" });
    show(heading, message(result.created ? `Your ${result.pages.length > 1 ? "reviews are" : "review is"} on ${data.shop}'s website now.` : `Your ${result.pages.length > 1 ? "reviews are" : "review is"} updated.`), list,
      node("p", "You can change what you wrote from the same link in your email.", { class: "ww-review-help" }));
    heading.focus();
  }

  if (!token) { unavailable("Open this page from the link in the email you were sent."); return; }
  api("load").then((data) => {
    if (stopping) stopView(data.shop);
    else if (!data.products?.length) unavailable("There is nothing left to review from this order.");
    else formView(data);
  }).catch((error) => unavailable(error.message));
})();
