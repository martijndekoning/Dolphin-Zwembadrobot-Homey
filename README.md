# Dolphin Zwembadrobot voor Homey

Homey-app voor Maytronics Dolphin-zwembadrobots met wifi die in de MyDolphin Plus-app staan.
Inloggen gaat net als in de MyDolphin Plus-app: met je e-mailadres en een code per mail.

> **Onofficieel.** Maytronics heeft geen openbare API. Deze app gebruikt dezelfde cloud als de
> MyDolphin Plus-app, gebaseerd op de Home Assistant-integratie
> [sh00t2kill/dolphin-robot](https://github.com/sh00t2kill/dolphin-robot) (v1.0.27).
> Maytronics kan dit op elk moment veranderen, en dan werkt de app niet meer.
> Niet gemaakt, ondersteund of goedgekeurd door Maytronics. Dolphin en Maytronics zijn handelsmerken van Maytronics Ltd.

Versie: **0.5.5**. Getest met een **Dolphin M5** op een Homey Pro (Early 2023), firmware 13.6.

---

## 1. Gebruiken

### Robot toevoegen
1. In de Homey-app: **Apparaat toevoegen → Dolphin Zwembadrobot**.
2. Vul het e-mailadres van je MyDolphin Plus-account in en tik **Code versturen**.
3. Vul de code uit de mail van Maytronics in (die is maar een paar minuten geldig) en tik **Inloggen**.
4. Kies je robot en voeg hem toe.

### Hoe de app werkt
De app is via de Maytronics-cloud (AWS IoT) live verbonden met je robot, net als de MyDolphin Plus-app.
Elke wijziging die de robot meldt, zie je binnen een paar seconden in Homey. Daarnaast vraagt de app elke minuut
de volledige status op, en worden *resterende tijd* en *volgende ronde* elke minuut herberekend.
Opdrachten (starten, schema, LED …) gaan via dezelfde cloud naar de robot. Hij voert ze uit zodra de voeding
verbonden is, meestal binnen enkele seconden.

### Op de tegel

**Schoonmaken (aan/uit)**
Zet je de robot aan, dan start hij in de *modus bij aanzetten* uit de instellingen, met de *duur* die je
voor die modus hebt ingesteld. Zet je hem uit, dan stopt de ronde en gaat de voeding uit. Staat de robot op een
andere manier aan (eigen schema, MyDolphin Plus-app, knop op de voeding), dan springt de schakelaar vanzelf mee.

**Status**
| Status | Betekenis |
|---|---|
| Uit | Voeding staat uit of robot is klaar |
| Opstarten | Voeding is net aangezet, robot maakt zich klaar |
| Schoonmaken | Robot is bezig met een ronde |
| Programmeren | Er wordt een instelling naar de robot gestuurd |
| Uitgestelde start | Robot wacht op de ingestelde uitgestelde start |
| Weekschema | Robot wacht op de volgende ronde uit het weekschema |
| Fout | Robot of voeding meldt een fout (zie *Foutmelding*) |

**Modus**: de modus van de huidige of laatste ronde, bijvoorbeeld *Normaal* (bodem, wanden en waterlijn),
*Snel*, *Alleen vloer*, *Waterlijn*, *Ultra schoon* of *Volledige dekking*. Welke modi je robot heeft,
staat in de instellingen onder *Ondersteunde modi*.

**Resterende tijd**: minuten tot het einde van de ronde, berekend uit de starttijd en de cyclustijd.
Buiten een ronde is dit 0.

**Volgende ronde**: de eerstvolgende geplande start, uit het [Homey-schema](#homey-schema) of uit het eigen
schema van de robot, wat het eerst komt. Bijvoorbeeld `ma 00:01 · Normaal (Homey)` voor het Homey-schema,
`do 00:01 · Normaal` voor het eigen schema van de robot, of `uitgesteld wo 06:00 · Ultra schoon` voor een
uitgestelde start. Staat er niets gepland, dan staat er *Niets gepland*. Starts vanuit je eigen Flows ziet de
app niet: gebruik daarvoor het Homey-schema.

**Filter**: hoe vol het filter is: *Leeg*, *Gedeeltelijk vol*, *Raakt vol*, *Bijna vol*, *Vol*,
*Storing* of *Niet beschikbaar*. Dit werkt alleen bij robots met een filterindicator.

**Fout en Foutmelding**: het alarm gaat aan bij een fout van de robot of van de voeding. *Foutmelding* geeft de
omschrijving met de code, bijvoorbeeld `Robot zit vast (14)`. Alleen fouten van de huidige keer aanzetten tellen
mee, zodat een oude, al opgeloste fout niet blijft hangen.

**Voeding offline**: de voeding heeft geen verbinding met de Maytronics-cloud, bijvoorbeeld door wifiproblemen
of omdat de stroom eraf is. De tegel krijgt dan ook een waarschuwing. Opdrachten komen pas aan als de voeding weer online is.

**Wifi-signaal**: signaalsterkte van de voeding in dBm. Rond −50 is uitstekend, onder −75 kan de verbinding haperen.

**Aantal rondes**: hoe vaak de robot is gestart volgens zijn eigen teller.

**LED** (alleen robots met een bedienbare LED): schakelt de LED-verlichting aan of uit.

**Temperatuur** (alleen robots met een watertemperatuursensor, zoals de M700): wordt elke 10 minuten opgevraagd.
Het veld verschijnt vanzelf zodra de robot een temperatuur meldt.

### Flow-kaarten

#### Triggers (Als…)
| Kaart | Wanneer | Tags |
|---|---|---|
| Schoonmaak is gestart | Een ronde begint, ook door het eigen schema of de MyDolphin Plus-app | *Modus* |
| Schoonmaak is klaar | Een ronde stopt | *Minuten* schoongemaakt |
| Er is een fout opgetreden | Robot of voeding meldt een nieuwe fout | *Bron* (robot/voeding), *Foutcode*, *Omschrijving*, *Wat te doen* |
| De fout is opgelost | Er is geen fout meer | – |
| Filter is (bijna) vol | Filterindicator springt naar *Bijna vol* of *Vol* | *Percentage* |
| Voeding is offline gegaan | De voeding verliest de verbinding met de cloud | – |
| Voeding is weer online | De verbinding is terug | – |
| Watertemperatuur gemeld | De robot meldt een temperatuur (M700) | *Temperatuur* (°C) |
| Geplande ronde is niet gestart | Homey-schema: de robot maakt een aantal minuten na een geplande start niet schoon. Overgeslagen of gepauzeerde rondes tellen niet mee. | *Geplande tijd*, *Modus* |
| Inlog is verlopen | Maytronics accepteert de inlog niet meer (zie [Inlog en sessie](#2-inlog-en-sessie)) | – |

#### Condities (En…)
| Kaart | Waar als… |
|---|---|
| Is aan het schoonmaken | De robot nu een ronde draait |
| Voeding is online | De voeding verbonden is met de cloud |
| Heeft een fout | Robot of voeding een fout meldt |
| Schema staat aan voor *dag* | Het eigen weekschema van de robot die dag een ronde heeft |
| Er staat vandaag een ronde gepland (Homey-schema) | Het Homey-schema vandaag een start heeft (ook als die al geweest is) |
| Homey-schema is gepauzeerd | Het Homey-schema op pauze staat |
| Modus *x* wordt ondersteund | Deze robot de gekozen modus heeft (handig in Flows voor meerdere robots) |

Alle condities kun je omdraaien ("is **niet** aan het schoonmaken").

#### Acties (Dan…)
| Kaart | Wat het doet |
|---|---|
| Start schoonmaak in *modus* (voor *minuten*) | Start direct een ronde. Laat je de minuten leeg of op 0, dan geldt de duur uit de instellingen, of anders de standaardduur van de robot. |
| Stop schoonmaak | Stopt de ronde en zet de voeding uit |
| Naar het ophaalpunt | Robot rijdt naar de waterlijn zodat je hem eruit kunt halen (alleen robots met *pickup*) |
| Zet de duur van de huidige ronde op *minuten* | Verlengt of verkort de lopende ronde. Werkt alleen tijdens het schoonmaken. |
| Plan *dag* om *tijd* in *modus* | Zet een ronde in het eigen weekschema van de robot. Met *elke dag* stel je alle dagen tegelijk in. |
| Zet het schema uit voor *dag* | Haalt een dag (of *elke dag*) uit het weekschema |
| Homey-schema: *dagen* om *tijd* in *modus* voor *minuten* | Vult meerdere dagen in één keer, bijvoorbeeld *elke dag om 00:01 in Normaal*, en zet het schema aan. Andere dagen blijven zoals ze zijn. |
| Homey-schema: *dag* om *tijd* in *modus* voor *minuten* | Wijzigt één dag (of *elke dag*) en zet het schema aan |
| Homey-schema: zet *dag* uit | Haalt een dag (of *elke dag*) uit het Homey-schema. Staat er daarna niets meer aan, dan gaat het schema uit. |
| Homey-schema pauzeren / hervatten | Bijvoorbeeld voor vakantie, de winter of als het zwembad is afgedekt |
| Volgende geplande ronde overslaan | Alleen de eerstvolgende start van het Homey-schema, daarna gaat het schema door |
| Volgende geplande ronde in *modus* voor *minuten* | Eenmalig een andere modus of duur, bijvoorbeeld *Ultra schoon* na een storm. Het schema zelf verandert niet. |
| Stel uitgestelde start in om *tijd* in *modus* | Robot start één keer op die tijd (alleen robots met *delay*) |
| Annuleer de uitgestelde start | – |
| Reset de filterindicator | Na het schoonmaken van het filter |
| LED aan/uit, LED-modus, LED-helderheid | Modus 1–3 en helderheid 0–100 % (alleen robots met LED) |
| Rijd *richting* | Handmatige besturing: vooruit, achteruit, links, rechts of stop. De robot rijdt tot je *stop* stuurt. |
| Beëindig handmatige besturing | Geeft de besturing terug aan de robot |
| Meet de watertemperatuur | Vraagt direct een meting op (M700) |
| Ververs de status | Vraagt meteen de volledige status op |

In de keuzelijsten staan alleen de modi die jouw robot ondersteunt. Kies je een functie die je robot niet heeft,
bijvoorbeeld de LED of het ophaalpunt bij een M5, dan stopt de Flow met een duidelijke foutmelding in plaats van niets te doen.

#### Voorbeeld-Flows
- **Melding bij een fout:** *Als* er een fout is opgetreden → *Dan* stuur een pushbericht met
  `[[Omschrijving]]: [[Wat te doen]]`.
- **Filter schoonmaken:** *Als* het filter (bijna) vol is → *Dan* zet een herinnering of stuur een bericht.
- **Extra ronde na een storm:** *Als* windsnelheid boven 50 km/u → *En* is niet aan het schoonmaken → *Dan* start
  schoonmaak in *Ultra schoon* voor 180 minuten.
- **Niet tijdens het zwemmen:** *Als* iemand thuiskomt of de zwembadlamp aangaat → *En* is aan het schoonmaken → *Dan* stop schoonmaak.
- **Wifi bewaken:** *Als* de voeding offline is gegaan → *Dan* stuur een melding, zodat je weet dat de robot vannacht niet gaat schoonmaken.
- **Zomer- en winterschema:** op 1 mei *Homey-schema: elke dag om 00:01 in Normaal* en *Homey-schema hervatten*,
  op 1 oktober *Homey-schema pauzeren*.
- **Na een storm:** *Als* windsnelheid boven 50 km/u → *Dan* volgende geplande ronde in *Ultra schoon* voor 180 minuten.
- **Feestje:** *Als* de modus "Feest" aangaat → *Dan* volgende geplande ronde overslaan.

### Homey-schema
Naast het eigen weekschema van de robot heeft de app een **Homey-schema**: Homey start de robot zelf op vaste
tijden. Het voordeel: je ziet het bij *Volgende ronde*, je kunt per dag een andere modus en duur kiezen, en je
kunt het vanuit Flows pauzeren, overslaan of eenmalig aanpassen.

**Instellen: in het weekoverzicht van de app**
Ga naar **Apps → Dolphin Zwembadrobot → Configureren**. Daar staat per robot:

- **Homey-schema aan**: zet je dit uit, dan verdwijnt de rest en start Homey de robot niet. Je ingevulde week blijft bewaard.
- **Snel invullen**: kies de dagen (*Elke dag*, *Maandag – zaterdag*, *Maandag – vrijdag* of *Weekend*), de tijd,
  de modus en de duur, en tik **Invullen**. Die dagen gaan aan met deze instellingen, de andere dagen gaan uit.
- **De weektabel**: per dag aan/uit, tijd, modus en duur (0 = de duur van de modus bij *Schoonmaken* in de
  apparaatinstellingen). Hier pas je de dagen aan die afwijken, bijvoorbeeld zondag *Ultra schoon*.
  *Maandag naar alle dagen kopiëren* zet maandag op elke dag.
- **Gepauzeerd**: zet alle geplande starts tijdelijk stil, bijvoorbeeld tijdens vakantie of in de winter.
- **Melding als niet gestart na (min)**: wanneer de trigger *Geplande ronde is niet gestart* afgaat. 0 = uit.
- **Opslaan**: bovenaan zie je daarna wat er gepland staat en wanneer de volgende ronde is.

Voorbeelden:

| Wat je wilt | Snel invullen | Daarna in de tabel |
|---|---|---|
| Elke nacht Normaal, zondag Ultra schoon | Elke dag, 00:01, Normaal | zondag → Ultra schoon |
| Werkdagen Normaal, zaterdag Ultra 180 min, zondag niet | Maandag – vrijdag, 00:01, Normaal | zaterdag aan, Ultra schoon, 180 |
| Elke dag behalve woensdag, in het weekend later | Elke dag, 00:01, Normaal | woensdag uit; za en zo 08:00 |

In de apparaatinstellingen (groep *Homey-schema*) zie je alleen wat er gepland staat, en waar je het instelt.
Je kunt het schema ook helemaal vanuit Flows beheren, zie de acties hieronder.

Zo werkt het:
- De tijden zijn in de **tijdzone van je Homey**. Zomer- en wintertijd gaan vanzelf goed.
- Maakt de robot op de geplande tijd al schoon, dan slaat Homey die keer over.
- Is de verbinding met de robot even weg, dan probeert Homey het nog tot 10 minuten na de geplande tijd.
- Start de robot niet, dan gaat na het ingestelde aantal minuten (standaard 10) de trigger
  **Geplande ronde is niet gestart** af. Gebruik die voor een melding in plaats van een eigen controle-Flow:
  hij weet welke dagen gepland zijn, en houdt rekening met pauze en overslaan.
- Elke start van het Homey-schema laat ook gewoon *Schoonmaak is gestart* afgaan en komt op de tijdlijn.
- Gebruik het Homey-schema **of** het eigen schema van de robot, niet allebei voor dezelfde tijd.
  Het eigen schema zet je uit met de actie *Zet het schema uit voor elke dag*.
- Het Homey-schema draait op je Homey: is je Homey of internet op dat moment weg, dan start de robot niet.
  Het eigen schema van de robot heeft daar geen last van.

### Instellingen (apparaat → instellingen)

**Schoonmaken**
- *Modus bij aanzetten*: welke modus de aan/uit-knop op de tegel gebruikt.
- *Duur per modus* (Normaal, Snel, Alleen vloer, Waterlijn, Ultra schoon, Volledige dekking): standaardduur in
  minuten voor de aan/uit-knop en voor *Start schoonmaak* zonder minuten. 0 betekent dat de robot zijn eigen cyclustijd houdt.

**Meldingen**
- *Meldingen op de tijdlijn*:
  - *Uit*
  - *Als een ronde klaar is* (standaard): `Zwembad: schoonmaak klaar (00:01–02:31, 150 min, Normaal)`
  - *Bij start en einde van een ronde*: ook `Zwembad: schoonmaak gestart om 00:01 tot ongeveer 02:31, modus Normaal`

  Fouten die tijdens de ronde optraden, staan in de eindmelding: `… Fouten: Robot zit vast (14)`.
- *Fouten direct melden* (standaard aan): elke fout komt meteen op de tijdlijn, met omschrijving en code.

**Homey-schema** (alleen lezen)
- *Instellen via*: waar je het schema instelt (het weekoverzicht van de app).
- *Gepland*: wat er nu gepland staat, of *Uit*.

**Robot** (alleen lezen, wordt automatisch bijgewerkt)
- Model en robottype, firmware van robot en voeding, wifinetwerk, ondersteunde modi, het weekschema zoals het
  nu in de robot staat, en het account waarmee je bent ingelogd.

**Geavanceerd**
- *Uitgebreide logging*: logt elk bericht van de robot. Zet dit alleen aan om een probleem te onderzoeken
  of een ander model te ondersteunen.

### Insights
| Grafiek | Inhoud |
|---|---|
| Minuten schoongemaakt | Eén meting per afgeronde ronde |
| Resterende tijd | Verloop tijdens een ronde |
| Wifi-signaal | Signaalsterkte van de voeding door de tijd |
| Aantal rondes | Teller van de robot |
| Voeding offline, Fout, Schoonmaken | Wanneer dit aan of uit was |

### Robot alleen vanuit Homey aansturen
De robot heeft ook een **eigen weekschema** (in de MyDolphin Plus-app). Dat blijft gewoon werken naast Homey.
Wil je dat alleen Homey bepaalt wanneer er wordt schoongemaakt, zet dan dat schema uit met de actie
**"Zet het schema uit voor elke dag"** en gebruik het [Homey-schema](#homey-schema).
Het eigen schema is wel betrouwbaarder: dat draait ook als je Homey of internet even weg is.

---

## 2. Inlog en sessie

- Na het inloggen bewaart de app de tokens van Maytronics in de opslag van het apparaat op je Homey:
  een *refresh token* en een *id-token* dat ongeveer een uur geldig is.
- De app vernieuwt het id-token automatisch, 5 minuten voordat het verloopt. Elke 100 minuten haalt hij
  nieuwe AWS-sleutels op voor de verbinding met de robot. Je hoeft dus niet steeds opnieuw een code in te voeren.
- Bij netwerk- of serverstoringen probeert de app het opnieuw, met een wachttijd van 1 tot 15 minuten.
  Daarvoor hoef je niet opnieuw in te loggen.
- **Alleen als Maytronics de refresh token weigert** (volgens gebruikers na een paar weken) moet je opnieuw inloggen. Je ziet dat op drie manieren:
  1. Het apparaat wordt *niet beschikbaar*, met de tekst "Inlog verlopen. Herstel dit apparaat…".
  2. Er komt één keer een melding op de **tijdlijn**.
  3. De trigger **"Inlog is verlopen"** gaat af, zodat je bijvoorbeeld een pushbericht kunt sturen.

  **Oplossen:** open het apparaat → **Herstellen** → e-mailadres → nieuwe code. Je Flows en instellingen blijven behouden.

---

## 3. Ondersteunde modellen

- **Getest:** Dolphin M5. Deze robot heeft geen LED, geen ophaalpunt, geen uitgestelde start, geen *Snel* en geen *Alleen vloer*.
- **Waarschijnlijk:** alle Dolphins met wifi in MyDolphin Plus. Ze gebruiken hetzelfde protocol. Welke functies een robot heeft,
  meldt hij zelf (`featureEn`), en de app gebruikt dat automatisch.
- **Niet mogelijk:** robots met alleen Bluetooth, omdat die niet via de cloud bereikbaar zijn.
- **Onbekend:** accumodellen (bijvoorbeeld de Liberty-serie), en meerdere robots op één account.
  De app neemt nu de robot uit je profiel.

**Een ander model toevoegen:** zet *Uitgebreide logging* aan, wacht een minuut en stuur de logregels
`MQTT get/accepted` en `Pending desired`. Daarin staat wat die robot ondersteunt.

---

## 4. Installeren en updaten (ontwikkelaar)

Benodigd: [Homey CLI](https://apps.developer.homey.app/the-basics/getting-started) (`npm i -g homey`) en `homey login`.
Je computer moet je Homey **lokaal** kunnen bereiken: op hetzelfde netwerk, of via een VPN naar dat netwerk.

```bash
cd dolphin-homey
homey app validate --level publish   # controleren
homey app run --remote               # tijdelijk draaien met live logs (stopt als je afsluit)
homey app install                    # blijvend installeren (zo staat versie 0.2.0 erop)
```

Een update installeren: verhoog `version` in `.homeycompose/app.json` en `package.json`, vul `.homeychangelog.json` aan
en draai `homey app install`. Je robot, inlog en Flows blijven behouden.

**Bekende valkuilen**
- *"… seems to be offline. Are you sure you're in the same local network?"* betekent dat de Homey niet lokaal bereikbaar is.
  Het kan ook betekenen dat hij te traag antwoordt: de CLI wacht maar 1 seconde, en over een VPN duurt het soms langer.
  Een workaround is een eigen kopie van de CLI waarin in
  `node_modules/homey-api/lib/HomeyAPI/HomeyAPIV3/DiscoveryManager.js` de pings voor `LOCAL_SECURE` en `LOCAL`
  een langere timeout krijgen (bijvoorbeeld 30000).
- Paden met spaties of lange ID's kunnen de build laten mislukken. Kopieer de app dan naar een kort pad
  en draai de CLI vanuit die map.
- `homey app install` geeft na 5 minuten op bij een trage upload. Daarom is de app klein gehouden (ongeveer 680 KB).

### Projectopbouw
| Pad | Inhoud |
|---|---|
| `app.js` | App-start |
| `drivers/dolphin/driver.js` | Koppelen (e-mail + code), herstellen, Flow-kaarten |
| `drivers/dolphin/device.js` | Verbinding, status naar tegel, triggers, meldingen, acties |
| `drivers/dolphin/pair/login.html`, `repair/login.html` | Inlogschermen |
| `lib/MaytronicsApi.js` | Cognito-login met code, refresh token, profiel, robotdetails, features en AWS-sleutels |
| `lib/DolphinMqtt.js` | MQTT over een SigV4-ondertekende websocket naar AWS IoT, plus commando's (shadow en dynamisch kanaal) |
| `lib/homeySchedule.js` | Pure functies voor het Homey-schema: week per dag, snel invullen, volgende start, wanneer starten, niet-gestart-controle, tijdzones, omzetten van oudere versies |
| `settings/index.html`, `api.js` | Weekoverzicht (Configureren) en de API waarmee die het schema leest en opslaat. Het schema staat in de opslag van het apparaat. |
| `lib/robotState.js` | Pure functies: status, filter, fouten, volgende ronde, schema, meldingsteksten |
| `lib/texts.js` | Foutcodes met uitleg en modusnamen (en/nl) |
| `vendor/mqtt.js` | Gebundelde mqtt.js (`npm install && npm run bundle` om te vernieuwen) |
| `scripts/gen-images.js`, `scripts/art.js` | Tekent het icoon en de app- en apparaatafbeeldingen (`node scripts/gen-images.js`, gebruikt Google Chrome) |
| `scripts/gen-compose.js` | Genereert capabilities-lijst, instellingen en Flow-kaarten (`node scripts/gen-compose.js`) |
| `.homeycompose/` | App-manifest en eigen capabilities |
| `locales/` | Teksten en foutmeldingen (en/nl) |
| `test/` | Tests (Node test runner, geen extra pakketten). Niet in de app-build. |

### Testen
```bash
npm test
```
Test de status van de robot, de teksten, de MQTT-opdrachten, het Homey-schema (tijdzones, zomertijd,
overslaan, melding niet gestart), het omzetten van oudere versies, het weekoverzicht en de Flow-acties.
Er is geen robot of Homey voor nodig. Draai het na elke wijziging, vóór `homey app install` of `publish`.

### Publiceren in de Homey App Store
`homey app publish` uploadt een nieuwe versie als concept naar de
[Athom Developer Tools](https://tools.developer.homey.app). Daar kies je *Test* (alleen via een link) of
*Indienen voor certificering*. De teksten voor de App Store staan in `README.txt` en `README.nl.txt`.

## Licentie

MIT, zie [LICENSE](LICENSE).
