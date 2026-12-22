(() => {
  'use strict';
  const A = window.RSSAdmin;
  if (!A) return;

  const pageSize = document.querySelector('#setting-page-size');
  const density = document.querySelector('#setting-density');
  const siteUrl = document.querySelector('#setting-site-url');
  const supportEmail = document.querySelector('#setting-support-email');
  const status = document.querySelector('[data-settings-supabase]');
  const saveButton = document.querySelector('[data-save-settings]');
  const testButton = document.querySelector('[data-test-sources]');

  function apply(settings) {
    if (settings.pageSize) pageSize.value = String(settings.pageSize);
    if (settings.density) density.value = settings.density;
    if (settings.siteUrl) siteUrl.value = settings.siteUrl;
    if (settings.supportEmail) supportEmail.value = settings.supportEmail;
    document.documentElement.dataset.adminDensity = settings.density || 'comfortable';
  }

  async function loadSettings() {
    try {
      const settings = await A.getSettings();
      apply(settings);
      status.textContent = 'Préférences locales chargées sur cet appareil.';
    } catch (error) {
      console.warn('[RSS Admin] paramètres Supabase', error);
      try {
        const local = JSON.parse(localStorage.getItem('rss_admin_preferences') || '{}');
        apply(local);
      } catch {}
      status.textContent = 'Préférences locales affichées sur cet appareil.';
    }
  }

  async function savePreferences() {
    const settings = {
      pageSize: Math.max(5, Math.min(100, Number(pageSize.value || 20))),
      density: density.value || 'comfortable',
      siteUrl: siteUrl.value.trim(),
      supportEmail: supportEmail.value.trim()
    };
    saveButton.disabled = true;
    try {
      await A.saveSettings(settings);
      localStorage.setItem('rss_admin_preferences', JSON.stringify(settings));
      document.documentElement.dataset.adminDensity = settings.density;
      A.toast('Préférences enregistrées sur cet appareil', 'success');
      status.textContent = 'Préférences locales enregistrées sur cet appareil.';
    } catch (error) {
      console.error(error);
      localStorage.setItem('rss_admin_preferences', JSON.stringify(settings));
      A.toast('Préférences locales enregistrées sur cet appareil', 'success');
      status.textContent = `Échec Supabase : ${error.message || 'erreur inconnue'}`;
    } finally {
      saveButton.disabled = false;
    }
  }

  async function testSources() {
    testButton.disabled = true;
    status.textContent = 'Test des ressources administrateur en cours…';
    const names = Object.keys(A.config.resources || {});
    const results = await Promise.all(names.map(async name => {
      try {
        await A.listResource(name, { limit: 1 });
        return { name, ok: true };
      } catch (error) {
        return { name, ok: false, error };
      }
    }));
    const ok = results.filter(item => item.ok).length;
    const failed = results.filter(item => !item.ok);
    status.textContent = failed.length
      ? `${ok}/${results.length} ressources disponibles. Échecs : ${failed.map(item => item.name).join(', ')}.`
      : `${ok}/${results.length} ressources administrateur opérationnelles.`;
    A.toast(failed.length ? 'Certaines ressources nécessitent le SQL fourni' : 'Toutes les ressources répondent', failed.length ? 'error' : 'success');
    testButton.disabled = false;
  }


  // Gestion additive des comptes bancaires par pays/devise.
  const bankForm = document.querySelector('[data-bank-form]');
  const bankRows = document.querySelector('[data-bank-rows]');
  const bankStatus = document.querySelector('[data-bank-status]');
  const bankFields = { id:'#bank-id', country_code:'#bank-country', currency:'#bank-currency', account_label:'#bank-label', beneficiary_name:'#bank-beneficiary', beneficiary_address:'#bank-beneficiary-address', bank_name:'#bank-name', bank_address:'#bank-address', iban:'#bank-iban', account_number:'#bank-account-number', routing_number:'#bank-routing', sort_code:'#bank-sort', bic_swift:'#bank-bic', intermediary_bic:'#bank-intermediary', instructions:'#bank-instructions' };
  let bankCountryNames = {};
  async function bankClient(){
    try {
      const candidate = typeof A.getClient === 'function' ? await A.getClient() : null;
      if (candidate && typeof candidate.from === 'function') return candidate;
    } catch (error) {
      console.warn('[RSS Admin] client principal indisponible, essai du client global', error);
    }
    const candidates = [window.rssSupabase, window.supabaseClient, window._supabase, window.db, window.supabaseDb];
    const existing = candidates.find(client => client && typeof client.from === 'function');
    if (existing) return existing;
    const cfg = window.RSS_ADMIN_CONFIG || {};
    if (window.supabase?.createClient && cfg.supabaseUrl && cfg.supabaseAnonKey) {
      window.rssSupabase = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      return window.rssSupabase;
    }
    throw new Error('Connexion Supabase indisponible');
  }
  function resetBankForm(){ bankForm?.reset(); const id=document.querySelector('#bank-id'); if(id)id.value=''; const active=document.querySelector('#bank-active');if(active)active.checked=true; }
  function bankValue(key){ const el=document.querySelector(bankFields[key]); return el ? el.value.trim() : ''; }
  async function loadBankCountries(){
    const client=await bankClient();
    const select=document.querySelector('#bank-country');
    const fallback=[
      {code:'FR',name:'France',flag_emoji:'🇫🇷'},
      {code:'DE',name:'Allemagne',flag_emoji:'🇩🇪'},
      {code:'ES',name:'Espagne',flag_emoji:'🇪🇸'},
      {code:'GB',name:'Royaume-Uni',flag_emoji:'🇬🇧'},
      {code:'US',name:'États-Unis',flag_emoji:'🇺🇸'}
    ];
    let countries=[];
    try {
      const {data,error}=await client.from('countries').select('code,name,flag_emoji').eq('is_active',true).order('name');
      if(error) throw error;
      countries=(data&&data.length)?data:fallback;
    } catch(error) {
      console.warn('[RSS Admin] pays Supabase indisponibles, liste de secours utilisée',error);
      countries=fallback;
    }
    select.innerHTML='<option value="">Choisir un pays…</option>';
    bankCountryNames={};
    countries.forEach(c=>{
      bankCountryNames[c.code]=c.name;
      const o=document.createElement('option');
      o.value=c.code;
      o.textContent=(c.flag_emoji?c.flag_emoji+' ':'')+c.name+' ('+c.code+')';
      select.appendChild(o);
    });
  }
  async function loadBankAccounts(){ const client=await bankClient(); const {data,error}=await client.from('bank_accounts').select('*').order('country_code').order('currency'); if(error)throw error; bankRows.innerHTML=''; if(!data?.length){bankRows.innerHTML='<tr><td colspan="6">Aucun compte bancaire configuré.</td></tr>';return;} data.forEach(row=>{const tr=document.createElement('tr'); [bankCountryNames[row.country_code]||row.country_code,row.currency,row.beneficiary_name||'',row.bank_name||'',row.is_active?'Actif':'Désactivé'].forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.appendChild(td);}); const actions=document.createElement('td'); const edit=document.createElement('button');edit.type='button';edit.className='admin-button secondary';edit.textContent='Modifier';edit.addEventListener('click',()=>{Object.entries(bankFields).forEach(([key,selector])=>{const el=document.querySelector(selector);if(el)el.value=row[key]??'';});document.querySelector('#bank-active').checked=!!row.is_active;bankStatus.textContent='Modification du compte '+row.country_code+' / '+row.currency;bankForm.scrollIntoView({behavior:'smooth',block:'start'});}); const toggle=document.createElement('button');toggle.type='button';toggle.className='admin-button secondary';toggle.style.marginLeft='6px';toggle.textContent=row.is_active?'Désactiver':'Activer';toggle.addEventListener('click',async()=>{const {error}=await client.from('bank_accounts').update({is_active:!row.is_active,updated_at:new Date().toISOString()}).eq('id',row.id);if(error){A.toast(error.message,'error');return;}await loadBankAccounts();});actions.append(edit,toggle);tr.appendChild(actions);bankRows.appendChild(tr);}); }
  async function saveBankAccount(event){ event.preventDefault(); const client=await bankClient(); const payload={country_code:bankValue('country_code'),currency:bankValue('currency').toUpperCase(),account_label:bankValue('account_label')||null,beneficiary_name:bankValue('beneficiary_name'),beneficiary_address:bankValue('beneficiary_address')||null,bank_name:bankValue('bank_name')||null,bank_address:bankValue('bank_address')||null,iban:bankValue('iban')||null,account_number:bankValue('account_number')||null,routing_number:bankValue('routing_number')||null,sort_code:bankValue('sort_code')||null,bic_swift:bankValue('bic_swift')||null,intermediary_bic:bankValue('intermediary_bic')||null,instructions:bankValue('instructions')||null,is_active:document.querySelector('#bank-active').checked,updated_at:new Date().toISOString()}; if(!payload.country_code||!payload.currency||!payload.beneficiary_name||(!payload.iban&&!payload.account_number)){A.toast('Pays, devise, bénéficiaire et IBAN ou numéro de compte sont obligatoires.','error');return;} const id=bankValue('id'); const result=id?await client.from('bank_accounts').update(payload).eq('id',id):await client.from('bank_accounts').insert(payload); if(result.error){A.toast(result.error.message,'error');bankStatus.textContent='Erreur : '+result.error.message;return;}resetBankForm();await loadBankAccounts();bankStatus.textContent='Compte bancaire enregistré.';A.toast('Compte bancaire enregistré','success'); }
  async function seedLegacyBankAccountsIfEmpty(){
    const client=await bankClient();
    const {data,error}=await client.from('bank_accounts').select('country_code,currency');
    if(error)throw error;
    const existing=new Set((data||[]).map(row=>String(row.country_code||'').toUpperCase()+'|'+String(row.currency||'').toUpperCase()));
    const common={
      beneficiary_name:'Numixtra LLC',
      beneficiary_address:'30 N Gould St, Sheridan, WY 82801-6317, United States',
      bank_name:'Revolut Technologies Inc.',
      bank_address:'107 Greenwich Street, Floor 20, New York, NY 10006, United States',
      account_number:'218890536639',
      routing_number:'REVOUS31',
      bic_swift:'REVOUS31',
      is_active:true
    };
    const rows=[
      {...common,country_code:'FR',currency:'EUR',intermediary_bic:'CHASDEFX',instructions:'Virement international en EUR par SWIFT. Le relevé ne fournit pas d’IBAN.'},
      {...common,country_code:'DE',currency:'EUR',intermediary_bic:'CHASDEFX',instructions:'Virement international en EUR par SWIFT. Le relevé ne fournit pas d’IBAN.'},
      {...common,country_code:'ES',currency:'EUR',intermediary_bic:'CHASDEFX',instructions:'Virement international en EUR par SWIFT. Le relevé ne fournit pas d’IBAN.'},
      {...common,country_code:'US',currency:'USD',intermediary_bic:'CHASGB2L',instructions:'Virement international en USD par SWIFT.'}
    ];
    const missing=rows.filter(row=>!existing.has(row.country_code+'|'+row.currency));
    if(!missing.length)return;
    const result=await client.from('bank_accounts').insert(missing);
    if(result.error)throw result.error;
  }
  async function initBankAccounts(){
    if(!bankForm)return;
    try{
      await loadBankCountries();
      await seedLegacyBankAccountsIfEmpty();
      await loadBankAccounts();
      bankStatus.textContent='Comptes EUR/USD chargés. France, Allemagne et Espagne : EUR ; États-Unis : USD.';
    }catch(error){
      bankStatus.textContent='Impossible de charger les comptes : '+(error.message||error);
      A.toast('Vérifie la connexion Supabase et la table bank_accounts : '+(error.message||error),'error');
    }
    bankForm.addEventListener('submit',saveBankAccount);
    document.querySelector('[data-bank-reset]')?.addEventListener('click',resetBankForm);
    document.querySelector('[data-bank-refresh]')?.addEventListener('click',async()=>{try{await loadBankAccounts();}catch(e){A.toast(e.message,'error');}});
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (!await A.requireAdmin()) return;
    await loadSettings();
    await initBankAccounts();
    saveButton?.addEventListener('click', savePreferences);
    testButton?.addEventListener('click', testSources);
  });
})();
