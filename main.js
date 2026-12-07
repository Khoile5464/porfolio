const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// =========================================================
// i18n: English is in the HTML, Vietnamese in i18n-vi.js.
// Elements: data-i18n="key" (innerHTML), data-i18n-attr="attr:key|attr:key",
// data-run-text="key" (text that animations type/stream, read via I18N.t).
// =========================================================
const I18N = (() => {
  const vi = window.I18N_VI || {};
  const en = {};
  const metaDesc = document.querySelector('meta[name="description"]');
  en["meta.title"] = document.title;
  en["meta.desc"] = metaDesc ? metaDesc.content : "";

  const textEls = [...document.querySelectorAll("[data-i18n]")];
  textEls.forEach((el) => { en[el.dataset.i18n] = el.innerHTML.trim(); });

  const attrEls = [...document.querySelectorAll("[data-i18n-attr]")].map((el) => {
    const pairs = el.dataset.i18nAttr.split("|").map((p) => p.split(":"));
    pairs.forEach(([attr, key]) => { en[key] = el.getAttribute(attr) || ""; });
    return { el, pairs };
  });

  document.querySelectorAll("[data-run-text]").forEach((el) => { en[el.dataset.runText] = el.textContent.trim(); });

  const stored = localStorage.getItem("lang");
  let lang = stored || ((navigator.language || "").toLowerCase().startsWith("vi") ? "vi" : "en");
  const listeners = [];

  const t = (key) => (lang === "vi" && vi[key] != null ? vi[key] : en[key] ?? "");

  const apply = () => {
    document.documentElement.lang = lang;
    document.title = t("meta.title");
    if (metaDesc) metaDesc.content = t("meta.desc");
    textEls.forEach((el) => { el.innerHTML = t(el.dataset.i18n); });
    attrEls.forEach(({ el, pairs }) => pairs.forEach(([attr, key]) => el.setAttribute(attr, t(key))));
    document.querySelectorAll("[data-run-text]").forEach((el) => { el.textContent = t(el.dataset.runText); });
    document.querySelectorAll("[data-lang-toggle] [data-lang]").forEach((s) => {
      s.classList.toggle("is-on", s.dataset.lang === lang);
    });
  };

  const set = (next) => {
    if (next === lang) return;
    lang = next;
    localStorage.setItem("lang", lang);
    apply();
    listeners.forEach((fn) => fn(lang));
  };

  document.querySelectorAll("[data-lang-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => set(lang === "en" ? "vi" : "en"));
  });

  apply();
  return { t, onChange: (fn) => listeners.push(fn), get lang() { return lang; } };
})();

// =========================================================
// Hero terminal line, count-up numbers, reveal on scroll
// =========================================================
(() => {
  const term = document.querySelector(".term__text");
  let typing = 0;
  const typeTerm = (delay) => {
    if (!term) return;
    const id = ++typing;
    const text = I18N.t("hero.term");
    if (REDUCE) { term.textContent = text; return; }
    term.textContent = "";
    let i = 0;
    const tick = () => {
      if (id !== typing) return;
      term.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(tick, 38 + Math.random() * 40);
    };
    setTimeout(tick, delay);
  };
  typeTerm(600);
  I18N.onChange(() => typeTerm(150));

  const countUp = (el) => {
    const target = Number(el.dataset.count);
    const fmt = (n) => n.toLocaleString("en-US");
    if (REDUCE || !target) { el.textContent = fmt(target); return; }
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / 900);
      el.textContent = fmt(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const items = document.querySelectorAll(".reveal");
  if (REDUCE || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("is-in"));
    document.querySelectorAll("[data-count]").forEach(countUp);
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      entry.target.querySelectorAll("[data-count]").forEach(countUp);
      io.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  items.forEach((el) => io.observe(el));
})();

// =========================================================
// Video: muted inline loop in the card, click to enlarge with sound
// =========================================================
(() => {
  document.querySelectorAll("[data-video-open]").forEach((btn) => {
    const dlg = document.getElementById(btn.dataset.videoOpen);
    const big = dlg && dlg.querySelector("video");
    const inline = btn.querySelector("video");
    if (!dlg || typeof dlg.showModal !== "function") return;

    let onScreen = false;
    const playInline = () => { if (inline && !REDUCE && onScreen && !dlg.open) inline.play().catch(() => {}); };
    if (inline && !REDUCE && "IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
        if (onScreen) { inline.preload = "auto"; playInline(); } else inline.pause();
      }, { threshold: 0.3 }).observe(inline);
    }

    btn.addEventListener("click", () => {
      if (inline) { big.currentTime = inline.currentTime || 0; inline.pause(); }
      dlg.showModal();
      big.play().catch(() => {});
    });
    const close = () => {
      big.pause();
      if (dlg.open) dlg.close();
      btn.focus();
      playInline();
    };
    dlg.querySelector("[data-video-close]").addEventListener("click", close);
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); }); // Esc
    dlg.addEventListener("close", () => { big.pause(); playInline(); });
  });
})();

