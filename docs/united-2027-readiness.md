# United 2027 před rozhodnutím o produkci

Pracovní větev připravuje United 2027 ve Zbraslavicích na 11.–13. června. Operace `united-2027-tariffs.sql` připraví ceník. `united-2027-publish-closed.sql` na izolované kopii zveřejní termín, zavře předběžnou i závaznou registraci a ponechá LIVE ročníku vypnuté. V produkci je třeba aplikovat schéma před novou verzí Workeru. Samotné nasazení statických stránek ročník nezaloží.

| Položka | Podklad a rozsah |
|---|---|
| Vstupné za auto | Rozhodnutí pořadatele pro 2027. Do 31. ledna včetně 500 Kč, od 1. února 600 Kč, na místě 800 Kč. |
| Zděná chatka | Podklady pořadatele pro 2027. Nákup 620 Kč a prodej 660 Kč za osobu a noc, minimum dvě osoby na jednotku. |
| Hotelový apartmán | Nákup 720 Kč a prodej 760 Kč za osobu a noc, minimum čtyři osoby na jednotku. |
| Vedlejší poplatky | V izolaci 61 Kč za lůžkoviny jednou za pobyt a 15 Kč za každou noc, obojí jen za skutečné hosty. Podklad od kempu dokládá jednu noc. Četnost pro 2027 vyžaduje potvrzení. |
| Stan | 420 Kč za dvě osoby a noc včetně poplatků přímo kempu. Pro jiný počet osob se částka neodhaduje. |
| Strava | Snídaně 150 Kč, oběd 164 Kč, večeře 142 Kč. Jednotlivé dny připraví ceník jako zavřené. Pořadatel může zveřejnit konkrétní jídlo, upravit cenu a čas uzávěrky v administraci ubytování. |
| Organizátor a platba | United Classic Cars, z.s., IČO 30216761, +420 605 561 912 a +420 774 163 000. Fio 3636363601/2010, IBAN CZ0220100000003636363601. Produkční splatnost a přepnutí z platebního testovacího režimu patří do rozhodnutí o příjmu plateb. |

## Zkouška obnovy a rozsah resetu

Export D1 z 31. října 2026 má SHA-256 `440284a06f1e136f128aee1e99b5ea3f9bd2ea349c48e498d3f21ecba165964b`. Kopie prošla kontrolou integrity i cizích klíčů před vyčištěním, po něm i po přípravě ročníku. Skript `scripts/rehearse-2027-reset.py` přijímá pouze tento otisk a provádí změny v paměti. Volba `--journey` vyžaduje lokální Firebase Auth emulátor demo-united-2027 na portu 19147, Chromium, Pillow a zxing-cpp. Test čte ověřovací odkaz z emulované schránky a dekóduje QR ze snímku prohlížeče.

| Rozsah | Výsledek říjnové zkoušky a podmínka pro produkci |
|---|---|
| Účty | Z 18 profilů zůstane jediný aktivní správce vybraný podle kontrolní adresy. V exportu má e-mailový příznak 0. Před schválením ověřit čerstvé přihlášení majitele, UID, ověření e-mailu a účinnou roli. Ponechat jeho Firebase identitu a zabezpečení. Ostatní testovací identity včetně Radka a jejich relace odstranit jen podle schváleného soupisu. |
| Auta a osobní historie | Odstranit i u majitele. Na kopii 13 aut, 12 fotek aut, 16 dokladů historie, 29 bodových záznamů, 2 rezervace a 10 předběžných plánů. Navíc osobní QR, účasti, přidělené výsledky a odvozené odznaky, žádosti, provozní fronty, moderace a testovací LIVE. Definice rolí, bodů a odznaků zůstávají. |
| Galerie | 16 členských příspěvků, z toho 3 schválené a veřejné přes API. Kopie modelovala smazání celé testovací sady. Před produkcí rozhodnout o každém veřejném příspěvku a prověřit sdílení klíčů objektů. Oficiální galerie, veřejná alba, statické fotografie, web a historie srazu se zachovávají. |
| Konfigurace a katalog | Pokus zachoval obsah 7 historických ročníků před založením 2027, program, 4 druhy ubytování, jejich 11 fotografií, 8 produktů a 2 mediální záznamy Merche. Ponechat také technické identity, pravidla přístupu, tajné klíče, domény a nastavení transportu. Objednávání Merche zůstává pozastavené. |
| Finance a komunikace | Kopie měla prázdnou platební knihu, žádnou objednávku Merche ani mailingový kontakt. Produkční úhrady, faktické souhlasy, odhlášení a blokace adres vyžadují oddělení od testovacích dat. Rozpracované kampaně, fronty, koncepty a testovací adresy jsou předmětem inventury. |
| Objekty a zálohy | Kopie umožnila obnovu řádků D1. Před rozhodnutím je třeba získat aktuální export D1, inventář i obnovitelné kopie objektů R2, odpovídající zálohu Firebase Auth a provozní konfigurace, ověřit obnovu do oddělených služeb a spočítat aktuální změny. |

Produkční schválení vyžaduje seznam konkrétních účtů, databázových skupin a objektů se součty, ověřenou obnovu a vyřešení tří veřejných fotografií z říjnové kopie. Říjnová čísla nejsou současným produkčním inventářem.

## Předstartovní audit z 23. listopadu

Opravy 01 a 02 pokrývají ztrátu sobotního odjezdu a nabídku minulého ročníku. Bod 08 má na větvi samostatnou kotvu pro e-mailový kontakt a komunitní sekci. U bodu 03 v registračním formuláři chybí odkaz na úplnou informaci o zpracování údajů. Před veřejným náborem musí pořadatel potvrdit účely, tituly, příjemce, dobu uchování a schválit text. U bodu 05 běžný účet nabízí první zaslání ověření. Opakované zaslání a obnovení stavu z běžného účtu zůstávají otevřené. Emulátor ověřuje funkci odkazu, doručitelnost do externí schránky vyžaduje oddělenou zkoušku.

Body 04 a 09 zůstávají otevřené. Oficiální galerie otevírá náhled kliknutím bez předání a návratu fokusu a víkendový program se po 13 sekundách střídá i při fokusu klávesnice. Na 390 px měl pomocný text trasy 8 px (06). Kontrast (07) potřebuje nové měření. Ve WebKitu se galerie při dvojnásobném písmu rozšířila z 390 na 449 px (10) a dlouhá přezdívka v kartě měla 70 px proti limitu 47,8 px (11). Úspěch standardní CI sám o sobě tyto nálezy neuzavírá.

## Co musí potvrdit pořadatel

1. Počty dostupných chatek a apartmánů, maximální počet hostů a případné konkrétní rozdělení větší posádky. Testovací kapacity se nepřenášejí. Potvrdit četnost poplatků kempu pro dvě noci.
2. Jídla dostupná v jednotlivých dnech a uzávěrky. U produkčních plateb potvrdit splatnost a povolení skutečných plateb.
3. Schválit informaci pro nové členy, ověřit zachovávanou identitu a určit skutečná veřejná média k uchování. Poté připravit aktuální přesný soupis pro samostatné schválení resetu. Otevření registrací je další samostatné rozhodnutí.
