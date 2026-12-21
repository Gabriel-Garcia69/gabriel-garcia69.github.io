(() => {
  'use strict';
  const doc = document, root = doc.documentElement;
  const $ = (s, c = doc) => c.querySelector(s);
  const $$ = (s, c = doc) => Array.from(c.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeIO = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const mqPin = matchMedia('(min-width: 960px) and (min-height: 640px)');
  const mqRM = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => mqRM.matches;

  /* ── 1. Texto que pasa de código a persona ── */
  function splitChars(el) {
    let i = 0;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    const walk = node => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          const frag = doc.createDocumentFragment();
          Array.from(n.textContent).forEach(ch => {
            if (/\s/.test(ch)) { frag.appendChild(doc.createTextNode(ch)); return; }
            const s = doc.createElement('span');
            s.className = 'ch'; s.setAttribute('aria-hidden', 'true');
            s.style.setProperty('--i', i++); s.textContent = ch;
            frag.appendChild(s);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
    return i;
  }
  function splitWords(el) {
    const p = $('p', el) || el;
    const words = p.textContent.trim().split(/\s+/);
    p.textContent = '';
    words.forEach((w, k) => {
      const s = doc.createElement('span');
      s.className = 'wd'; s.style.setProperty('--i', k); s.textContent = w;
      p.appendChild(s);
      if (k < words.length - 1) p.appendChild(doc.createTextNode(' '));
    });
  }

  const heroName = $('.hero__name');
  const contactTitle = $('.contact__title');
  const quote = $('.about__quote');
  const heroChars = heroName ? splitChars(heroName) : 0;
  if (contactTitle) splitChars(contactTitle);
  if (quote) splitWords(quote);

  /* ── 2. Escenario fijo con cámara (escritorio) o lista simple ── */
  const WIDE = { x: .5, y: .5, z: 1 };
  const parseCam = str => (str || '.5,.5,1.4').split(';').map(k => {
    const [x, y, z] = k.split(',').map(Number);
    return { x, y, z };
  });
  // Un paso empieza con la captura completa y la cámara se acerca a lo importante.
  // Con dos puntos de interés, después se desplaza del primero al segundo.
  function camAt(keys, local) {
    let a = WIDE, b = keys[0], t;
    if (keys.length === 1) t = clamp((local - .08) / .54);
    else if (local < .5) t = clamp((local - .06) / .28);
    else { a = keys[0]; b = keys[1]; t = clamp((local - .5) / .34); }
    t = easeIO(t);
    return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
  }

  const worlds = $$('.world').map(el => {
    const shots = $$('.shot', el);
    return {
      el, shots, n: shots.length, active: 0, timer: 0, preloaded: false,
      cam: shots.map(s => parseCam(s.dataset.cam)),
      ticks: $$('.tick', el), count: $('.count b', el), frame: $('.frame', el)
    };
  });
  let pinned = false, vh = innerHeight, queued = false;

  function applyMode() {
    root.classList.toggle('reduced', reduced());
    pinned = mqPin.matches && !reduced();
    root.classList.toggle('is-pinned', pinned);
    vh = innerHeight;
    worlds.forEach(w => {
      w.frame.style.setProperty('--fw', w.frame.clientWidth + 'px');
      w.shots.forEach((s, i) => {
        s.classList.toggle('is-active', i === 0);
        s.classList.remove('is-prev');
        s.style.removeProperty('--s'); s.style.removeProperty('--tx'); s.style.removeProperty('--ty');
      });
      w.active = 0; paintStep(w, 0);
    });
    schedule();
  }

  function paintStep(w, i) {
    w.ticks.forEach((t, k) => {
      t.classList.toggle('is-on', k === i);
      if (k === i) t.setAttribute('aria-current', 'step'); else t.removeAttribute('aria-current');
    });
    if (w.count) w.count.textContent = i + 1;
  }

  function setActive(w, i) {
    if (w.active === i) return;
    const prev = w.shots[w.active], cur = w.shots[i];
    w.shots.forEach(s => { if (s !== prev && s !== cur) s.classList.remove('is-active', 'is-prev'); });
    prev.classList.remove('is-active'); prev.classList.add('is-prev');
    cur.classList.remove('is-prev'); cur.classList.add('is-active');
    w.active = i;
    clearTimeout(w.timer);
    w.timer = setTimeout(() => prev.classList.remove('is-prev'), 1000);
    paintStep(w, i);
    w.frame.classList.remove('is-sweeping'); void w.frame.offsetWidth; w.frame.classList.add('is-sweeping');
  }

  function update() {
    queued = false;
    if (!pinned) return;
    for (const w of worlds) {
      const r = w.el.getBoundingClientRect();
      if (!w.preloaded && r.top < vh * 2.4 && r.bottom > -vh) {
        w.preloaded = true;
        $$('img', w.el).forEach(im => { im.loading = 'eager'; });
      }
      if (r.bottom < -vh * .5 || r.top > vh * 1.5) continue;
      const total = Math.max(1, r.height - vh);
      const p = clamp(-r.top / total);
      const x = p * w.n;
      const i = Math.min(w.n - 1, Math.floor(x));
      const local = x - i;
      setActive(w, i);
      const c = camAt(w.cam[i], local);
      const tx = clamp(.5 - c.x * c.z, 1 - c.z, 0);
      const ty = clamp(.5 - c.y * c.z, 1 - c.z, 0);
      const el = w.shots[i];
      el.style.setProperty('--s', c.z.toFixed(4));
      el.style.setProperty('--tx', tx.toFixed(4));
      el.style.setProperty('--ty', ty.toFixed(4));
    }
  }
  function schedule() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', () => {
    vh = innerHeight;
    worlds.forEach(w => w.frame.style.setProperty('--fw', w.frame.clientWidth + 'px'));
    schedule();
  });
  addEventListener('load', schedule);

  worlds.forEach(w => w.ticks.forEach((t, i) => t.addEventListener('click', () => {
    const smooth = reduced() ? 'auto' : 'smooth';
    if (!pinned) { w.shots[i].scrollIntoView({ block: 'center', behavior: smooth }); return; }
    const top = w.el.offsetTop + ((i + .34) / w.n) * (w.el.offsetHeight - vh);
    scrollTo({ top, behavior: smooth });
  })));

  /* ── 3. Portada: las bandas se abren al pasar o enfocar ── */
  const bandItems = $$('.bands > li');
  let userTouched = false;
  const openBand = li => bandItems.forEach(x => x.classList.toggle('is-open', x === li));
  bandItems.forEach(li => {
    li.addEventListener('pointerenter', () => { userTouched = true; openBand(li); });
    li.addEventListener('focusin', () => { userTouched = true; openBand(li); });
  });

  /* ── 4. Barra, rail y entradas ── */
  const bar = $('.bar');
  const toneEls = $$('main [data-tone], footer[data-tone]');
  const inStrip = new Set();
  const ioTone = new IntersectionObserver(es => {
    es.forEach(e => (e.isIntersecting ? inStrip.add(e.target) : inStrip.delete(e.target)));
    const cur = toneEls.filter(el => inStrip.has(el)).pop();
    if (!cur) return;
    const cs = getComputedStyle(cur);
    bar.style.setProperty('--bar-bg', cs.getPropertyValue('--w-bg').trim() || '#E7E7EC');
    bar.style.setProperty('--bar-fg', cs.getPropertyValue('--w-fg').trim() || '#17182F');
  }, { rootMargin: '0px 0px -95% 0px' });
  toneEls.forEach(el => ioTone.observe(el));

  const rail = $('.rail');
  const railLinks = $$('.rail a');
  const centered = new Set();
  const ioCenter = new IntersectionObserver(es => {
    es.forEach(e => (e.isIntersecting ? centered.add(e.target) : centered.delete(e.target)));
    const cur = worlds.map(w => w.el).filter(el => centered.has(el)).pop();
    railLinks.forEach(a => {
      if (cur && a.dataset.w === cur.id) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    rail.classList.toggle('on', !!cur);
  }, { rootMargin: '-50% 0px -50% 0px' });
  worlds.forEach(w => ioCenter.observe(w.el));

  function countUp(el) {
    const to = +el.dataset.to, money = el.hasAttribute('data-money');
    const fmt = v => (money ? '$' : '') + v.toLocaleString('es-MX');
    if (reduced()) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), dur = 1500;
    const step = t => {
      const k = clamp((t - t0) / dur);
      el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = fmt(0);
    requestAnimationFrame(step);
  }

  const ioIn = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target;
    el.classList.add('is-in');
    $$('[data-count]', el).forEach(countUp);
    ioIn.unobserve(el);
  }), { rootMargin: '0px 0px -30% 0px' });
  worlds.forEach(w => ioIn.observe(w.el));
  if (quote) ioIn.observe(quote);

  const ioLive = new IntersectionObserver(es => es.forEach(e => e.target.classList.toggle('is-live', e.isIntersecting)), { rootMargin: '120px 0px' });
  worlds.forEach(w => ioLive.observe(w.el));

  /* ── 5. Arranque ── */
  applyMode();
  mqPin.addEventListener('change', applyMode);
  mqRM.addEventListener('change', applyMode);

  const ready = () => {
    if (root.classList.contains('is-ready')) return;
    root.classList.add('is-ready');
    if (heroName && !reduced()) setTimeout(() => heroName.classList.add('settled'), heroChars * 34 + 1500);
    setTimeout(() => { if (!userTouched && !reduced()) openBand(bandItems[0]); }, 2600);
  };
  (doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(ready));
  setTimeout(ready, 1800);
})();

/* ── Tráiler de Abby's Tower: se abre en un diálogo sin salir de la página ── */
(() => {
  const dlg = document.getElementById('abby-trailer');
  if (!dlg || typeof dlg.showModal !== 'function') return;
  const video = dlg.querySelector('video');
  document.querySelectorAll('[data-trailer]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    dlg.showModal();
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
  }));
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => video.pause());
})();
