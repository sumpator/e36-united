# United 2027 — předání a rozhodnutí o produkci (11. 12. 2026)

Práce navazuje na `fb1e1bf` a úspěšnou CI #185 na větvi `work/united-2027`, včetně oprav z `60141a4`. Nasazení, vyčištění produkce a otevření registrací jsou tři oddělené kroky. V této práci se produkce pouze četla. Nové rezervace, platby, e-mailové události a reset se zkoušely izolovaně.

## Nabídka a ověřené ceny

United 2027: **11.–13. června 2027, Zbraslavice**. Pouze dvě ubytovací varianty, dále účast **Bez ubytování**. Stan už není nabídkou 2027. Historické rezervace a jejich schválené částky se nemigrují na nový ceník.

| Typ | Nákup / osoba / noc (jen správce) | Prodej / osoba / noc | Minimum / jednotku | Maximum / jednotku |
|---|---:|---:|---:|---:|
| Zděná chatka | 620 Kč | 680 Kč | 2 | 4 |
| Hotelový apartmán | 720 Kč | 790 Kč | 4 | 5 |

Hosté se rovnoměrně rozdělí do nejmenšího potřebného počtu jednotek. Například pět lidí v chatkách = **3 + 2**, dvě chatky. Minimum se účtuje v každé jednotce, lůžkoviny a taxa jen skutečným hostům. Rozdělení je vidět před odesláním, v uloženém detailu, administraci a potvrzení. Po načtení se odvodí ze stejných uložených počtů osob a jednotek. Server ověřuje skutečnou dostupnost; neomezená kapacita není pro nabídku 2027 přípustná. Počty jednotek se neodhadují ani nekopírují z testovacích dat.

| Skuteční hosté | Chatka, 1 noc včetně poplatků | Apartmán, 1 noc včetně poplatků |
|---|---:|---:|
| 1 | 1 451 Kč | 3 251 Kč |
| 2 | 1 542 Kč | 3 342 Kč |
| 3 | 2 313 Kč | 3 433 Kč |
| 4 | 3 084 Kč | 3 524 Kč |
| 5 | 3 855 Kč (dvě jednotky) | 4 405 Kč |

