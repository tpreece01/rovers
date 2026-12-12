// ROVERTEXT remote control. Key a three-figure page number and the set "searches": the page
// counter in the header rolls on until the page comes round, then the screen changes. Pages
// that are not in service are searched for for ever, just as on a real set. The coloured keys
// follow the Fastext row; HOLD stops the subpages turning; REVEAL shows concealed answers.
// Without this script every page still works by its links.
(() => {
  const tt = document.getElementById("tt");
  if (!tt) return;
  const numbers = JSON.parse(document.getElementById("tt-numbers").textContent);
  const inService = new Set(numbers);
  const hdrP = document.getElementById("hdr-p");
  const hdrNum = document.getElementById("hdr-num");
  const hdrClock = document.getElementById("hdr-clock");

  let current = Number(tt.dataset.page);
  let sub = 0, hold = false, typed = "", rolling = null, cycle = null, request = 0;

  // The clock: the date is always Wednesday 5th November 1975, but the time is now.
  const tick = () => { hdrClock.textContent = new Date().toTimeString().slice(0, 8); };
  tick();
  setInterval(tick, 1000);

  const showP = (text) => { hdrP.textContent = text; };
  const subs = () => [...tt.querySelectorAll(".sub")];
  function showSub(i) {
    const all = subs();
    sub = (i + all.length) % all.length;
    all.forEach((s, k) => s.classList.toggle("on", k === sub));
  }
  function startCycle() {
    clearInterval(cycle);
    if (subs().length > 1) cycle = setInterval(() => { if (!hold) showSub(sub + 1); }, 9000);
  }

  function stopRolling() { clearInterval(rolling); rolling = null; }
  function roll() {
    stopRolling();
    let k = Number(hdrNum.textContent) || current;
    rolling = setInterval(() => { k = k >= 899 ? 100 : k + 1; hdrNum.textContent = k; }, 40);
  }

  function go(n, push = true) {
    typed = "";
    hold = false;
    showP(`P${n}`);
    const ticket = ++request;
    roll();
    if (!inService.has(n)) return; // keep searching: the page never comes round
    const wait = new Promise((r) => setTimeout(r, 450 + Math.random() * 900));
    const load = fetch(`${n}.html`).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
    Promise.all([load, wait]).then(([html]) => {
      if (ticket !== request) return;
      const doc = new DOMParser().parseFromString(html, "text/html");
      const body = doc.getElementById("tt-body");
      if (!body) throw new Error("no page");
      document.getElementById("tt-body").replaceWith(body);
      document.title = doc.title;
      stopRolling();
      current = n;
      tt.dataset.page = n;
      tt.classList.remove("reveal");
      hdrNum.textContent = n;
      showSub(0);
      startCycle();
      if (push) { try { history.pushState({ n }, "", `${n}.html`); } catch (e) { /* file: pages */ } }
    }).catch(() => { if (ticket === request) location.href = `${n}.html`; });
  }

  function step(dir) {
    const i = numbers.indexOf(current);
    const next = numbers[(i + dir + numbers.length) % numbers.length];
    go(next);
  }

  function press(key) {
    if (/^[0-9]$/.test(key)) {
      if (!typed && (key === "0" || key === "9")) return; // pages run from 100 to 899
      typed += key;
      showP(`P${typed.padEnd(3, "-")}`);
      if (typed.length === 3) go(Number(typed));
      return;
    }
    const fast = (document.getElementById("tt-body").dataset.fast || "").split(",").map(Number);
    switch (key) {
      case "r": case "R": go(fast[0]); break;
      case "g": case "G": go(fast[1]); break;
      case "y": case "Y": go(fast[2]); break;
      case "c": case "C": case "b": case "B": go(fast[3]); break;
      case "i": case "I": go(100); break;
      case "h": case "H":
        hold = !hold;
        showP(hold ? "HOLD" : `P${current}`);
        break;
      case "?": case "v": case "V": tt.classList.toggle("reveal"); break;
      case "ArrowUp": case "+": step(1); break;
      case "ArrowDown": case "-": step(-1); break;
      case "ArrowRight": showSub(sub + 1); startCycle(); break;
      case "ArrowLeft": showSub(sub - 1); startCycle(); break;
      default: return false;
    }
    return true;
  }

  document.addEventListener("keydown", (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.target.closest("input, textarea")) return;
    if (press(ev.key) !== false) {
      if (ev.key.startsWith("Arrow")) ev.preventDefault();
      const b = document.querySelector(`.remote [data-key="${CSS.escape(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key)}"]`);
      if (b) { b.classList.add("pressed"); setTimeout(() => b.classList.remove("pressed"), 120); }
    }
  });
  document.querySelector(".remote")?.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-key]");
    if (b) press(b.dataset.key);
  });
  tt.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-page]");
    if (!a) return;
    ev.preventDefault();
    go(Number(a.dataset.page));
  });
  window.addEventListener("popstate", (ev) => {
    const n = ev.state?.n || Number((location.pathname.match(/(\d{3})\.html$/) || [])[1]) || 100;
    go(n, false);
  });
  try { history.replaceState({ n: current }, ""); } catch (e) { /* file: pages */ }
  startCycle();
})();
