# Changelog

## 0.8.0 (netestat pe Windows)
- Viteză: acoperirea (Panou release, matrice) nu mai compară fiecare funcție cu fiecare element de la zero; într-un test cu 4.000 de test cases, 300 de funcții și 2.000 de specificații fictive, Panoul release a scăzut de la 34 s la sub 2 s, cu aceleași rezultate. Serverul păstrează listele până la următoarea salvare și nu retrimite fișierele neschimbate.
- Aspect: panou de release cu parcurs compact, meniu și carduri refăcute, fonturi incluse în aplicație.
- Căutare globală (Ctrl+K).
- Corectat: șablonul implicit de documentație urmează limba interfeței; Istoric arată numele câmpurilor; salvarea notițelor nu mai schimbă statusul propriu; forme de singular; aceeași cifră pentru fereastra de regtest; tabul corect la deschiderea dintr-o legătură.
- Eliminat: 33 de texte de interfață nefolosite (în 3 limbi), dependența de Google Fonts.
