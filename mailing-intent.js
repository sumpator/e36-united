// Shared by the admin and Worker. Model output never becomes a query or a list of IDs.
export const fold = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const paints = [
  ['red','Červená',/\b(?:(?:tmave|svetle)?cerven\w*|red|rot|hellrot|imolarot|zinnoberrot|brillantrot|calypsorot|mugellorot|sierrarot|bostonrot)\b/],
  ['blue','Modrá',/\b(?:(?:tmave|svetle)?modr\w*|blue|blau|estorilblau|avusblau|montrealblau|mauritiusblau|orientblau|lagunablau)\b/],
  ['black','Černá',/\b(?:cern\w*|black|schwarz|cosmosschwarz|diamantschwarz|carbonschwarz)\b/],
  ['white','Bílá',/\b(?:bil[ayeiou]\w*|white|weiss|alpinweiss)\b/],
  ['green','Zelená',/\b(?:zelen\w*|green|grun|bostongrun|british racing green)\b/],
  ['silver','Stříbrná',/\b(?:stribr\w*|silver|silber|titansilber|arktissilber)\b/],
  ['grey','Šedá',/\b(?:sed[ayeiou]\w*|gr[ae]y|grau|arctisgrau)\b/],
  ['yellow','Žlutá',/\b(?:zlut\w*|yellow|gelb|dakargelb)\b/],
  ['orange','Oranžová',/\b(?:oranz\w*|orange)\b/],
  ['purple','Fialová',/\b(?:fialov\w*|purple|violett|technoviolett|daytonaviolett)\b/],
  ['brown','Hnědá',/\b(?:hned\w*|brown|braun)\b/]
];
export function paintCodes(color){
  const value=fold(color).replaceAll('ß','ss');
  return paints.filter(([, , pattern])=>pattern.test(value)).map(([key])=>key);
}
export function question(message,options=[]){
  throw Object.assign(new Error(message),{clarify:true,options});
}
const tidy=text=>text.trim().replace(/^[\s,:;.-]+|[\s,:;.-]+$/g,'');
const topic=/\b(?:ze(?! srazu| skupiny| vsech)|at|aby|s tim ze|s textem|s pozvankou|pozvi|pozvanku|pozvani|pozvat|pod[ěe]kuj\w*|podekovani|pripomen\w*|upozorni\w*|popros\w*|pozadej|vyzvi|informuj|sdeleni|zpravu o|novinky o|info o|re[kc]ni|zveme|chceme|nove mame)\b/;
export function splitPrompt(input,brief=''){
  const source=input.trim();
  if(brief.trim())return {audience:source,brief:brief.trim()};
  const text=fold(source);
  // Common Czech phrasing with the call to action first.
  const first=/^(?:prosim )?(pozvi|pozvat|pripomen|podekuj|popros|upozorni|vyzvi|informuj|pozadej)\s+(.+?)\s+((?:na (?:sraz|united|vikend)|o (?:kontrolu|doplneni|fotky)|za (?:ucast|vikend)|dokonceni|kontrolu|platbu|vjezd)\b.*)$/i.exec(text);
  if(first&&!/[,;:!?]/.test(first[2])&&/\b(?:vs\w*|lid\w*|clen\w*|registrovan\w*|host\w*|ty|tem)\b/.test(first[2])){
    return {audience:first[2],brief:first[1]+' '+source.slice(-first[3].length)};
  }
  const marker=/(?:\n|\s[-–—]\s|[.:;!]\s+(?!(?:a |ale |krome |jen |s |bez |kteri |co |vynech )\b)|,\s*(?=(?:ze|at|aby|pozvi|pripomen|popros|upozorni|vyzvi|napis|podekuj|rekni|pozadej|informuj)\b))/.exec(text);
  if(marker&&marker.index>0&&tidy(source.slice(marker.index+marker[0].length))){
    return {audience:tidy(source.slice(0,marker.index)),brief:tidy(source.slice(marker.index+marker[0].length))};
  }
  const action=topic.exec(text);
  if(action&&action.index>0&&!/^(?:prosim |chci )?(?:posli|priprav|napis)\s*$/.test(text.slice(0,action.index))){
    return {audience:tidy(source.slice(0,action.index)),brief:tidy(source.slice(action.index))};
  }
  return {audience:source,brief:''};
}

