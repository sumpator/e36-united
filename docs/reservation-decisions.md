# Rezervace a žádosti

```mermaid
stateDiagram-v2
    [*] --> Ceka: Odeslání registrace
    Ceka --> Schvalena: Schválení
    Ceka --> Zamitnuta: Zamítnutí
    Ceka --> Zrusena: Zrušení
    Ceka --> Ceka: Zamítnuté zrušení
    Schvalena --> Zmena: Návrh změny
    Zmena --> Schvalena: Schválit a použít návrh
    Zmena --> Schvalena: Zamítnout a ponechat původní údaje
    Schvalena --> Schvalena: Zamítnuté zrušení
    Schvalena --> Zamitnuta: Zamítnutí celé rezervace
    Schvalena --> Zrusena: Zrušení rezervace
    Zmena --> Zamitnuta: Zamítnutí celé rezervace
    Zmena --> Zrusena: Zrušení celé rezervace
    Zamitnuta --> Ceka: Nové odeslání při otevřené registraci
    Zrusena --> Ceka: Nové odeslání při otevřené registraci
```

| Rezervace | Žádost | Co vidí účastník |
|---|---|---|
| Čeká | žádná | Kontrola registrace, bez výzvy k platbě |
| Schválená | změna čeká | Platí původní údaje, návrh je oddělený. Zatím nic nedoplácet. |
| Čeká nebo schválená | zrušení čeká | Žádost o zrušení se řeší. Původní stav trvá. |
| Čeká nebo schválená | zamítnutá žádost | Výsledek žádosti a skutečný stav rezervace. Jen u schválené platí pokyny k úhradě. |
| Schválená | schválená změna | Aktualizované údaje, potvrzení přečtení a přepočtený zůstatek |
| Zamítnutá nebo zrušená | jakákoli | Konečný stav celé rezervace, případný komentář a kontakt. Bez čekání a výzvy k úhradě. |

Při přímém ukončení rezervace se ve stejné transakci uzavře otevřená žádost. Zrušení vyhoví žádosti o zrušení, ostatní neprovedené návrhy se zamítnou. Částky ani záznamy o platbách se tím nemění. Historie zůstává týmu. Nové odeslání je nová kontrola registrace.