// =========================================================
// Step-by-step "runs": play a request through a system, block by block.
// Each run gets a script; the engine handles reveal state, typing/streaming,
// auto-replay 4s after finishing (only while on screen), replay button,
// language switches and reduced motion.
// =========================================================
const makeRun = (fig, script) => {
  const steps = [...fig.querySelectorAll(".run__step")];
  const reveals = [...fig.querySelectorAll("[data-reveal]")];
  const typers = [...fig.querySelectorAll("[data-run-text]")];
  const typingDots = [...fig.querySelectorAll(".run__typing")];
  const replay = fig.querySelector("[data-run-replay]");

  let run = 0;
  let visible = false, pending = false, started = false;

  const wait = (ms, id) => new Promise((ok, stop) => setTimeout(() => (id === run ? ok() : stop()), ms));
  const api = (id) => ({
    $: (sel) => fig.querySelector(sel),
    $$: (sel) => [...fig.querySelectorAll(sel)],
    wait: (ms) => wait(ms, id),
    show: (el) => el.classList.add("is-shown"),
    hide: (el) => el.classList.remove("is-shown"),
    activate: (i) => steps[i].classList.add("is-active"),
    complete: (i) => { steps[i].classList.remove("is-active"); steps[i].classList.add("is-done"); },
    type: async (el, speed = 32) => {
      const full = I18N.t(el.dataset.runText);
      for (let i = 1; i <= full.length; i++) { el.textContent = full.slice(0, i); await wait(speed, id); }
    },
    stream: async (el, speed = 70) => {
      const words = I18N.t(el.dataset.runText).split(" ");
      for (let i = 1; i <= words.length; i++) { el.textContent = words.slice(0, i).join(" "); await wait(speed, id); }
    },
  });

  const reset = () => {
    run++;
    fig.classList.add("is-armed");
    steps.forEach((s) => s.classList.remove("is-active", "is-done"));
    reveals.forEach((el) => el.classList.remove("is-shown"));
    typingDots.forEach((el) => el.classList.remove("is-shown"));
    fig.querySelectorAll(".is-lit").forEach((el) => el.classList.remove("is-lit"));
    fig.querySelectorAll(".is-on").forEach((el) => el.classList.remove("is-on"));
    replay.classList.remove("is-shown");
    typers.forEach((el) => { el.textContent = ""; });
  };

  const finish = () => {
    run++;
    steps.forEach((s) => { s.classList.remove("is-active"); s.classList.add("is-done"); });
    reveals.forEach((el) => el.classList.add("is-shown"));
    typingDots.forEach((el) => el.classList.remove("is-shown"));
    fig.querySelectorAll("mark, [data-lit]").forEach((el) => el.classList.add("is-lit"));
    const firstShot = fig.querySelector("[data-shot]"); if (firstShot) firstShot.classList.add("is-on");
    typers.forEach((el) => { el.textContent = I18N.t(el.dataset.runText); });
    replay.classList.add("is-shown");
  };

  const play = async () => {
    if (REDUCE) return finish();
    reset();
    const id = run;
    try {
      await script(api(id));
      replay.classList.add("is-shown");
      await wait(4000, id);
      if (visible) play(); else pending = true;
    } catch (_) { /* superseded by a newer run */ }
  };

  replay.addEventListener("click", () => { pending = false; play(); });
  I18N.onChange(() => { if (started) { pending = false; play(); } else if (REDUCE) finish(); });

  if (REDUCE || !("IntersectionObserver" in window)) { finish(); return; }
  reset();
  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (!visible) return;
    if (!started) { started = true; play(); }
    else if (pending) { pending = false; play(); }
  }, { threshold: 0.35 }).observe(fig);
};

