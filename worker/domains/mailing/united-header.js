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

// Shared by the Firebase template export, verification mail and inactive admin previews.
function accountCopy(reset){
  return reset?{
    subject:'Obnovení hesla pro Váš E36 United účet',
    title:'Nastavte si nové heslo',
    copy:'Obdrželi jsme žádost o obnovení hesla pro Váš E36 United účet.\n%EMAIL%',
    action:'Nastavit nové heslo',
    note:'Pokud jste o změnu nežádali, zprávu ignorujte. Vaše heslo zůstane stejné.'
  }:{
    subject:'Ověření e-mailu pro Váš E36 United účet',
    title:'Ověřte svůj e-mail',
    copy:'Potvrďte, že chcete tuto adresu používat pro Váš E36 United účet.',
    action:'Ověřit e-mail',
    note:'Pokud jste si účet nezaložili, zprávu ignorujte.'
  };
}
const signature='Tým E36 United';

function accountText(reset,link){
  const {subject,copy,action,note}=accountCopy(reset);
  return [subject,copy,link?action+'\n'+link:action,note,signature].join('\n\n');
}

// Only the fragment and subject go into Firebase Authentication > Templates.
// The provider substitutes %LINK% only when delivering the message.
export function firebasePasswordTemplate(){
  return {subject:accountCopy(true).subject,html:accountMailHtml('resetPassword','%LINK%')};
}

export function verificationContent(link){
  const html=accountMailHtml('verifyEmail',link);
  return {subject:accountCopy(false).subject,text:accountText(false,link),html};
}

export function accountMailHtml(kind,link){
  const reset=kind==='resetPassword';
  if(!reset&&kind!=='verifyEmail')throw new Error('unknown_account_mail');
  if(reset?link!=='%LINK%':typeof link!=='string'||!/^https:\/\/e36united\.cz\/overeni#mode=verifyEmail&oobCode=[a-zA-Z0-9_-]{6,1024}$/.test(link))throw new Error('invalid_account_link');
  return accountLayout(reset,link);
}

export function previewAccountMail(kind){
  const reset=kind==='reset_password';
  if(!reset&&kind!=='verify_email')throw new Error('unknown_account_mail');
  const {subject}=accountCopy(reset);
  const notice='Náhled návrhu · Zpráva z Firebase se může lišit. Tlačítko je neaktivní.';
  return {subject,preheader:notice,text:notice+'\n\n'+accountText(reset,null).replace('%EMAIL%','ridic@example.invalid'),
    html:`<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#edf3f8"><p style="font:14px/1.5 Arial,sans-serif;padding:16px 16px 0;margin:0;text-align:center;color:#40566b">${notice}</p>${accountLayout(reset,null).replace('%EMAIL%','ridic@example.invalid')}</body></html>`};
}

function accountLayout(reset,link){
  const {title,action,copy,note}=accountCopy(reset);
  return `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#edf3f8" style="background:#edf3f8">
<tr><td align="center" style="padding:20px 8px">
<table class="e36-shell" role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:640px;table-layout:fixed;border:1px solid #dbe4ed;background:#ffffff">
${unitedMailHeader()}
<tr><td style="font-size:0;line-height:0"><img src="https://e36united.cz/assets/images/mailing/united-cars.jpg" alt="" width="640" style="display:block;width:100%;height:auto;border:0"></td></tr>
<tr><td style="padding:30px 6%;color:#40566b;font:16px/1.5 Arial,sans-serif">
<div style="color:#055faa;font-weight:bold;font-size:11px;letter-spacing:1.6px">MŮJ UNITED</div>
<h1 style="font:bold 30px/1.15 Arial,sans-serif;letter-spacing:-1px;margin:10px 0 14px;color:#102035">${title}</h1>
<p style="margin:0 0 22px">${copy.replace('\n%EMAIL%','<br><strong style="color:#102035;overflow-wrap:anywhere;word-break:break-word">%EMAIL%</strong>')}</p>
<table role="presentation" border="0" cellspacing="0" cellpadding="0"><tr><td bgcolor="#0667bd" style="border-radius:8px;mso-padding-alt:15px 20px">${link?`<a href="${link.replace('&','&amp;')}" data-no-track="true"`:'<span'} style="display:inline-block;padding:15px 20px;font:bold 16px/1.3 Arial,sans-serif;color:#ffffff;text-decoration:none">${action} &nbsp;→${link?'</a>':'</span>'}</td></tr></table>
<p style="margin:24px 0 0;color:#4b5e72;font-size:14px">${note}</p>
</td></tr>
<tr><td style="border-top:1px solid #dbe4ed;padding:18px 6%;font:13px/1.5 Arial,sans-serif;color:#4b5e72"><strong style="color:#102035;font-size:15px">${signature}</strong><br>info@e36united.cz</td></tr>
</table></td></tr></table>`;
}