const active=['pending','approved'];
const condition=(field,...values)=>({field,values});
const scopeRule=(event,conditions)=>({type:'event',eventIds:[event.id],conditions});
const token=/\b(?:posli|poslat|poslete|oslov\w*|rozesli|rozeslat|napis|napsat|napiste|vytvor\w*|priprav\w*|chci|prosim|newsletter|mail\w*|email\w*|e mail|kampan\w*|zprav\w*|info|lidi|lidem|lide|lidi[m]?|osoby|tem|ty|ti|vsichni|vse[mchnyiko]*|vsech[nmiy]*|vsechny|kazd\w*|uzivatel\w*|majitel\w*|kdo|co|vo|ktery|kteri|kterym|ktere|kteri|ktera|ktereho|maji|ma|mel[iay]?|jsou|byli|je|jsme|se|si|sve|svem|svoji|svou|svym|jiz|uz|zatim|stale|porad|jeste|pouze|jen|jenom|vyhradne|do|na|u|s|se|z|ze|i|a|o|od|v|ve|pro|rok|roce|roku|rocnik\w*|vybran\w*|letosni\w*|aktualni\w*|sraz\w*|united|e36|bmw|portal\w*|profilu|garazi|pridane|zadane|svych|evidovan\w*|byl[aiy]?|cely|konkretne)\b/g;
const examples=['Členové s registrací','Členové s uloženým plánem','Všichni členové'];
function oneGroup(raw,selected,events,{exclude=false,refining=false}={}){
  let s=fold(raw).replace(/[^a-z0-9]+/g,' ').trim();
  const take=pattern=>{const before=s;s=s.replace(pattern,' ').replace(/\s+/g,' ').trim();return before!==s};
  const years=[...new Set(s.match(/\b20\d\d\b/g)||[])];
  if(years.length>1)question('Uveď podmínku pro každý ročník zvlášť, například „přijeli 2026 a bez registrace 2027“.');
  const past=take(/\b(?:loni|vloni|minul\w*|lonsk\w*|predchozi\w*)\b/g);
  const current=take(/\b(?:letos|letosni\w*|tentokrat)\b/g);
  if((past&&current)||((past||current)&&years.length))question('Který konkrétní rok má výběr použít?');
  const event=years.length?events.find(e=>String(e.year)===years[0]):past?
    events.filter(e=>e.year<selected.year).sort((a,b)=>b.year-a.year)[0]:selected;
  if(!event)question('Ročník '+(years[0]||'před vybraným srazem')+' v evidenci není. Zvol existující ročník.');
  take(/\b20\d\d\b/g);
  const rules=[],conditions=[],order=[];
  const profile=(field,...values)=>rules.push({type:'condition',...condition(field,...values)});
  const add=(field,...values)=>conditions.push(condition(field,...values));
  take(/\b(?:kdo|kteri|co) (?:si )?(?:objednali|zvolili|vybrali|pridali) (?=(?:polope|pln|snidan|strav|ob[e]|vecer|auto))/);
  const members=take(/\b(?:clen\w*|uzivatel\w*)\b/g);
  if(/\b(?:nemaji|bez) (?:schvalen|potvrzen|platn|zaplacen)\w*/.test(s))question('Chceš vynechat schválené nebo zaplacené rezervace? Použij „kromě“ a stav.');
  const approved=take(/\b(?:schvalen\w*|potvrzen\w*|platn(?:a|ou|e|ych|ym|ou|y))\b/g);
  const prelim=take(/\bpredbezn\w*\s+(?:registrac\w*|rezervac\w*)\b/);
  const noReg=take(/\b(?:bez(?: odeslane| dokoncene| platne)?|nemaji(?: zadnou| jeste| zatim)?|nema(?: zadnou)?|nemeli(?: zadnou)?|neodeslali|nedokoncili) (?:registrac\w*|rezervac\w*|prihlask\w*)\b|\b(?:nezaregistrova\w*|neregistrova\w*|neprihlas\w*)\b/);
  const draft=take(/\b(?:rozpracovan\w*|ulozen\w*|nedokoncen\w*) (?:plan\w*|registrac\w*|rezervac\w*)\b|\b(?:koncept\w*|draft\w*)\b/);
  const registering=take(/\b(?:registrac\w*|rezervac\w*|(?:za)?registrova\w*|prihlas\w*|prihlask\w*)\b/g);
  if(registering)take(/\baktivni\w*\b/);
  const pending=take(/\b(?:cekajici|cekaji|ceka)(?: na schvaleni)?\b/);
  const rejected=take(/\bzamitnut\w*\b/),cancelled=take(/\b(?:zrusen\w*|stornovan\w*)\b/);
  if(take(/\b(?:dorazil\w*|prijel\w*|prijezd\w*|skutecn\w* ucast\w*)\b/))add('presence','arrived');
  if(take(/\boveren\w* (?:historick\w* )?ucast\w*\b/))add('historicalAttendance','approved');
  if(take(/\b(?:ucastni[kc]\w*|ucast(?!i\b)\w*)\b/)||(!registering&&!approved&&/\bbyl[aiy]? (?:na|v roce)\b/.test(s))){
    question('Jak poznáme účast na United '+event.year+'?',['Přijeli '+event.year,'Ověřená účast '+event.year,'Registrace '+event.year]);
  }
  if(prelim)add('preliminary','active');
  if(draft)add('serverDraft','yes');
  if(/\b(?:bez|nemaji|nema)\s+(?:hlavni\w* )?(?:cerven|modr|cern|bil|zelen|sed|stribr|oranz|fial|zlut|hned)\w*\b/.test(s))
    question('Pro vynechání barvy napiš například „členové kromě těch s červeným autem“.');
  const colors=paints.filter(([, ,pattern])=>take(pattern)).map(([key])=>key);
  const withoutCar=take(/\b(?:bez|nemaji|nema) (?:zadn\w* )?(?:aut[ao]|vuz|vozu)\b/);
  const hasCar=take(/\b(?:auto|auta|autem|aut|auty|vuz|vozem|vozu|barv\w*)\b/g);
  if(withoutCar&&colors.length)question('Pro vynechání barvy napiš například „členové kromě těch s červeným autem“.');
  if(colors.length){
    if(colors.length>1&&!take(/\bnebo\b/))question('Myslíš kteroukoli ze zadaných barev? Spoj barvy slovem „nebo“.');
    profile(take(/\b(?:hlavni\w*|primarni\w*)\b/)?'primaryCarColor':'carColor',...colors);
  }else if(withoutCar||hasCar)profile('hasCar',withoutCar?'no':'yes');

  const meal=take(/\bpolopenz\w*\b/)?'half':take(/\bpln\w* penz\w*\b/)?'full':
    take(/\b(?:pouze|jen) snidan\w*\b/)?'breakfast':take(/\bbez (?:strav\w*|jidla)\b/)?'none':
    take(/\b(?:strav\w*|jidl\w*)\b/)?'ordered':null;
  if(meal)add('mealPlan',meal);
  for(const [kind,re] of [['breakfast',/\bsnidan\w*\b/],['lunch',/\bobed\w*\b/],['dinner',/\bvecer(?:e|i|emi|im|ich)\b/]]){
    if(take(re))add('mealKind',kind);
  }
  const lodgings=[];
  if(take(/\b(?:zden\w* )?(?:chatk\w*|chatek|chate[ck]\w*|chata|chatce)\b/))lodgings.push('cabin');
  if(take(/\b(?:hotelov\w* )?apartma\w*\b/))lodgings.push('apartment');
  if(take(/\bstan(?:y|u|um|em|ech)?\b/))lodgings.push('tent');
  if(lodgings.length>1&&!take(/\bnebo\b/))question('Vyber jednu možnost ubytování nebo je spoj slovem „nebo“.');
  if(lodgings.length)add('accommodationKind',...lodgings);
  if(take(/\bbez ubytovani\b/))add('accommodation','no');
  else if(take(/\bubytovan\w*\b/)&&!lodgings.length)add('accommodation','yes');
  if(take(/\b(?:na otocku|bez noclehu|jednodenni\w*)\b/))add('attendanceType','day_visit');
  if(take(/\bcel\w* vikend\w*\b/))add('attendanceType','full_weekend');
  if(take(/\bshow (?:and |a )?shine\b/))add('showShine','registered');
  if(take(/\b(?:s )?zadost\w* o zruseni\b/))add('request','cancellation');
  if(take(/\b(?:s )?zadost\w* o zmen\w*\b/))add('request','change');
  if(take(/\b(?:nekompletn\w*|nevyplnen\w*) profil\w*\b/))profile('profileComplete','no');
  if(take(/\b(?:kompletn\w*|vyplnen\w*) profil\w*\b/))profile('profileComplete','yes');
  if(take(/\b(?:neprosli|nedoplnili|nevyplnili) histori\w*\b/))profile('historyReviewed','no');
  if(take(/\bodemcen\w* slev\w*\b/))profile('discount','unlocked');
  const merch=take(/\bmerch\w*\b/);
  const orders=take(/\b(?:objednavk\w*|objednali|koupili|nakoupili)\b/);
  if(orders&&!merch&&!meal&&!conditions.some(c=>c.field==='mealKind'))question('O jakou objednávku jde?',['Objednávka merche','Se stravováním']);
  if(take(/\b(?:chybi|schazi) (?:jeden|1) bod(?: do slevy)?\b/))rules.push({type:'condition',field:'pointsMissing',min:1,max:1});
  s=s.replace(/\b(?:(alespon|aspon|minimalne|od|maximalne|do|presne|vice nez|mene nez) )?(\d+) (bodu|body|bod|noci|noc|dnu|dni|kc|korun|fotek|fotky|fotografii|ucasti)\b/g,(_,op,number,unit)=>{
    const n=Number(number),field=unit.startsWith('bod')?'points':unit.startsWith('noc')?'nights':unit.startsWith('d')?'staleDays':unit.startsWith('fot')?'approvedPhotos':unit==='ucasti'?'verifiedCount':'remaining';
    const min=['do','maximalne','mene nez'].includes(op)?null:n+Number(op==='vice nez');
    const max=!op||op==='presne'?n:min===null?n-Number(op==='mene nez'):null;
    const c={field,min,max};
    if(['points','approvedPhotos','verifiedCount'].includes(field))rules.push({type:'condition',...c});
    else conditions.push(c);
    return ' ';
  }).replace(/\s+/g,' ').trim();
  const pay=take(/\bpo splatnosti\b/)?'overdue':take(/\b(?:castecne (?:zaplatili|uhrazen\w*)|cast platby)\b/)?'underpaid':
    take(/\b(?:nedoplat\w*|dluzi|doplati[t]|nezaplaceny zbytek)\b/)?'due':
    take(/\b(?:nezaplatil\w*|neuhradil\w*|neuhrazen\w*|nezaplacen\w*)\b/)?'unpaid':
    take(/\bpreplat\w*\b/)?'overpaid':take(/\b(?:zaplacen\w*|zaplatil\w*|uhrazen\w*|uhradil\w*)\b/)?'settled':null;
  if(pay)take(/\bplatb\w*\b/);
  const balance=conditions.some(c=>c.field==='remaining');
  if(merch){
    if(balance||pay&&!['settled','underpaid','unpaid','overpaid'].includes(pay))question('Tento typ platby u Merche neumím rozlišit.');
    if(pay)order.push(condition('orderPayment',pay==='settled'?'paid':pay));
    else if(orders)profile('hasOrder','yes');
    else question('Které objednávky merche chceš vybrat?');
  }else if(pay||balance){
    if(pay)add('payment',pay);
    if(!exclude){add('paymentMode','live');add('request','none')}
  }
  const paidTrip=!merch&&(pay||balance);
  const mealFilter=conditions.some(c=>c.field==='mealKind'||c.field==='mealPlan');
  if([approved,pending,rejected,cancelled,noReg||draft].filter(Boolean).length>1||
    ((mealFilter||paidTrip)&&(draft||noReg||rejected||cancelled||pending)))question('Podmínky rezervace si odporují. Který stav má platit?');
  if(noReg||draft)add('reservationStatus',...(draft?['none','draft']:['none']));
  else if(approved||pending||rejected||cancelled||paidTrip||mealFilter||registering||lodgings.length||conditions.some(c=>c.field==='accommodation')){
    const state=approved||paidTrip?'approved':pending?'pending':rejected?'rejected':cancelled?'cancelled':null;
    add('reservationStatus',...(state?[state]:active));
  }
  const all=/\b(vsem|vsichni|vsechny|vsech)\b/.test(s);
  take(/\b(?:hoste|hostum|hosty|hostu|tech|toho|jim|nasim|nasich)\b/g);
  const left=s.replace(token,' ').replace(/\s+/g,' ').trim();
  if(left)question('Nerozumím části „'+left.slice(0,75)+'“. Upřesni výběr nebo použij ruční filtr.');
  if(years.length+Number(past)+Number(current)>0&&!conditions.length)question('Co má pro ročník '+event.year+' platit?',['Registrace '+event.year,'Přijeli '+event.year,'Ověřená účast '+event.year]);
  if(conditions.length)rules.push(scopeRule(event,conditions));
  if(order.length)rules.push({type:'order',conditions:order});
  if(!rules.length&&(members||all&&!exclude&&!refining))profile('contactKind','member');
  if(!rules.length)question('Koho chceš oslovit?',examples);
  return {rules,event};
}

