# Dolphin Zwembadrobot voor Homey

Homey-app voor Maytronics Dolphin-zwembadrobots met wifi die in de MyDolphin Plus-app staan.
Inloggen gaat net als in de MyDolphin Plus-app: met je e-mailadres en een code per mail.

> **Onofficieel.** Maytronics heeft geen openbare API. Deze app gebruikt dezelfde cloud als de
> MyDolphin Plus-app, gebaseerd op de Home Assistant-integratie
> [sh00t2kill/dolphin-robot](https://github.com/sh00t2kill/dolphin-robot) (v1.0.27).
> Maytronics kan dit op elk moment veranderen, en dan werkt de app niet meer.
> Niet gemaakt, ondersteund of goedgekeurd door Maytronics. Dolphin en Maytronics zijn handelsmerken van Maytronics Ltd.

Versie: **0.2.1**. Getest met een **Dolphin M5** op een Homey Pro (Early 2023), firmware 13.6.

---

## 1. Gebruiken

### Robot toevoegen
1. In de Homey-app: **Apparaat toevoegen → Dolphin Zwembadrobot**.
2. Vul het e-mailadres van je MyDolphin Plus-account in en tik **Code versturen**.
3. Vul de code uit de mail van Maytronics in (die is maar een paar minuten geldig) en tik **Inloggen**.
4. Kies je robot en voeg hem toe.

### Op de tegel
| Waarde | Betekenis |
|---|---|
| Aan/uit | Aan = start in de *modus bij aanzetten* (instelling), uit = stop |
| Status | Uit, Opstarten, Schoonmaken, Programmeren, Uitgestelde start, Weekschema, Fout |
| Modus, Resterende tijd | Huidige schoonmaakmodus en minuten tot het einde van de ronde |
| Volgende ronde | Volgende geplande start uit het weekschema of de uitgestelde start, bijv. `do 00:01 · Normaal` |
| Filter | Leeg … Vol (alleen als de robot het meet) |
| Fout + Foutmelding | Alarm plus omschrijving, bijv. `Robot zit vast (14)` |
| Voeding offline | De voeding heeft geen verbinding met de Maytronics-cloud |
| Wifi-signaal, Aantal rondes | In dBm en als teller (beide met Insights) |
| LED, Temperatuur | Verschijnen alleen bij robots die dit hebben (LED, watertemperatuur bij de M700) |

### Flow-kaarten
**Triggers (Als…)**
- Schoonmaak is gestart (tag: modus) / is klaar (tag: minuten schoongemaakt)
- Er is een fout opgetreden (tags: bron, foutcode, omschrijving, wat te doen) / de fout is opgelost
- Filter is (bijna) vol
- Voeding is offline gegaan / is weer online
- Watertemperatuur gemeld (M700)
- Inlog is verlopen

**Condities (En…)**
- Is (niet) aan het schoonmaken
- Voeding is (niet) online
- Heeft (geen) fout
- Schema staat (niet) aan voor een dag
- Modus wordt (niet) ondersteund

**Acties (Dan…)**
- Start schoonmaak in een modus, met eventueel een duur in minuten
- Stop schoonmaak, robot naar het ophaalpunt sturen
- Duur van de huidige ronde wijzigen
- Een dag inplannen (of elke dag) en het schema uitzetten
- Uitgestelde start instellen of annuleren
- Filterindicator resetten
- LED aan/uit, LED-modus, LED-helderheid
- Handmatig rijden (vooruit, achteruit, links, rechts, stop) en handmatige besturing beëindigen
- Watertemperatuur meten, status verversen

In de keuzelijsten staan alleen de modi die jouw robot ondersteunt. Kies je een functie die je robot
niet heeft (bijvoorbeeld de LED of het ophaalpunt bij een M5), dan geeft de Flow een duidelijke foutmelding.

### Instellingen (apparaat → instellingen)
- **Schoonmaken**
  - Modus bij aanzetten
  - Duur per modus: wordt gebruikt als je zonder duur start. 0 betekent dat de robot zijn eigen cyclustijd houdt.
- **Meldingen**
  - Meldingen op de tijdlijn: *uit*, *als een ronde klaar is* (standaard) of *bij start en einde*. Voorbeeld:
    `Zwembad: schoonmaak klaar (00:01–02:31, 150 min, Normaal)`. Fouten tijdens de ronde komen in de melding mee.
  - Fouten direct melden: zet elke fout meteen op de tijdlijn.
- **Robot** (alleen lezen): model, robottype, firmware, wifinetwerk, ondersteunde modi, weekschema, account.
- **Geavanceerd**: uitgebreide logging, die elk bericht van de robot logt. Handig om andere modellen te ondersteunen.

**Insights:** *Minuten schoongemaakt* per ronde, plus resterende tijd, wifi-signaal, aantal rondes en voeding offline.

### Robot alleen vanuit Homey aansturen
De robot heeft ook een **eigen weekschema** (in de MyDolphin Plus-app). Dat blijft gewoon werken naast je Flows.
Wil je dat alleen Homey bepaalt wanneer er wordt schoongemaakt, zet dan dat schema uit met de actie
**"Zet het schema uit voor elke dag"**, en start de robot daarna met je eigen Flows.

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
| `lib/robotState.js` | Pure functies: status, filter, fouten, volgende ronde, schema, meldingsteksten |
| `lib/texts.js` | Foutcodes met uitleg en modusnamen (en/nl) |
| `vendor/mqtt.js` | Gebundelde mqtt.js (`npm install && npm run bundle` om te vernieuwen) |
| `scripts/gen-compose.js` | Genereert capabilities-lijst, instellingen en Flow-kaarten (`node scripts/gen-compose.js`) |
| `.homeycompose/` | App-manifest en eigen capabilities |
| `locales/` | Teksten en foutmeldingen (en/nl) |

### Publiceren in de Homey App Store
`homey app publish` uploadt een nieuwe versie als concept naar de
[Athom Developer Tools](https://tools.developer.homey.app). Daar kies je *Test* (alleen via een link) of
*Indienen voor certificering*. De teksten voor de App Store staan in `README.txt` en `README.nl.txt`.

## Licentie

MIT, zie [LICENSE](LICENSE).
