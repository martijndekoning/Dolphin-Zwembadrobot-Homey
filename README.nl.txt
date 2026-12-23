Bedien je Maytronics Dolphin-zwembadrobot met wifi vanuit Homey. De app gebruikt dezelfde cloud als de MyDolphin Plus-app en is live verbonden: wat de robot doet, zie je binnen een paar seconden in Homey. Inloggen gaat net als in de MyDolphin Plus-app, met je e-mailadres en een code per mail. Daarna blijf je ingelogd.

OP DE TEGEL
- Schoonmaken aan/uit: start in je favoriete modus met je eigen duur, of stopt de robot.
- Status: uit, opstarten, schoonmaken, uitgestelde start, weekschema of fout.
- Modus en resterende tijd van de huidige ronde.
- Volgende ronde: wanneer de robot weer gaat schoonmaken, uit het weekschema of de uitgestelde start.
- Filter: van leeg tot vol, bij robots met een filterindicator.
- Fouten met een duidelijke omschrijving, zoals "Robot zit vast", en uitleg wat je kunt doen.
- Voeding offline, wifi-signaal en het aantal rondes.
- LED en watertemperatuur bij robots die dat hebben (bijvoorbeeld de M700).

HOMEY-SCHEMA
Laat Homey de robot op vaste tijden starten. In de apparaatinstellingen kies je de dagen (elke dag, ma–za, ma–vr of weekend), de tijd, de modus en de duur, plus maximaal twee uitzonderingen, bijvoorbeeld elke nacht Normaal en zondag Ultra schoon. Wil je per dag een andere tijd, dan gebruik je het weekoverzicht bij App configureren. Volgende ronde toont wanneer de robot weer start. Vanuit een Flow kun je het schema pauzeren, de volgende ronde overslaan of eenmalig in een andere modus laten draaien, en je krijgt een trigger als een geplande ronde niet is gestart.

FLOWS
Als: schoonmaak gestart of klaar (met minuten), fout opgetreden of opgelost, filter (bijna) vol, voeding offline of weer online, watertemperatuur gemeld, geplande ronde niet gestart, inlog verlopen.
En: is aan het schoonmaken, voeding online, heeft een fout, schema staat aan voor een dag, modus wordt ondersteund.
Dan: start in een modus met een duur, Homey-schema instellen, pauzeren, overslaan of eenmalig aanpassen, stop, naar het ophaalpunt, duur van de huidige ronde wijzigen, weekschema per dag instellen of uitzetten, uitgestelde start, filterindicator resetten, LED aan/uit, modus en helderheid, handmatig rijden, watertemperatuur meten, status verversen.

Zo kun je bijvoorbeeld een extra ronde starten na een storm, de robot stoppen als er gezwommen wordt, of een bericht krijgen als het filter vol is of de wifi wegvalt.

LOGBOEK
Elke schoonmaakronde kan op de Homey-tijdlijn komen, met begin- en eindtijd, duur, modus en eventuele fouten. In Insights zie je de minuten per ronde, het wifi-signaal en wanneer de voeding offline was.

PER MODEL
De app leest uit de robot welke modi en functies hij heeft. In de keuzelijsten staan alleen de modi van jouw robot, en functies die je robot niet heeft, worden netjes geweigerd. Getest met de Dolphin M5. Andere Dolphins met wifi in MyDolphin Plus gebruiken hetzelfde protocol. Robots met alleen Bluetooth worden niet ondersteund.

Dit is een onofficiële app. Hij is niet gemaakt, ondersteund of goedgekeurd door Maytronics. Dolphin en Maytronics zijn handelsmerken van Maytronics Ltd. Broncode en uitgebreide handleiding: github.com/martijndekoning/Dolphin-Zwembadrobot-Homey
