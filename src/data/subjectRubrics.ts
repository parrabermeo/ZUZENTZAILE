import type { InguruneTopicId, MathAxisId, Rubric } from '../types';

const NOW_ISO = new Date().toISOString();

export const INGURUNE_BASE_RUBRICS: Record<InguruneTopicId, Rubric> = {
  europa_migrazioak: {
    id: 'base-ingurune-europa_migrazioak',
    title: 'Europa eta migrazioak · Errubrika (LH6)',
    topic: 'Europa eta migrazioak',
    asignatura: 'ingurune',
    inguruneTopicId: 'europa_migrazioak',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'ing-eur-1',
        code: 'IN6.1',
        name: 'Europako geografia politikoa eta fisikoa',
        weight: 3.0,
        levels: {
          1: 'Zailtasun handiak ditu Europako herrialde, hiriburu, muga, mendikate eta ibai nagusiak kokatzeko edo bereizteko.',
          2: 'Europako herrialde, hiriburu eta elementu fisiko (erliebea, ibaiak) ezagunenak identifikatzen ditu, baina hutsegite nabarmenak egiten ditu kokapenean.',
          3: 'Zuzen kokatzen eta bereizten ditu Europako herrialde, hiriburu, muga, erliebe-unitate eta ibai nagusi gehienak.',
          4: 'Zehaztasun osoz menperatzen ditu Europako geografia politikoa eta fisikoa (herrialdeak, hiriburuak, mugak, mendikateak eta ibaiak), erlazio geografikoak azalduz.',
        },
      },
      {
        id: 'ing-eur-2',
        code: 'IN6.2',
        name: 'Europar Batasuneko erakundeak, sinboloak eta balioak',
        weight: 2.5,
        levels: {
          1: 'Ez ditu ezagutzen Europar Batasunaren oinarrizko erakundeak, sinboloak edo funtzionamenduaren helburu nagusiak.',
          2: 'EBren sinbolo edo erakunde batzuk (bandera, euroa, Parlamentua) aipatzen ditu, baina ez du argi azaltzen haien funtzioa.',
          3: 'Ondo azaltzen ditu EBren sorrera, erakunde nagusien (Parlamentua, Batzordea, Kontseilua) oinarrizko funtzionamendua, sinboloak eta balio demokratikoak.',
          4: 'Sakontasunez eta adibide zehatzekin azaltzen ditu EBren erakundeak, herritarren eskubideak, sinboloak eta lankidetza-balioak.',
        },
      },
      {
        id: 'ing-eur-3',
        code: 'IN6.3',
        name: 'Migrazio-mugimenduak: kausak, motak, ondorioak eta elkartasuna',
        weight: 2.5,
        levels: {
          1: 'Nahastu egiten ditu emigrazioa eta inmigrazioa, eta ez ditu migrazioen kausak edo ondorioak identifikatzen.',
          2: 'Emigrazioa eta inmigrazioa bereizten ditu, baina migrazio-kausa edo ondorio bakarra aipatzen du sakondu gabe.',
          3: 'Argi bereizten ditu emigrazioa, inmigrazioa eta migrazio-motak, haien kausak, ondorioak eta aniztasun kulturalaren balioa azalduz.',
          4: 'Analisi kritiko eta enpatikoa egiten du migrazio-mugimenduen kausa eta ondorioez, elkartasuna, giza eskubideak eta aberastasun kulturala nabarmenduz.',
        },
      },
      {
        id: 'ing-eur-4',
        code: 'IN6.4',
        name: 'Mapen, grafiko demografikoen interpretazioa eta hiztegi espezifikoa',
        weight: 2.0,
        levels: {
          1: 'Ez du maparik edo grafiko demografikorik interpretatzen eta ez du gaiaren hiztegi zehatza erabiltzen euskaraz.',
          2: 'Mapetan edo grafikoetan datu nabarmenenak irakurtzen ditu, baina hiztegi geografiko urriarekin eta azalpen laburregiekin.',
          3: 'Zuzen interpretatzen ditu mapak, piramideak eta grafiko demografikoak, euskarazko terminologia geografiko egokia erabiliz.',
          4: 'Autonomiaz aztertzen eta erlazionatzen ditu mapak eta grafiko demografikoak, euskarazko hiztegi zehatz, aberats eta argiarekin.',
        },
      },
    ],
  },

  izaki_bizidunak: {
    id: 'base-ingurune-izaki_bizidunak',
    title: 'Izaki bizidunen egitura eta antolaketa · Errubrika (LH6)',
    topic: 'Izaki bizidunen egitura eta antolaketa',
    asignatura: 'ingurune',
    inguruneTopicId: 'izaki_bizidunak',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'ing-iza-1',
        code: 'IN6.1',
        name: 'Zelula (animalia- eta landare-zelula): atalak eta funtzioak',
        weight: 3.0,
        levels: {
          1: 'Ez ditu ezagutzen zelularen oinarrizko atalak (mintza, zitoplasma, nukleoa) ezta animalia- eta landare-zelulen arteko aldeak.',
          2: 'Zelularen atal nagusi batzuk izendatzen ditu, baina ez ditu funtzioak argi lotzen edo ez ditu pareta zelularra eta kloroplastoak bereizten.',
          3: 'Zuzen identifikatzen ditu zelularen atal nagusiak eta haien funtzioak, animalia- eta landare-zelulen arteko desberdintasunak azalduz.',
          4: 'Zehaztasun osoz azaltzen ditu zelula motak, organulu nagusien funtzioak (kloroplastoak, bakuoloa, pareta, nukleoa...) eta haien garrantzia izaki bizidunetan.',
        },
      },
      {
        id: 'ing-iza-2',
        code: 'IN6.2',
        name: 'Antolaketa-mailak (zelula → ehuna → organoa → aparatua → organismoa)',
        weight: 2.5,
        levels: {
          1: 'Ez ditu antolaketa-mailak ordenatzen edo nahastu egiten ditu ehunak, organoak eta aparatuak.',
          2: 'Antolaketa-maila batzuk ezagutzen ditu, baina ordenan hutsegiteak egiten ditu edo ez du adibide zuzenik jartzen.',
          3: 'Ordena zuzen-zuzenean azaltzen ditu antolaketa-maila guztiak (zelula → ehuna → organoa → aparatua/sistema → organismoa) adibide egokiekin.',
          4: 'Maila bakoitzaren arteko lotura funtzionala sakon azaltzen du, animalien eta landareen adibide zehatzak eta zuzenak emanez.',
        },
      },
      {
        id: 'ing-iza-3',
        code: 'IN6.3',
        name: '5 erreinuak eta hiru bizi-funtzioak (nutrizioa, harremana, ugalketa)',
        weight: 2.5,
        levels: {
          1: 'Ez ditu bost erreinuak bereizten eta ez ditu hiru bizi-funtzioak zuzen identifikatzen.',
          2: 'Erreinu batzuk eta bizi-funtzioen izenak aipatzen ditu, baina ezaugarriak nahasten ditu (autotrofoa/heterotrofoa, zelulabakarra/zelulaniztuna).',
          3: 'Zuzen sailkatzen ditu 5 erreinuak (animaliak, landareak, onddoak, protoctistoak, moneroak) eta argi azaltzen ditu nutrizioa, harremana eta ugalketa.',
          4: 'Zorroztasunez sailkatzen ditu 5 erreinuak adibide ugarirekin, eta bizi-funtzioen prozesuak (fotosintesia, harreman-organoak, ugalketa) zehaztasunez azaltzen ditu.',
        },
      },
      {
        id: 'ing-iza-4',
        code: 'IN6.4',
        name: 'Eskemen erabilera, behaketa zientifikoa eta terminologia euskaraz',
        weight: 2.0,
        levels: {
          1: 'Ez du eskemarik erabiltzen/interpretatzen eta hiztegi zientifiko eskasa edo nahasia darabil euskaraz.',
          2: 'Eskemak partzialki betetzen edo ulertzen ditu, baina terminologia zientifikoan zehaztasun falta du.',
          3: 'Eskema argiak erabiltzen eta interpretatzen ditu, behaketa zientifiko egokia eta euskarazko terminologia zuzena erabiliz.',
          4: 'Eskema zehatz eta antolatuak sortzen/aztertzen ditu, behaketa zorrotza eginez eta euskarazko hiztegi zientifiko aberatsa menperatuz.',
        },
      },
    ],
  },

  energia_elektrizitatea: {
    id: 'base-ingurune-energia_elektrizitatea',
    title: 'Energia eta elektrizitatea · Errubrika (LH6)',
    topic: 'Energia eta elektrizitatea',
    asignatura: 'ingurune',
    inguruneTopicId: 'energia_elektrizitatea',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'ing-ene-1',
        code: 'IN6.1',
        name: 'Energia-iturriak, eraldaketak eta jasangarritasuna',
        weight: 2.5,
        levels: {
          1: 'Ez ditu energia berriztagarriak eta berriztaezinak bereizten eta ez ditu energia-eraldaketak identifikatzen.',
          2: 'Energia-iturri ezagunenak sailkatzen ditu, baina eraldaketak edo aurrezpen energetikoaren neurriak azalekoak dira.',
          3: 'Zuzen bereizten ditu iturri berriztagarriak eta berriztaezinak, energia-eraldaketa nagusiak azaltzen ditu eta jasangarritasun-neurriak proposatzen ditu.',
          4: 'Zehaztasunez aztertzen ditu energia-iturriak, haien ingurumen-inpaktua, eraldaketa-kateak eta aurrezpen energetikorako proposamen argudiatuak.',
        },
      },
      {
        id: 'ing-ene-2',
        code: 'IN6.2',
        name: 'Elektrizitatea eta magnetismoa: kargak, eroaleak eta isolatzaileak',
        weight: 2.5,
        levels: {
          1: 'Ez ditu karga elektrikoak, imanen portaera edo material eroale eta isolatzaileak bereizten.',
          2: 'Material eroale eta isolatzaile batzuk identifikatzen ditu, baina kargen edo magnetismoaren oinarriak nahasten ditu.',
          3: 'Argi azaltzen ditu karga elektrikoen erakarpena/aldaratzea, magnetismoa eta material eroale zein isolatzaileen adibideak.',
          4: 'Zorroztasunez azaltzen ditu elektrizitate estatikoa, magnetismoa eta elektromagnetismoaren lotura, material eroale eta isolatzaileak aplikazio praktikoekin lotuz.',
        },
      },
      {
        id: 'ing-ene-3',
        code: 'IN6.3',
        name: 'Zirkuitu elektriko sinpleak: osagaiak, sinboloak eta funtzionamendua',
        weight: 3.0,
        levels: {
          1: 'Ez ditu zirkuitu elektriko baten oinarrizko osagaiak (sorgailua, eroalea, etengailua, hargailua) ezagutzen.',
          2: 'Osagai batzuk identifikatzen ditu, baina zirkuitu ireki/itxien funtzionamendua edo sinboloak nahasten ditu.',
          3: 'Zuzen izendatzen eta irudikatzen ditu zirkuituaren osagaiak eta sinboloak, zirkuitu itxi eta irekien funtzionamendua argi ulertuz.',
          4: 'Zehaztasun osoz diseinatzen eta interpretatzen ditu zirkuitu elektrikoen eskemak (sinbolo normalizatuekin), korrontearen bidea eta akats posibleak azalduz.',
        },
      },
      {
        id: 'ing-ene-4',
        code: 'IN6.4',
        name: 'Problema praktikoen ebazpena, segurtasun elektrikoa eta zorroztasun zientifikoa',
        weight: 2.0,
        levels: {
          1: 'Ez ditu egoera praktikoak ebazten eta ez ditu oinarrizko segurtasun elektrikoaren arauak aipatzen.',
          2: 'Segurtasun-arau oinarrizkoren bat ematen du, baina problema praktikoetan zergatia justifikatu gabe.',
          3: 'Zuzen ebazten ditu eguneroko egoera praktikoak, segurtasun elektrikoko neurriak aplikatuz eta hiztegi zientifiko egokia erabiliz.',
          4: 'Sormenez eta zorroztasun zientifikoz ebazten ditu problema praktikoak, segurtasun-arauak eta eraginkortasun energetikoa euskaraz argi argudiatuz.',
        },
      },
    ],
  },

  aro_garaikidea: {
    id: 'base-ingurune-aro_garaikidea',
    title: 'Aro garaikidea eta Memoria historikoa · Errubrika (LH6)',
    topic: 'Aro garaikidea eta Memoria historikoa',
    asignatura: 'ingurune',
    inguruneTopicId: 'aro_garaikidea',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'ing-aro-1',
        code: 'IN6.1',
        name: 'Ardatz kronologikoak eta Aro Garaikideko gertakari giltzarriak (XIX.–XXI. m.)',
        weight: 2.5,
        levels: {
          1: 'Ez ditu XIX.–XXI. mendeetako aldi eta gertakari nagusiak kronologikoki kokatzen Euskal Herrian edo inguruan.',
          2: 'Gertakari historiko isolatu batzuk aipatzen ditu, baina denbora-lerroan edo mendeetan nahasteak ditu.',
          3: 'Zuzen kokatzen ditu denbora-ardatzean Aro Garaikideko etapa eta gertakari nagusiak Euskal Herrian eta Europan.',
          4: 'Zehaztasun kronologiko osoz lotzen ditu XIX.–XXI. mendeetako gertakari giltzarriak (industrializazioa, errepublika, gerra, trantsizioa, egungo garaia) haien kausa-ondorioekin.',
        },
      },
      {
        id: 'ing-aro-2',
        code: 'IN6.2',
        name: 'XX. mendeko aldaketa sozial, ekonomiko, teknologiko eta eskubideenak',
        weight: 2.5,
        levels: {
          1: 'Ez ditu identifikatzen XX. mendean gizartean, ekonomian, teknologian edo eskubideetan gertatutako aldaketak.',
          2: 'Aldaketa teknologiko edo sozial nabarmenen bat aipatzen du, baina ez du lotzen bizimoduaren edo eskubideen bilakaerarekin.',
          3: 'Ondo azaltzen ditu XX. mendeko aldaketa sozialak, ekonomikoak, teknologikoak eta eskubideen (hezkuntza, berdintasuna, botoa) lorpenak.',
          4: 'Ikuspegi zabalarekin konparatzen ditu iragana eta oraina, aldaketa ekonomiko, teknologiko, kultural eta berdintasun-eskubideen bilakaera sakon azalduz.',
        },
      },
      {
        id: 'ing-aro-3',
        code: 'IN6.3',
        name: 'Memoria historikoa, bake-kultura, balio demokratikoak eta iturrien azterketa',
        weight: 3.0,
        levels: {
          1: 'Ez du ulertzen memoria historikoaren zentzua eta ez ditu iturri historikoak edo testigantzak errespetuz aztertzen.',
          2: 'Memoria historikoaren edo bakearen garrantzia aipatzen du, baina iturri eta testigantzen analisia oso laburra da.',
          3: 'Errespetuz eta enpatiaz aztertzen ditu iturriak eta testigantzak, memoria historikoa, bake-kultura eta balio demokratikoak defendatuz.',
          4: 'Gogoeta kritiko, errespetuzko eta heldua egiten du iturri eta testigantzetatik abiatuta, memoria historikoa elkarbizitzarekin, giza eskubideekin eta bake-kulturarekin lotuz.',
        },
      },
      {
        id: 'ing-aro-4',
        code: 'IN6.4',
        name: 'Koherentzia argumentatiboa, testuinguru historikoa eta hiztegia euskaraz',
        weight: 2.0,
        levels: {
          1: 'Azalpenak desordenatuak dira, testuinguru historikorik gabeak eta hiztegi espezifiko eskasekoak.',
          2: 'Ideia nagusia ulertzen da, baina argudioak laburrak dira eta euskarazko hiztegi historikoa mugatua da.',
          3: 'Koherentziaz antolatzen ditu azalpenak, testuinguru historiko egokian kokatuta eta euskarazko hiztegi zuzena erabiliz.',
          4: 'Argudio sendo, argi eta ondo testuinguratuak eraikitzen ditu, euskarazko hiztegi historiko aberats eta zehatzarekin.',
        },
      },
    ],
  },
};

