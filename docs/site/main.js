// Owner settings. Paste a download or contact address to show the "Get Research Desk" buttons.
const LINKS = { getIt: "https://github.com/Moha279/researchDesk" };

{
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
  const lerp = (a, b, t) => a + (b - a) * t;
  const make = (cls, tag = "div") => Object.assign(document.createElement(tag), { className: cls });
  root.classList.add("js");

  if (LINKS.getIt) for (const a of $$(".get")) { a.href = LINKS.getIt; a.hidden = false; }

  // The film needs room for one full scene. Without it the page is a plain, complete page.
  const film = !calm && innerHeight >= 560 && !!(window.gsap && window.ScrollTrigger && window.Matter);
  const mode = () => (innerWidth >= 1000 && innerWidth > innerHeight ? "wide" : "tall");
  const wide = mode() === "wide";
  if (film) {
    root.classList.add("film", mode());
    // shortcut: crossing between the two layouts reloads the page, rebuild in place if visitors ever resize a lot.
    addEventListener("resize", () => { if (mode() !== (wide ? "wide" : "tall")) location.reload(); });
  }

  /* ---------- the clean store at the end is the first one without its stickers ---------- */
  const clean = $(".store").cloneNode(true);
  clean.removeAttribute("id");
  clean.removeAttribute("aria-label");
  for (const s of $$(".slot", clean)) s.remove();
  $(".again").append(clean);

  /* ---------- calculator: the same sums as src/shared/margins.ts in the app ---------- */
  const round2 = (n) => Math.round(n * 100) / 100;
  const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
  const usd = (n) => money.format(n);
  const FIXED = { shippingCharged: 4.99, extraUnitShipping: 1.5, feePercent: 2.9, feeFixed: 0.3, freeShippingOver: 50 };
  const buildOptions = (price) => [
    { label: "1 unit", quantity: 1, price },
    { label: "Subscribe & save (-20%)", quantity: 1, price: round2(price * (1 - 20 / 100)) },
    { label: "2-Pack (-12%)", quantity: 2, price: round2(price * 2 * (1 - 12 / 100)) },
    { label: "3-Pack (-20%)", quantity: 3, price: round2(price * 3 * (1 - 20 / 100)) },
  ];
  const margins = (price, unitCost, shippingCost) => buildOptions(price).map((o) => {
    const revenue = round2(o.price + (o.price >= FIXED.freeShippingOver ? 0 : FIXED.shippingCharged));
    const cogs = round2(unitCost * o.quantity);
    const parcel = round2(shippingCost + (o.quantity - 1) * FIXED.extraUnitShipping);
    const paymentFee = round2(revenue * (FIXED.feePercent / 100) + FIXED.feeFixed);
    const profit = round2(revenue - round2(cogs + parcel + paymentFee));
    return { ...o, revenue, cogs, parcel, paymentFee, profit,
      marginPercent: Math.round((profit / revenue) * 100),
      breakEvenCpa: profit,
      breakEvenRoas: profit > 0 ? round2(o.price / profit) : null };
  });

  const KEYS = ["unit", "ship", "fee", "ads", "keep"];
  const dials = { price: $("#c-price"), unit: $("#c-unit"), ship: $("#c-ship"), ads: $("#c-ads") };
  const fill = (input) => input.style.setProperty("--p", ((input.value - input.min) / (input.max - input.min)) * 100 + "%");
  const slab = $("#slab"), keyEls = $$(".key li"), keyNames = keyEls.map((li) => li.textContent);
  slab.innerHTML = KEYS.map((k) => `<div class="piece"><i class="k-${k}"></i></div>`).join("") + `<div class="whole"><span>The buyer pays</span><b></b></div>
    <svg class="blade" viewBox="0 0 48 120"><path d="M14 2h20q5 0 5 5v58H9V7q0-5 5-5z" fill="#0f172a"/><path d="M15 12h18v5H15zm0 11h18v5H15z" fill="#10b981"/><path d="M13 65h22v36L24 118 13 101z" fill="#b4bfcd"/><path d="M24 65h11v36L24 118z" fill="#8593a8"/></svg>`;
  const pieces = $$(".piece", slab), whole = $(".whole", slab), blade = $(".blade", slab);
  const rowsBox = $("#rows");
  rowsBox.innerHTML = buildOptions(39).map(() => `<div class="row"><h3></h3><p class="keep"></p>
    <div class="stripe" aria-hidden="true">${KEYS.map((k) => `<i class="k-${k}"></i>`).join("")}</div><small></small></div>`).join("");
  const rowEls = $$(".row", rowsBox).map((el) => ({ el, h3: $("h3", el), keep: $(".keep", el), small: $("small", el), bars: $$("i", el) }));

  // Every bar is what the buyer pays, cut in the order it is spent. A loss makes the bar longer than the payment.
  const shares = (r, ads) => {
    const left = Math.max(0, r.profit);
    const parts = [r.cogs, r.parcel, r.paymentFee, Math.min(ads, left), Math.max(0, r.profit - ads)];
    const sum = parts.reduce((a, b) => a + b, 0) || 1;
    return parts.map((p) => p / sum);
  };
  let cuts = 4, single = [0.2, 0.2, 0.2, 0.2, 0.2];

  // c runs from 0 (one slab) to 4 (four cuts made).
  function drawCut(c) {
    cuts = c;
    const at = [0];
    single.forEach((s, i) => at.push(at[i] + s));
    const open = [0, 1, 2, 3].map((j) => clamp((c - j - 0.45) / 0.4));
    const done = [0, 1, 2, 3].filter((j) => c > j + 0.45).length;
    let gap = 0;
    pieces.forEach((el, i) => {
      const o = i < 4 ? open[i] : open[3], hop = i < 4 ? Math.sin(Math.PI * o) : 0;
      const mid = (at[i] + at[i + 1]) * 50;
      el.style.transformOrigin = `${mid}% 100%`;
      el.style.transform = `translate(${gap}px,${-22 * hop}px) rotate(${-5 * hop}deg)`;
      el.style.visibility = i < done || done === 4 ? "visible" : "hidden";
      el.firstChild.style.transform = `translateX(${at[i] * 100}%) scaleX(${single[i]})`;
      keyEls[i].classList.toggle("off", !(i < done || done === 4));
      if (i < 4) gap += 6 * open[i];
    });
    whole.style.visibility = done === 4 ? "hidden" : "visible";
    whole.style.clipPath = done ? `inset(0 0 0 calc(${at[done] * 100}% + ${gap - at[done] * 24}px))` : "none";
    const k = Math.min(3, Math.floor(c)), f = c - k;
    const x = lerp(k ? at[k] : at[1], at[k + 1], clamp(f / 0.3));
    const y = f < 0.3 ? 0 : f < 0.45 ? (f - 0.3) / 0.15 : 1 - clamp((f - 0.55) / 0.4);
    blade.style.visibility = c > 0.02 && c < 3.98 ? "visible" : "hidden";
    blade.style.transform = `translate(${x * (slab.clientWidth - 24) + k * 6}px,${y * 106}px) rotate(${6 * (1 - y)}deg)`;
  }

  function drawPrices() {
    const [price, unit, ship, ads] = Object.values(dials).map((d) => Number(d.value));
    for (const d of Object.values(dials)) { fill(d); $(`output[for=${d.id}]`).textContent = usd(Number(d.value)); }
    const rows = margins(price, unit, ship);
    rows.forEach((r, i) => {
      const el = rowEls[i];
      const after = round2(r.profit - ads);
      const sp = document.createElement("span");
      sp.textContent = usd(r.price);
      el.h3.replaceChildren(`${r.label} `, sp);
      el.keep.textContent = (after < 0 ? "-" : "+") + usd(Math.abs(after));
      el.keep.classList.toggle("minus", after < 0);
      let x = 0;
      shares(r, ads).forEach((s, k) => { el.bars[k].style.transform = `translateX(${x * 100}%) scaleX(${s})`; x += s; });
      el.small.textContent = r.profit > 0
        ? `Pay up to ${usd(r.breakEvenCpa)} for this sale. That is ${r.marginPercent}% of what the buyer pays, and a break-even ROAS of ${r.breakEvenRoas.toFixed(2)}.`
        : `This loses ${usd(-r.profit)} before you pay for a single ad.`;
    });
    const one = rows[0], oneAfter = round2(one.profit - ads);
    single = shares(one, ads);
    $("b", whole).textContent = usd(one.revenue);
    [one.cogs, one.parcel, one.paymentFee, ads, oneAfter].forEach((v, i) => {
      const b = document.createElement("b");
      b.textContent = `${v < 0 ? "-" : ""}${usd(Math.abs(v))}`;
      keyEls[i].replaceChildren(`${keyNames[i]} `, b);
    });
    drawCut(cuts);
    const best = rows.reduce((a, b) => (b.profit > a.profit ? b : a));
    const name = best.label.replace(/\s*\(-\d+%\)$/, "");
    const reading = $("#reading");
    const gain = round2(best.profit - ads);
    reading.classList.toggle("bad", gain <= 0);
    reading.textContent = best.profit <= 0
      ? "Every option loses money before ads. Raise the price, or lower the product and shipping costs."
      : gain <= 0
        ? `At ${usd(ads)} an ad sale, no option keeps money. The ${name} comes closest: it can carry ${usd(best.profit)}.`
        : `Sell the ${name} first. At ${usd(ads)} an ad sale it keeps ${usd(gain)}, the most of the four.`;
  }
  let cutByHand = false;
  $("#dials").addEventListener("input", () => { cutByHand = true; cuts = 4; drawPrices(); });
  $("#dials").addEventListener("submit", (e) => e.preventDefault());
  drawPrices();

  /* ---------- the shelf ---------- */
  const bands = $$("#gaps thead th").map((t) => t.textContent);
  const say = $("#say");
  const cells = [];
  const PAINT = ["#ff3d60", "#ff8fa3", "#ffd84d", "#8fa8ff", "#c9d6ff"];
  $$("#grid tr").forEach((tr, r) => {
    const form = $("th", tr).textContent;
    const row = $$("td", tr).map((td, c) => {
      const n = Number(td.textContent);
      const b = make("cell" + (n ? "" : " open"), "button");
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", `${form}, ${bands[c]}: ${n ? n + (n === 1 ? " store" : " stores") : "empty"}`);
      // Moonfern's own bottle stands with the capsules at $35 to $50.
      const sym = `#p-${form.toLowerCase().replace(/[^a-z0-9-]/g, "")}`;
      const icons = Array.from({ length: n }, (_, i) => {
        if (r === 0 && c === 2 && i === 1 && film) return make("moon", "span");
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "prod");
        svg.setAttribute("aria-hidden", "true");
        svg.style.setProperty("--b", r === 0 && c === 2 && i === 1 ? "#3d3bd1" : PAINT[(r * 2 + c + i * 3) % 5]);
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", sym);
        svg.append(use);
        return svg;
      });
      b.replaceChildren(...icons);
      td.replaceChildren(b);
      const ticket = make("ticket", "span");
      ticket.ariaHidden = "true";
      ticket.textContent = bands[c];
      td.append(ticket);
      cells.push(b);
      return n;
    });
    $$("button", tr).forEach((b, c) => b.addEventListener("click", () => {
      for (const o of cells) o.setAttribute("aria-pressed", String(o === b));
      const total = row.reduce((a, n) => a + n, 0);
      const elsewhere = row.map((n, k) => (n ? `${bands[k]} (${n})` : "")).filter(Boolean).join(", ");
      const title = document.createElement("b");
      title.textContent = `${form} at ${bands[c]}`;
      say.replaceChildren(title, row[c]
        ? `${row[c]} of ${total} ${form.toLowerCase()} ${total === 1 ? "store sells" : "stores sell"} here. You would compete with ${row[c] === 1 ? "it" : "them"} on price and proof.`
        : `Nobody here. ${form} stores sit at ${elsewhere}. That can mean room, or no demand. Check search volume and ads first.`);
    }));
  });

  /* ---------- split-flap price labels ---------- */
  const flapHalf = (cls, ch) => { const u = make(cls, "u"); u.textContent = ch; return u; };
  const leaf = (ch) => { const s = make(ch === "%" ? "leaf broad" : "leaf", "span"); s.replaceChildren(flapHalf("up", ch), flapHalf("dn", ch)); s.dataset.ch = ch; return s; };
  function turnLeaf(el, ch, wait) {
    if (el.dataset.ch === ch) return;
    const flat = () => { el.replaceChildren(flapHalf("up", el.dataset.ch), flapHalf("dn", el.dataset.ch)); };
    const old = el.dataset.ch;
    el.dataset.ch = ch;
    el.replaceChildren(flapHalf("up", ch), flapHalf("dn", old), flapHalf("dn", ch), flapHalf("up", old));
    const [, , down, up] = el.children;
    if (calm || wait < 0) { flat(); return; }
    up.animate([{ transform: "rotateX(0)" }, { transform: "rotateX(-90deg)" }], { duration: 150, delay: wait, easing: "ease-in", fill: "both" });
    down.animate([{ transform: "rotateX(90deg)" }, { transform: "rotateX(0)" }], { duration: 190, delay: wait + 150, easing: "cubic-bezier(.3,1.5,.6,1)", fill: "both" }).onfinish = () => { if (el.contains(down)) flat(); };
  }
  const flaps = $$(".flap").map((el) => {
    const next = el.textContent, old = el.dataset.old;
    el.setAttribute("aria-hidden", "true");
    el.replaceChildren(...[...next].map(leaf));
    return { el, next, old, day: Number(el.dataset.day) };
  });

  /* ---------- a week at Moonfern ---------- */
  const day = $("#day");
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  function drawDay(quiet) {
    const d = Number(day.value);
    fill(day);
    day.setAttribute("aria-valuetext", names[d]);
    $$(".days li").forEach((li, i) => li.classList.toggle("on", i === d));
    for (const f of flaps) [...(f.day <= d ? f.next : f.old)].forEach((ch, i) => turnLeaf(f.el.children[i], ch, quiet === true ? -1 : i * 70));
    for (const s of $$(".late")) s.classList.toggle("off", Number(s.dataset.day) > d);
    const seen = $$("#log li").filter((li) => {
      const on = Number(li.dataset.day) <= d;
      li.classList.toggle("off", !on);
      return on;
    }).length;
    $("#count").textContent = seen ? `${seen} ${seen === 1 ? "change" : "changes"} by ${names[d]}` : "No changes yet";
  }
  drawDay();
  day.addEventListener("input", drawDay);

  /* ---------- the rail of questions ---------- */
  const rail = $("#qrail");
  if (film) {
    $(".qbtns").hidden = false;
    for (const b of $$("[data-go]")) b.addEventListener("click", () => rail.scrollBy({ left: b.dataset.go * (rail.children[1].offsetLeft - rail.children[0].offsetLeft), behavior: "smooth" }));
    let grab = null;
    rail.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.offsetY < rail.clientHeight) grab = { x: e.clientX, left: rail.scrollLeft, v: 0, at: e.clientX }; });
    addEventListener("pointermove", (e) => {
      if (!grab) return;
      rail.classList.add("drag");
      grab.v = e.clientX - grab.at; grab.at = e.clientX;
      rail.scrollLeft = grab.left - (e.clientX - grab.x);
    });
    addEventListener("pointerup", () => {
      if (!grab) return;
      const v = grab.v; grab = null;
      rail.scrollBy({ left: -v * 14, behavior: "smooth" });
      setTimeout(() => rail.classList.remove("drag"), 350);
    });
  }

  /* ---------- language switch: the real sidebar words ---------- */
  const menu = $("#menu");
  const words = {
    en: $$("li", menu).map((li) => li.textContent),
    ar: ["دليل الإطلاق", "البحث", "استكشاف المتاجر", "متاجري", "أدوات المنتج", "كلمات العملاء", "فجوات السوق", "المراقبة"],
  };
  for (const b of $$(".seg button")) b.addEventListener("click", () => {
    const lang = b.dataset.lang;
    for (const o of $$(".seg button")) o.setAttribute("aria-pressed", String(o === b));
    menu.lang = lang;
    menu.dir = lang === "ar" ? "rtl" : "ltr";
    $$("li", menu).forEach((li, i) => {
      li.textContent = words[lang][i];
      if (!calm) li.animate([{ transform: `translateX(${lang === "ar" ? -24 : 24}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
        { duration: 320, delay: i * 25, easing: "cubic-bezier(.23,1,.32,1)", fill: "backwards" });
    });
  });

  let play = () => $("#sample").scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  $(".search").addEventListener("submit", (e) => { e.preventDefault(); play(); });

  /* ====================================================================
     The film. One store is taken apart, and its parts become the scenes.
     ==================================================================== */
  if (film) document.fonts.ready.then(() => {
    gsap.registerPlugin(ScrollTrigger);
    ScrollTrigger.config({ ignoreMobileResize: true });
    history.scrollRestoration = "auto";

    /* ----- a bottle drawn as a turning cylinder ----- */
    const wrap = document.createElement("canvas");
    wrap.width = 1024; wrap.height = 220;
    {
      // Kept in main memory: a graphics card reset would wipe the labels.
      const c = wrap.getContext("2d", { willReadFrequently: true });
      c.fillStyle = "#3d3bd1"; c.fillRect(0, 0, 1024, 220);
      c.fillStyle = "#ffd84d"; for (const x of [0, 512, 1024]) { c.beginPath(); c.arc(x, 104, 44, 0, 7); c.fill(); }
      c.fillStyle = "#3d3bd1"; for (const x of [18, 530, 1042]) { c.beginPath(); c.arc(x, 90, 40, 0, 7); c.fill(); }
      c.textAlign = "center";
      for (const x of [256, 768]) {
        c.fillStyle = "#fff"; c.fillRect(x - 158, 0, 316, 220);
        c.fillStyle = "#0f172a";
        c.font = "800 92px Archivo"; c.fillText("Drift", x, 100);
        c.font = "500 36px Archivo"; c.fillText("Sleep capsules", x, 148);
        c.font = "500 30px Archivo"; c.fillText("60 capsules", x, 190);
      }
    }
    // Draws the bottle turned by `turn` and seen from above by `tilt` (0 is level).
    function bottleIn(canvas, width) {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const W = (canvas.width = Math.round(width * dpr)), H = (canvas.height = Math.round((width * dpr * 121.5) / 66));
      const c = canvas.getContext("2d"), cx = W / 2, R = W * 0.47, N = W * 0.34;
      const yTop = H * 0.31, yBot = H * 0.95, lab = [H * 0.42, H * 0.86];
      const shade = c.createLinearGradient(cx - R, 0, cx + R, 0);
      for (const [s, col] of [[0, "rgba(8,12,34,.62)"], [0.2, "rgba(8,12,34,.12)"], [0.3, "rgba(255,255,255,.34)"], [0.4, "rgba(255,255,255,0)"], [0.68, "rgba(8,12,34,.1)"], [1, "rgba(8,12,34,.66)"]]) shade.addColorStop(s, col);
      let last = "";
      canvas.addEventListener("contextrestored", () => { last = ""; });
      return (turn, tilt = 0.12) => {
        const key = turn.toFixed(2) + tilt.toFixed(2);
        if (key === last) return;
        last = key;
        c.globalCompositeOperation = "source-over";
        c.clearRect(0, 0, W, H);
        const e = R * tilt, en = N * tilt;
        c.fillStyle = "#3d3bd1";
        c.beginPath();
        c.moveTo(cx - N, H * 0.2); c.bezierCurveTo(cx - N, H * 0.27, cx - R, H * 0.25, cx - R, yTop + H * 0.04);
        c.lineTo(cx - R, yBot - e); c.ellipse(cx, yBot - e, R, e, 0, Math.PI, 0, true);
        c.lineTo(cx + R, yTop + H * 0.04); c.bezierCurveTo(cx + R, H * 0.25, cx + N, H * 0.27, cx + N, H * 0.2);
        c.fill();
        const step = Math.max(1, Math.round(dpr));
        for (let x = -Math.floor(R); x < R; x += step) {
          const s = Math.sqrt(1 - (x / R) ** 2), a = Math.asin(clamp(x / R, -1, 1)) + turn;
          const u = ((((a / (2 * Math.PI) + 0.25) % 1) + 1) % 1) * 1022;
          c.drawImage(wrap, u, 0, 1, 220, cx + x, lab[0] + (s - 1) * e, step, lab[1] - lab[0]);
        }
        c.globalCompositeOperation = "source-atop";
        c.fillStyle = shade; c.fillRect(0, 0, W, H);
        c.globalCompositeOperation = "source-over";
        const cy = H * 0.05 + en, cb = H * 0.21;
        c.fillStyle = "#0f172a";
        c.beginPath(); c.moveTo(cx - N, cy); c.lineTo(cx - N, cb - en); c.ellipse(cx, cb - en, N, en, 0, Math.PI, 0, true); c.lineTo(cx + N, cy); c.fill();
        for (let i = 0; i < 28; i++) {
          const a = (i / 28) * 2 * Math.PI + turn, z = Math.cos(a);
          if (z < 0.05) continue;
          const x = Math.sin(a) * N;
          c.fillStyle = `rgba(148,163,184,${0.55 * z})`;
          c.fillRect(cx + x, cy + z * en + 2, Math.max(1, dpr * 1.2), cb - cy - en - 2);
        }
        c.fillStyle = "#33415c"; c.beginPath(); c.ellipse(cx, cy, N, Math.max(en, 1), 0, 0, 7); c.fill();
      };
    }
    const putBottle = (box, width) => { const cv = document.createElement("canvas"); box.append(cv); return bottleIn(cv, width); };

    const bar = $(".bar"), scene = $(".scene"), track = $(".track", scene), stage = $(".stage", scene), rig = $(".rig", stage), store = $(".store", stage);
    const em = () => parseFloat(getComputedStyle(store).fontSize);
    const lens = [];
    const drawHero = putBottle($(".bottle", store), em() * 6.6 * 1.25);
    lens.push({ el: $(".bottle", store), draw: drawHero });
    if (!wide) $(".perch").style.setProperty("--ph", "120px");
    const perch = $(".perch"), moon = $(".moon");
    const drawPerch = putBottle(perch, wide ? 104 : 66), drawMoon = putBottle(moon, 60);
    const drawEnd = putBottle($(".bottle", clean), em() * 6.6 * 1.2);

    /* ----- flights: a part leaves one scene and lands in the next ----- */
    const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
    const seen = (r) => r.y + r.h / 2 > -80 && r.y - r.h / 2 < innerHeight + 80;
    const flights = [];
    function face(el) {
      const box = make(""), copy = el.cloneNode(true), css = getComputedStyle(el);
      for (const n of [copy, ...copy.querySelectorAll("[id]")]) n.removeAttribute("id");
      const w = el.offsetWidth, h = el.offsetHeight;
      copy.style.cssText += `;width:${css.width};height:${css.height};font-size:${css.fontSize};transform:none;visibility:visible;box-sizing:border-box;flex:none`;
      box.append(copy);
      return { box, copy, w, h };
    }
    function fly({ from, to, trigger, start = "top 98%", end = "top 60%", axis = "Y", draw, bow = 0, side = 1, onLand }) {
      const f = { p: 0, box: make("flier"), a: null, b: null, seat: 0 };
      f.box.ariaHidden = "true";
      document.body.append(f.box);
      f.st = ScrollTrigger.create({ trigger: trigger || to(), start, endTrigger: to(), end });
      if (draw) { const cv = document.createElement("canvas"); f.box.append(cv); f.width = draw.width; f.draw = bottleIn(cv, draw.width); f.box.style.cssText = `width:${draw.width}px;height:${(draw.width * 121.5) / 66}px`; }
      to().style.visibility = "hidden";
      f.step = () => {
        const goal = f.st.progress;
        if (f.p === goal && (goal === 0 || goal === 1) && f.seat === goal) return;
        const A = from(), B = to(), ra = rectOf(A), rb = rectOf(B);
        f.p += (goal - f.p) * 0.24;
        if (Math.abs(goal - f.p) < 0.004 || (!seen(ra) && !seen(rb))) f.p = goal;
        const p = f.p;
        if (p <= 0 || p >= 1) {
          A.style.visibility = p >= 1 ? "hidden" : "";
          B.style.visibility = p >= 1 ? "" : "hidden";
          f.box.style.visibility = "hidden";
          if (!draw) { f.box.replaceChildren(); f.a = f.b = null; }
          if (f.seat !== p) onLand?.(p >= 1);
          f.seat = p;
          return;
        }
        if (f.seat !== 0.5) { f.seat = 0.5; if (!draw) { f.a = face(A); f.b = face(B); f.box.append(f.a.box, f.b.box); } f.box.style.visibility = "visible"; }
        // Every frame, because a card can land from one flight while the next one takes it away.
        A.style.visibility = B.style.visibility = "hidden";
        const e = p * p * (3 - 2 * p), x = lerp(ra.x, rb.x, Math.min(1, e * side)), y = lerp(ra.y, rb.y, e) - Math.sin(Math.PI * p) * bow, w = lerp(ra.w, rb.w, e), h = lerp(ra.h, rb.h, e);
        if (draw) {
          f.box.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${Math.sin(Math.PI * p) * draw.lean}deg) scale(${h / ((f.width * 121.5) / 66)})`;
          f.draw(draw.turn(p), 0.12 + 0.14 * Math.sin(Math.PI * p));
          return;
        }
        // On a phone a big card swings out over the right edge, so it never covers a heading.
        const out = !wide && axis === "Y" ? Math.min(1, Math.sin(Math.PI * p) * 1.5) : 0, far = x + (innerWidth * 1.12 - x) * out, size = 1 - 0.4 * out;
        const deg = e * 180, back = deg > 90, cur = back ? f.b : f.a;
        f.box.style.transform = `translate(${far}px,${y}px) scale(${size}) perspective(1400px) rotate(${Math.sin(Math.PI * p) * 5}deg) rotate${axis}(${back ? deg - 180 : deg}deg)`;
        (back ? f.a : f.b).box.style.display = "none";
        cur.box.style.display = "";
        cur.box.style.transform = `translate(${-w / 2}px,${-h / 2}px) scale(${w / cur.w},${h / cur.h})`;
      };
      flights.push(f);
      return f;
    }

    /* ----- a scene that holds still while something happens in it ----- */
    function hold(inner, extra, onUpdate, loose = {}) {
      const box = inner.parentElement, fits = wide && inner.offsetHeight <= innerHeight - 24;
      if (fits) {
        const set = () => { const top = Math.max(12, (innerHeight - inner.offsetHeight) / 2); inner.style.position = "sticky"; inner.style.top = top + "px"; box.style.height = inner.offsetHeight + extra * innerHeight + "px"; return top; };
        set();
        ScrollTrigger.addEventListener("refreshInit", set);
        return ScrollTrigger.create({ trigger: box, start: () => `top ${set()}px`, end: () => `+=${extra * innerHeight}`, onUpdate });
      }
      return ScrollTrigger.create({ trigger: inner, start: "top 60%", end: "top 5%", ...loose, onUpdate });
    }

    /* ----- physics: stickers that fall, tags that hang ----- */
    const { Engine, Bodies, Body, Composite, Constraint, Sleeping } = Matter;
    const engine = Engine.create({ enableSleeping: true });
    engine.gravity.y = 1.25;
    const pit = make("pit");
    stage.append(pit);
    let W = 0, H = 0, walls = [], floorOpen = false;
    const SOLID = { isStatic: true, friction: 0.8, restitution: 0.25, collisionFilter: { category: 1, mask: 2 } };
    function buildWalls() {
      W = stage.clientWidth; H = Math.min(stage.clientHeight, innerHeight);
      Composite.remove(engine.world, walls);
      walls = [Bodies.rectangle(W / 2, H + 96, W * 3, 200, SOLID), Bodies.rectangle(-100, H / 2 - H, 200, H * 4, SOLID), Bodies.rectangle(W + 100, H / 2 - H, 200, H * 4, SOLID)];
      Composite.add(engine.world, floorOpen ? walls.slice(1) : walls);
    }
    buildWalls();
    const wakeAll = () => { for (const s of stickers) if (s.body) Sleeping.set(s.body, false); };
    function openFloor(open) {
      if (open === floorOpen) return;
      floorOpen = open;
      if (open) Composite.remove(engine.world, walls[0]); else Composite.add(engine.world, walls[0]);
      wakeAll();
    }

    const stickers = $$(".noise", store).map((el, i) => ({ el, i, line: $("i", el), body: null, copy: null }));
    function local(e) { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function peel(s, push = true) {
      if (s.body) return;
      s.home?.kill(); s.home = null;
      const r = rectOf(s.el), o = stage.getBoundingClientRect();
      s.copy ||= Object.assign(s.el.cloneNode(true), { ariaHidden: "true" });
      const size = parseFloat(getComputedStyle(s.el).fontSize);
      s.w = s.el.offsetWidth; s.h = s.el.offsetHeight;
      s.copy.style.cssText = `font-size:${size}px;width:${s.w}px;visibility:visible`;
      $("i", s.copy).style.transform = s.line.style.transform;
      s.scale = clamp(r.w / s.w, 0.7, 1.2);
      pit.append(s.copy);
      s.el.style.visibility = "hidden";
      s.body = Bodies.rectangle(r.x - o.left, r.y - o.top, s.w * s.scale, s.h * s.scale, { chamfer: { radius: 4 }, restitution: 0.42, friction: 0.55, frictionAir: 0.012, density: 0.0016, sleepThreshold: 45, collisionFilter: { category: 2, mask: 3 } });
      Composite.add(engine.world, s.body);
      if (push) { Body.setVelocity(s.body, { x: [-9, 7, -6, 5, -11, 8, -4, 6][s.i % 8], y: -4 - (s.i % 3) }); Body.setAngularVelocity(s.body, [0.1, -0.13, 0.08, -0.07][s.i % 4]); }
      draw(s);
    }
    const draw = (s) => { s.copy.style.transform = `translate(${s.body.position.x}px,${s.body.position.y}px) translate(-50%,-50%) rotate(${s.body.angle}rad) scale(${s.scale})`; };
    function stick(s) {
      if (!s.body || s.home) return;
      const from = { x: s.body.position.x, y: s.body.position.y, a: s.body.angle, t: 0 };
      if (held?.s === s) drop();
      Composite.remove(engine.world, s.body);
      s.body = null;
      s.home = gsap.to(from, { t: 1, duration: 0.45, ease: "power3.inOut", onUpdate() {
        const r = rectOf(s.el), o = stage.getBoundingClientRect();
        s.copy.style.transform = `translate(${lerp(from.x, r.x - o.left, from.t)}px,${lerp(from.y, r.y - o.top, from.t)}px) translate(-50%,-50%) rotate(${from.a * (1 - from.t)}rad) scale(${s.scale})`;
      }, onComplete() { s.copy.style.visibility = "hidden"; s.el.style.visibility = ""; s.home = null; } });
    }

    /* tags hang from pegs; each peg is joined to the part it describes */
    const G = wide
      ? { cx: 0.62, tags: [[-1, -19], [1, -20], [-1, -5], [1, -5.4], [-1, 8.4], [1, 8.4]] }
      : { cx: 0.5, tags: [[-1, 0], [0, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] };
    const tags = $$(".tags .tag").map((el, i) => {
      const cord = make("thread"), lead = make("thread"), pin = make("pin");
      if (wide) stage.insertBefore(lead, rig.nextSibling);
      stage.insertBefore(cord, $(".tags", stage)); stage.insertBefore(pin, $(".tags", stage));
      return { el, i, cord, lead, pin, of: $("." + el.dataset.of, store).appendChild(make("peg" + (G.tags[i][0] < 0 ? "" : " right"), "i")), side: G.tags[i][0], on: false, reach: 0 };
    });
    const pegBars = wide ? [] : [0, 1].map(() => { const t = make("thread"); t.style.height = "3px"; stage.insertBefore(t, $(".tags", stage)); return t; });
    function pegs() {
      const e = em();
      for (const t of tags) {
        const [sx, sy] = G.tags[t.i];
        t.w = t.el.offsetWidth; t.h = t.el.offsetHeight;
        t.px = wide ? (sx < 0 ? W * G.cx - 20.5 * e : Math.min(W * G.cx + 24 * e, W - t.w / 2 - 14)) : W * (0.5 + sx * 0.325);
        t.py = wide ? H * 0.515 + sy * e : H * (sy ? 0.84 : 0.675);
        t.len = wide ? e * 2.1 : H * 0.018;
      }
      pegBars.forEach((b, i) => { b.style.transform = `translate(0,${H * (i ? 0.84 : 0.675)}px) scaleX(${W})`; });
    }
    pegs();
    function hang(t, on) {
      if (t.on === on) return;
      t.on = on;
      for (const n of [t.el, t.cord, t.pin, t.lead]) n.style.visibility = on ? "visible" : "hidden";
      if (!on) { Composite.remove(engine.world, [t.body, t.tie]); t.body = null; return; }
      t.reach = 0;
      const side = t.i % 2 ? 1 : -1;
      t.body = Bodies.rectangle(t.px + side * (wide ? 60 : 24), t.py - (wide ? 40 : 60), t.w, t.h, { frictionAir: wide ? 0.035 : 0.045, density: 0.002, sleepThreshold: 70, collisionFilter: { category: 4, mask: 0 } });
      t.tie = Constraint.create({ pointA: { x: t.px, y: t.py }, bodyB: t.body, pointB: { x: 0, y: -t.h / 2 + 8 }, length: t.len, stiffness: 0.35, damping: 0.06 });
      Body.setAngle(t.body, side * (wide ? -0.7 : -0.35));
      Composite.add(engine.world, [t.body, t.tie]);
    }
    const line = (el, x1, y1, x2, y2) => { el.style.transform = `translate(${x1}px,${y1}px) rotate(${Math.atan2(y2 - y1, x2 - x1)}rad) scaleX(${Math.hypot(x2 - x1, y2 - y1)})`; };

    /* grab, throw and shove */
    let held = null;
    const drop = () => { if (!held) return; Composite.remove(engine.world, held.tie); held.el.classList.remove("held"); const b = held.body, v = Body.getVelocity(b), m = Math.hypot(v.x, v.y); if (m > 34) Body.setVelocity(b, { x: (v.x / m) * 34, y: (v.y / m) * 34 }); held = null; };
    stage.addEventListener("pointerdown", (e) => {
      // The empty slot lies in the same plane as its sticker and can catch the press.
      const el = e.target.closest(".noise, .tag") || $(".noise", e.target.closest(".slot") || make(""));
      if (!el || e.button || el.style.visibility === "hidden") return;
      const s = stickers.find((k) => k.el === el || k.copy === el), t = tags.find((k) => k.el === el);
      const touch = e.pointerType !== "mouse";
      if (s) { if (s.home) return; peel(s, touch); }
      const body = s ? s.body : t?.body;
      if (!body) return;
      const p = local(e);
      if (!touch) e.preventDefault();
      Sleeping.set(body, false);
      const tie = Constraint.create({ pointA: p, bodyB: body, pointB: { x: p.x - body.position.x, y: p.y - body.position.y }, length: 0, stiffness: 0.16, damping: 0.08 });
      Composite.add(engine.world, tie);
      held = { s, body, tie, el: s ? s.copy : el, id: e.pointerId };
      held.el.classList.add("held");
    });
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: -999, py: -999 };
    addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") { mouse.tx = e.clientX / innerWidth - 0.5; mouse.ty = e.clientY / innerHeight - 0.5; }
      if (!live) return;
      const p = local(e), vx = clamp(p.x - mouse.px, -40, 40), vy = clamp(p.y - mouse.py, -40, 40);
      const fresh = mouse.px > -900;
      mouse.px = p.x; mouse.py = p.y;
      if (held) { if (e.pointerId === held.id) { held.tie.pointA.x = p.x; held.tie.pointA.y = p.y; Sleeping.set(held.body, false); } return; }
      if (!fresh || e.pointerType !== "mouse" || Math.hypot(vx, vy) < 3) return;
      for (const k of [...stickers, ...tags]) {
        const b = k.body;
        if (!b || Math.abs(b.position.x - p.x) > (k.w || 100) / 2 + 24 || Math.abs(b.position.y - p.y) > (k.h || 40) / 2 + 24) continue;
        Sleeping.set(b, false);
        const f = k.tie ? 0.1 : 0.16;
        Body.setVelocity(b, { x: b.velocity.x + vx * f, y: b.velocity.y + Math.min(0, vy) * f });
      }
    }, { passive: true });
    for (const n of ["pointerup", "pointercancel", "blur"]) addEventListener(n, drop);

    /* ----- the first scene ----- */
    track.style.height = wide ? "560vh" : "520vh";
    // yaw and pitch of the camera, how far the parts are apart, where the store stands
    const S = wide
      ? { yaw: 17, pitch: 5, k: 0.16, size: 1, x: 0.655, y: 0.52, strike: 0 }
      : { yaw: 13, pitch: 6, k: 0.12, size: 0.98, x: 0.5, y: 0.4, strike: 0 };
    let t0 = 0, live = true;
    const tl = gsap.timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: track, start: "top top", end: "bottom bottom", scrub: 0.45 }, onUpdate: beats });
    // Moments on a line from 0 to 10.
    const PEEL = [2.0, 1.75, 2.15, 1.9, 2.3, 2.2, 2.45].map((t) => (wide ? t : t - 0.7));
    const HANG = [4.7, 5.0, 5.3, 5.6, 5.9, 6.2];
    const early = wide ? 0 : -0.7;
    if (!wide) tl.to(S, { y: 0.575, duration: 0.6, ease: "sine.inOut" }, 0);
    tl.fromTo(".cap-2", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35 }, 1.1 + early)
      .to(S, { strike: 1, duration: 0.7 }, 1.15 + early)
      .to(".cap-2", { autoAlpha: 0, duration: 0.3 }, 3.25)
      .fromTo(".scene .rise", { y: "101%" }, { y: "0%", duration: 0.9, ease: "power1.inOut" }, 3.2)
      .fromTo(".cap-3", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.35 }, 3.85)
      .to(S, { k: 1, duration: 2.2, ease: "power2.inOut" }, 2.9)
      .to(S, wide ? { yaw: 37, pitch: 15, size: 0.8, x: G.cx, y: 0.48, duration: 2.4, ease: "power2.inOut" } : { yaw: 30, pitch: 15, size: 0.64, x: 0.45, y: 0.455, duration: 2.4, ease: "power2.inOut" }, 2.9)
      .to(S, { yaw: wide ? 24 : 17, pitch: wide ? 9 : 10, duration: 3, ease: "sine.inOut" }, 5.6)
      .to(S, { yaw: 0, pitch: 0, duration: 1.1, ease: "sine.inOut" }, 8.75)
      .to({}, { duration: 0.15 }, 9.85);

    function beats() {
      t0 = tl.time();
      stickers.forEach((s, i) => {
        s.line.style.transform = `scaleX(${clamp(S.strike * 1.8 - i * 0.12)})`;
        if (s.copy) $("i", s.copy).style.transform = s.line.style.transform;
        const at = PEEL[i % 7] + (i > 6 ? 0.1 : 0);
        if (t0 > at) { s.passed = true; peel(s); } else if (s.passed && t0 < at - 0.12) { s.passed = false; stick(s); }
      });
      scene.classList.toggle("solid", t0 < (wide ? 1.95 : 0.2));
      if (!wide) openFloor(t0 > 3.5);
      tags.forEach((t, i) => hang(t, t0 > HANG[i]));
      for (const b of pegBars) b.style.visibility = t0 > 4.4 ? "visible" : "hidden";
    }

    /* struck stickers in the pile show their line too */
    let clock = 581;
    setInterval(() => { if (clock > 0 && live) { clock -= 1; const text = String(Math.floor(clock / 60)).padStart(2, "0") + ":" + String(clock % 60).padStart(2, "0"); for (const c of $$(".scene .clock")) c.textContent = text; } }, 1000);

    /* ----- the parts travel on ----- */
    const prices = $("#prices"), gaps = $("#gaps"), watch = $("#watch"), questions = $("#questions"), playbook = $("#playbook"), honest = $("#data"), start = $("#start");
    let cutGoal = 0, cutNow = 0;
    if (!cutByHand) drawCut(0);
    const cutST = hold($(".calc"), 1.15, null, { trigger: slab, start: "top 58%", end: "top 8%" });
    const priceFlight = fly({ from: () => $(".price", store), to: () => whole, trigger: prices, start: "top 100%", end: wide ? "top 58%" : "top 64%", axis: "X", bow: 40, onLand: () => drawCut(cuts) });
    fly({ from: () => $(".bottle", store), to: () => perch, trigger: prices, start: "top 90%", end: wide ? "top 36%" : "top 48%", bow: 60, draw: { width: 110, lean: -16, turn: (p) => 0.5 + p * 6.3 } });

    const shelf = $(".shelf"), aisle = $(".aisle");
    const turnShelf = gsap.fromTo(shelf, { rotationY: wide ? -34 : -16, rotationX: 14, z: -160 }, { rotationY: 0, rotationX: 0, z: 0, ease: "power1.out", scrollTrigger: { trigger: aisle, start: "top 100%", end: wide ? "top 34%" : "top 40%", scrub: 0.4 } });
    const goods = $$(".shelf .prod");
    gsap.set(goods, { y: -36, autoAlpha: 0 });
    const empty = $$(".cell.open");
    for (const c of empty) c.classList.remove("open");
    const stock = gsap.timeline({ paused: true })
      .to(goods, { y: 0, autoAlpha: 1, duration: 0.45, ease: "bounce.out", stagger: { each: 0.045, from: "end" } })
      .to(empty, { duration: 0.01, stagger: { each: 0.07, from: "end", onStart() { this.targets()[0].classList.add("open", "lit"); } } }, 1.1);
    ScrollTrigger.create({ trigger: aisle, start: "top 72%", once: true, onEnter: () => stock.play() });
    fly({ from: () => perch, to: () => moon, trigger: gaps, start: "top 88%", end: wide ? "top 45%" : "top 52%", bow: 30, draw: { width: 104, lean: 24, turn: (p) => 6.8 + p * 5.76 } });

    const tickets = $$("#grid tr:last-child .ticket");
    day.value = 0; drawDay(true);
    const labels = $$(".label");
    labels.forEach((l, i) => fly({ from: () => tickets[i + 1], to: () => l, trigger: watch, start: `top ${96 - i * 4}%`, end: `top ${wide ? 62 - i * 3 : 66 - i * 3}%`, axis: "X", bow: 20 }));
    let touched = false;
    for (const e of ["pointerdown", "keydown"]) day.addEventListener(e, () => { touched = true; });
    // The scroll walks through the week until someone takes the slider.
    hold($(".week"), 1.1, (self) => {
      const d = Math.min(6, Math.floor(self.progress * 7.4));
      if (!touched && d !== Number(day.value)) { day.value = d; drawDay(); }
    }, { trigger: ".days", start: "top 88%", end: "top 8%" });

    const news = $$(".q", rail).find((q) => q.textContent.includes("What changed"));
    if (!wide) { rail.prepend(news.parentElement); rail.scrollLeft = 0; }
    fly({ from: () => $(".report"), to: () => news, trigger: questions, start: "top 74%", end: wide ? "top 34%" : "top 46%" });

    /* seven tags pulled past by the scroll; each one turns over in the middle */
    const pull = $(".pull"), steps = $(".steps"), lis = $$("li", steps), turns = $$(".turn", steps);
    pull.parentElement.style.height = wide ? "430vh" : "520vh";
    steps.style.setProperty("--w", wide ? "330px" : "min(76vw,330px)");
    steps.style.setProperty("--g", wide ? "56px" : "24px");
    let stride = 0;
    const measure = () => { stride = lis[1].offsetLeft - lis[0].offsetLeft; };
    measure();
    const pullST = ScrollTrigger.create({ trigger: pull.parentElement, start: "top top", end: "bottom bottom" });
    let pullNow = -1;
    const midQuestion = () => { const m = innerWidth / 2; return $$(".q", rail).reduce((a, q) => (Math.abs(rectOf(q).x - m) < Math.abs(rectOf(a).x - m) ? q : a)); };
    let sent = null;
    const stepFlight = fly({ from: () => (sent ||= midQuestion()), to: () => $(".front", lis[0]), trigger: playbook, start: "top 96%", end: "top 30%", onLand: (there) => { if (!there) sent = null; } });

    const card = $(".card"), notes = $$(".nots span");
    fly({ from: () => $(".back", lis[6]), to: () => card, trigger: honest, start: "top 100%", end: wide ? "top 46%" : "top 56%", side: 2.2 });
    gsap.from(notes, { scale: 1.7, autoAlpha: 0, rotation: (i) => (i % 2 ? 16 : -16), duration: 0.32, ease: "power3.in", stagger: 0.16, scrollTrigger: { trigger: ".nots", start: "top 72%", once: true } });

    /* the clean store comes back together */
    const E = { k: 2.6, yaw: -46, pitch: 20 };
    const again = $(".again"), endBottle = $(".bottle", clean);
    const close = $(".close");
    let endGoal = 0, endNow = 0;
    const endST = hold(close, 1, null, { trigger: again, start: "top 62%", end: "top 6%" });
    fly({ from: () => $(".ai dl div:last-child"), to: () => $(".shell", clean), trigger: start, start: "top 82%", end: wide ? "top 24%" : "top 44%" });

    /* ----- one clock for everything ----- */
    const near = new Map();
    const watcher = new IntersectionObserver((es) => { for (const e of es) { near.set(e.target, e.isIntersecting); e.target.classList.toggle("away", !e.isIntersecting); } live = !!near.get(stage); }, { rootMargin: "60px" });
    for (const el of [stage, prices, questions, playbook, again]) watcher.observe(el);
    const partsAgain = $$(".p", clean);
    let lastY = scrollY, speed = 0, lastTurn = 0, acc = 0, railLast = rail.scrollLeft, railSwing = 0, railV = 0, swing = 0, swingV = 0;

    function pose(el, e, w, h) {
      const s = el.offsetHeight;
      el.style.setProperty("--k", e.k.toFixed(4));
      el.style.transform = `translate(${e.x * w - el.offsetWidth / 2}px,${e.y * h - s / 2}px) rotateX(${-e.pitch}deg) rotateY(${e.yaw}deg) scale(${e.size})`;
    }
    gsap.ticker.add((time, dt) => {
      const y = scrollY, jump = y - lastY;
      lastY = y;
      speed += (jump - speed) * 0.3;
      mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;

      if (live) {
        const free = 1 - 0.55 * S.k;
        const yaw = S.yaw + mouse.x * 22 * free, pitch = S.pitch + mouse.y * -12 * free;
        pose(store, { ...S, yaw, pitch }, W, H);
        lens[0].el.style.rotate = `y ${-yaw}deg`;
        drawHero(0.18 + mouse.x * 1.6 + t0 * 0.72 * clamp(t0 - 2.6), 0.08 + clamp(pitch / 60, 0, 0.3));
        // Scrolling swings the tags; the turning camera moves nothing else.
        if (Math.abs(jump) > 2) for (const t of tags) if (t.body) { Sleeping.set(t.body, false); Body.setVelocity(t.body, { x: t.body.velocity.x + clamp(jump * 0.007, -0.5, 0.5) * (t.side || 1), y: t.body.velocity.y }); }
        const moving = held || stickers.some((s) => s.body && !s.body.isSleeping) || tags.some((t) => t.body && !t.body.isSleeping);
        if (moving) {
          acc = Math.min(acc + dt, 50);
          while (acc >= 16.6) {
            // A light pull keeps falling stickers the right way up, so the pile stays readable.
            for (const s of stickers) if (s.body && s.body !== held?.body && !s.body.isSleeping) Body.setAngularVelocity(s.body, s.body.angularVelocity - Math.sin(s.body.angle) * 0.0065);
            Engine.update(engine, 16.6); acc -= 16.6;
          }
          for (const s of stickers) if (s.body) {
            if (floorOpen && s.body.position.y > H + 200) { Body.setPosition(s.body, { x: s.body.position.x, y: H + 180 }); Body.setVelocity(s.body, { x: 0, y: 0 }); Sleeping.set(s.body, true); }
            draw(s);
          }
          for (const t of tags) if (t.body) {
            const b = t.body, hx = b.position.x + Math.sin(b.angle) * (t.h / 2 - 8), hy = b.position.y - Math.cos(b.angle) * (t.h / 2 - 8);
            t.el.style.transform = `translate(${b.position.x - t.w / 2}px,${b.position.y - t.h / 2}px) rotate(${b.angle}rad)`;
            line(t.cord, t.px, t.py, hx, hy);
          }
        }
        for (const t of tags) if (t.on) {
          t.pin.style.transform = `translate(${t.px}px,${t.py}px)`;
          if (!wide) continue;
          t.reach += (1 - t.reach) * 0.14;
          const r = t.of.getBoundingClientRect(), o = stage.getBoundingClientRect();
          const ex = r.left - o.left, ey = r.top - o.top;
          line(t.lead, ex, ey, lerp(ex, t.px, t.reach), lerp(ey, t.py, t.reach));
        }
      }

      if (scene.offsetHeight - y < innerHeight * 1.05) bar.style.transform = `translateY(${Math.min(0, scene.offsetHeight - y - innerHeight)}px)`; else bar.style.transform = "";
      for (const f of flights) f.step();

      if (near.get(prices)) {
        cutGoal = cutByHand ? 4 : priceFlight.p < 1 ? 0 : clamp(cutST.progress * 1.12) * 4;
        if (cutNow !== cutGoal) { cutNow += (cutGoal - cutNow) * 0.2; if (Math.abs(cutGoal - cutNow) < 0.004) cutNow = cutGoal; if (!cutByHand) drawCut(cutNow); }
        drawPerch(0.5 + 6.3 + clamp(cutNow / 4) * 6.283, 0.12);
      }
      drawMoon(12.56, 0.1);

      if (near.get(questions)) {
        const v = rail.scrollLeft - railLast; railLast = rail.scrollLeft;
        railV += (-railSwing * 0.09 - railV * 0.12) + clamp(v * 0.035, -1.2, 1.2) + clamp(jump * 0.004, -0.25, 0.25);
        railSwing = clamp(railSwing + railV, -11, 11);
        if (Math.abs(railSwing) + Math.abs(railV) > 0.01) for (const li of rail.children) li.style.transform = `rotate(${railSwing.toFixed(2)}deg)`;
      }

      if (near.get(playbook)) {
        const goal = pullST.progress * 6.9 - 0.25;
        if (Math.abs(goal - pullNow) > 0.0005 || Math.abs(swing) + Math.abs(swingV) > 0.01) {
          const before = pullNow;
          pullNow += (goal - pullNow) * 0.2;
          const at = clamp(pullNow, 0, 6);
          steps.style.transform = `translateX(${-at * stride}px)`;
          swingV += -swing * 0.08 - swingV * 0.12 + clamp((pullNow - before) * 14, -1.4, 1.4);
          swing = clamp(swing + swingV, -10, 10);
          lis.forEach((li, i) => {
            li.style.transform = `rotate(${(swing * (1 + (i % 3) * 0.2)).toFixed(2)}deg)`;
            const turned = clamp((pullNow - i + 0.12) / 0.34 );
            turns[i].style.transform = `rotateY(${(turned * turned * (3 - 2 * turned) * 180).toFixed(1)}deg)`;
          });
        }
      }

      if (near.get(again)) {
        endGoal = clamp(endST.progress * 1.35);
        endNow += (endGoal - endNow) * 0.16;
        const n = partsAgain.length;
        const e = 1 - (1 - endNow) ** 2.2;
        const yaw = lerp(E.yaw, 15, e) + mouse.x * 18 * e, pitch = lerp(E.pitch, 5, e) - mouse.y * 10 * e;
        pose(clean, { k: 0.1, yaw, pitch, size: 1, x: 0.5, y: 0.5 }, again.clientWidth, again.clientHeight);
        partsAgain.forEach((p, i) => {
          const q = clamp(endNow * 1.55 - (p === endBottle ? 0.55 : (i / n) * 0.5)), b = 1 - (1 - q) ** 3;
          const side = i % 2 ? 1 : -1, far = 1 - b;
          // Parts arrive from the right and from above or below, never across the steps.
          p.style.opacity = clamp(q * 5);
          p.style.setProperty("translate", `${(far * (i % 3) * 9).toFixed(2)}em ${(side * far * 20).toFixed(2)}em ${(far * 22).toFixed(2)}em`);
          p.style.setProperty("rotate", p === endBottle ? `y ${-yaw}deg` : `1 ${side} .3 ${(far * 48).toFixed(1)}deg`);
        });
        drawEnd(mouse.x * 1.6 + (1 - endNow) * 9 + 0.2, 0.1);
      }
    });

    ScrollTrigger.addEventListener("refresh", () => { buildWalls(); pegs(); measure(); for (const t of tags) if (t.on) { hang(t, false); } beats(); });

    /* Search plays the first scene. The wheel, a key or a touch hands control back. */
    let reel;
    const stop = () => reel?.kill();
    for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(e, stop, { passive: true });
    play = () => {
      const st = tl.scrollTrigger, pos = { y: scrollY };
      const done = () => { root.style.scrollBehavior = ""; };
      root.style.scrollBehavior = "auto";
      reel = gsap.to(pos, { y: st.start + (st.end - st.start) * 0.74, duration: 9, ease: "sine.inOut", onUpdate: () => scrollTo(0, pos.y), onComplete: done, onInterrupt: done });
    };
    $(".past").addEventListener("click", (e) => { e.preventDefault(); stop(); root.style.scrollBehavior = "auto"; scrollTo(0, endST.end - 2); start.tabIndex = -1; start.focus({ preventScroll: true }); root.style.scrollBehavior = ""; });
    ScrollTrigger.refresh();
  });
}