export function compileAudience(input,events,eventId,{previous,mode='replace'}={}){
  const selected=events.find(e=>e.id===eventId);
  if(!selected)question('Nejdřív vyber ročník.');
  if(/\b(?:nebo|anebo)\b/.test(fold(input))&&/\b(?:krome|vynech|neposilej|mimo)\b/.test(fold(input)))
    question('Každou výjimku zadej zvlášť. Pro zúžení výběru použij „vynech…“.');
  const result={version:2,match:'all',rules:[],exclusions:[]};
  if(mode!=='replace'){
    if(!previous?.rules?.length||previous.match!=='all')question('Tento výběr uprav ručně v části Příjemci.');
    result.rules=structuredClone(previous.rules);
    result.exclusions=structuredClone(previous.exclusions||[]);
  }
  const [yes,...except]=fold(input).split(/\b(?:krome|vynech(?:at)?|vyloucit|vyluc|neposilej|mimo)\b/);
  const priorYears=new Set(result.rules.flatMap(r=>r.eventIds||[]));
  const explicit=/\b(?:letos|letosni\w*|aktualni\w*|vybran\w*|loni|vloni|minul\w*|lonsk\w*|predchozi\w*)\b/.test(yes);
  const context=!explicit&&priorYears.size===1?events.find(e=>priorYears.has(e.id))||selected:selected;
  let implied=context;
  const parts=yes.split(/\s+(?:a(?:le)?|ale|zaroven)\s+(?=(?:letos|v roce|na rok|na 20|20\d\d|minul|loni|vloni|nemaji|bez registrace))/);
  for(const part of parts){
    if(!part.trim()&&except.length&&mode==='exclude')continue;
    const parsed=oneGroup(part,context,events,{refining:mode!=='replace',exclude:mode==='exclude'});
    if(parts.length===1)implied=parsed.event;
    result[mode==='exclude'?'exclusions':'rules'].push(...parsed.rules);
  }
  for(const part of except){
    if(!part.trim())question('Koho mám vynechat?');
    const group=oneGroup(part,implied,events,{exclude:true,refining:true});
    if(group.rules.length>1)question('Každou výjimku zadej zvlášť, aby se nespojily nesprávné skupiny.');
    result.exclusions.push(...group.rules);
  }
  if(mode==='exclude'&&result.exclusions.length!==1+(previous.exclusions?.length||0))question('Každou výjimku zadej zvlášť, aby se nespojily nesprávné skupiny.');
  if(!result.rules.length)question('Nejdřív vyber příjemce.',examples);
  // A follow-up like “jen s polopenzí” refines the SAME reservation.
  // Never merge exclusions (OR), multi-year groups or separate merch orders.
  const merged=[];
  for(const rule of result.rules){
    const existing=rule.type==='event'&&rule.eventIds?.length===1&&merged.find(
      r=>r.type==='event'&&r.eventIds.length===1&&r.eventIds[0]===rule.eventIds[0]);
    if(!existing){merged.push(rule);continue}
    for(const next of rule.conditions){
      const old=existing.conditions.find(c=>c.field===next.field);
      if(!old){existing.conditions.push(next);continue}
      if(JSON.stringify(old)===JSON.stringify(next))continue;
      if(next.field==='reservationStatus'){
        old.values=old.values.filter(v=>next.values.includes(v));
        if(!old.values.length)question('Tento stav se vylučuje s původním výběrem. Začni nový výběr slovem „oslov“.');
      }else existing.conditions.push(next);
    }
  }
  return {...result,rules:merged};
}