export const MATH_BASE_RUBRICS: Record<MathAxisId, Rubric> = {
  zenbakikuntza: {
    id: 'base-matematika-zenbakikuntza',
    title: 'Zenbakikuntza eta eragiketak · Errubrika (LH6)',
    topic: 'Zenbakikuntza eta eragiketak',
    asignatura: 'matematika',
    mathAxis: 'zenbakikuntza',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'mat-zen-1',
        code: 'MA6.1',
        name: 'Kalkulu zehatza eta algoritmoen erabilera',
        weight: 3.0,
        levels: {
          1: 'Akats ugari egiten ditu oinarrizko algoritmoetan (batuketak, kenketak, biderketak, zatiketak, zatikiak edo hamartarrak).',
          2: 'Oinarrizko eragiketak egiten ditu, baina hutsegite errepikakorrak ditu zenbaki handiekin, zatikiekin, hamartarrekin edo zeinuekin.',
          3: 'Zuzen aplikatzen ditu kalkulu-algoritmoak (arruntak, osoak, zatikiak, hamartarrak, berreketak, ehunekoak), akats txiki isolatuekin.',
          4: 'Zehaztasun eta arintasun bikainarekin egiten ditu kalkulu eta algoritmo guztiak, emaitzak modu sistematikoz egiaztatuz.',
        },
      },
      {
        id: 'mat-zen-2',
        code: 'MA6.2',
        name: 'Propietateen aplikazioa eta eragiketen hierarkia',
        weight: 3.0,
        levels: {
          1: 'Ez du eragiketen hierarkia (parentesiak, berreketak, biderketa/zatiketa, batuketa/kenketa) ezta propietateak errespetatzen.',
          2: 'Eragiketa konbinatu sinpleetan hierarkia betetzen du, baina parentesiak edo propietateak (banakorra, zkh/mkt) daudenean nahasten da.',
          3: 'Zuzen aplikatzen ditu eragiketen hierarkia, zatiki baliokideak/laburtezinak eta zenbakien propietateak ariketa gehienetan.',
          4: 'Zehaztasunez menperatzen ditu eragiketen hierarkia eta propietate matematikoak, kalkuluak errazteko estrategiak modu eraginkorrean aukeratuz.',
        },
      },
      {
        id: 'mat-zen-3',
        code: 'MA6.3',
        name: 'Estimazioa, hurbilketa eta buruzko kalkulua',
        weight: 2.0,
        levels: {
          1: 'Ez ditu emaitzak estimatzen eta ez du buruzko kalkuluko estrategiarik erabiltzen; emaitza zentzugabeak onartzen ditu.',
          2: 'Hurbilketa edo buruzko kalkulu sinpleak egiten ditu laguntzarekin, baina ez du zentzuzkotasuna egiaztatzen.',
          3: 'Hurbilketa egokiak eta buruzko kalkulu zuzenak egiten ditu, emaitzen zentzuzkotasuna baloratuz.',
          4: 'Arintasunez erabiltzen ditu estimazioa, biribiltzea eta buruzko kalkulua emaitzak aurreikusteko eta akatsak berehala antzemateko.',
        },
      },
      {
        id: 'mat-zen-4',
        code: 'MA6.4',
        name: 'Zenbakizko ordena, baliokidetasunak eta adierazpen argia',
        weight: 2.0,
        levels: {
          1: 'Zailtasunak ditu zenbakiak (osoak, zatikiak, hamartarrak, ehunekoak) ordenatzeko edo irakurtzeko, eta aurkezpena nahasia da.',
          2: 'Zenbaki arruntak ordenatzen ditu, baina zalantzak ditu negatiboekin, zatikiekin edo hamartar/ehuneko baliokidetasunekin.',
          3: 'Zuzen ordenatzen, konparatzen eta lotzen ditu zenbaki-adierazpen desberdinak (zatikiak, hamartarrak, ehunekoak), prozedura txukun aurkeztuz.',
          4: 'Zehaztasunez eta modu garbian erlazionatzen ditu zenbaki-sistema guztiak eta proportzionaltasuna, pauso guztiak argi eta ordenatuta idatziz.',
        },
      },
    ],
  },

  ene: {
    id: 'base-matematika-ene',
    title: 'ENE (Espazioa, Neurria eta Estokastika) · Errubrika (LH6)',
    topic: 'ENE (Espazioa, Neurria eta Estokastika)',
    asignatura: 'matematika',
    mathAxis: 'ene',
    skill: 'reading',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'mat-ene-1',
        code: 'MA6.5',
        name: 'Irudi geometrikoak, gorputzak eta transformazioak',
        weight: 3.0,
        levels: {
          1: 'Ez ditu poliedroak, gorputz biribilak, koordenatuak edo mugimendu geometrikoak (simetria, translazioa, biraketa) bereizten.',
          2: 'Irudi edo transformazio ezagunenak identifikatzen ditu, baina hutsegiteak egiten ditu koordenatuetan edo ezaugarri geometrikoetan.',
          3: 'Zuzen identifikatzen eta irudikatzen ditu poliedroak, gorputz biribilak, koordenatuak, simetriak, translazioak eta biraketak.',
          4: 'Zehaztasun geometriko handiz aztertzen, eraikitzen eta deskribatzen ditu irudiak, gorputzak eta transformazioak planoan zein espazioan.',
        },
      },
      {
        id: 'mat-ene-2',
        code: 'MA6.6',
        name: 'Unitate-bihurketak eta formulak (perimetroa, azalera, bolumena, eskala)',
        weight: 3.0,
        levels: {
          1: 'Ez ditu neurri-unitateak (luzera, masa, edukiera, azalera, bolumena) zuzen bihurtzen eta ez ditu formulak aplikatzen.',
          2: 'Oinarrizko bihurketak eta perimetro/azalera sinpleak egiten ditu, baina unitate karratu/kubikoetan, zirkuluan edo eskaletan huts egiten du.',
          3: 'Zuzen egiten ditu unitate-bihurketak eta ondo aplikatzen ditu perimetro, azalera, zirkunferentzia, bolumen eta eskalako formulak.',
          4: 'Zehaztasunez menperatzen ditu unitate-sistema guztiak (edukiera-bolumen erlazioa barne), irudi konposatuen azalerak/bolumenak eta eskalak.',
        },
      },
      {
        id: 'mat-ene-3',
        code: 'MA6.7',
        name: 'Taulen eta grafikoen interpretazioa eta elaborazioa',
        weight: 2.0,
        levels: {
          1: 'Ez du taularik edo grafikorik (barra-, lerro-, sektore-grafikoak) zuzen irakurtzen edo eraikitzen.',
          2: 'Grafikoetatik datu nabarmenenak ateratzen ditu, baina ardatzak, eskala edo maiztasun-taula osatzean akatsak egiten ditu.',
          3: 'Zuzen interpretatzen eta egiten ditu maiztasun-taulak eta grafiko estatistikoak, datu garrantzitsuenak atereaz.',
          4: 'Autonomiaz eta txukuntasunez sortzen eta aztertzen ditu grafiko eta taula konplexuak, datuetatik ondorio argiak ateraz.',
        },
      },
      {
        id: 'mat-ene-4',
        code: 'MA6.8',
        name: 'Estatistika-parametroak eta probabilitatea',
        weight: 2.0,
        levels: {
          1: 'Ez ditu heina, moda, mediana, batezbestekoa edo gertaeren probabilitatea kalkulatzen.',
          2: 'Parametroren bat (adib. moda edo batezbestekoa) kalkulatzen du, baina besteak nahasten ditu edo probabilitatea zatiki/ehunekoz ematean huts egiten du.',
          3: 'Zuzen kalkulatzen ditu batezbestekoa, mediana, moda eta heina, eta oinarrizko probabilitate-egoerak argi adierazten ditu.',
          4: 'Zehaztasunez kalkulatzen eta interpretatzen ditu parametro estatistiko guztiak eta probabilitatea, egoera errealetan erabakiak justifikatzeko erabiliz.',
        },
      },
    ],
  },

  problemak: {
    id: 'base-matematika-problemak',
    title: 'Problemen ebazpena · Errubrika (LH6)',
    topic: 'Problemen ebazpena',
    asignatura: 'matematika',
    mathAxis: 'problemak',
    skill: 'writing',
    language: 'eu',
    isBase: true,
    createdAt: NOW_ISO,
    updatedAt: NOW_ISO,
    criteria: [
      {
        id: 'mat-pro-1',
        code: 'MA6.9',
        name: 'Enuntziatuaren ulermena eta datu garrantzitsuen identifikazioa',
        weight: 2.5,
        levels: {
          1: 'Ez du problemaren enuntziatua ulertzen eta ez ditu datu garrantzitsuak ezta galdera nagusia identifikatzen.',
          2: 'Datu batzuk jasotzen ditu, baina baldintza garrantzitsuren bat ahazten du edo datu lagungarriak eta ez-garrantzitsuak nahasten ditu.',
          3: 'Ondo ulertzen du enuntziatua, datu garrantzitsuak eta galdera argi bereiziz (eskema edo laburpen lagungarriarekin).',
          4: 'Zehaztasunez aztertzen ditu enuntziatu konplexuak (pauso anitzekoak), datu guztiak eta haien arteko harremanak argi antolatuz.',
        },
      },
      {
        id: 'mat-pro-2',
        code: 'MA6.10',
        name: 'Estrategia eta eragiketa egokien aukeraketa',
        weight: 3.0,
        levels: {
          1: 'Eragiketak ausaz aukeratzen ditu, planteatutako egoerarekin lotura logikorik gabe.',
          2: 'Lehen pausoa ondo planteatzen du, baina problema anitzetan edo zatiki/ehuneko/proportzionaltasun egoeretan estrategia galtzen du.',
          3: 'Estrategia eta eragiketa egokiak aukeratzen ditu problema ebazteko, pausoak ordena logikoan kateatuz.',
          4: 'Estrategia eraginkor eta arrazoituak aukeratzen ditu (eskemak, taulak, proportzionaltasuna, zatikiak...), bide alternatiboak ere kontuan hartuz.',
        },
      },
      {
        id: 'mat-pro-3',
        code: 'MA6.11',
        name: 'Prozeduraren garapen eta kalkulu zuzena',
        weight: 2.5,
        levels: {
          1: 'Prozedura osatu gabe uzten du edo kalkulu-akats larriek emaitza erabat okertzen dute.',
          2: 'Prozedura jarraitzen du, baina kalkulu-hutsegite nabarmenak egiten ditu edo pausoak desordenatuta idazten ditu.',
          3: 'Prozedura modu ordenatuan garatzen du eta kalkulu gehienak zuzen egiten ditu, hutsegite txikiren batekin.',
          4: 'Prozedura osoa garbi, ordenatuta eta kalkulu-akatsik gabe gauzatzen du, amaieran emaitzaren zentzuzkotasuna egiaztatuz.',
        },
      },
      {
        id: 'mat-pro-4',
        code: 'MA6.12',
        name: 'Erantzun argia eta unitate egokien adierazpena',
        weight: 2.0,
        levels: {
          1: 'Ez du azken erantzuna idazten edo zenbaki solte bat jartzen du unitaterik eta azalpenik gabe.',
          2: 'Erantzuna ematen du, baina unitateak (€, m, kg, %, cm², L...) ahazten ditu edo esaldia ez da guztiz argia.',
          3: 'Galderari zuzenean erantzuten dion esaldi argia idazten du, dagozkion neurri-unitateekin.',
          4: 'Erantzun osoa, argia eta zehatza idazten du unitate egokiekin, eta behar denean emaitzaren interpretazioa edo egiaztapena gehitzen du.',
        },
      },
    ],
  },
};

export function getInguruneBaseRubric(topicId: InguruneTopicId = 'europa_migrazioak'): Rubric {
  return INGURUNE_BASE_RUBRICS[topicId] || INGURUNE_BASE_RUBRICS.europa_migrazioak;
}

export function getMathBaseRubric(axis: MathAxisId = 'zenbakikuntza'): Rubric {
  return MATH_BASE_RUBRICS[axis] || MATH_BASE_RUBRICS.zenbakikuntza;
}

export function getAllInguruneBaseRubrics(): Rubric[] {
  return Object.values(INGURUNE_BASE_RUBRICS);
}

export function getAllMathBaseRubrics(): Rubric[] {
  return Object.values(MATH_BASE_RUBRICS);
}
