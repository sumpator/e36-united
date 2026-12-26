// Same trimmed limits as worker/domains/members.js. Firebase creates and
// signs in the identity before the member API can validate the profile.
const validName = name => name.length >= 2 && name.length <= 80;
function suggestedNickname(name) {
  const first = name.split(/\s+/)[0];
  return first.length <= 40 ? first : '';
}

export function profileInput(name, nickname) {
  name = String(name ?? '').trim();
  nickname = String(nickname ?? '').trim();
  if (!validName(name)) return {field:'name', message:'Jméno musí mít 2 až 80 znaků.'};
  if (nickname.length > 40) return {field:'nickname', message:'Přezdívka může mít nejvýš 40 znaků.'};
  return {body:{name, nickname:nickname || suggestedNickname(name)}};
}

export function recoveryProfile(user) {
  const name = String(user.displayName || '').trim();
  // Never publish the local part of the email as a nickname.
  return validName(name) ? profileInput(name).body : {name:'United Member', nickname:'Driver'};
}

export function confirmedMissingProfile(payload,user) {
  return payload?.ok===true && payload.authenticated===true &&
    payload.profileExists===false && !payload.member && payload.firebase?.uid===user.uid;
}

// Firebase may notify other tabs before the registration tab has written
// the chosen name. Serialize creation with recovery in this browser. Normal
// sign-in to an existing profile needs neither a lock nor another request.
export async function withProfileWriter(deadlineAt, work) {
  let entered=false, timer;
  const controller=new AbortController();
  try {
    const locks=globalThis.navigator?.locks;
    if(locks?.request){
      timer=setTimeout(()=>controller.abort(),Math.max(0,deadlineAt-Date.now()));
      return await locks.request('united-create-profile',{signal:controller.signal},()=>{
        entered=true;
        clearTimeout(timer);
        return work();
      });
    }
  } catch(error) {
    // Some private browsing modes deny locks. Never retry work that started.
    if(entered || controller.signal.aborted || !['SecurityError','NotAllowedError','NotSupportedError'].includes(error?.name))throw error;
  } finally {clearTimeout(timer)}
  return work();
}

export function checkedProfile(payload, user, normalize) {
  // normalizeMember can fill absent fields from Firebase for display. It
  // must never manufacture proof of membership from an empty 200 response.
  if (!user?.uid || payload?.ok === false || payload?.authenticated === false ||
      payload?.profileExists === false || !payload?.member?.id) throw new Error('member_profile_invalid');
  if (payload.member.id !== user.uid) throw new Error('member_identity_mismatch');
  if (String(payload.member.status || '').toLowerCase() !== 'active') throw new Error('member_inactive');
  return normalize(payload, user);
}

// Only fixed labels and numeric HTTP status leave this boundary. In
// particular never display server text, email, UID or an SDK token here.
export function entryFailure(error, stage) {
  const status = Number.isInteger(error?.status) ? error.status : 0;
  let code = status >= 400 && status < 600 ? String(status) : 'CHYBA';
  let copy = 'Profil se nepodařilo načíst. Zkus to znovu nebo se přihlas jiným účtem.';
  if (error?.message === 'member_inactive' || ['active_member_required','member_inactive'].includes(error?.payload?.error)) {
    code='STAV'; copy='Tento členský účet není aktivní. Obrať se na tým United.';
  } else if (error?.message === 'member_identity_mismatch') {
    code='ID'; copy='Profil neodpovídá přihlášenému účtu. Odhlas se a přihlas se znovu.';
  } else if (error?.message === 'member_profile_invalid') {
    code='DATA'; copy='Údaje profilu nejsou úplné. Zkus načtení znovu.';
  } else if (status === 401 || ['auth/user-token-expired','auth/invalid-user-token'].includes(error?.code)) {
    code='401'; copy='Přihlášení se nepodařilo potvrdit. Odhlas se a přihlas se znovu.';
  } else if (status === 403) {
    copy='Přístup se nepodařilo ověřit. Zkus se přihlásit znovu.';
  } else if (status === 429 || error?.code === 'auth/too-many-requests') {
    code='429'; copy='Příliš mnoho pokusů. Zkus to za chvíli.';
  } else if (error?.message === 'api_network_error' || error?.code === 'auth/network-request-failed') {
    code='SÍŤ'; copy='Spojení se přerušilo. Zkontroluj internet a zkus to znovu.';
  } else if (status >= 500) {
    copy='Členský profil je dočasně nedostupný. Zkus to za chvíli.';
  }
  return {copy, reference:stage+'-'+code};
}
