/* Shows from Nightdrive (https://loss23.github.io/Nightdrive/), RMP's ticketing app.
   - Nightdrive shows posted by RMP or an RMP artist appear under "Upcoming shows" with a Get tickets button.
   - A show already listed in content.js (same title on the same day) gets a Get tickets button pointing at
     its Nightdrive page instead of a second card.
   Settings are "nightdrive" in config.js. Runs after app.js and reuses its helpers (el, externalLink,
   factList, countdown). If Nightdrive can't be reached, the shows from content.js stay as they are. */
(function () {
  const nd = (window.RMP_CONFIG || {}).nightdrive;
  if (!nd || !nd.site || !nd.projectId) return;
  const site = nd.site.replace(/\/?$/, "/");
  const key = s => String(s || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  // Whose shows count as RMP shows: RMP itself, the artists in content.js, and any extra names in config.js.
  const names = new Set(["RMP", "Remunerative Media Productions", ...(typeof artists !== "undefined" ? artists.map(a => a.name) : []), ...(nd.alsoShow || [])].map(key));
  const ids = new Set(nd.artistIds || []);
  // RMP shows: tagged with the RMP group by a Nightdrive admin, or matched by artist id or name
  const isRmpShow = s => nd.showAll || s.hostGroup === (nd.group || "rmp") || (Array.isArray(s.groups) && s.groups.indexOf(nd.group || "rmp") > -1)
    || (ids.size ? ids.has(s.artistId) : names.has(key(s.artistName)));

  const value = v => v == null ? null : "stringValue" in v ? v.stringValue : "integerValue" in v ? Number(v.integerValue)
    : "doubleValue" in v ? v.doubleValue : "timestampValue" in v ? v.timestampValue : "booleanValue" in v ? v.booleanValue
    : "arrayValue" in v ? (v.arrayValue.values || []).map(value)
    : "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, value(x)])) : null;
  const url = "https://firestore.googleapis.com/v1/projects/" + nd.projectId + "/databases/(default)/documents:runQuery" + (nd.apiKey ? "?key=" + encodeURIComponent(nd.apiKey) : "");
  const body = { structuredQuery: {
    from: [{ collectionId: "shows" }],
    where: { fieldFilter: { field: { fieldPath: "startsAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: new Date(Date.now() - 4 * 3600e3).toISOString() } } },
    orderBy: [{ field: { fieldPath: "startsAt" }, direction: "ASCENDING" }], limit: 200 } };

  const money = c => c ? "$" + (c / 100).toFixed(2).replace(/\.00$/, "") : "Free";
  const ticketHref = s => site + "#/show/" + s.id;
  const sameShow = (a, b) => key(a.title) === key(b.title) && new Date(a.starts).toDateString() === new Date(b.startsAt).toDateString();

  function card(s) {
    const start = new Date(s.startsAt);
    const li = el("li", "", "event nd-event");
    const face = externalLink("", ticketHref(s), "flyer nd-flyer");
    face.setAttribute("aria-label", "Tickets for " + s.title + " on Nightdrive");
    const art = el("div", "", "nd-face");
    const flyer = (s.photoURL && /^(https:\/\/|data:image\/)/.test(s.photoURL)) ? s.photoURL : (nd.flyers || {})[s.id];
    if (flyer) { art.classList.add("has-photo"); addImage(art, flyer, "Flyer for " + s.title); }
    else art.append(el("small", start.toLocaleDateString("en-US", { weekday: "short" })), el("b", String(start.getDate())), el("small", start.toLocaleDateString("en-US", { month: "short" })));
    face.append(art, el("span", "Tickets on Nightdrive"));
    const info = el("div", "", "details"), tags = el("div", "", "tags"), actions = el("div", "", "actions");
    const left = s.capacity ? Math.max(0, s.capacity - (s.sold || 0)) : null;
    tags.append(el("span", s.price ? money(s.price) + " ticket" : "Free with RSVP"));
    if (s.ages === "18+" || s.ages === "21+") tags.append(el("span", s.ages === "21+" ? "21 and over" : "18 and over"));
    if (left === 0) tags.append(el("span", "Sold out"));
    else if (left != null && left <= Math.max(10, s.capacity * 0.1)) tags.append(el("span", left + " left"));
    if (left !== 0) actions.append(externalLink(s.price ? "Get tickets" : "RSVP free", ticketHref(s), "btn"));
    const where = [s.venue, s.address].filter(Boolean).join(", ");
    actions.append(externalLink("Get directions", "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(where), left === 0 ? "btn" : "btn ghost"));
    // a show hosted by a group (like RMP) is billed under the group's name
    info.append(el("p", s.hostName || s.artistName, "nd-artist"), el("h3", s.title));
    if (s.desc) info.append(el("p", s.desc, "sub"));
    info.append(countdown({ starts: start.toISOString(), ends: new Date(start.getTime() + 4 * 3600e3).toISOString() }));
    info.append(factList([["When", start.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })], ["Where", s.venue, s.address]]), tags, actions);
    li.append(face, info);
    return li;
  }

  // Banner at the top of the page for the next RMP show, linking to its Nightdrive tickets.
  function banner(s) {
    if (document.getElementById("ndBanner")) return;
    const start = new Date(s.startsAt), days = Math.round((new Date(start).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
    const when = days <= 0 ? "Tonight" : days === 1 ? "Tomorrow" : days < 7 ? "This " + start.toLocaleDateString("en-US", { weekday: "long" }) : "In " + days + " days";
    const left = s.capacity ? Math.max(0, s.capacity - (s.sold || 0)) : null;
    const a = externalLink("", ticketHref(s), "nd-banner");
    a.id = "ndBanner";
    a.setAttribute("aria-label", "Next RMP show: " + s.title + ". Tickets on Nightdrive");
    const art = el("span", "", "ndb-art");
    const flyer = (s.photoURL && /^(https:\/\/|data:image\/)/.test(s.photoURL)) ? s.photoURL : (nd.flyers || {})[s.id];
    if (flyer) addImage(art, flyer, "");
    else art.append(el("b", String(start.getDate())), el("small", start.toLocaleDateString("en-US", { month: "short" })));
    const text = el("span", "", "ndb-text");
    const kick = el("span", "Next RMP show", "ndb-kick");
    kick.append(el("span", when, "ndb-when"));
    text.append(kick, el("span", s.title, "ndb-title"),
      el("span", start.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) + ", " + start.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + " at " + s.venue + (s.ages === "18+" || s.ages === "21+" ? ", " + s.ages : ""), "ndb-meta"));
    const cta = el("span", left === 0 ? "Sold out, see details" : s.price ? "Get tickets, " + money(s.price) : "RSVP free", "btn ndb-btn");
    a.append(art, text, cta);
    const main = document.querySelector("main");
    main.prepend(a);
    const flash = $("flash");
    if (flash) flash.hidden = true; // the banner replaces the small "Next show" link
  }

  // ---------- merch from RMP's group page on Nightdrive ----------
  // The group's Shopify store (if connected there) feeds the Shopify grid and cart; items listed on Nightdrive
  // for the group show as cards that open the group page to buy. config.js shopify, if filled in, wins.
  const docsBase = "https://firestore.googleapis.com/v1/projects/" + nd.projectId + "/databases/(default)/documents";
  const keyQ = nd.apiKey ? "?key=" + encodeURIComponent(nd.apiKey) : "";
  const groupId = nd.group || "rmp", groupHref = site + "#/group/" + groupId;
  function merchCard(m) {
    const c = el("div", "", "card nd-merch");
    if (m.photoURL && /^(https:\/\/|data:image\/)/.test(m.photoURL)) { const i = el("img", "", "shot"); i.src = m.photoURL; i.alt = m.name; i.loading = "lazy"; c.append(i); }
    else c.append(el("div", m.name.slice(0, 1), "art nd-initial"));
    c.append(el("h3", m.name), el("p", money(m.price)));
    if (m.sizes && m.sizes.length) c.append(el("p", "Sizes: " + m.sizes.join(", "), "sub"));
    const out = m.stock != null && Number(m.stock) <= 0;
    c.append(out ? Object.assign(el("button", "Sold out"), { disabled: true }) : externalLink("Buy on Nightdrive", groupHref, "btn"));
    return c;
  }
  Promise.all([
    fetch(docsBase + "/groups/" + groupId + keyQ).then(r => r.ok ? r.json() : null).catch(() => null),
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: "merch" }], where: { fieldFilter: { field: { fieldPath: "groupId" }, op: "EQUAL", value: { stringValue: groupId } } }, limit: 48 } }) })
      .then(r => r.ok ? r.json() : []).catch(() => []),
  ]).then(([g, rows]) => {
    const group = g && g.fields ? Object.fromEntries(Object.entries(g.fields).map(([k, x]) => [k, value(x)])) : {};
    const shop = group.shopify || {};
    const own = ((window.RMP_CONFIG || {}).shopify || {}).domain;
    const usingShop = !own && shop.domain && shop.token && window.RMPShop;
    if (usingShop) window.RMPShop.start({ domain: shop.domain, publicToken: shop.token, collection: shop.collection || "" });
    const items = (rows || []).filter(r => r.document).map(r => {
      const f = r.document.fields || {}, o = { id: r.document.name.split("/").pop() };
      for (const k in f) o[k] = value(f[k]);
      return o;
    }).filter(m => m.active !== false && m.name);
    if (!items.length) return;
    const list = $("merchList"), note = $("merchNote");
    if (usingShop || own) {
      // Shopify products fill the main grid; Nightdrive items get their own row underneath
      const extra = el("div", "", "grid nd-merchgrid");
      extra.setAttribute("aria-label", "More merch on Nightdrive");
      items.forEach(m => extra.append(merchCard(m)));
      list.after(extra);
    } else {
      list.textContent = "";
      items.forEach(m => list.append(merchCard(m)));
      note.textContent = "Checkout is on Nightdrive, RMP’s ticket and merch app.";
    }
  });

  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then(r => r.ok ? r.json() : Promise.reject(new Error("Nightdrive returned " + r.status)))
    .then(rows => {
      const list = rows.filter(r => r.document).map(r => {
        const f = r.document.fields || {}, out = { id: r.document.name.split("/").pop() };
        for (const k in f) out[k] = value(f[k]);
        return out;
      }).filter(s => s.status !== "cancelled" && isRmpShow(s));
      if (!list.length) return;
      banner(list[0]);
      const ul = $("showList"), cards = [...ul.children];
      const listed = typeof upcoming !== "undefined" ? upcoming : [];
      let added = 0;
      list.forEach(s => {
        const i = listed.findIndex(st => sameShow(st, s));
        if (i >= 0 && cards[i]) {
          // already on the page from content.js: point its tickets at Nightdrive
          const actions = cards[i].querySelector(".actions");
          if (actions && !actions.querySelector(".nd-tix")) {
            actions.querySelector(".btn:not(.ghost)")?.classList.add("ghost");
            const a = externalLink("Get tickets", ticketHref(s), "btn nd-tix");
            actions.prepend(a);
          }
          return;
        }
        if (!added++) ul.querySelector("li.empty")?.remove();
        ul.append(card(s));
      });
      const next = list[0], flash = $("flash");
      if (flash && !document.getElementById("ndBanner") && (flash.hidden || (listed[0] && Date.parse(listed[0].starts) > Date.parse(next.startsAt)))) {
        flash.textContent = "Next show: " + new Date(next.startsAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " · " + next.title + " →";
        flash.hidden = false;
      }
    })
    .catch(err => console.info("Nightdrive shows unavailable:", err.message));
})();
