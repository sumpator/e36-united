# Správa United 2027

## Každodenní práce

- Na Přehledu zůstávají obě kompozice, nastavení boxů a zkratky. Kliknutí na počet otevře odpovídající seznam. U více položek stejného člena v náhledu lze otevřít jeho frontu.
- Registrace rozlišují čekající, schválené, rozpracované, změny a storna. V rozpracovaných jsou zvlášť platné plány uložené na serveru a koncepty registrací. Lokální plány uložené jen v prohlížeči tu nejsou. Předběžné registrace mají vlastní záložku.
- Ubytování ukazuje volné jednotky a výhled po schválení. U každého typu jsou samostatně fotky, ceník a orientační výpočet podle uložených cen. Stan i pobyt bez ubytování se evidují odděleně. Stan se platí v kempu. Stravování otevírá nabídku ročníku 2027 a počty porcí pro kuchyň.
- U člena jsou zkratky k profilu, garáži, registracím, platbám, fotkám, historii, bodům a komunikaci. Zpět vrací správce z registrace na zdrojový detail.
- Fotky lze vybrat jednotlivě, po autorech nebo po stránkách. Hromadné schválení zpracuje pouze vybrané čekající komunitní fotky a zachovává poznámky. Při chybě zkontroluj počet hotových položek. Soukromé doklady patří do Historie a S&S.

## Mailing

V Kampaních vyber příklad nebo napiš skupinu a sdělení. Do zadání nevkládej osobní údaje. Asistent předá Workers AI zadání, termín srazu a slovník dostupných podmínek. Seznam kontaktů se zpracovává uvnitř aplikace. U volného zadání vždy zkontroluj výběr, počet způsobilých kontaktů, text a odkaz. Tři předvolby mají pevná pravidla, dokud nezměníš popis cílové skupiny.

Příprava otevře upravitelný koncept. Uložení, test a odeslání jsou samostatné kroky. Platí stávající pravidla souhlasů, blokací a odhlášení. Bez AI je dostupný ruční koncept. [Použitý model](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) využívá [kvótu Workers AI podle tarifu](https://developers.cloudflare.com/workers-ai/platform/pricing/).

## Nasazení

1. Zkontroluj cílové prostředí, zálohu a vazbu DB. Po migraci `db/migrations/2026-12-22-fio.sql` aplikuj `db/migrations/2026-12-22-registration-guard.sql`. Pokud už Fio tabulky existují, stačí druhá migrace. Poté zkontroluj cizí klíče a stávající účetní záznamy. Soubor `db/schema.sql` je pro prázdnou databázi.
2. Vydej Worker ze stejné revize včetně vazby `AI` v konfiguraci. Zachovej stávající tajné hodnoty a minutový plánovač. Potom vydej frontend včetně `admin/workspace.css` a nových modulů. Neměň nastavení odesílání ani Merche.
3. Po nasazení zkontroluj čtení přehledu a administrace. Fio je ve výchozím stavu vypnuté. Bez připojení banky lze nadále účtovat ručně.

## Ověření účtu

Před vydáním ověř, že se správci mohou dostat ke svému ověřovacímu e-mailu. Server rozhoduje podle podepsaného potvrzení z Firebase. Před ověřením může člen upravit vlastní profil, doplnit údaje o autě a uložit rozpracovaný plán. K odeslání registrace, fotkám, klubu, hlasování a správě potřebuje ověřenou adresu. Ověření lze dokončit z nastavení účtu.

Nejdřív vydej Worker. Ověř odpověď `GET /api/registration-check` a vydej portál. Potom v Cloudflare vytvoř Turnstile pro `e36united.cz` a `www.e36united.cz`. Ve stejné verzi Workeru nastav veřejný text `TURNSTILE_SITE_KEY` a tajnou hodnotu `TURNSTILE_SECRET`. Pouze jeden klíč zablokuje nové profily. Bez obou platí jen omezení počtu nových profilů ze sítě, nejvýše tři za deset minut a deset za hodinu. Při zapnutém Turnstile se limit počítá už při vydání jednorázového potvrzení. U IPv6 se limit vztahuje na síť /64. Kontrola chrání založení profilu United. Samostatnou registraci identity přímo u Firebase neřídí.

Při návratu ke staré verzi nejdřív odeber oba klíče společně, poté vrať portál a až nakonec Worker.

## Platby a Fio

1. Pro aktuální ostrý ročník s účtem Fio v CZK ulož do tajné hodnoty Workeru `FIO_READ_TOKEN` token pouze pro čtení příslušného účtu. Nevkládej ho do chatu, repozitáře ani logů. Vlastní sledování požadavků musí skrývat celé cesty k Fio, protože [API banky](https://www.fio.cz/docs/cz/API_Bankovnictvi.pdf) má token v cestě.
2. V Platbách otevři Párování s Fio a potvrď Jen návrhy. První výpis zahrnuje dnešek a dva předchozí kalendářní dny. Starší platby zkontroluj zvlášť. Další kontroly běží po deseti minutách s překryvem. Přístup k výpisu je omezen na jedno načtení za minutu.
3. Zkontroluj návrhy a případné dřívější ruční zápisy. Po úspěšném výpisu lze výslovně povolit automatiku pro nově načítané pohyby. Dřívější návrhy se samy nezaúčtují. Změny režimu se evidují pod účtem správce.
4. Automatika vyžaduje souhlasící IBAN, CZK, jedinečný VS správného ročníku, schválenou registraci bez otevřené změny a přesnou zbývající částku. Používá standardní evidenci úhrad a navazující frontu zpráv. Přeplatky, neúplné a nejednoznačné platby prověř ručně. Zkontroluj registraci, případně zaeviduj ruční úhradu a vyřaď už vyřešený pohyb. Vyřazení nikdy neprovádí vratku.
5. Ukládají se údaje potřebné ke spárování včetně vlastního IBAN, ID pohybu, data, částky, měny, VS a výsledku. Jména a účty protistran se do této evidence neukládají. Stejný pohyb se podle účtu a ID importuje jednou. Při větším výpisu pokračuje další běh po dávkách po 20 nových pohybech.

Pro zastavení zvol Vypnuto. U stejného účtu a ročníku zůstane uložen čas poslední úspěšné kontroly. Po pauze zvol Jen návrhy, načti výpis a projdi platby z pauzy. Až po úspěšném načtení můžeš automatiku znovu povolit. Změnou IBANu začneš s novým výpisem. Pokud je poslední kontrola starší než 88 dní, import se zastaví a je nutná ruční kontrola historie.

Při návratu ke starší verzi nejdřív vypni synchronizaci, potom vrať web a Worker. Nové tabulky i potvrzené úhrady ponech pro kontrolu. Chybnou úhradu oprav evidovaným protizápisem.
