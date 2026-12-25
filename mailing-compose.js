import {fold,question,compileAudience,splitPrompt} from './mailing-intent.js?v=20261225-chat1';

const base='https://e36united.cz/';
export const targets={
  planner:['Dokončit registraci','member?section=reservation'],
  reservation:['Zkontrolovat rezervaci','member?section=reservation'],
  event:['Naplánovat víkend','#planer'],
  account:['Otevřít Můj United','member'],
  garage:['Otevřít Garáž','member?section=garage'],
  gallery:['Prohlédnout galerii','galerie.html'],
  photos:['Přidat fotky','member?section=photos'],
  club:['Doplnit historii','member?section=club'],
  payments:['Zkontrolovat platby','member?section=payments'],
  web:['Přejít na web','']
};
export const safeText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&
  !/(?:https?:|www\.|@|[<>]|\[.+?\]\(|(?:\+420\s?)?(?:\d[ -]?){9}|%%|\u0000)/i.test(value);
export const scopeCommand=text=>/^(?:(?:a |ale )?(?:jen|pouze|vyhradne|omez na|z toho|jeste jen)|vynech|krome|vyluc|neposilej|bez tech|oslov|posli|misto toho|zmen prijemce|prijemci|novy vyber)\b/.test(text)&&
  !/^(?:jen|pouze) (?:zkrat|zmen|uprav|predmet|nadpis|text|preheader|strucne|kratce|pripomen|pozvi)/.test(text);
export function interpret(message,brief,events,eventId,prior){
  if(!safeText(message,1550)||brief&&!safeText(brief,1100))question('Zadej krátký pokyn bez osobních údajů, telefonů a odkazů.');
  const continuing=prior?.awaiting==='brief'&&!scopeCommand(fold(message));
  const parsed=continuing?{brief:message}:splitPrompt(message,brief);
  if(/\b(?:krome|vynech|neposilej|vyluc|mimo tech|jen tem|pouze tem|jen lidem)\b/.test(fold(parsed.brief)))
    question('Výjimky patří do výběru příjemců. Nejprve napiš „vynech…“, pak doplň zprávu.');
  if(continuing)return {segment:prior.segment,brief:message,audience:prior.audience};
  const scope=fold(parsed.audience);
  let mode='replace';
  if(prior?.segment){
    if(/^(?:vynech|krome|vyluc|neposilej|bez tech)\b/.test(scope))mode='exclude';
    else if(/^(?:a |ale )?(?:jen|pouze|vyhradne|omez na|z toho|jeste jen)\b/.test(scope))mode='narrow';
    else if(!/^(?:posli|misto toho|zmen prijemce|prijemci|oslov|novy vyber)\b/.test(scope)){
      question('Chceš výběr zúžit, nebo jej nahradit? Začni „jen“, „vynech“ nebo „oslov“.');
    }
    parsed.audience=parsed.audience.replace(/^(?:a |ale )?(?:vynech|krom[eě]|vylu[cč]|nepos[ií]lej|bez t[eě]ch|omez na|z toho|m[ií]sto toho|zm[eě][nň] p[rř][ií]jemce|p[rř][ií]jemci|nov[yý] v[yý]b[eě]r)\s*[: ]\s*/i,'');
  }
  const segment=compileAudience(parsed.audience,events,eventId,{previous:prior?.segment,mode});
  return {segment,audience:parsed.audience,brief:parsed.brief};
}
export function eventFacts(event,today){
  const date=value=>value?new Date(value+'T12:00:00Z').toLocaleDateString('cs-CZ',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'';
  const early=event.admission_early_through>=today&&event.admission_early_czk!=null;
  const price=early?event.admission_early_czk:event.admission_registered_czk;
  return {year:event.year,name:'United '+event.year,place:event.venue_name||'',
    dates:[date(event.starts_on),date(event.ends_on)].filter(Boolean).join(' – '),
    admission:price!=null?'Vjezd za auto '+price+' Kč'+(early?' do '+date(event.admission_early_through):''):'',
    open:event.registration_status==='open'};
}
export function localCopy(brief,facts){
  const idea=fold(brief),name=facts.name;
  let subject,preheader,message,link;
  if(/^(ze |text\s*:|ahoj|zdravim|pratele|cau|zdar)/.test(idea)){
    const direct=brief.trim().replace(/^(?:[žz]e |text\s*:\s*)/i,'');
    if(!direct)question('Co má být ve zprávě?');
    message=direct[0].toUpperCase()+direct.slice(1);
    subject=name+' · Zpráva od týmu';preheader=message.split(/[.!?\n]/)[0].slice(0,125);
    link='none';
  }else if(/dokon[cč]|nedrzi|rozpracov/.test(idea)){
    subject='Plán máš uložený. Přijedeš?';preheader='K rezervaci chybí odeslat registraci.';
    message='Ahoj, samotný plán ti místo na srazu nedrží. Jestli už víš, s kým dorazíš, zkontroluj posádku a odešli registraci.';link='planner';
  }else if(/strav|polopen|snidan|jidl|vecer[iě]|obed/.test(idea)){
    subject='Sedí vám jídlo na víkend?';preheader='Mrkni na počet porcí v rezervaci.';
    message='Ahoj, zkontroluj prosím v rezervaci, jestli počet porcí odpovídá vaší posádce. Pokud všechno sedí, máš hotovo.';link='reservation';
  }else if(/fot[ek]|fotogra|galer/.test(idea)){
    subject='Co ti z United zůstalo v mobilu?';preheader='Sbíráme i momentky mezi auty.';
    message='Ahoj, máš fotku z příjezdu, řady aut nebo party u chatky? Vyber pár oblíbených záběrů a přidej je do galerie.';link='photos';
  }else if(/garaz|barv|dopln.*aut/.test(idea)){
    subject='S čím přijedeš na '+name+'?';preheader='Zkontroluj svoje auto v Garáži.';
    message='Ahoj, mrkni prosím do Garáže. Sedí model, barva a fotka tvé E36? Jestli se něco změnilo, můžeš to rovnou upravit.';link='garage';
  }else if(/histor|bod[yu]|slev/.test(idea)){
    subject='Kolik ročníků United máš za sebou?';preheader='Doplň si historii v United Clubu.';
    message='Ahoj, na kterém United jsme se potkali poprvé? Doplň si minulé ročníky do profilu. Za ověřené účasti sbíráš body na slevu na merch.';link='club';
  }else if(/zapl|uhrad|platb|doplat/.test(idea)){
    subject=name+' · Kontrola platby';preheader='Aktuální přehled najdeš ve svém účtu.';
    message='Ahoj, zkontroluj prosím stav platby za sraz ve svém účtu. Pokud už jsi platbu poslal, neposílej ji znovu.';link='payments';
  }else if(/kontrol|posadk|pocet|chatk|ubytov/.test(idea)){
    subject='Sedí počet lidí v posádce?';preheader='Stačí rychlá kontrola rezervace.';
    message='Ahoj, mrkni prosím, jestli počet lidí v rezervaci pořád sedí. Jestli se vaše parta změnila, dej nám vědět. Když všechno souhlasí, máš hotovo.';link='reservation';
  }else if(/podek|podekova/.test(idea)){
    subject='Díky za společný víkend';preheader='Vzpomínky na United najdeš v galerii.';
    message='Ahoj, díky, že jsi dorazil na United. Nám už v mobilu přibyla pěkná řádka fotek. Mrkni, co se povedlo zachytit ostatním.';link='gallery';
  }else if(/pozv|plan|sraz|vjezd|vstup|zbraslavic|vikend/.test(idea)){
    subject='Potkáme se na '+name+'?';preheader=[facts.place,facts.dates].filter(Boolean).join(' · ')||'Naplánuj si víkend s partou E36.';
    message='Ahoj, přijedeš s námi na '+name+'? Mrkni, co ti sedí líp. Celý víkend s partou, nebo sobota na otočku?';link='event';
  }else question('Co přesně má ve zprávě zaznít? Můžeš začít „Ahoj…“ nebo vybrat téma.',['Pozvi na sraz','Připomeň kontrolu rezervace','Popros o fotky']);
  return {subject,preheader,message,link};
}
export function makeDraft(copy,facts,brief){
  const {subject,preheader,message,link}=copy;
  if(!safeText(subject,120)||!safeText(preheader,160)||!safeText(message,2000)||/[\r\n]/.test(subject+preheader)||
    !(link==='none'||Object.hasOwn(targets,link)))question('Návrh je neúplný. Upřesni prosím sdělení.');
  const picture=!/bez (?:fot|obraz)/.test(fold(brief));
  const intro={type:'heading',heading:safeText(copy.heading,120)?copy.heading:subject,kicker:'E36 UNITED · '+facts.year,id:'united-intro'};
  if(picture)Object.assign(intro,{type:'hero',alt:'BMW E36 na United',imageUrl:base+'assets/images/mailing/united-cars.jpg',text:''});
  const blocks=[intro,{type:'rich_text',text:message,id:'united-text'}];
  if(/vstup|vjezd|zvyhodnen/.test(fold(brief))&&!/bez cen|nezminuj/.test(fold(brief))){
    if(!facts.admission)question('Pro vybraný ročník nemám potvrzenou cenu vjezdu. Zkus zprávu bez ceny.');
    blocks.push({id:'united-admission',type:'highlight',kicker:'VJEZD',text:facts.admission});
  }
  if(link!=='none')blocks.push({type:'cta',label:targets[link][0],url:base+targets[link][1],variant:'primary',id:'united-link'});
  return {internalName:(facts.name+' · '+subject).slice(0,120),subject,preheader,templateVersion:'e36-default-v1',content:{template:'e36-default-v1',blocks}};
}
export function localEdit(text,source,field){
  const instruction=fold(text);
  const exact=text.match(/^(?:předmět|predmet|text|nadpis|preheader|znění|zneni)\s*:\s*(.+)$/is);
  if(exact)return exact[1];
  const replace=text.match(/^(?:(?:prosím|prosim|jen|pouze) )*(?:změň|zmen|uprav|přepiš|prepis|nastav|dej) (?:jen |pouze )?(?:předmět|predmet|nadpis|text|preheader) na\s+(.+)$/is);
  if(replace)return replace[1].replace(/^[„"“]|[“”"]$/g,'');
  if(/zkrat|krat[ck]|strucn/.test(instruction)){
    const sentences=source.match(/[^.!?]+[.!?]?/g)||[];
    if(sentences.length>1){
      const size=/dve|2 vet/.test(instruction)?2:1;
      const keep=sentences.findIndex(line=>/zkontroluj|mrkni|odesli|dopln|pridej|vyber|neposilej/.test(fold(line)));
      return sentences.slice(Math.max(0,keep),Math.max(0,keep)+size).join('').trim();
    }
    if(source.indexOf(',')>15)return source.split(',').slice(0,-1).join(',')+'.';
  }
  if(field==='subject'&&/jin[yé]|zmen|novy|variant/.test(instruction)){
    return source.startsWith('United · ')?source.slice(9):'United · '+source;
  }
  if(/pratel|osobne|neformal/.test(instruction)&&field==='message')return 'Čau, '+source.replace(/^(ahoj|dobrý den)[, !]+/i,'').replace(/^./,x=>x.toLowerCase());
  question('Bez modelu můžeš zkrátit text nebo zadat přesné znění, třeba „Předmět: Potkáme se na United?“');
}
