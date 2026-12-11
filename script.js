(() => {
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const preloader = $('#preloader');
  const introCfg = window.DOOMSDAY_INTRO || {};
  const motionCfg = window.DOOMSDAY_MOTION || {};
  const finishIntro = () => { if (!preloader || preloader.classList.contains('done')) return; preloader.classList.add('done'); document.body.classList.remove('intro-lock'); };
  if (preloader) {
    const title=$('#introTitle'), subtitle=$('#introSubtitle'), status=$('#introStatus'), skip=$('#skipIntro');
    if(title) title.textContent=introCfg.title || 'OPERATION DOOMSDAY';
    if(subtitle) subtitle.textContent=introCfg.subtitle || 'THE MULTIVERSE SHOWDOWN';
    if(status) status.textContent=introCfg.statusText || 'REALITY BREACH DETECTED';
    if(introCfg.background) preloader.style.setProperty('--intro-bg',introCfg.background);
    if(introCfg.accent) preloader.style.setProperty('--intro-accent',introCfg.accent);
    preloader.style.setProperty('--intro-duration',Math.max(1200,Number(introCfg.durationMs)||5200)+'ms');
    if(Number(introCfg.glitchIntensity)===0){$('#introTitle')?.style.setProperty('animation','none');preloader.querySelectorAll('.intro-tear').forEach(el=>el.style.display='none');}
    const glitchLevel=Math.max(0,Math.min(2,Number(introCfg.glitchIntensity??1)));
    preloader.style.setProperty('--intro-glitch-positive',(4*glitchLevel)+'px');
    preloader.style.setProperty('--intro-glitch-negative',(-4*glitchLevel)+'px');
    preloader.style.setProperty('--intro-glitch-duration',Math.max(2,4-glitchLevel)+'s');
    if(skip) { skip.textContent=introCfg.skipLabel || 'SKIP INTRO ↗'; skip.addEventListener('click',finishIntro); }
    const percent=$('#bookingPercent'); if(percent){ const started=performance.now(); const tick=now=>{ if(preloader.classList.contains('done')) return; const ratio=Math.min(1,(now-started)/(Math.max(1200,Number(introCfg.durationMs)||5200))); percent.textContent=String(Math.round(ratio*100)).padStart(2,'0')+'%'; if(ratio<1) requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
    document.body.classList.add('intro-lock');
    if(introCfg.enabled===false || matchMedia('(prefers-reduced-motion: reduce)').matches) finishIntro();
    else { window.addEventListener('load',()=>setTimeout(finishIntro,Math.max(1200,Number(introCfg.durationMs)||5200)),{once:true}); setTimeout(finishIntro,Math.max(6500,(Number(introCfg.durationMs)||5200)+1800)); }
  }

  const topbar = $('#topbar');
  const onScroll = () => topbar?.classList.toggle('scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, {passive:true}); onScroll();
  const menuToggle = $('#menuToggle'), nav = $('#nav');
  menuToggle?.addEventListener('click', () => nav.classList.toggle('open'));
  $$('#nav a').forEach(a => a.addEventListener('click', () => nav.classList.remove('open')));

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => {
    if(entry.isIntersecting){ entry.target.classList.add('visible'); revealObserver.unobserve(entry.target); }
  }), {threshold:.12, rootMargin:'0px 0px -35px 0px'});
  $$('.reveal').forEach((el,i) => { if(motionCfg.enabled===false || reduceMotion){el.classList.add('visible');return;} el.style.setProperty('--reveal-distance',(Number(motionCfg.revealDistance)||54)+'px'); el.style.setProperty('--reveal-delay',((i%5)*(Number(motionCfg.staggerMs)||130))+'ms'); revealObserver.observe(el); });
  // Character art gets its own entrance and gentle floating motion as each card enters view.
  const characterObserver = new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('character-active');characterObserver.unobserve(entry.target);}}),{threshold:.18});
  $$('.character-card').forEach((card,i)=>{card.style.setProperty('--character-delay',((i%4)*.12)+'s');card.style.setProperty('--character-float',(Math.max(2,Number(motionCfg.characterFloatSeconds)||5.5)+(i%3)*.35)+'s');if(reduceMotion||motionCfg.enabled===false){card.classList.add('character-active');card.querySelector('.character-art img')?.style.setProperty('animation','none');}else characterObserver.observe(card);});
  // Per-character placement and float timing are editable in config.js.
  $$('.character-guest[data-character]').forEach((guest,i)=>{const key=guest.dataset.character,settings=motionCfg.characters?.[key]||{};for(const prop of ['top','right','bottom','left','width','height'])if(settings[prop])guest.style.setProperty('--guest-'+prop,settings[prop]);guest.style.setProperty('--guest-float',(Math.max(2,Number(motionCfg.guestFloatSeconds)||6.5)+(i%3)*.4)+'s');});

  // Subtle live ember field in the hero (respects reduced-motion preference).
  const particleCanvas = $('#particleCanvas');
  if (particleCanvas && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const ctx = particleCanvas.getContext('2d'); let particles = [], raf = 0, width = 0, height = 0;
    const resize = () => { const rect=particleCanvas.getBoundingClientRect(); const dpr=Math.min(devicePixelRatio||1,2); width=rect.width; height=rect.height; particleCanvas.width=Math.round(width*dpr); particleCanvas.height=Math.round(height*dpr); ctx.setTransform(dpr,0,0,dpr,0,0); particles=Array.from({length:Math.min(95,Math.round(width/13))},()=>({x:Math.random()*width,y:Math.random()*height,r:.5+Math.random()*1.7,v:.12+Math.random()*.45,a:.15+Math.random()*.55,dr:(Math.random()-.5)*.22})); };
    const draw = () => { ctx.clearRect(0,0,width,height); for(const p of particles){p.y-=p.v;p.x+=p.dr;if(p.y<-5){p.y=height+5;p.x=Math.random()*width;}if(p.x<-5)p.x=width+5;if(p.x>width+5)p.x=-5;ctx.beginPath();ctx.fillStyle=`rgba(183,255,104,${p.a})`;ctx.shadowBlur=9;ctx.shadowColor='#9cff4a';ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();} raf=requestAnimationFrame(draw); };
    resize(); draw(); window.addEventListener('resize',resize,{passive:true}); document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelAnimationFrame(raf);else draw();});
  }

  const glow = $('#cursorGlow');
  if (glow && matchMedia('(pointer:fine)').matches) window.addEventListener('pointermove', e => {
    glow.style.left = e.clientX + 'px'; glow.style.top = e.clientY + 'px';
  }, {passive:true});
})();