**Potvrzeno pořadatelem 11. 12. 2026:** lůžkoviny 61 Kč za skutečného hosta jednou za pobyt; místní poplatek 15 Kč za každý kalendářní den **včetně odjezdu**. Jedna noc tedy zahrnuje dva dny, dvě noci tři dny. Ubytování dvou osob v chatce na dvě noci stojí **2 932 Kč**. Historických 2 902 Kč zůstává pouze podmíněnou kontrolou starého nastavení za noc. [Ceník kempu](https://www.zbraslavice.eu/cenik-aktualni-rok/) uvádí lůžkoviny za pobyt a místní poplatek za kalendářní den; nejasnost odjezdu vyřešilo přímé rozhodnutí pořadatele.

Potvrzená kapacita: **20 zděných chatek a 5 hotelových apartmánů**, tedy nejvýše 80 + 25 ubytovaných. Nejde o schválenou kapacitu aut nebo jednodenních návštěvníků.

Vstupné se přičte jednou za auto: registrace do 31. 1. 2027 včetně 500 Kč, od 1. 2. 600 Kč, na místě 800 Kč. Rozhoduje okamžik registrace v českém čase; pozdější přihlášení či schválení sazbu nemění.

| Nezávislý kontrolní scénář | Ubytování | Vstupné | Celkem |
|---|---:|---:|---:|
| Pá–So, 2 hosté, chatka, leden | 1 542 Kč | 500 Kč | **2 042 Kč** |
| Pá–So, 2 hosté, chatka, únor | 1 542 Kč | 600 Kč | **2 142 Kč** |
| Pá–Ne, 2 hosté, chatka, leden | 2 932 Kč | 500 Kč | **3 432 Kč** |
| Pá–So, 1 host, chatka, leden | 1 451 Kč | 500 Kč | **1 951 Kč** |
| Pá–So, 4 hosté, chatka, leden | 3 084 Kč | 500 Kč | **3 584 Kč** |
| Pá–So, 5 hostů, dvě chatky, leden | 3 855 Kč | 500 Kč | **4 355 Kč** |
| Pá–So, 1 host, apartmán, leden | 3 251 Kč | 500 Kč | **3 751 Kč** |
| Pá–So, 5 hostů, apartmán, leden | 4 405 Kč | 500 Kč | **4 905 Kč** |

Očekávané částky v testech vycházejí ze schválených čísel nezávisle na cenové funkci. Prohlížečové scénáře porovnávají veřejný Planner, formulář po přihlášení, skutečný handler, SQLite zápis, schválení, administraci, předpis platby, generovaný e-mail a opětovné načtení. Původní auditní sazby a regresní případy 1 460 / 2 300 Kč zůstávají odděleně.

## Strava, finance a konfigurace

Strava zůstává u rezervace a plateb, nikoli v Weekend Planneru. Snídaně 150 Kč, oběd 164 Kč, večeře 142 Kč. Nabídka: sobota 12. 6. snídaně, oběd a večeře; neděle 13. 6. pouze snídaně. Objednání do 31. 5. 2027 včetně českého času (uzavření 31. 5. ve 22:00 UTC). Splatnost je 14 dní od potvrzení konkrétní rezervace; ukládá se při prvním schválení a změna stravy, poznámky ani nastavení ročníku ji nepřepisuje.

Izolovaná zkouška skutečných handlerů ověřila: zaplacený základ 3 432 Kč; odebrání zaplacené porce = přeplatek 142 Kč; zaznamenané vrácení = vyrovnaná rezervace; přidání dvou večeří správcem = doplatek 284 Kč. QR dekódované ze skutečného obrázku obsahuje pouze tento doplatek, správný účet a původní variabilní symbol. Kuchyň obsahuje dvě porce; zrušená rezervace v součtu není. Kontroly zahrnují souběžnou změnu, cizí rezervaci a neaktivního člena.

Pořadatel: United Classic Cars, z.s., IČO 30216761. Telefon +420 605 561 912 a +420 774 163 000. Fio banka 3636363601/2010, IBAN CZ0220100000003636363601. Datum, kalendáře, web, portál a potvrzení používají konfiguraci ročníku. Registrace zůstávají zavřené.

Doplňková nalezená chyba: změna pouhé poznámky mohla po úpravě ceníku přepočítat uložené ubytování a nákupní cenu. Nyní se neměnný schválený pobyt opírá o uložený rozpis a databázový trigger reaguje jen na skutečnou změnu cenotvorných údajů. Existující úhrady a ceny se hromadně nepřepočítávají.

## Předstartovní audit

| Nález | Výsledek a důkaz |
|---|---|
| Ztráta sobotního odjezdu a nabídka minulého ročníku | Navazuje na již ověřené opravy; původní čtyři pobyty, předběžná registrace, změna dvou nocí na jednu a režimy ročníku zůstávají v regresích. |
| Opakované ověření e-mailu | Člen má opakované zaslání a obnovení stavu. Sdílený rozpracovaný požadavek, 60s prodleva i po reloadu, srozumitelná chyba poskytovatele. Firebase zůstává autoritou a odesílatelem. Testovaný bootstrap obnoví ověření i v D1. |
| Informace o osobních údajích | Návrh `privacy.html` podle implementace je propojen s registrací. Není prohlášen za schválený právní text; rozhodnutí níže blokují veřejný nábor. |
| Galerie a klávesnice | Enter/mezerník, přechod do dialogu, Tab smyčka, šipky, Escape a návrat fokusu. Pozadí je během dialogu inertní. |
| Samovolné střídání programu | Fokus klávesnice zastaví časovač; šipky/Home/End mění den. Ověřeno přes dvě uplynulé periody. |
| Drobné texty a kontrast | Pomocný text trasy 8 → 12 px. Opraven nedostatečný tmavý kontrast; měření veřejných pomocných textů a drobných textů detailu správce v obou motivech vyžaduje nejméně 4,5 : 1. |
| Galerie při 200% písmu | Opraven roztažený nadpis, navigace a mobilní záhlaví. Původní šířka obsahu 449 px při viewportu 390 px se již neopakuje; ověřují se oba motivy a desktop. |
| Dlouhá přezdívka ve WebKitu | Doplněn výškový limit dvou řádků; zůstává kontrola geometrie celé karty a patičky. |
| Mobilní Planner | Klávesnice i dotyk, běžné i opožděné písmo, limit pod 2 px zachován. Windows WebKit po tapnutí automaticky nepředával fokus tlačítku; doplněn explicitní fokus bez scrollování. Měřené změny karty, scrollY i výšky nad Plannerem byly 0 px. |
| Fotografie a veřejná navigace | Zachovány opravy životnosti blob URL, jednoho sdíleného požadavku, odloženého načtení garáže a rozlišení navigací přerušených požadavků. |
| Role | Skutečný Worker s ověřeným testovacím tokenem: host 401, člen jen vlastní data, cizí rezervace 404, administrační akce člena 403; správce může upravit stravu a číst kuchyň. |

Zkouška čistého startu nejprve obnovila říjnový export a následně i aktuální export z 11. 12. 2026 do oddělené SQLite, zachovala jediného správce a odstranila osobní testovací historii. Následně proběhlo vytvoření nového účtu, ověřovací e-mail a přihlášení proti **lokálnímu Firebase Auth emulátoru**, rezervace, strava, úhrady, potvrzení a skutečné dekódování QR. Nový účet má roli člena, nulové body, základní úroveň 316i a odznak UNITED MEMBER. Žádné skutečné e-maily se kvůli testu neposílaly.

## Produkce — skutečně zjištěný stav

Čtení Cloudflare a Firebase přes přihlášený Chrome 11. 12. 2026 funguje. Také skutečná relace majitele **jos.dolezel@gmail.com** prošla opětovným načtením produkční administrace; server v 15:26:29 Praha vrátil aktuální administrátorská data. Identita odpovídá dříve spárovanému Firebase UID a aktivní roli admin v D1 (soukromý inventář). Obnova relace sama o sobě nedokládá ověření e-mailové adresy, D1 při inventáři uváděla email_verified=0.

Po schválení dočasného přístupu vznikl aktuální export D1 a kopie všech 91 médií. Omezený R2 token byl po ověření odvolán; izolované přihlášení Wrangleru odhlášeno. Firebase Auth export stále chybí: jeho souhlas požaduje zobrazení a správu všech Firebase dat a nastavení. Automatická kontrola tento konkrétní širší rozsah odmítla; čeká se na výslovné rozhodnutí uživatele. Uživatel nemusí spouštět žádné příkazy.

Worker **2e92d1de**, 100 % provozu, nasazen 3. 11. 2026 12:46:22 UTC (13:46:22 Praha), zpráva nasazení odkazuje na `215d91d522f242ebc26c7e55d743b489a5547645`. To není tato pracovní větev. Přímé HTTP čtení produkčních vstupů `main.js`, `member.js` a `admin.js` doložilo shodu jejich Git blob otisků s `origin/main` `17af00e058ad55d5204b64cccc65cefb563661d7`; nejde o tuto pracovní větev. Porovnány byly tyto tři soubory, nikoli celý statický deployment.

D1: `e36-united-db`, EU / Eastern Europe, cca 1,51 MB. Všech sedm ročníků má registrace zavřené; aktuální je 2026, 2027 není aktuální. R2: `e36-united-media`, 91 objektů, cca 71,57 MB, přímý veřejný přístup vypnutý (publikování vybraných médií jde přes API).

| Oblast | Aktuální zjištěný rozsah | Navrhovaný osud — zatím neprovedeno |
|---|---|---|
| Identity a profily | Firebase 21 identit; D1 20 profilů | Zachovat ověřenou identitu majitele; kandidáti k odstranění 20 ostatních identit a 19 ostatních profilů. Porovnáním UID spárováno všech 20 profilů; jedna další Auth identita nemá profil. Jmenovitý soupis je v soukromém předání. |
| Osobní data včetně majitele | 15 aut, 14 fotografií aut, 26 dokladů historie, 26 nároků historie, 29 bodových záznamů, 20 QR identit, 21 onboardingů, 5 rozepsaných plánů | Vyčistit osobní testovací historii, ne definice rolí/bodů/odznaků. |
| Rezervace | 2 schválené, 12 předběžných, 14 změnových žádostí, 2 komentáře, 22 předání Planneru | Kandidáti k vyčištění až po vyřešení financí a seznamu vlastníků. |
| Finance | Platební kniha 0 řádků, ale rezervace obsahuje **uhrazeno 4 200 Kč**, předpis 2 280 Kč; druhá má předpis 2 670 Kč, uhrazeno 0 Kč | Není pravda, že nejsou žádné úhrady. Částku 4 200 Kč a případný přeplatek 1 920 Kč musí pořadatel klasifikovat. Do té doby nic finančního neodstraňovat. |
| Členská galerie | 18 příspěvků: 3 veřejně schválené, 9 čekajících, 6 zamítnutých; R2 gallery 18 objektů | Testovací příspěvky včetně veřejných odstranit jen podle schváleného soupisu. O třech veřejných snímcích rozhodnout jednotlivě; případné skutečné archivní snímky nejprve převést do zachovávaného archivu. |
| Osobní média R2 | cars 14, history-proof 26 | Kandidáti k odstranění po porovnání referencí; nesmazat sdílený objekt zachovávaného obsahu. |
| LIVE média a data | live 6, live-judge 1; 13 přihlášek, 8 soutěžních vozů, 7 hodnocení, 10 hlasů | Rozlišit testovací soutěž od skutečné historie. Neoznačovat automaticky všechno jako testovací. |
| Zachovávaný obsah | 7 ročníků, program, 4 historické varianty ubytování / 11 galerijních řádků; R2 accommodation 15; 8 produktů / 11 médií Merche | Zachovat historickou konfiguraci, katalog a fotografie. Nový ceník upravuje pouze 2027. Merch zůstane pozastaven. |
| Provoz a komunikace | 23 položek email_outbox, 9 transakčních událostí, 4 mailingové kampaně, 0 mailingových kontaktů, 0 objednávek Merche | Zálohovat a rozlišit testovací fronty/kampaně. Zachovat nastavení aktivního transportu, skutečné souhlasy a blokace, technické účty, domény, klíče, schéma a konfiguraci. |
| Oficiální veřejná galerie a historie srazů | Statický obsah repozitáře a oficiální alba nejsou totéž co členské uploads | **Zachovat**, nejsou součástí osobního resetu. |

### Záloha a obnova

**Aktuální D1 export z 11. 12. 2026** má 560 943 bajtů, SHA-256 `e5804212e26bdb7cac3399690456adec740f311f23350321af34221c6d1243c8`. Obnova do samostatné SQLite prošla kontrolou integrity i cizích klíčů. Obsahuje 67 aplikačních tabulek (68 včetně interní `sqlite_sequence`). Na této aktuální kopii prošla také izolovaná zkouška čistého startu s jediným správcem a celý nový členský průchod: lokální Auth ověření, rezervace, strava, úhrady, zachycené potvrzení a skutečně dekódované QR. Jde o nový testovací Auth účet, nikoli obnovu produkčních Auth identit.

**R2:** staženo 91 objektů, 71 560 699 bajtů. Každý má otisk SHA-256 a metadata; do samostatného místního adresáře byla obnovena další kopie a všech 91 otisků souhlasí. Všech 91 obrázků prošlo kontrolou dekódování. Vazby zahrnují 87 přímých databázových klíčů a čtyři odvozené klíče titulních fotografií ubytování: žádný chybějící ani neodkazovaný objekt. Skutečné aplikační handlery nad obnovenou D1 a médii vrátily shodné bajty a MIME pro všech 73 fotografií ubytování, aut, členské galerie a osobních dokladů; ověřeny také privátní hlavičky. Zbývajících 18 objektů Merche/LIVE má ověřenou kopii a dekódování. Nejde o obnovu do nového cloudového R2 bucketu.

Soukromá záloha obsahuje D1 SQL, média, manifest s otisky, vazby na databázi, výsledky obnovy a přesný návrh osudu všech databázových řádků a R2 klíčů. Osobní data ani záloha nepatří do veřejného repozitáře.

**Stále chybí obnovitelný export Firebase Auth včetně heslových hashů, solí a parametrů a jeho izolovaná obnova.** Současná záloha proto není označena za úplnou zálohu produkce. Reset zůstává zastaven před prvním destruktivním krokem. Jmenovitý soupis identit a médií je návrh ke klasifikaci; není schválením odstranění skutečných úhrad, veřejných fotografií nebo LIVE historie.

## Jediný seznam rozhodnutí a chybějících podkladů

1. Schválit informaci o údajích: sídlo a kontaktní místo správce; účely a právní tituly veřejných profilů/fotografií a kampaní; lhůty uchování včetně záloh; zpracovatelé, předání mimo EHP a měření otevření.
2. Dokončit schválený export a izolovanou obnovu Firebase Auth. Aktuální D1 a R2 záloha a jejich obnova již prošly; přihlášený majitel a UID jsou doloženi.
3. Klasifikovat evidovaných 4 200 Kč, tři veřejné členské snímky a LIVE historii. Po záloze předložit jmenovitý seznam identit a přesné klíče objektů ke schválení resetu.
4. Samostatně rozhodnout o nasazení, skutečných platbách (vypnutí platebního testovacího režimu) a otevření rezervací. Kapacita ubytování, kalendářní poplatek, jídla, uzávěrka a 14denní splatnost již jsou potvrzeny.

## Pořadí vydání

1. Dokončit výše uvedené přístupy a ověřit aktuální zálohu; schválit text informace před náborem.
2. Po samostatném schválení nasazení aplikovat chybějící migrace na základě aktuálního `schema_migrations`, včetně prosincových tarifů/služeb, `2026-12-11-purchase-snapshot.sql` a `2026-12-11-operation-settings.sql`. Poté cenovou operaci `united-2027-tariffs.sql`; použít potvrzených 20 chatek a 5 apartmánů.
3. Nasadit výsledný ověřený Worker a statický web jako související vydání. `united-2027-publish-closed.sql` zveřejní termín se zavřenou předběžnou i ostrou registrací a vypnutým LIVE. Transport ani Merch nepřepínat.
4. Reset provést pouze po schválení přesného manifestu a úspěšné obnově. Otevření registrací je další samostatné rozhodnutí až po kapacitách, poplatcích, stravě a platbách.

Výsledek jediné finální CI a výsledný commit jsou součástí předání v GitHub Actions; lokální výsledky neslouží jako náhrada CI.

Lokální ověření: úplná sada Node 704/704; následné cílené kontroly upravených konfigurací a oprávnění prošly. WebKit: 38/38 scénářů fotografií, přezdívek a veřejné navigace; cenové průchody a opravené scénáře auditu prošly v Chromium/WebKit. Lokální Firefox selhává už při otevření prázdné stránky v Playwrightu (stejně po novém stažení runtime), ještě před načtením aplikace; ověření Firefoxu musí dodat standardní linuxová CI bez vypnutí kontrol.

CI #186: Firefox 281/283, dvě selhání galerie při 390 px a dvojnásobném písmu. Uložená geometrie z trace doložila odkaz `.youtube-channel-link` široký 377,8 px s pravým okrajem 391,8 px. Příčina: `flex:0 0 auto` zakazoval zmenšení odkazu uvnitř užšího kontejneru. Oprava povoluje zmenšení a zalomení; cílené kontroly hranic odkazu doplňují původní nezměněnou kontrolu šířky stránky. Chromium/WebKit po opravě 8/8. Výsledná CI musí ověřit i Firefox.

CI #186 dále: Chromium 679/682 a WebKit 418/421. Kromě stejného přesahu galerie oba odhalily posun párových sekcí administrace o 120,6875 px. Nový text rozdělení jednotek byl přímým potomkem gridu a změnil pořadí používané pravidly `nth-child`. Text nyní patří dovnitř sekce ubytování; kontakty a ovládání stravy jsou uvnitř sekce financí. Původní scénář prošel po opravě 2/2; nové rozložení 2027 v obou motivech 4/4; cenové průchody 2027 v Chromium/WebKit 16/16. Kontroly původní geometrie ani neočekávaných chyb se nezmírnily.


Doplnění po rozhodnutí pořadatele: 705/705 Node testů, 16/16 cenových průchodů Chromium/WebKit. Explicitní test porovnává sklady 20/5, jednonocní tabulku všech obsazeností, tři kalendářní dny při dvou nocích, uzávěrku těsně před/na české půlnoci a splatnost potvrzenou na hranici 31. 1./1. 2. Ta je shodná v D1, QR, portálu, administraci a e-mailu a nemění se při editaci stravy.

CI #188: Node 704/704, Firefox 283/283 a WebKit 423/423 prošly. Chromium 683/684: geometrie z trace zachytila výšku mobilních moderačních tlačítek 43,99993896484375 px při CSS min-height 44 px a desetinných souřadnicích karty. Mobilní hit area nyní má minimum 46 × 46 px; původní kontrola >=44 px a hranice karty zůstávají. Oba motivy v Chromium/WebKit po změně 4/4. Nové provozní nastavení a tato oprava vyžadují novou finální CI nad společným commitem.


## Výsledná CI a hranice závěru

Aplikační commit `64d9ca45d4f6f0eb800a2891d87e8aa4169bd258`, [CI #189](https://github.com/sumpator/e36-united/actions/runs/48805258117): Node 705/705, Chromium 685/685, Firefox 283/283 a WebKit 424/424. Všechny joby včetně souhrnného výsledku jsou úspěšné. Pages ani produkční Worker se touto CI nenasazovaly.

První pokus WebKitu skončil 423/424; jediný neúspěch byl snímek profilu v galerii (`member-club-profiles.spec.mjs`). Uložený trace obsahuje `Target crashed`. Čtyři vzorky před pádem měly stejnou geometrii dialogu (x 240, y 122.140625, šířka 960, výška 735.71875), scrollY 4335 a oba obrázky dokončené s naturalWidth 266. Záznam nepodporuje chybu rozložení ani nehotový obrázek; přesný důvod nativního pádu procesu však neobsahuje. Opakován byl pouze tento neúspěšný job nad nezměněným commitem; úspěšné joby se neopakovaly a žádná kontrola se neoslabila. Lokální opakování na Windows nedokončilo závěrečný úklid runneru, a proto se nepočítá jako úspěšná opakovaná zkouška.

Následné změny tohoto dokumentu pouze aktualizují zálohu, výsledky a opravují překlep v součtu čtyř hostů (3 084 + 500 = 3 584 Kč; aplikační test již očekával správných 3 584). Aplikace, konfigurace ani testy se od úspěšné CI #189 nemění. Poslední dokumentační commit se ověřuje standardní CI s pravdivě deklarovaným dokumentačním dopadem.