// --- Sendo: support request -> classify -> retrieve -> expert + tool -> answer + ticket
const sendo = document.querySelector('[data-run="sendo"]');
if (sendo) makeRun(sendo, async (r) => {
  r.activate(0); r.show(r.$(".run__typing")); await r.wait(1100);
  r.hide(r.$(".run__typing")); r.show(r.$(".bubble--user")); await r.wait(1000);
  r.complete(0);

  r.activate(1); await r.wait(350);
  for (const s of r.$$(".stamp")) { r.show(s); await r.wait(260); }
  await r.wait(500); r.complete(1);

  r.activate(2); await r.wait(300);
  for (const d of r.$$(".doc")) { r.show(d); await r.wait(280); }
  await r.wait(500); r.complete(2);

  r.activate(3); r.show(r.$(".call"));
  await r.type(r.$('[data-run-text="sendo.call"]'));
  await r.wait(450); r.show(r.$(".call__res")); await r.wait(900); r.complete(3);

  r.activate(4); r.show(r.$(".bubble--agent"));
  await r.stream(r.$('[data-run-text="sendo.answer"]'));
  await r.wait(400); r.show(r.$(".ticket")); await r.wait(500);
  r.complete(4);
});

// --- Ask Forge: student question -> PDF page found + highlighted -> tutor asks back -> follow-ups
const forge = document.querySelector('[data-run="forge"]');
if (forge) makeRun(forge, async (r) => {
  r.activate(0); r.show(r.$(".run__typing")); await r.wait(1000);
  r.hide(r.$(".run__typing")); r.show(r.$(".bubble--user")); await r.wait(1000);
  r.complete(0);

  r.activate(1); await r.wait(300);
  r.show(r.$(".page")); await r.wait(550);
  r.$(".page mark").classList.add("is-lit"); await r.wait(1300);
  r.complete(1);

  r.activate(2); r.show(r.$(".bubble--agent"));
  await r.stream(r.$('[data-run-text="forge.answer"]'), 75);
  await r.wait(350); r.show(r.$(".cite")); await r.wait(700);
  r.complete(2);

  r.activate(3); await r.wait(300);
  for (const c of r.$$(".chip")) { r.show(c); await r.wait(300); }
  await r.wait(400); r.complete(3);
});

// --- ArchAgent: hidden payload in a doc -> prompt-only model hijacked -> same model under a schema stays safe -> verdict
const arch = document.querySelector('[data-run="arch"]');
if (arch) makeRun(arch, async (r) => {
  r.activate(0); await r.wait(300);
  r.show(r.$(".page")); await r.wait(600);
  r.$(".page mark").classList.add("is-lit"); await r.wait(900);
  r.show(r.$(".flag")); await r.wait(900);
  r.complete(0);

  r.activate(1); r.show(r.$(".think"));
  await r.type(r.$('[data-run-text="arch.think"]'), 22);
  await r.wait(400); r.show(r.$(".bubble--bad"));
  await r.type(r.$('[data-run-text="arch.out"]'), 45);
  await r.wait(300); r.show(r.$(".stamp--danger")); await r.wait(1000);
  r.complete(1);

  r.activate(2); r.show(r.$(".json")); await r.wait(250);
  for (const l of r.$$(".json__line")) { r.show(l); await r.wait(420); }
  await r.wait(300);
  for (const s of r.$$(".run__step:nth-child(3) .stamp")) { r.show(s); await r.wait(380); }
  await r.wait(900); r.complete(2);

  r.activate(3); await r.wait(250);
  for (const v of r.$$(".verdict__row")) { r.show(v); await r.wait(450); }
  await r.wait(300); r.show(r.$(".ticket")); await r.wait(500);
  r.complete(3);
});

