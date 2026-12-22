import {firebaseConfig, portalConfig} from '../firebase-config.js?v=20260924-merch2';
import {initUnitedAuth} from '../united-auth.js?v=20261101-auth1';

const account = 'https://e36united.cz/member?section=account&mode=login';
const otherActions = new Set(['resetPassword','recoverEmail','verifyAndChangeEmail','revertSecondFactorAddition','signIn']);
const expired = new Set(['auth/expired-action-code','auth/invalid-action-code','auth/user-disabled','auth/user-not-found']);

// The Firebase template setting is shared by all action types. Preserve the standard
// handler for other operations. Never follow a supplied continueUrl, apiKey or host.
export function readAction(link) {
  const query = link.searchParams, fragment = new URLSearchParams(link.hash.slice(1));
  if (['mode','oobCode'].some(k => query.getAll(k).length + fragment.getAll(k).length !== 1)) return null;
  const params = fragment.has('oobCode') ? fragment : query;
  const mode = params.get('mode'), code = params.get('oobCode');
  if (!code || !/^[A-Za-z0-9_-]{6,1024}$/.test(code)) return null;
  if (mode === 'verifyEmail') return {code};
  if (!otherActions.has(mode)) return null;
  const standard = new URL('https://' + firebaseConfig.authDomain + '/__/auth/action');
  standard.search = new URLSearchParams({mode,oobCode:code,apiKey:firebaseConfig.apiKey,lang:'cs',continueUrl:account});
  return {redirect:standard.href};
}

function sameAddress(user,email) {
  return !!email && user?.email?.toLowerCase() === email.toLowerCase();
}

export async function inspectVerification(sdk,code) {
  const {operation,data} = await sdk.checkActionCode(sdk.auth,code);
  if (operation !== 'VERIFY_EMAIL' || !data?.email) throw Object.assign(new Error(),{code:'auth/invalid-action-code'});
  const matches = () => sameAddress(sdk.auth.currentUser,data.email);
  let submitted;
  async function apply() {
    await sdk.applyActionCode(sdk.auth,code);
    const user = sdk.auth.currentUser;
    if (!matches()) return 'confirmed';
    // The code succeeded even if the profile API is temporarily unavailable.
    try {
      await sdk.reload(user);
      if (user !== sdk.auth.currentUser || !matches() || !user.emailVerified) return 'pending';
      const token = await user.getIdToken(true);
      if (user !== sdk.auth.currentUser || !matches()) return 'pending';
      const response = await fetch(portalConfig.apiBaseUrl + '/api/me',{
        headers:{Authorization:'Bearer ' + token},cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
        signal:AbortSignal.timeout(10000)
      });
      const {member} = response.ok ? await response.json() : {};
      if (user === sdk.auth.currentUser && member?.id === user.uid && member.emailVerified === true &&
          sameAddress(member,data.email)) return 'synced';
    } catch { /* No retries or error details containing the code. */ }
    return 'pending';
  }
  return {matches,confirm:() => submitted ??= apply()};
}

function show(state,title,copy,button) {
  document.querySelector('main').dataset.state = state;
  document.querySelector('h1').textContent = title;
  document.querySelector('#message').textContent = copy;
  document.querySelector('#account').hidden = !button;
  if (button) document.querySelector('#account').textContent = button;
  document.querySelector('#confirm').hidden = state !== 'confirm';
}

function failed(error) {
  if (!error || expired.has(error.code)) {
    show('error','Odkaz už neplatí','Možná už máš e-mail ověřený. V nastavení účtu to zkontroluj a případně si pošli nový odkaz.','Otevřít nastavení účtu');
  } else {
    show('error','Ověření se nepodařilo','Zkontroluj připojení a znovu otevři odkaz v e-mailu.','Otevřít Můj United');
  }
}

function loadAuth() {
  return new Promise((resolve,reject) => {
    const controller = initUnitedAuth({config:firebaseConfig,onStateChange:({status,context}) => {
      if (!['anonymous','authenticated','error'].includes(status)) return;
      controller.stop();
      if (status === 'error') reject(new Error());
      else resolve(context);
    }});
  });
}

export async function startEmailAction(link) {
  const action = readAction(link);
  if (!action) return failed();
  if (action.redirect) return location.replace(action.redirect);
  try {
    const sdk = await loadAuth();
    const verification = await inspectVerification(sdk,action.code);
    async function confirm() {
      show('loading','Ověřujeme e-mail…','Chvilku strpení.');
      try {
        const result = await verification.confirm();
        const text = result === 'synced' ? 'V profilu už máš adresu potvrzenou.'
          : result === 'pending' ? 'Profil se ještě aktualizuje. Za chvíli zkontroluj nastavení účtu.'
          : 'Můžeš se vrátit do svého účtu na původním zařízení.';
        show('success','E-mail je ověřený',text,'Otevřít Můj United');
      } catch (error) { failed(error); }
    }
    // A mail scanner or anonymous preview must never consume the one-time link.
    const proceed = () => {
      if (document.visibilityState !== 'visible' || document.prerendering) return;
      document.removeEventListener('visibilitychange',proceed);
      document.removeEventListener('prerenderingchange',proceed);
      if (verification.matches()) return confirm();
      show('confirm','Ověř svůj e-mail',sdk.auth.currentUser
        ? 'Odkaz patří jinému účtu. Potvrdíš adresu z e-mailu. Přihlášený účet se nezmění.'
        : 'Potvrď, že adresa, na kterou ti přišel odkaz, patří tobě.');
      document.querySelector('#confirm').addEventListener('click',confirm,{once:true});
    };
    document.addEventListener('visibilitychange',proceed);
    document.addEventListener('prerenderingchange',proceed);
    proceed();
  } catch (error) {failed(error)}
}
