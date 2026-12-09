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

  const memberList = $('#memberList'), addMember = $('#addMember'), progress = $('#formProgress');
  const payerCount = $('#payerCount');
  function updateMembers(){
    const rows = $$('.member-row', memberList);
    rows.forEach((row,i) => { $('.member-index',row).textContent = String(i+1).padStart(2,'0'); $('.remove-member',row).disabled = rows.length <= 3; });
    if(addMember){ addMember.disabled = rows.length >= 4; addMember.textContent = rows.length >= 4 ? 'MAX 4 MEMBERS' : '+ ADD MEMBER'; }
    const chosen = $$('input[name="payers[]"]:checked', memberList).length;
    if(payerCount) payerCount.textContent = `${chosen} of 2 paying members selected`;
  }
  addMember?.addEventListener('click', () => {
    if ($$('.member-row',memberList).length >= 4) return;
    const row = document.createElement('div'); row.className = 'member-row';
    row.innerHTML = '<span class="member-index"></span><input name="members[]" required maxlength="80" placeholder="Participant full name"><label class="payer-choice"><input type="checkbox" name="payers[]"><span>PAY ₹25</span></label><button type="button" class="remove-member" aria-label="Remove participant">×</button>';
    memberList.append(row); updateMembers(); row.querySelector('input[name="members[]"]').focus();
  });
  memberList?.addEventListener('click', e => { const btn=e.target.closest('.remove-member'); if(btn && !btn.disabled){btn.closest('.member-row').remove();updateMembers();} });
  memberList?.addEventListener('change', updateMembers);
  updateMembers();

  const statusForm=$('#statusForm'), statusMessage=$('#statusMessage'), statusResult=$('#statusResult');
  statusForm?.addEventListener('submit',async e=>{e.preventDefault();statusMessage.textContent='VERIFYING SECURE TEAM RECORD…';statusResult.innerHTML='';const fd=new FormData(statusForm);const cfg=window.EVENT_CONFIG||{};if(!cfg.apiBaseUrl){statusMessage.textContent='Status service is not connected yet. Please contact the organisers.';return;}const button=$('#statusSubmit');button.disabled=true;try{const r=await fetch(cfg.apiBaseUrl.replace(/\/$/,'')+'/api/status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({registrationId:String(fd.get('registrationId')||'').trim(),trackingCode:String(fd.get('trackingCode')||'').trim()})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Could not verify the team details.');statusMessage.textContent='SECURE RECORD FOUND';statusResult.innerHTML='<div class=\"status-result-head\"><span>TEAM</span><b>'+escapeHTML(d.teamName)+'</b><span>REFERENCE</span><b>'+escapeHTML(d.registrationId)+'</b><span>OVERALL STATUS</span><b class=\"status-state '+(d.teamStatus==='CONFIRMED'?'is-confirmed':'is-pending')+'\">'+escapeHTML(d.teamStatus)+'</b></div><div class=\"status-payers\">'+(d.payers||[]).map(p=>'<div><span>'+escapeHTML(p.name)+'</span><b class=\"'+(p.verified?'is-confirmed':'is-pending')+'\">'+(p.verified?'VERIFIED':'PENDING')+'</b></div>').join('')+'</div><p class=\"field-hint\">'+d.verifiedPaymentCount+' of 2 nominated payments verified. The organiser confirms payment after checking the official RUAS list.</p>';}catch(err){statusMessage.textContent=err.message||'Status lookup failed.';}finally{button.disabled=false;}});
  function escapeHTML(value){return String(value??'').replace(/[&<>\"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]));}
  const form = $('#registrationForm'), error = $('#formError'), submit = $('#submitBtn'), toast = $('#toast');
  function notify(message){ toast.textContent=message; toast.classList.add('show'); setTimeout(()=>toast.classList.remove('show'),6500); }
  function updateProgress(){
    if(!form || !progress) return;
    const required = $$('[required]',form); const filled = required.filter(el => el.type==='checkbox' ? el.checked : String(el.value||'').trim().length>0).length;
    progress.style.width = Math.round(filled/required.length*100)+'%';
  }
  form?.addEventListener('input', updateProgress); form?.addEventListener('change', () => {updateProgress();updateMembers();}); updateProgress();
  form?.addEventListener('submit', async e => {
    e.preventDefault(); error.textContent='';
    if (!form.reportValidity()) { error.textContent='Please complete all required fields and check the consent box.'; return; }
    const fd=new FormData(form); const members=fd.getAll('members[]').map(x=>String(x).trim()).filter(Boolean);
    const payerNames=$$('.member-row',memberList).filter(row=>$('input[name="payers[]"]',row).checked).map(row=>$('input[name="members[]"]',row).value.trim());
    if(members.length<3||members.length>4){error.textContent='A team must contain 3 or 4 members.';return;}
    if(new Set(members.map(n=>n.toLocaleLowerCase())).size!==members.length){error.textContent='Please remove duplicate member names.';return;}
    if(payerNames.length!==2){error.textContent='Select exactly two members who will each pay ₹25.';return;}
    const leader=String(fd.get('leaderName')||'').trim();
    if(!members.some(n=>n.toLocaleLowerCase()===leader.toLocaleLowerCase())){error.textContent='The team leader must also appear in the team member list.';return;}
    const cfg=window.EVENT_CONFIG||{};
    if(!cfg.apiBaseUrl){error.textContent='The team registration service is not connected yet. Please contact the organiser.';notify('Team registration is not live yet.');return;}
    const payload={teamName:String(fd.get('teamName')).trim(),college:String(fd.get('college')).trim(),leaderName:leader,email:String(fd.get('email')).trim(),phone:String(fd.get('phone')).trim(),members,payers:payerNames,notes:String(fd.get('notes')||'').trim(),consent:fd.get('consent')==='on'};
    submit.disabled=true; submit.textContent='SAVING TEAM...';
    try{
      const response=await fetch(cfg.apiBaseUrl.replace(/\/$/,'')+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const result=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(result.error||'Team details could not be saved. Please try again.');
      const ref=result.registrationId, code=result.trackingCode;
      error.innerHTML='<div class=\"registration-success\"><strong>TEAM ENTRY SAVED</strong><p>TEAM REFERENCE: <b>'+escapeHTML(ref)+'</b></p><p>PRIVATE TRACKING CODE: <b class=\"tracking-code\">'+escapeHTML(code||'NOT RETURNED')+'</b></p><p class=\"tracking-warning\">Save both values now. The private code is shown only once and cannot be recovered by the organisers.</p><a href=\"#team-status\">CHECK TEAM STATUS ↗</a><br><a href=\"https://ruasportal.msruas.ac.in/asd_EventPublicUserMaster.htm?eventID=233\" target=\"_blank\" rel=\"noopener\">OPEN RUAS REGISTRATION ↗</a></div>';
      notify('Team entry saved. Save the private tracking code before continuing.');
      form.reset(); memberList.innerHTML='';
      for(let i=0;i<3;i++){const row=document.createElement('div');row.className='member-row';row.innerHTML='<span class="member-index"></span><input name="members[]" required maxlength="80" placeholder="Participant full name"><label class="payer-choice"><input type="checkbox" name="payers[]"><span>PAY ₹25</span></label><button type="button" class="remove-member" aria-label="Remove participant" disabled>×</button>';memberList.append(row);}
      updateMembers();updateProgress();
    }catch(err){error.textContent=err.message||'Network error. Please try again.';}
    finally{submit.disabled=false;submit.innerHTML='SAVE TEAM ENTRY <span>↗</span>';}
  });


})();
