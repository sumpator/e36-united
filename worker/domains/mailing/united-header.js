// Only campaign headers link to the public site. Security mail has one action.
export function unitedMailHeader({campaign=false}={}){
  const logo='<img class="e36-logo" src="https://e36united.cz/united-logo-blue-silver-transparent.png" alt="" width="46" style="display:block;width:46px;height:auto;border:0">';
  const brand=content=>campaign?`<a href="https://e36united.cz/" style="color:#102035;text-decoration:none">${content}</a>`:content;
  return `<tr><td class="e36-header" bgcolor="#ffffff" style="padding:18px 5%;border-bottom:1px solid #dbe4ed;background:#ffffff">
<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0"><tr>
<td width="54">${brand(logo)}</td>
<td style="color:#102035;font:800 15px/1.2 Arial,sans-serif;letter-spacing:1.2px">${brand('E36 UNITED')}</td>
<td align="right" style="color:#055faa;font:700 10px/1.3 Arial,sans-serif;letter-spacing:1.2px">UNITED MAIL</td>
</tr></table></td></tr>`;
}

// HTML fragment for the Firebase password-reset template editor.
// The provider substitutes %LINK% only when delivering the message.
export function accountMailHtml(kind,link){
  const reset=kind==='resetPassword';
  if(!reset&&kind!=='verifyEmail')throw new Error('unknown_account_mail');
  if(reset?link!=='%LINK%':typeof link!=='string'||!/^https:\/\/e36united\.cz\/overeni#mode=verifyEmail&oobCode=[a-zA-Z0-9_-]{6,1024}$/.test(link))throw new Error('invalid_account_link');
  return accountLayout(reset,link);
}

export function previewAccountMail(kind){
  const reset=kind==='reset_password';
  if(!reset&&kind!=='verify_email')throw new Error('unknown_account_mail');
  const title=reset?'Nastav si nové heslo':'Ověř svůj e-mail';
  const notice='Náhled návrhu · Zpráva z Firebase se může lišit. Tlačítko je neaktivní.';
  return {subject:title+' · E36 United',preheader:notice,text:title+'\n\n'+notice,
    html:`<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#edf3f8"><p style="font:14px/1.5 Arial,sans-serif;padding:16px 16px 0;margin:0;text-align:center;color:#40566b">${notice}</p>${accountLayout(reset,null).replace('%EMAIL%','ridic@example.invalid')}</body></html>`};
}

function accountLayout(reset,link){
  const title=reset?'Nastav si nové heslo':'Ověř svůj e-mail';
  const action=reset?'Nastavit nové heslo':'Ověřit e-mail';
  const copy=reset?'Pro účet <strong style="color:#102035;word-break:break-all">%EMAIL%</strong> si můžeš zvolit nové heslo.':'Potvrď, že tahle adresa patří tobě. Pak se můžeš vrátit do svého účtu.';
  const note=reset?'Nežádal jsi o změnu? Zprávu ignoruj. Tvoje heslo zůstane stejné.':'Pokud sis účet nezaložil, zprávu ignoruj.';
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#edf3f8" style="background:#edf3f8">
<tr><td align="center" style="padding:20px 8px">
<table class="e36-shell" role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:640px;table-layout:fixed;border:1px solid #dbe4ed;background:#ffffff">
${unitedMailHeader()}
<tr><td style="font-size:0;line-height:0"><img src="https://e36united.cz/assets/images/mailing/united-cars.jpg" alt="" width="640" style="display:block;width:100%;height:auto;border:0"></td></tr>
<tr><td style="padding:30px 6%;color:#40566b;font:16px/1.5 Arial,sans-serif">
<div style="color:#055faa;font-weight:bold;font-size:11px;letter-spacing:1.6px">MŮJ UNITED</div>
<h1 style="font:bold 30px/1.15 Arial,sans-serif;letter-spacing:-1px;margin:10px 0 14px;color:#102035">${title}</h1>
<p style="margin:0 0 22px">${copy}</p>
<table role="presentation" border="0" cellspacing="0" cellpadding="0"><tr><td bgcolor="#0667bd" style="border-radius:8px;mso-padding-alt:15px 20px">${link?`<a href="${link.replace('&','&amp;')}" data-no-track="true"`:'<span'} style="display:inline-block;padding:15px 20px;font:bold 16px/1.3 Arial,sans-serif;color:#ffffff;text-decoration:none">${action} &nbsp;→${link?'</a>':'</span>'}</td></tr></table>
<p style="margin:24px 0 0;color:#4b5e72;font-size:14px">${note}</p>
</td></tr>
<tr><td style="border-top:1px solid #dbe4ed;padding:18px 6%;font:13px/1.5 Arial,sans-serif;color:#4b5e72">E36 United &nbsp;·&nbsp; info@e36united.cz</td></tr>
</table></td></tr></table>`;
}
