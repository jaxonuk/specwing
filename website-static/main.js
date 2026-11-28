/* Specwing site — no dependencies. */
(() => {
  // Put the real download URLs here when the build is published.
  const DOWNLOADS = {
    installer: 'https://github.com/jaxonuk/specwing/raw/refs/heads/main/release/0.1.0/Specwing-0.1.0-win-x64-setup.exe',
    portable: 'https://github.com/jaxonuk/specwing/raw/refs/heads/main/release/0.1.0/Specwing-0.1.0-win-x64-portable.exe'
  };

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  document.querySelectorAll('[data-download]').forEach(a => {
    const url = DOWNLOADS[a.dataset.download];
    if (url) a.href = url;
  });

  /* ---------- nav: scrolled state, progress, active section ---------- */
  const nav = $('#nav'), bar = $('#progress');
  const links = $$('.nav__links a');
  const onScroll = () => {
    const y = window.scrollY, max = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle('is-scrolled', y > 8);
    bar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  const secIO = new IntersectionObserver(es => {
    es.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(l => l.classList.toggle('is-active', l.getAttribute('href') === '#' + e.target.id));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  links.forEach(l => { const s = $(l.getAttribute('href')); if (s) secIO.observe(s); });

  /* ---------- scroll reveal ---------- */
  const io = new IntersectionObserver(es => {
    es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
  }, { threshold: 0.15, rootMargin: '0px 0px -60px 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  /* ---------- hero streamline field (canvas) ---------- */
  const cvs = $('#field');
  if (cvs && !reduce) {
    const ctx = cvs.getContext('2d');
    let W = 0, H = 0, dpr = 1, parts = [], running = true, mx = -9999, my = -9999, t = 0;
    const N = innerWidth < 700 ? 45 : 90;
    const resize = () => {
      dpr = Math.min(2, devicePixelRatio || 1);
      const r = cvs.getBoundingClientRect();
      W = r.width; H = r.height;
      cvs.width = W * dpr; cvs.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const spawn = (p, fresh) => {
      p.x = fresh ? Math.random() * W : -40 + Math.random() * W * 0.6;
      p.y = fresh ? Math.random() * H : H * (0.4 + Math.random() * 0.8);
      p.s = 0.5 + Math.random() * 1.3;
      p.len = 30 + Math.random() * 90;
      p.a = 0.08 + Math.random() * 0.32;
      p.w = Math.random() < 0.12 ? 1.6 : 0.8;
      p.ph = Math.random() * 6.28;
      p.life = 0;
      return p;
    };
    resize(); for (let i = 0; i < N; i++) parts.push(spawn({}, true));
    addEventListener('resize', resize);
    const hero = $('.hero');
    hero.addEventListener('pointermove', e => { const r = cvs.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
    hero.addEventListener('pointerleave', () => { mx = my = -9999; });
    new IntersectionObserver(([e]) => { running = e.isIntersecting; if (running) requestAnimationFrame(loop); }).observe(hero);
    function loop() {
      if (!running || document.hidden) return;
      t += 0.016;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        // flow: up-right like the wing, with a slow wave
        let ang = -0.62 + 0.22 * Math.sin(p.x * 0.004 + t * 0.6 + p.ph) + 0.1 * Math.cos(p.y * 0.006 - t * 0.4);
        const dx = p.x - mx, dy = p.y - my, d2 = dx * dx + dy * dy;
        if (d2 < 32000) ang -= 0.5 * (1 - d2 / 32000) * Math.sign(dy || 1);
        const vx = Math.cos(ang) * p.s * 2.2, vy = Math.sin(ang) * p.s * 2.2;
        p.x += vx; p.y += vy; p.life += 0.012;
        const fade = Math.min(1, p.life) * p.a;
        const ex = p.x - vx / (p.s * 2.2) * p.len, ey = p.y - vy / (p.s * 2.2) * p.len;
        const g = ctx.createLinearGradient(ex, ey, p.x, p.y);
        g.addColorStop(0, 'rgba(76,111,255,0)');
        g.addColorStop(1, `rgba(143,166,255,${fade})`);
        ctx.strokeStyle = g; ctx.lineWidth = p.w; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(p.x, p.y); ctx.stroke();
        if (p.x > W + 60 || p.y < -60) spawn(p, false);
      }
      requestAnimationFrame(loop);
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && running) requestAnimationFrame(loop); });
    requestAnimationFrame(loop);
  }

  /* ---------- wing follows the pointer a little ---------- */
  const wing = $('#wing');
  if (wing && fine && !reduce) {
    $('.hero').addEventListener('pointermove', e => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      wing.style.transform = `perspective(900px) rotateY(${x * 14}deg) rotateX(${-y * 10}deg) translate3d(${x * 14}px, ${y * 10}px, 0)`;
    });
    $('.hero').addEventListener('pointerleave', () => { wing.style.transform = ''; });
  }

  /* ---------- magnetic buttons ---------- */
  if (fine && !reduce) $$('.magnetic').forEach(b => {
    b.addEventListener('pointermove', e => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`;
    });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  });

  /* ---------- film ---------- */
  const film = $('#film'), video = $('#film-video'), playBtn = $('#filmPlay'), frame = $('#filmFrame');
  const play = () => {
    film.classList.add('is-playing');
    video.controls = true; video.muted = false;
    const p = video.play(); if (p && p.catch) p.catch(() => { video.muted = true; video.play(); });
  };
  playBtn.addEventListener('click', play);
  video.addEventListener('ended', () => { film.classList.remove('is-playing'); video.controls = false; video.currentTime = 0; });
  video.addEventListener('pause', () => { if (video.ended) return; });
  $$('[data-play]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault();
    film.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    setTimeout(play, reduce ? 0 : 700);
  }));
  // pause when scrolled away
  new IntersectionObserver(([e]) => { if (!e.isIntersecting && !video.paused) video.pause(); }, { threshold: 0.2 }).observe(video);

  /* ---------- scroll-linked: film frame tilts flat, figures parallax ---------- */
  const stage = $('#filmStage');
  const para = $$('.parallax');
  let ticking = false;
  const onScrollFx = () => {
    ticking = false;
    if (reduce) return;
    const r = stage.getBoundingClientRect();
    const p = clamp(1 - (r.top - innerHeight * 0.15) / (innerHeight * 0.75), 0, 1);
    const e = 1 - Math.pow(1 - p, 3);
    frame.style.transform = `rotateX(${(1 - e) * 22}deg) scale(${0.88 + 0.12 * e}) translateY(${(1 - e) * 40}px)`;
    frame.style.opacity = String(0.35 + 0.65 * e);
    para.forEach(el => {
      const rr = el.getBoundingClientRect();
      const c = rr.top + rr.height / 2 - innerHeight / 2;
      el.style.translate = `0 ${c * parseFloat(el.dataset.speed)}px`;
    });
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScrollFx); } }, { passive: true });
  onScrollFx();

  /* ---------- product tour ---------- */
  const TABS = [
    { label: 'Assign', title: 'Describe the ticket in plain language', body: 'Pick the repository, say what should change, and choose what done means: a pull request, a deploy to staging or a local patch. Then press Assign.', img: 'assets/assign.webp', alt: 'Assign task dialog with the ticket text and the Deliver to staging option selected' },
    { label: 'Acceptance', title: 'Criteria before code', body: 'An analyst agent reads the ticket and the repository, then writes observable acceptance criteria. When your answer would change what ships, Specwing asks once and can save it as a repository rule.', img: 'assets/decision.webp', alt: 'Task view asking how a sold-out size should appear, above the acceptance criteria' },
    { label: 'Repair', title: 'Real checks, automatic repair', body: 'Work happens in an isolated Git worktree. Your repository’s own checks run, including real browser flows. When one fails, the failure and its evidence go back to the agent for another round.', img: 'assets/repair.webp', alt: 'Task repairing: one criterion passed, one failed, with the code diff alongside' },
    { label: 'Deliver', title: 'Proof you can paste into the PR', body: 'Every criterion links to the check, screenshot and revision that verified it. Copy the acceptance record into your pull request as GitHub Markdown.', img: 'assets/delivered.webp', alt: 'Delivered task with 4 of 4 criteria verified at revision ef63752' },
    { label: 'Studio', title: 'See who is doing what', body: 'Agents sit in their role’s room, from Planning and Build to QA and Shipping. Live work shows each job, and a question mark appears when a task needs you.', img: 'assets/studio.webp', alt: 'Studio pixel office with agents at desks and a live work panel' },
    { label: 'Dashboard', title: 'Usage you can account for', body: 'Tokens, cache reads, spend and runs over the last 14 days, by agent, provider, model and repository, next to task and job status.', img: 'assets/dashboard.webp', alt: 'Dashboard with token, spend and run totals and a tokens-per-day chart' }
  ];
  const DUR = 6000;
  const tabsEl = $('#tabs'), shots = $('#tourShots'), text = $('.tour__text');
  const tTitle = $('#tourTitle'), tBody = $('#tourBody'), tStep = $('#tourStep');
  let cur = 0, timer = null, paused = false, inView = false;
  const btns = TABS.map((t, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tab'; b.setAttribute('role', 'tab'); b.id = 'tab-' + i;
    b.innerHTML = `${t.label}<span class="tab__bar"></span>`;
    b.style.setProperty('--dur', DUR + 'ms');
    b.addEventListener('click', () => select(i, true));
    tabsEl.appendChild(b);
    const im = document.createElement('img');
    im.src = t.img; im.alt = t.alt; im.loading = i ? 'lazy' : 'eager'; im.decoding = 'async';
    shots.appendChild(im);
    return b;
  });
  const imgs = $$('img', shots);
  tabsEl.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const n = (cur + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    select(n, true); btns[n].focus();
  });
  function select(i, user) {
    cur = i;
    btns.forEach((b, k) => { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
    // restart progress bar
    const barEl = btns[i].querySelector('.tab__bar'); barEl.style.animation = 'none'; void barEl.offsetWidth; barEl.style.animation = '';
    imgs.forEach((m, k) => m.classList.toggle('is-on', k === i));
    tTitle.textContent = TABS[i].title; tBody.textContent = TABS[i].body; tStep.textContent = `Step ${i + 1} of ${TABS.length}`;
    text.classList.remove('swap'); void text.offsetWidth; text.classList.add('swap');
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    const stop = paused || !inView || reduce;
    tabsEl.classList.toggle('is-paused', stop);
    if (!stop) timer = setTimeout(() => select((cur + 1) % TABS.length), DUR);
  }
  const tour = $('#tour');
  [tabsEl, $('#tourWindow')].forEach(el => {
    el.addEventListener('pointerenter', () => { paused = true; schedule(); });
    el.addEventListener('pointerleave', () => { paused = false; select(cur); });
    el.addEventListener('focusin', () => { paused = true; schedule(); });
    el.addEventListener('focusout', () => { paused = false; schedule(); });
  });
  new IntersectionObserver(([e]) => { const was = inView; inView = e.isIntersecting; if (inView !== was) inView ? select(cur) : schedule(); }, { threshold: 0.35 }).observe(tour);
  select(0);

  /* tilt the tour window toward the pointer */
  const win = $('#tourWindow');
  if (fine && !reduce) {
    win.addEventListener('pointermove', e => {
      const r = win.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      win.style.transform = `perspective(1400px) rotateY(${x * 5}deg) rotateX(${-y * 4}deg)`;
    });
    win.addEventListener('pointerleave', () => { win.style.transform = ''; });
  }

  /* ---------- acceptance record plays through when visible ---------- */
  const rec = $('#record');
  const items = $$('#recList li'), count = $('#recCount'), badge = $('#recBadge');
  const setPass = (li) => { li.classList.remove('is-run'); li.classList.add('is-pass'); li.querySelector('.lbl').textContent = 'Passed'; };
  if (reduce) { items.forEach(setPass); count.textContent = '4'; badge.textContent = 'Delivered'; badge.classList.add('is-done'); }
  else {
    items.forEach(li => { li.querySelector('.lbl').textContent = 'Waiting'; });
    let played = false;
    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || played) return; played = true;
      items.forEach((li, i) => {
        setTimeout(() => { li.classList.add('is-run'); li.querySelector('.lbl').textContent = 'Verifying'; }, 500 + i * 650);
        setTimeout(() => { setPass(li); count.textContent = String(i + 1); if (i === items.length - 1) { badge.textContent = 'Delivered'; badge.classList.add('is-done'); } }, 1300 + i * 650);
      });
    }, { threshold: 0.45 }).observe(rec);
  }

  /* ---------- card spotlight ---------- */
  if (fine) $$('.card').forEach(c => c.addEventListener('pointermove', e => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`);
  }));

  /* ---------- faq: one open at a time ---------- */
  const ds = $$('.faq details');
  ds.forEach(d => d.addEventListener('toggle', () => { if (d.open) ds.forEach(o => { if (o !== d) o.open = false; }); }));
})();