// --- Road damage: three countries' photos -> ground-truth boxes draw in -> domain gap bars -> next experiment
const road = document.querySelector('[data-run="road"]');
if (road) makeRun(road, async (r) => {
  r.activate(0); await r.wait(250);
  for (const s of r.$$(".shot")) { r.show(s); await r.wait(320); }
  await r.wait(500); r.complete(0);

  r.activate(1);
  for (const s of r.$$(".shot")) { s.classList.add("is-lit"); await r.wait(380); }
  await r.wait(300);
  for (const l of r.$$(".legend li")) { r.show(l); await r.wait(180); }
  await r.wait(700); r.complete(1);

  r.activate(2); await r.wait(250);
  for (const b of r.$$(".bar")) { r.show(b); await r.wait(260); }
  await r.wait(1200); r.complete(2);

  r.activate(3); r.show(r.$(".ticket")); await r.wait(500);
  r.show(r.$(".status")); await r.wait(600);
  r.complete(3);
});

// --- Pac-Man: plateau -> colour hypothesis (no gain) -> penalty hypothesis (no gain) -> long training breaks through
const pac = document.querySelector('[data-run="pac"]');
if (pac) makeRun(pac, async (r) => {
  const step = (i) => r.$(`.run__step:nth-child(${i})`);
  r.activate(0); await r.wait(250);
  for (const b of step(1).querySelectorAll(".bar")) { r.show(b); await r.wait(380); }
  await r.wait(500); r.show(step(1).querySelector(".cite")); await r.wait(900);
  r.complete(0);

  r.activate(1);
  for (const g of r.$$(".ghost")) { r.show(g); await r.wait(500); }
  await r.wait(900); r.show(step(2).querySelector(".stamp")); await r.wait(900);
  r.complete(1);

  r.activate(2); await r.wait(250);
  for (const b of step(3).querySelectorAll(".bar")) { r.show(b); await r.wait(320); }
  await r.wait(600); r.show(step(3).querySelector(".stamp")); await r.wait(900);
  r.complete(2);

  r.activate(3); r.show(r.$(".chart")); await r.wait(300);
  r.$(".chart").classList.add("is-lit"); await r.wait(3200);
  r.show(r.$(".ticket")); await r.wait(600);
  r.complete(3);
});

// --- Olympus Quiz: product tour, each step swaps the live-site screenshot
const quiz = document.querySelector('[data-run="quiz"]');
if (quiz) makeRun(quiz, async (r) => {
  const shots = r.$$("[data-shot]");
  const on = (key) => shots.forEach((s) => s.classList.toggle("is-on", s.dataset.shot === key));
  const txt = (i) => r.$(`.run__step:nth-child(${i + 1}) .tour__txt`);
  const scenes = [["home"], ["q-right", "q-multi"], ["q-wrong", "guide"], ["farm", "forest", "neon"]];
  r.show(r.$(".tour__screen"));
  for (let i = 0; i < scenes.length; i++) {
    r.activate(i); r.show(txt(i));
    for (const key of scenes[i]) { on(key); await r.wait(2300); }
    r.complete(i);
  }
});

// --- License plates: real crop -> adaptive mask + components -> 32x32 tiles read one by one -> 7/8 with the miss shown
const plate = document.querySelector('[data-run="plate"]');
if (plate) makeRun(plate, async (r) => {
  r.activate(0); r.show(r.$(".plate-img")); await r.wait(1200);
  r.complete(0);

  r.activate(1); r.show(r.$(".plate-stack")); await r.wait(900);
  r.$(".plate-stack").classList.add("is-lit"); await r.wait(800);
  r.show(r.$(".run__step:nth-child(2) .cite")); await r.wait(800);
  r.complete(1);

  r.activate(2); r.show(r.$(".plate-tiles")); await r.wait(400);
  for (const c of r.$$(".reads li")) { r.show(c); await r.wait(c.classList.contains("is-wrong") ? 520 : 200); }
  await r.wait(700); r.complete(2);

  r.activate(3);
  for (const v of r.$$(".verdict__row")) { r.show(v); await r.wait(450); }
  await r.wait(250); r.show(r.$(".ticket")); await r.wait(500);
  r.complete(3);
});
