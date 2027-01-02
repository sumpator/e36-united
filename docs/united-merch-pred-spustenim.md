# United Merch před spuštěním

Tato změna sama neotevře prodej, nezapne rozesílání a nepřepíše katalog. Nevyžaduje novou migraci. Produkční data mají přednost před výchozí sadou v testech.

## Co ověřit v administraci

1. V **Merch → Produkty** projít barvy, fotky, velikosti a dostupnost. Dne 26. 12. 2026 bylo veřejně vidět sedm produktů. Polo za 890 Kč a šest triček po 690 Kč. Nespouštět znovu naplnění výchozího katalogu. Dostupnost řídí správce podle varianty a velikosti. Systém neodečítá fyzické skladové kusy.
2. V **Merch → Nastavení** ponechat zaškrtnuté **Pozastavit nové objednávky**. Tlačítka pod souhrnem otevřou neúplná pole. Potvrdit prodávajícího, kontakty, daňový status, dodací lhůtu, místo převzetí, adresu pro vrácení a úplné znění všech čtyř dokumentů. Po úpravě údajů ověřit soulad textů a číslo verze. Schválení přísluší provozovateli.
3. Porovnat sazbu v administraci s nabídkou na webu. Při kontrole web uváděl slevu 36 % na zboží, dopravu po ČR za 129 Kč a osobní převzetí zdarma. Pravidlo pracuje s 12 body. Lhůta 72 hodin je výchozí hodnota, rozhoduje uložené nastavení. Potvrdit příjemce a účet z netestovacího ročníku. Platby za merch se kontrolují ručně pod **Platby → Merch**. Fio pro registrace je samostatné.
4. Tlačítkem **Ověřit provozní e-maily** zkontrolovat přepínač transakčních zpráv, odesílací doménu a zbývající kvótu. Kontrola neposílá e-mail. Úspěch nepotvrzuje doručení do schránky. Starší nejasně ukončené pokusy prověřit v SMTP2GO před případným opakováním.

## Vydání a zastavení

- Po kontrole změn vydat Worker a statickou část se stejnou verzí. Dokud je obchod pozastavený, veřejný katalog dovolí uložit výběr do košíku. Ověřit náhled na telefonu i počítači, odkaz z účtu a neaktivní pokračování k objednávce.
- Až po souhlasu provozovatele odškrtnout pozastavení, uložit a potvrdit spuštění. Server při přechodu kontroluje e-maily, provozní údaje i dostupnost produktu. Ověřit, že se při spuštění nezměnily ceny, účet, sleva ani dokumenty.
- U první skutečné objednávky porovnat částku v objednávce, VS, QR, přijatou platbu a potvrzení ve frontě. Po zaevidování celé částky už se QR nezobrazuje. Při osobním převzetí se nepoužívá adresní štítek.
- Při problému znovu pozastavit nové objednávky a uložit. Ověřit blokaci nové rekapitulace. Existující objednávky, jejich původní podmínky, platby a požadavky zůstanou dostupné. Zastavení obchodu nemění nastavení registrací ani ostatních e-mailů.
