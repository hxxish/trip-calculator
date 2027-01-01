/* Trip Calculator cloud accounts: Supabase Auth + per-user records */
(() => {
  const AUTH_URL = 'https://rxfzvsvdttskqmcdkgax.supabase.co';
  const AUTH_KEY = 'sb_publishable_Q06OiLrSOUNSoWw_pDW19A_Z0wIe1bC';
  const TABLE = 'tripcalc_records';
  const APP_URL = location.origin + location.pathname;
  const bootStarted = Date.now();
  const withTimeout = (promise, ms, label='Request timed out') => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label)), ms))
  ]);
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    document.body.classList.remove('auth-mode');
    const boot = document.getElementById('boot-screen');
    if (boot) boot.classList.add('off');
    const status = document.getElementById('st');
    if (status) status.textContent = 'Offline · this device';
    return;
  }
  const APP=window.TripCalcBridge;
  if(!APP) throw new Error('Trip Calculator app state bridge is unavailable. Refresh the page.');
  const client = window.supabase.createClient(AUTH_URL, AUTH_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let user = null, activeUid = null, loadingUid = null, pendingUser = null, pendingLegacy = null;
  let otpEmail = '', otpType = 'signup', tab = 'code', channel = null, lastWrite = 0, pendingWrites = [], passwordAdded = false, syncInFlight = false, flushInFlight = false, writesInFlight = 0;

  const css = document.createElement('style');
  css.textContent = 'body.auth-mode .w,body.auth-mode #nav,body.auth-mode #live{visibility:hidden}' +
    '#auth-gate{position:fixed;inset:0;z-index:100;background:var(--bg,#eef3f2);color:var(--tx,#0e1a19);display:none;align-items:center;justify-content:center;padding:22px;overflow:auto}' +
    '#auth-gate.on{display:flex}.ag-card{width:100%;max-width:390px;background:var(--card,#fff);border:1px solid var(--bd,#dbe5e3);border-radius:22px;padding:24px;box-shadow:var(--sh)}' +
    '.ag-brand{font-size:12px;font-weight:800;letter-spacing:.16em;color:var(--ac);margin-bottom:18px}.ag-card h1{font-size:26px;margin:0 0 6px}.ag-sub{font-size:14px;color:var(--mu);margin-bottom:20px}' +
    '.ag-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:16px 0}.ag-tabs button,.ag-btn{min-height:46px;border:1px solid var(--bd);border-radius:12px;background:var(--bg);color:var(--tx);font:inherit;font-weight:700;padding:10px 12px}' +
    '.ag-tabs button.on,.ag-btn.primary{background:var(--ac);border-color:var(--ac);color:var(--acx,#fff)}.ag-btn{width:100%;margin-top:10px}.ag-btn.google{background:var(--card);display:flex;align-items:center;justify-content:center;gap:10px}.ag-google-mark{width:19px;height:19px;flex:none;color:var(--tx)}' +
    '.ag-divider{display:flex;align-items:center;gap:10px;color:var(--mu);font-size:12px;margin:16px 0}.ag-divider:before,.ag-divider:after{content:"";height:1px;background:var(--bd);flex:1}' +
    '.ag-field{display:block;margin:12px 0 5px;font-size:13px;color:var(--mu)}.ag-input{width:100%;min-height:48px;padding:12px;border:1px solid var(--bd);border-radius:12px;background:var(--bg);color:var(--tx);font:inherit}' +
    '.ag-status{min-height:22px;margin-top:12px;color:var(--mu);font-size:13px;overflow-wrap:anywhere}.ag-link{border:0;background:none;color:var(--ac);font:inherit;font-size:13px;font-weight:700;padding:10px 0}' +
    '.ag-code{letter-spacing:.35em;text-align:center;font-size:22px}.ag-small{font-size:12px;color:var(--mu);line-height:1.5;margin-top:14px}.ag-actions{display:grid;gap:8px;margin-top:18px}.ag-actions .ag-btn{margin:0}.ag-pass-wrap{position:relative}.ag-pass-wrap .ag-input{padding-right:54px}.ag-eye{position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:var(--mu);padding:8px;min-width:40px;min-height:40px}.ag-btn,.ag-link,.ag-input{transition:background-color .2s,border-color .2s,color .2s,box-shadow .2s,transform .2s}.ag-btn:focus-visible,.ag-link:focus-visible,.ag-input:focus-visible{outline:3px solid color-mix(in srgb,var(--ac) 30%,transparent);outline-offset:2px}.ag-input:focus{border-color:var(--ac);box-shadow:0 0 0 3px color-mix(in srgb,var(--ac) 12%,transparent)}.ag-btn:not(:disabled):active{transform:scale(.985)}' + 'html[dir="rtl"] #auth-gate{direction:ltr;text-align:left}html[dir="rtl"] #auth-gate input{direction:ltr;text-align:left}';
  document.head.appendChild(css);
  const gate = document.createElement('div');
  gate.id = 'auth-gate';
  gate.dir = 'ltr';
  gate.style.direction = 'ltr';
  gate.style.textAlign = 'left';
  document.body.appendChild(gate);
  document.body.classList.add('auth-mode');
  if ($('lock')) $('lock').classList.remove('on');

  const hideBoot = () => {
    const boot=$('boot-screen');
    if(!boot)return;
    const wait=Math.max(0,450-(Date.now()-bootStarted));
    setTimeout(()=>boot.classList.add('off'),wait);
  };
  const escA = s => String(s || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const email = () => ($('auth-email')?.value || '').trim().toLowerCase();
  const pass = () => $('auth-password')?.value || '';
  const say = (m, bad) => { const e=$('auth-status'); if(e){e.textContent=m||'';e.style.color=bad?'var(--bad)':'var(--mu)';} };

  function passField(id,placeholder,autocomplete,minlength) { return '<div class="ag-pass-wrap"><input class="ag-input" id="'+id+'" type="password" autocomplete="'+autocomplete+'" '+(minlength?'minlength="8" ':'')+'placeholder="'+placeholder+'"><button class="ag-eye" type="button" data-auth-action="toggle-password" data-target="'+id+'" aria-label="Show password" title="Show password">◉</button></div>'; }
  function show(view) {
    hideBoot();
    gate.classList.add('on'); document.body.classList.add('auth-mode');
    if (view === 'migrate') {
      gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>Bring your existing data?</h1><p class="ag-sub">This phone has '+pendingLegacy.trips.length+' trips and '+pendingLegacy.exp.length+' expenses saved locally. Import them into '+escA(pendingUser.email)+'&#39;s account?</p><div class="ag-actions"><button class="ag-btn primary" data-auth-action="migrate">Import this phone&#39;s data</button><button class="ag-btn" data-auth-action="fresh">Start with an empty account</button></div><p class="ag-small">The original local data will be kept on this phone.</p><div id="auth-status" class="ag-status"></div></div>';
      return;
    }
    if (view === 'delete-account') {
      gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>Delete account?</h1><p class="ag-sub">This permanently deletes your account and all trips, expenses and settings stored in the cloud. This cannot be undone.</p><label class="ag-field">Type DELETE to confirm</label><input class="ag-input" id="delete-account-word" type="text" autocomplete="off" placeholder="DELETE"><button class="ag-btn primary" style="background:var(--bad);border-color:var(--bad)" data-auth-action="delete-account">Permanently delete account</button><button class="ag-btn" data-auth-action="cancel-delete">Cancel</button><div id="auth-status" class="ag-status"></div></div>';
      return;
    }
    if (view === 'reset' || view === 'set-password') {
      gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>'+(view==='reset'?'Choose a new password':'Add a password')+'</h1><p class="ag-sub">Use at least 8 characters.</p><label class="ag-field">New password</label>'+passField('auth-new-password','At least 8 characters','new-password',true)+'<label class="ag-field">Confirm password</label>'+passField('auth-confirm-password','Repeat password','new-password',true)+'<button class="ag-btn primary" data-auth-action="update-password">Save password</button><button class="ag-btn" data-auth-action="cancel-password">Cancel</button><div id="auth-status" class="ag-status"></div></div>';
      return;
    }
    if (view === 'verify') {
      gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>Check your email</h1><p class="ag-sub">Enter the 6-digit verification code sent to '+escA(otpEmail)+'.</p><label class="ag-field">Verification code</label><input class="ag-input ag-code" id="auth-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"><button class="ag-btn primary" data-auth-action="verify-otp">Verify email</button><button class="ag-link" data-auth-action="resend-otp">Send another code</button><div id="auth-status" class="ag-status"></div></div>';
      return;
    }
    if (view === 'signup') {
      gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>Create your account</h1><p class="ag-sub">Save your trips and access them on any device.</p><label class="ag-field">Email address</label><input class="ag-input" id="auth-email" type="email" autocomplete="email" placeholder="you@example.com" value="'+escA(otpEmail)+'"><label class="ag-field">Password</label>'+passField('auth-password','At least 8 characters','new-password',true)+'<label class="ag-field">Confirm password</label>'+passField('auth-confirm','Repeat password','new-password',true)+'<button class="ag-btn primary" data-auth-action="signup">Create account</button><button class="ag-btn google" data-auth-action="google"><svg class="ag-google-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 10.2v3.9h5.4c-.2 1.2-1.6 3.6-5.4 3.6-3.2 0-5.8-2.7-5.8-6s2.6-6 5.8-6c1.8 0 3 .8 3.7 1.5l2.5-2.4C16.6 3.3 14.5 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-2H12z"/></svg> Sign up with Google</button><button class="ag-link" data-auth-action="back-login">Already have an account? Log in</button><div id="auth-status" class="ag-status"></div></div>';
      return;
    }
    gate.innerHTML = '<div class="ag-card"><div class="ag-brand">TRIP CALCULATOR</div><h1>Welcome back</h1><p class="ag-sub">Log in to access your trips and earnings.</p><button class="ag-btn google" data-auth-action="google"><svg class="ag-google-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 10.2v3.9h5.4c-.2 1.2-1.6 3.6-5.4 3.6-3.2 0-5.8-2.7-5.8-6s2.6-6 5.8-6c1.8 0 3 .8 3.7 1.5l2.5-2.4C16.6 3.3 14.5 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-2H12z"/></svg> Continue with Google</button><div class="ag-divider">or log in with email</div><label class="ag-field">Email address</label><input class="ag-input" id="auth-email" type="email" autocomplete="email" placeholder="you@example.com" value="'+escA(otpEmail)+'"><label class="ag-field">Password</label>'+passField('auth-password','Your password','current-password',false)+'<button class="ag-btn primary" data-auth-action="password-login">Log in</button><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><button class="ag-link" data-auth-action="open-signup">Create account</button><button class="ag-link" data-auth-action="forgot">Forgot password?</button></div><div id="auth-status" class="ag-status"></div><p class="ag-small">Your trip records are private to your account.</p></div>';
  }
  function blank() { return {trips:[],exp:[],seq:0,tomb:{},dirty:0,set:dSet()}; }
  function hasLegacy(p) {
    return !!(p && ((p.trips||[]).length || (p.exp||[]).length || p.set?.name || p.set?.veh ||
      (p.set?.plans||[]).length>2 || (p.set?.cats||[]).some(x=>x.id!=='rent'||(+x.amt||0)!==0) || !!APP.A));
  }
  function fromRows(rows) {
    const s=blank();
    (rows||[]).forEach(r=>{
      if(r.collection==='trips') s.trips.push(r.payload);
      else if(r.collection==='exp') s.exp.push(r.payload);
      else if(r.collection==='meta'&&r.doc_id==='set') s.set=Object.assign(dSet(),r.payload||{});
      else if(r.collection==='meta'&&r.doc_id==='c') s.seq=Number(r.payload?.seq||0);
    });
    return s;
  }
  async function getRows(uid) {
    const {data,error}=await client.from(TABLE).select('collection,doc_id,payload').eq('user_id',uid);
    if(error) throw error; return data||[];
  }
  async function writeRows(uid,state) {
    const rows=[];
    (state.trips||[]).forEach(x=>rows.push({user_id:uid,collection:'trips',doc_id:String(x.id),payload:x}));
    (state.exp||[]).forEach(x=>rows.push({user_id:uid,collection:'exp',doc_id:String(x.id),payload:x}));
    rows.push({user_id:uid,collection:'meta',doc_id:'set',payload:state.set||dSet()});
    rows.push({user_id:uid,collection:'meta',doc_id:'c',payload:{seq:state.seq||0}});
    const {error}=await client.from(TABLE).upsert(rows,{onConflict:'user_id,collection,doc_id'});
    if(error) throw error;
  }
  async function writeOne(uid,collection,id,payload) {
    const {error}=await client.from(TABLE).upsert({user_id:uid,collection,doc_id:String(id),payload,updated_at:new Date().toISOString()},{onConflict:'user_id,collection,doc_id'});
    if(error) throw error;
  }
  function installAdapter(uid) {
    APP.DB={collection(path){const collection=String(path).split('/').pop();return {doc(id){return {
      async set(payload){
        lastWrite=Date.now();
        if(collection==='trips'||collection==='exp'){const a=APP.S[collection],i=a.findIndex(x=>String(x.id)===String(id));if(i<0)a.push(payload);else a[i]=payload;}
        else if(collection==='meta'&&id==='set') APP.S.set=Object.assign(dSet(),payload);
        else if(collection==='meta'&&id==='c') APP.S.seq=Number(payload.seq||0);
        lsSave();sched();
        writesInFlight++;
        try{await writeOne(uid,collection,id,payload);setSt('Synced');}
        catch(e){pendingWrites.push({op:'set',collection,id:String(id),payload});savePending(uid);setSt('Offline · pending sync');throw e;}
        finally{writesInFlight=Math.max(0,writesInFlight-1);}
      },
      async delete(){
        lastWrite=Date.now();
        if(collection==='trips'||collection==='exp') APP.S[collection]=APP.S[collection].filter(x=>String(x.id)!==String(id));
        lsSave();sched();
        writesInFlight++;
        try{const {error}=await client.from(TABLE).delete().eq('user_id',uid).eq('collection',collection).eq('doc_id',String(id));if(error)throw error;setSt('Synced');}
        catch(e){pendingWrites.push({op:'delete',collection,id:String(id)});savePending(uid);setSt('Offline · pending sync');throw e;}
        finally{writesInFlight=Math.max(0,writesInFlight-1);}
      }
    };}};}}; APP.B=uid+'/';
  }
  function savePending(uid){try{localStorage.setItem('tripcalc.pending.'+uid,JSON.stringify(pendingWrites));}catch(e){}}
  async function flushPending(uid){
    if(flushInFlight||!navigator.onLine||!pendingWrites.length||(uid!==activeUid&&uid!==loadingUid))return;
    flushInFlight=true;
    const batch=pendingWrites.slice(),left=[];
    try{
      for(const item of batch){
        if(uid!==activeUid&&uid!==loadingUid)break;
        try{
          if(item.op==='set')await writeOne(uid,item.collection,item.id,item.payload);
          else {const {error}=await client.from(TABLE).delete().eq('user_id',uid).eq('collection',item.collection).eq('doc_id',item.id);if(error)throw error;}
        }catch(e){left.push(item);}
      }
      if(uid===activeUid||uid===loadingUid){
        pendingWrites=left.concat(pendingWrites.slice(batch.length));
        savePending(uid);
        if(!pendingWrites.length)setSt('Synced');else setSt('Offline · pending sync');
      }
    }finally{flushInFlight=false;}
  }
  async function syncCloud(uid) {
    if(syncInFlight||flushInFlight||writesInFlight||uid!==activeUid||pendingWrites.length||Date.now()-lastWrite<1800)return;
    syncInFlight=true;
    try {
      const rows=await getRows(uid);
      if(uid!==activeUid||writesInFlight||pendingWrites.length||Date.now()-lastWrite<1800)return;
      const active=APP.A;APP.S=fromRows(rows);APP.A=active;lsSave();APP.ready=true;APP.got.t=1;APP.got.e=1;sched();setSt('Synced');
    }catch(e){console.warn('Cloud refresh failed',e);}
    finally{syncInFlight=false;}
  }
  function subscribe(uid) {
    if(channel)client.removeChannel(channel);
    channel=client.channel('tripcalc-'+uid).on('postgres_changes',{event:'*',schema:'public',table:TABLE,filter:'user_id=eq.'+uid},()=>syncCloud(uid)).subscribe();
  }
  function isGoogleOnly() {
    const identities=user?.identities||[];
    return identities.some(x=>x.provider==='google') && !identities.some(x=>x.provider==='email') && !passwordAdded;
  }
  function accountCard() {
    if(!user||!$('acc'))return;
    const googleOnly=isGoogleOnly();
    const markup='<div class="rw" style="align-items:center"><div style="min-width:0"><b>Account</b><div class="mu" style="overflow-wrap:anywhere">'+escA(user.email||'Google account')+'</div><div class="mu">Cloud sync enabled · '+(googleOnly?'Google sign-in':'Email and password')+'</div></div><button class="btn" data-auth-action="signout">Sign out</button></div>'+
      (googleOnly?'<div class="ar" style="margin-top:12px"><button class="del e" data-auth-action="open-set-password">Add a password</button></div><div class="mu" style="margin-top:6px">You can also log in with your email and a password.</div>':'')+
      '<div class="ar" style="margin-top:12px"><button class="del" data-auth-action="open-delete-account">Delete account</button></div>';
    if($('acc').innerHTML!==markup)$('acc').innerHTML=markup;
    $('acc').hidden=false;
    if($('sst'))$('sst').textContent='Synced to your Trip Calculator account. Trips, expenses and settings follow your login.';
  }
  const originalPaint=paint;
  paint=function(){originalPaint();accountCard();};

  function showApp() { hideBoot();gate.classList.remove('on');document.body.classList.remove('auth-mode');if($('lock'))$('lock').classList.remove('on'); }
  function showError(m) { show('login');say(m||'Something went wrong. Please try again.',true); }
  async function finish(userObj,state,carryActive) {
    user=userObj;activeUid=userObj.id;loadingUid=null;
    APP.K='tripcalc.v1.'+userObj.id; APP.KA='tripcalc.active.'+userObj.id;
    if(!carryActive){try{APP.A=JSON.parse(localStorage.getItem(APP.KA)||'null');}catch(e){APP.A=null;}}
    const meta=userObj.user_metadata||{};const displayName=String(meta.full_name||meta.name||meta.display_name||'').trim();APP.AU={u:displayName};APP.S=state;installAdapter(userObj.id);APP.ready=true;APP.got.t=1;APP.got.e=1;lsSave();
    if(!state.__cloudLoaded){delete state.__cloudLoaded;try{await withTimeout(writeRows(userObj.id,state),4500,'Cloud sync timed out');setSt('Synced');}catch(e){console.warn('Cloud sync deferred',e);setSt('Saved on this phone');}}
    else {delete state.__cloudLoaded;setSt('Synced');}
    window.dispatchEvent(new CustomEvent('tripcalc-account-change',{detail:{uid:userObj.id}}));
    showApp();accountCard();sched();tick();subscribe(userObj.id);
  }
  async function activate(session) {
    const u=session?.user;if(!u||activeUid===u.id||loadingUid===u.id)return;
    loadingUid=u.id;user=u;
    try {
      pendingWrites=[];try{pendingWrites=JSON.parse(localStorage.getItem('tripcalc.pending.'+u.id)||'[]');}catch(e){}
      await withTimeout(flushPending(u.id),8000,'Pending changes sync timed out');
      if(pendingWrites.length){const local=JSON.parse(localStorage.getItem('tripcalc.v1.'+u.id)||'null');if(local){await finish(u,Object.assign(blank(),local),false);setSt('Offline · pending sync');return;}throw new Error('Some changes are still waiting to sync.');}
      const rows=await withTimeout(getRows(u.id),15000,'Account data request timed out');
      passwordAdded=rows.some(r=>r.collection==='meta'&&r.doc_id==='auth'&&r.payload?.password_enabled===true);
      if(rows.length){const s=fromRows(rows);s.__cloudLoaded=true;await finish(u,s,false);return;}
      let cached=null;try{cached=JSON.parse(localStorage.getItem('tripcalc.v1.'+u.id)||'null');}catch(e){}
      if(cached&&(hasLegacy(cached)||pendingWrites.length)){await finish(u,Object.assign(blank(),cached),false);return;}
      const legacy={trips:[...(APP.S.trips||[])],exp:[...(APP.S.exp||[])],seq:APP.S.seq||0,tomb:APP.S.tomb||{},dirty:0,set:JSON.parse(JSON.stringify(APP.S.set||dSet()))};
      if(hasLegacy(legacy)){pendingUser=u;pendingLegacy=legacy;loadingUid=null;show('migrate');return;}
      await finish(u,blank(),false);
    } catch(e) {
      console.error('Account load failed',e,{code:e?.code,details:e?.details,hint:e?.hint});
      let fallbackError=null;
      try {const c=JSON.parse(localStorage.getItem('tripcalc.v1.'+u.id)||'null');if(c){await finish(u,Object.assign(blank(),c),false);setSt('Offline · changes may not sync');return;}}catch(fallback){fallbackError=fallback;console.error('Local account fallback failed',fallback);}
      loadingUid=null;
      const reason=String(e?.message||e||'Unknown error');
      const fallbackReason=fallbackError?' Local fallback: '+String(fallbackError?.message||fallbackError):'';
      showError('Could not load your account data: '+reason+fallbackReason);
    }
  }
  async function migrate() {
    if(!pendingUser||!pendingLegacy)return;
    say('Importing your data…');
    try{await writeRows(pendingUser.id,pendingLegacy);pendingLegacy.__cloudLoaded=true;await finish(pendingUser,pendingLegacy,true);pendingUser=null;pendingLegacy=null;}
    catch(e){say('Import failed: '+(e.message||'Please try again.'),true);}
  }
  async function fresh() {
    if(!pendingUser)return;
    try{const s=blank();await writeRows(pendingUser.id,s);s.__cloudLoaded=true;await finish(pendingUser,s,false);pendingUser=null;pendingLegacy=null;}
    catch(e){say('Could not create your account data. Please try again.',true);}
  }
  async function sendOtp() {
    const em=email();if(!em)return say('Enter your email address.',true);
    say('Sending your code…');
    const {error}=await client.auth.signInWithOtp({email:em,options:{shouldCreateUser:true}});
    if(error)return say(error.message,true);
    otpEmail=em;otpType='email';tab='code';show('login');say('Code sent. Check your inbox, including spam.');
  }
  async function verifyOtp() {
    const token=($('auth-code')?.value||'').trim();
    if(!/^\d{6}$/.test(token))return say('Enter the 6-digit code from your email.',true);
    say('Verifying…');
    const {data,error}=await client.auth.verifyOtp({email:otpEmail||email(),token,type:otpType});
    if(error)return say(error.message,true);
    if(data.session)await activate(data.session);
  }
  async function passwordLogin() {
    const em=email(),pw=pass();if(!em||!pw)return say('Enter your email and password.',true);
    say('Signing in…');const {data,error}=await client.auth.signInWithPassword({email:em,password:pw});
    if(error)return say(error.message,true);if(data.session)await activate(data.session);
  }
  async function signup() {
    const em=email(),pw=pass(),confirm=$('auth-confirm')?.value||'';if(!em||!pw)return say('Enter your email and choose a password.',true);
    if(pw.length<8)return say('Use at least 8 characters for your password.',true);if(pw!==confirm)return say('Passwords do not match.',true);
    say('Creating your account…');const {data,error}=await client.auth.signUp({email:em,password:pw,options:{emailRedirectTo:APP_URL}});
    if(error)return say(error.message,true);if(data.session){await activate(data.session);return;}
    otpEmail=em;otpType='signup';show('verify');say('Check your email for the 6-digit confirmation code.');
  }
  async function forgot() {
    const em=email();if(!em)return say('Enter your email address first.',true);
    say('Sending reset email…');const {error}=await client.auth.resetPasswordForEmail(em,{redirectTo:APP_URL});
    if(error)return say(error.message,true);say('If an account exists, a password reset email has been sent.');
  }
  async function updatePassword() {
    const pw=$('auth-new-password')?.value||'',confirm=$('auth-confirm-password')?.value||'';if(pw.length<8)return say('Use at least 8 characters.',true);if(pw!==confirm)return say('Passwords do not match.',true);
    say('Saving password…');const {error}=await client.auth.updateUser({password:pw});
    if(error)return say(error.message,true);passwordAdded=true;try{if(activeUid)await writeOne(activeUid,'meta','auth',{password_enabled:true});}catch(e){console.warn('Could not sync password setting',e);}const {data}=await client.auth.getSession();if(data.session)await activate(data.session);
  }
  async function google() {
    say('Opening Google sign-in…');const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:APP_URL}});
    if(error)say(error.message,true);
  }
  async function signout() {
    const {error}=await client.auth.signOut();if(error)return say(error.message,true);deactivate();
  }
  function deactivate() {
    if(activeUid){try{lsSave();}catch(e){}}
    if(channel){client.removeChannel(channel);channel=null;}
    window.dispatchEvent(new CustomEvent('tripcalc-account-change',{detail:{uid:null}}));
    user=null;activeUid=null;loadingUid=null;pendingUser=null;pendingLegacy=null;passwordAdded=false;APP.DB=null;APP.B='';APP.AU=null;APP.A=null;APP.S=blank();APP.ready=false;APP.got={};
    document.body.classList.add('auth-mode');if($('lock'))$('lock').classList.remove('on');tab='code';otpEmail='';show('login');sched();
  }
  async function deleteAccount() {
    if(($('delete-account-word')?.value||'').trim()!=='DELETE')return say('Type DELETE exactly to confirm.',true);
    if(!activeUid)return say('No active account was found.',true);
    const uid=activeUid;say('Deleting your account and cloud data…');
    const {error}=await client.rpc('delete_own_tripcalc_account');
    if(error)return say('Could not delete the account: '+error.message,true);
    try{['tripcalc.v1.'+uid,'tripcalc.active.'+uid,'tripcalc.pending.'+uid].forEach(k=>localStorage.removeItem(k));Object.keys(localStorage).filter(k=>k.startsWith('tripcalc.portqueue.'+uid+'.')).forEach(k=>localStorage.removeItem(k));}catch(e){}
    await client.auth.signOut({scope:'local'});deactivate();say('Account deleted.');
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-auth-action]');if(!b)return;
    const a=b.dataset.authAction;
    if(a==='toggle-password'){const input=$(b.dataset.target);if(input){const visible=input.type==='password';input.type=visible?'text':'password';b.textContent=visible?'◎':'◉';b.setAttribute('aria-label',visible?'Hide password':'Show password');b.title=visible?'Hide password':'Show password';}}
    else if(a==='open-delete-account')show('delete-account');
    else if(a==='cancel-delete'){showApp();accountCard();}
    else if(a==='delete-account')await deleteAccount();
    else if(a==='open-signup'){otpEmail='';show('signup');}
    else if(a==='back-login'){otpEmail='';show('login');}
    else if(a==='open-set-password'){show('set-password');}
    else if(a==='cancel-password'){showApp();accountCard();}
    else if(a==='google')await google();
    else if(a==='resend-otp'){const em=otpEmail;if(!em)return; say('Sending another code…');const {error}=await client.auth.resend({type:'signup',email:em});if(error)say(error.message,true);else say('A new verification code has been sent.');}
    else if(a==='verify-otp')await verifyOtp();
    else if(a==='password-login')await passwordLogin();
    else if(a==='signup')await signup();
    else if(a==='forgot')await forgot();
    else if(a==='update-password'){await updatePassword();if(activeUid){showApp();accountCard();}}

    else if(a==='migrate')await migrate();
    else if(a==='fresh')await fresh();
    else if(a==='signout')await signout();
  });
  client.auth.onAuthStateChange((event,session)=>{
    if(event==='PASSWORD_RECOVERY'){show('reset');return;}
    if(event==='SIGNED_OUT'){deactivate();return;}
    if(session&&['INITIAL_SESSION','SIGNED_IN','TOKEN_REFRESHED','USER_UPDATED'].includes(event))setTimeout(()=>activate(session),0);
  });
  (async()=>{
    try {
      const {data,error}=await withTimeout(client.auth.getSession(),5000,'Session check timed out');
      if(error)showError(error.message);
      else if(data.session)await activate(data.session);
      else show('login');
    } catch(e) {
      console.warn('Initial session check unavailable',e);
      showError('You appear to be offline. Reconnect to sign in; saved local data remains on this device.');
    }
  })();
  window.addEventListener('online',()=>{if(activeUid)flushPending(activeUid);});
  setInterval(()=>{if(activeUid){if(pendingWrites.length)flushPending(activeUid);else syncCloud(activeUid);}},15000);
})();