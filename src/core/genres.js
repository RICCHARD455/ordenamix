'use strict';

/**
 * Catálogo de géneros y normalización de etiquetas.
 *
 * Especificidad:
 *   0 = cajón de sastre (Latino, Pop, Dance): no dice casi nada de la canción
 *   1 = familia amplia (Rock, Electrónica, Rap) o subgénero poco confiable
 *   2 = género concreto (Cuarteto, Salsa, House)
 *   3 = subgénero concreto (RKT, Tech House, Cumbia villera)
 *
 * Cada entrada del catálogo: [nombre, especificidad, 'alias|alias^N', subgéneros].
 * "alias^N" le da a ese alias una especificidad distinta a la de la entrada.
 * Los alias se escriben en minúscula y sin acentos; "&", "and", "y" y "n" se
 * ignoran (ver keyOf), y los plurales y las formas pegadas ("techhouse") se
 * resuelven solos.
 */
const CATALOG = [
  ['Cuarteto', 2, 'cuarteto cordobes|cuarteto argentino|cuartetazo|quarteto|tunga tunga|musica cuarteto|cordoba cuarteto', [
    ['Cuarteto clásico', 3, 'cuarteto viejo|cuarteto retro|cuarteto del recuerdo|cuarteto caracteristico|cuarteto tradicional|clasicos del cuarteto|cuartetos viejos'],
    ['Cuarteto moderno', 3, 'cuarteto nuevo|cuarteto actual|cuarteto pop|cuarteto urbano|new cuarteto'],
    ['Cuarteto romántico', 3, 'cuarteto lento'],
    ['Merenteto', 3, 'cuarteto merengue|merengue cuarteto|merenguarteto'],
  ]],
  ['Cumbia', 2, 'cumbia argentina|cumbia nacional|cumbia latina|cumbias enganchadas|movida tropical|kumbia', [
    ['Cumbia bolichera', 3, 'cumbia boliche|cumbia remix|cumbia cachengue|cumbia fiesta|cumbia fiestera'],
    ['Cumbia RKT', 3, 'cumbia rkt|rkt cumbia'],
    ['Cumbia clásica', 3, 'cumbia clasica|cumbia vieja|cumbia retro|cumbia del recuerdo|clasicos de la cumbia'],
    ['Cumbia villera', 3, 'villera|cumbia villa|cumbia base|cumbia callejera'],
    ['Cumbia santafesina', 3, 'santafesina|cumbia santafecina|cumbia santa fe|cumbia de santa fe'],
    ['Cumbia 420', 3, '420|cumbia cuatro veinte|cumbia 420 pa los negros|cumbia turra'],
    ['Cumbia pop', 3, 'cumbia uruguaya|cumbia cheta|cumbia pop uruguaya|cumbia moderna|cumbia urbana'],
    ['Cumbia romántica', 3, 'cumbia lenta|cumbia sentimental'],
    ['Cumbia norteña', 3, 'cumbia norte|cumbia nortena argentina|cumbia jujena|cumbia saltena'],
    ['Cumbia colombiana', 3, 'cumbia tradicional|cumbia folclorica|cumbia folklorica|porro colombiano'],
    ['Cumbia sonidera', 3, 'sonidera|sonidero|cumbia mexicana|cumbia rebajada|cumbias sonideras|cumbia wepa|cumbiaton'],
    ['Cumbia peruana', 3, 'chicha|cumbia peru|cumbia amazonica|cumbia andina|tecnocumbia|tecno cumbia|cumbia sanjuanera'],
    ['Cumbia digital', 3, 'cumbia electronica|digital cumbia|electro cumbia|electrocumbia|nu cumbia|cumbia experimental|cumbia house'],
    ['Cumbia cruzada', 3, 'cumbia rock|cumbia punk|cumbia rapera|cumbia rap|cumbia ska|tropipunk'],
  ]],
  ['Reggaetón', 2, 'reggaeton|reggeton|regueton|reguetton|reggaetton|regaeton|regeton|reageton|regaton|raggaeton|raggaton|reguetón latino|reggaeton latino|latin reggaeton|reggaeton argentino', [
    ['Reggaetón old school', 3, 'reggaeton viejo|reggaeton clasico|old school reggaeton|reggaeton antiguo|reggaeton de antes|reggaeton retro|reggaeton classic|classic reggaeton|reggaeton viejito|reggaeton vieja escuela|reggaeton 2000|underground reggaeton'],
    ['RKT', 3, 'rkt argentino|r k t|errekate|ere ka te|turreo|turro|turreo edit|reggaeton rkt'],
    ['Cachengue', 3, 'cachengue|cachengue argentino|reggaeton cachengue'],
    ['Perreo', 3, 'perreo intenso|reggaeton perreo|neoperreo|neo perreo|perreo sucio|perreo malianteo|malianteo|reggaeton underground'],
    ['Reggaetón comercial', 3, 'reggaeton pop|pop reggaeton|reggaeton actual|reggaeton nuevo|reggaeton moderno'],
    ['Reggaetón romántico', 3, 'romantiqueo|reggaeton lento|reggaeton sentimental'],
    ['Reggaetón chileno', 3, 'chilean reggaeton|reggaeton chile'],
    ['Moombahton', 3, 'moombah|mumbahton|moombahcore'],
  ]],
  ['Dembow', 3, 'dembow dominicano|dominican dembow|dem bow|dembow rd', []],
  ['Trap y Urbano', 1, 'urbano latino|urbano|urban|urban latino|latin urban|latin urbano|urbana|musica urbana|musica urbana latina|genero urbano|urban latin|latino urbano|urbano argentino|urban contemporary^0|contemporary urban^0', [
    ['Trap', 2, 'trap music|trap mix'],
    ['Trap argentino', 3, 'argentine trap|argentinian trap|trap arg'],
    ['Trap latino', 3, 'latin trap|trap latin|trap en espanol|spanish trap|trapeton'],
    ['Urbano pop', 2, 'pop urbano|pop urbano latino|urban pop'],
    ['Rap latino', 3, 'latin rap|latin hip hop|hip hop latino|hip hop en espanol|rap en espanol|rap latin|spanish hip hop|spanish rap|hip hop latin'],
    ['Rap argentino', 3, 'argentine hip hop|argentinian hip hop|hip hop argentino|argentine rap|rap nacional'],
  ]],
  ['Electrónica', 1, 'electronica|electronic|electronico|electro|electro music|electronic music|electronica dance|dance electronic|electronic dance|electronica dance music|electronic dance music|dance edm|electronic dance music edm|dance^0|dance music^0|club^0|club dance^0|club music^0|clubbing^0|dance club^0|musica dance^0|musica electronica|electronics|electronic general|electronica general|rave|boliche^0', [
    ['House', 2, 'house music|classic house|chicago house|hause|club house|house clasico|electronic house|vocal house|ghetto house|acid house|deep tech|hip house'],
    ['Funky House', 3, 'funk house|funky disco house|groovy house|groove house|jackin house|house groove|funky jackin house'],
    ['Jazz House', 3, 'jazzy house|house jazz|jazz house music'],
    ['Deep House', 3, 'deephouse|organic house|organic house downtempo|soulful house|lo fi house|lofi house|slap house'],
    ['Tech House', 3, 'tec house|tech hause|latin tech house|tech house latino'],
    ['Afro House', 3, 'afrohouse|afro tech|afro house latin tech|afro latin|tribal afro house|3 step|afro melodic|afro deep house'],
    ['Progressive House', 3, 'prog house|progressive|progressive electronic|progresivo|progressive argentino'],
    ['Melodic House y Techno', 3, 'melodic house techno|melodic techno|melodic house|melodic techno house|techno melodico'],
    ['Techno', 2, 'tecno|techno music|detroit techno|techno raw deep hypnotic|dub techno|deep techno|hypnotic techno|acid techno|industrial techno|techno industrial|euro techno|acid^1'],
    ['Hard Techno', 3, 'techno peak time driving|peak time techno|hard tech|schranz|hardtechno|hard dance techno|tekno|hardtek'],
    ['Minimal', 3, 'minimal techno|minimal house|minimal deep tech|minimal electronic|microhouse|minimalistic house'],
    ['Trance', 3, 'tranc|vocal trance|uplifting trance|progressive trance|tech trance|dream trance|hard trance|euro trance|classic trance|trance main floor|dream house'],
    ['Psytrance', 3, 'psychedelic trance|psy trance|goa|goa trance|psicodelico trance|psy|psybient|full on|dark psy'],
    ['Drum & Bass', 3, 'dnb|d n b|d b|jungle|liquid funk|liquid drum bass|neurofunk|drum base|drumnbass|drumandbass|jungle drum bass|drum bass jungle'],
    ['Dubstep y Bass', 3, 'dubstep|brostep|riddim|bass music|booty bass|bass^1|future bass|trap edm|edm trap|trap future bass|electronic trap|melodic dubstep|140 deep dubstep grime|midtempo|glitch hop'],
    ['EDM y Big Room', 2, 'edm|big room|big room house|bigroom|mainstage|festival edm|bounce|melbourne bounce|electro house big room'],
    ['Electro House', 3, 'complextro|dutch house|dirty electro|fidget house|electro house latino'],
    ['Future House', 3, 'future rave|bass house|g house|future bounce'],
    ['Tropical House', 3, 'tropical deep house|melodic tropical house'],
    ['Latin House', 3, 'house latino|latino house|latin electronic|latin electronica|electronica latina|latin dance^0|electro latino|electrolatino'],
    ['Tribal', 3, 'tribal house|tribal guarachero|3ball|tribal latino|circuit|circuit house|tribal prehispanico'],
    ['Guaracha', 3, 'guaracha electronica|guaracha electro|aleteo|zapateo|guaracha aleteo|aleteo zapateo guaracha|guaracha colombiana'],
    ['Hardstyle y Hard Dance', 3, 'hardstyle|hard dance|euphoric hardstyle|rawstyle|jumpstyle|hard house|makina|hardcore techno|hardcore gabber|gabber|happy hardcore|hardcore dance|hard dance hardcore|hard dance hardcore neo rave|terror^1|jumpstyle hardstyle'],
    ['Eurodance', 3, 'euro dance|euro house|italodance|italo dance|hands up|hi nrg|hi energy|dance 90|dance 90s|90s dance|dance de los 90|dance noventoso|bubblegum dance|euro^1|vocal dance'],
    ['Garage', 3, 'uk garage|garage house|speed garage|2 step|2 step garage|bassline|uk garage bassline|garage bassline|uk bass|uk funky|garage house music'],
    ['Breakbeat', 3, 'breaks|big beat|nu breaks|breaks breakbeat uk bass|broken beat|breakcore|electroclash|ghettotech'],
    ['Ambient', 3, 'ambiental|dark ambient|space music|drone^1|ambient experimental|musica ambiental'],
    ['Chill Out y Lounge', 3, 'chill out|chillout|lounge|downtempo|chill^1|chill wave|chillwave|balearic|trip hop|lo fi|lofi|lo fi beats|chillhop|chill house|illbient|leftfield^1|idm|folktronica'],
    ['Techengue', 3, 'techengue argentino|tech engue'],
    ['Phonk', 3, 'brazilian phonk|drift phonk|phonk brasileiro'],
    ['Electro swing', 3, 'swing house|electroswing'],
    ['Industrial', 2, 'ebm|electro industrial|industrial dance|dark electro|darkwave|industrial electronic'],
  ]],
  ['Hip-Hop', 1, 'hip hop|hiphop|rap|rap hip hop|hip hop rap|rap music|hip hop rap music|urban hip hop|christian rap^1|hip hop soul|hip hop r b|hip hop r b soul|rap r b|r b hip hop|r b rap', [
    ['Hip-Hop old school', 3, 'old school hip hop|hip hop clasico|old school rap|classic hip hop|golden age hip hop|east coast hip hop|east coast rap|boom bap|90s hip hop|old school^1'],
    ['Gangsta rap', 3, 'gangsta|gangster rap|west coast rap|west coast hip hop|g funk|hardcore hip hop|hardcore rap'],
    ['Hip-Hop alternativo', 3, 'alternative hip hop|alternative rap|underground hip hop|underground rap|conscious hip hop|jazz rap|abstract^1|abstract hip hop'],
    ['Pop rap', 2, 'rap pop|pop hip hop'],
    ['Trap americano', 3, 'southern hip hop|dirty south|cloud rap|emo rap|crunk|southern rap|trap usa|mumble rap|bounce hip hop'],
    ['Drill', 3, 'uk drill|drill rap|drill argentino|drill latino|grime'],
    ['Freestyle', 3, 'freestyle hip hop|latin freestyle|batalla de gallos'],
    ['Turntablism', 3, 'turntablist|scratch|scratching|hip hop instrumental|instrumental hip hop'],
  ]],
  ['Rock', 1, 'rock music|rock general|rock internacional|rock ingles|rock pop alternativo|rock and roll moderno|general rock|slow rock|instrumental rock|college rock|surf rock^2', [
    ['Rock nacional', 3, 'rock argentino|argentine rock|argentinian rock|argentina rock|rock argentina|rock nacional argentino|rock and roll argentino|national rock|rock barrial|rock chabon|pop rock argentino'],
    ['Rock en español', 3, 'rock latino|latin rock|spanish rock|rock espanol|rock en espanol|rock castellano|latin alternative|latin alternative rock|alternative latin rock|rock alternativo latino|alternativo rock latino|rock latin|rock y alternativo latino|alternativa latina|latino alternativo|mexican rock|rock mexicano|rock en tu idioma|chilean rock|uruguayan rock|rock uruguayo|latin indie'],
    ['Rock clásico', 3, 'classic rock|rock retro|rock 70s|rock 80s|80s rock|70s rock|arena rock|aor|album rock|oldies rock|british invasion|clasicos del rock|rock de los 80|heartland rock'],
    ['Rock and roll', 3, 'rock roll|rockabilly|rocanrol|rock and roll clasico|50s rock|rock & roll|doo wop|twist'],
    ['Hard rock', 3, 'glam rock|southern rock|stoner rock|stoner|glam'],
    ['Rock alternativo', 2, 'alternative^1|alternativo^1|alternativa^1|alternative rock|alternative music^1|alternative pop^1|alt rock|alternrock|alternatif^1|musica alternativa^1|rock alternative|alternative indie^1|alternativo indie^1|indie alternative^1|modern rock^1|experimental rock|noise rock|noise^1|emo|experimental^1'],
    ['Indie rock', 2, 'indie^1|indie music^1|indie latino|indie argentino|indie nacional|shoegaze|post rock|math rock|indie folk rock|lo fi rock|garage rock|dream pop shoegaze|argentine indie|argentine indie rock'],
    ['Grunge', 3, 'post grunge|seattle sound'],
    ['Punk', 3, 'punk rock|punk argentino|hardcore punk|post punk|pop punk|punk pop|hardcore|oi|skate punk|punk hardcore|post hardcore|argentine punk|negerpunk'],
    ['New wave', 3, 'new wave rock|gothic rock|goth|gothic|coldwave|new romantic|post punk new wave|neue deutsche welle|ndw'],
    ['Pop rock', 2, 'rock pop|soft rock|power pop|pop rock latino|britpop|brit pop|pop rock en espanol|adult alternative^1'],
    ['Rock progresivo', 3, 'progressive rock|prog rock|symphonic rock|art rock|krautrock|jam band'],
    ['Rock psicodélico', 3, 'psychedelic rock|psychedelic|psychadelic|psicodelia|psicodelico|acid rock|space rock'],
    ['Folk rock', 3, 'rock folk|acoustic rock'],
    ['Ska y Rock latino bailable', 3, 'ska punk|punk ska|ska rock|reggae rock|latin ska|ska argentino'],
  ]],
  ['Metal', 2, 'metal music|metal rock|rock metal|hard rock metal|metal argentino|alternative metal', [
    ['Heavy metal', 3, 'heavy|heavy metal argentino|nwobhm|heavy metal clasico'],
    ['Thrash y Speed metal', 3, 'thrash metal|thrash|speed metal|groove metal'],
    ['Death y Black metal', 3, 'death metal|black metal|melodic death metal|extreme metal|grindcore|doom metal|doom|deathcore'],
    ['Power y Symphonic metal', 3, 'power metal|symphonic metal|gothic metal|progressive metal|folk metal|melodic metal|prog metal'],
    ['Nu metal y Metalcore', 3, 'nu metal|metalcore|rap metal|rap rock|industrial metal|numetal|aggrotech'],
    ['Glam metal', 3, 'hair metal|pop metal|hair rock'],
  ]],
  ['Pop', 0, 'pop music|musica pop|pop internacional|international pop|pop general|top 40|top 100|pop ingles|contemporary pop|pop hits|pop mainstream|mainstream', [
    ['Pop latino', 1, 'latin pop|pop latin|pop en espanol|pop espanol|spanish pop|pop latin music|latino pop|mexican pop|pop mexicano|pop latinoamericano'],
    ['Pop argentino', 2, 'argentine pop|argentinian pop|pop nacional|argentina pop'],
    ['Dance pop', 1, 'dance pop|pop dance|electropop|electro pop|pop electronico|euro pop|europop|electronic pop|pop electronic|teen pop|pop house|dance pop music|pop fusion'],
    ['Synth-pop', 3, 'synth pop|synthpop|synthwave|retrowave|synth wave|tecnopop|tecno pop|techno pop|tekno pop|synthesizer pop|vaporwave|hyperpop'],
    ['Pop 80s y 90s', 2, 'pop 80s|80s pop|pop 90s|90s pop|pop de los 80|pop de los 90|pop ochentoso|pop noventoso'],
    ['Indie pop', 2, 'bedroom pop|dream pop|alt pop|pop alternativo|pop indie|chamber pop|baroque pop|art pop|jangle pop'],
    ['Pop acústico', 2, 'acoustic pop|acoustic^1|acustico^1|pop acoustic|cantautor^1|cantautores^1|singer songwriter^1|songwriter^1'],
    ['K-Pop', 3, 'kpop|korean pop|pop coreano|korean'],
    ['J-Pop', 3, 'jpop|japanese pop|pop japones|j rock|city pop'],
    ['Pop italiano y francés', 3, 'italian pop|pop italiano|italo pop|french pop|chanson|musica italiana|canzone|canzone italiana|chanson francaise|pop frances|variete'],
  ]],
  ['Disco y Funk', 2, 'disco funk|funk disco|musica disco|disco music|funky^2|disco boogie', [
    ['Disco', 3, 'disco 70|disco 70s|70s disco|disco clasico|classic disco|disco pop'],
    ['Nu Disco', 3, 'nu disco disco|new disco|nudisco|disco house|indie dance|french house|filter house|indie dance nu disco|indie dance dark disco|dark disco|nu disco indie dance'],
    ['Funk', 3, 'funk rock|porn groove|p funk|electro funk|funk clasico|classic funk'],
    ['Italo disco', 3, 'italodisco|euro disco|eurodisco|disco 80|disco 80s|80s disco|space disco|spacesynth'],
    ['Boogie', 3, 'post disco|boogie funk'],
  ]],
  ['R&B y Soul', 1, 'r b|rnb|rhythm blues|r b soul|soul r b|soul funk|funk soul|contemporary r b|rythm blues|soul music^1|r b music|rhythm and blues contemporaneo', [
    ['Soul', 1, 'classic soul^3|southern soul^3|soul clasico^3|northern soul^3|blue eyed soul^3|psychedelic soul^3|smooth soul^3|vocal soul^3'],
    ['Motown', 3, 'tamla motown'],
    ['Neo soul', 3, 'neosoul|nu soul|alternative r b'],
    ['R&B latino', 3, 'latin r b|r b en espanol|latin soul'],
    ['New jack swing', 3, 'new jack|slow jam|quiet storm'],
  ]],
  ['Latino', 0, 'latin|latina|latin music|musica latina|latinos|latino music|latinoamericana|latinoamericano|latin america|contemporary latin|latin hits|latin contemporary|spanish music|en espanol|musica en espanol|other latin|latin general', [
    ['Tropical', 1, 'tropical|musica tropical|salsa tropical|tropical salsa|tropical latin|latin tropical|tropical latino|ritmos tropicales|traditional tropical'],
    ['Fiesta latina', 1, 'latin party|fiesta latino|latino fiesta'],
    ['Vallenato', 3, 'vallenatos|vallenato romantico|vallenato colombiano'],
    ['Mambo y Cha cha chá', 3, 'mambo|cha cha cha|chachacha|cha cha|cumbia mambo|boogaloo'],
    ['Champeta', 3, 'champeta urbana|champeta colombiana'],
    ['Trova y Canción de autor', 3, 'trova|nueva trova|nueva cancion|cancion de autor|trova cubana|nueva cancion latinoamericana'],
    ['Punta y Garífuna', 3, 'punta|punta rock|garifuna'],
    ['Soca y Calipso', 3, 'soca|calypso|calipso|zouk|kompa|kizomba|zouk love|compas'],
    ['Candombe', 3, 'candombe uruguayo|candombe beat|murga|murga uruguaya'],
  ]],
  ['Salsa', 2, 'salsa music|salsa latina|salsa colombiana|salsa cubana|salsa clasica|salsas', [
    ['Salsa romántica', 3, 'salsa sensual'],
    ['Salsa dura', 3, 'salsa brava|salsa vieja|salsa nuyorican|fania'],
    ['Salsa choke', 3, 'salsa choque|salsa urbana'],
    ['Timba', 3, 'timba cubana|songo'],
    ['Son cubano', 3, 'son|son montuno|cubana|musica cubana|cuban|afro cuban|afrocubano|guajira|rumba cubana|guaracha cubana|cubano'],
  ]],
  ['Bachata', 2, 'bachata dominicana|bachata music|bachatas|bachata latina', [
    ['Bachata tradicional', 3, 'bachata clasica|bachata vieja'],
    ['Bachata moderna', 3, 'bachata urbana|bachata pop|bachata sensual|bachata romantica|bachaton'],
  ]],
  ['Merengue', 2, 'merengue dominicano|merengue latino|merengue clasico|merengues', [
    ['Merengue house', 3, 'merenhouse|merengue urbano|merengue electronico|merengue de calle|mambo violento|mambo urbano'],
    ['Merengue típico', 3, 'perico ripiao|merengue tipico dominicano'],
  ]],
  ['Folklore', 2, 'folclore|folclor|folklor|folklore argentino|folclore argentino|argentine folklore|argentine folk|folk argentino|folklore latinoamericano|folclorica|folklorica|folklorico|folclorico|musica folklorica|musica folclorica|raices^1|musica de raiz|folklore nacional|folklore argentina|argentina folklore|latin folk', [
    ['Chacarera', 3, 'chacarera santiaguena|chacarera doble|chacareras'],
    ['Zamba', 3, 'zamba argentina|zambas'],
    ['Chamamé', 3, 'chamame correntino|chamamecero|rasguido doble|musica litoralena|litoralena|litoral'],
    ['Carnavalito y Andina', 3, 'carnavalito|musica andina|andina|andean|andean music|huayno|saya|caporal|taquirari|folklore andino|tinku'],
    ['Gato, Cueca y Malambo', 3, 'gato|cueca|malambo|escondido|cueca chilena|cueca cuyana|tonada|cuyana|musica cuyana'],
    ['Folklore moderno', 3, 'folklore joven|folklore romantico|folklore pop|nuevo folklore|folklore nuevo|peña|folklore fusion'],
    ['Guaracha santiagueña', 3, 'guaracha de santiago'],
    ['Milonga campera y Payada', 3, 'milonga campera|payada|surera|musica surera|milonga surera'],
    ['Pasodoble y Ranchera argentina', 3, 'pasodoble|paso doble|paso doble espanol|ranchera argentina|chotis'],
    ['Polca paraguaya y Guarania', 3, 'guarania|polca paraguaya|polka paraguaya|musica paraguaya'],
  ]],
  ['Tango', 2, 'tango argentino|argentine tango|tangos|tango clasico|orquesta tipica', [
    ['Milonga', 3, 'milonga ciudadana|milongas|milonga porteña'],
    ['Tango electrónico', 3, 'electrotango|electro tango|neo tango|neotango|tango fusion|electronic tango|tango electronica'],
    ['Tango nuevo', 3, 'nuevo tango|tango instrumental|tango moderno'],
  ]],
  ['Vals', 2, 'waltz|valses|vals de 15|vals quinceanera|vals quinceaneras|vals de quince|vals casamiento|valse|wedding waltz|vals 15 anos|vals xv', [
    ['Vals vienés', 3, 'viennese waltz|valses vieneses|vals clasico'],
    ['Vals criollo', 3, 'vals peruano|vals argentino|tango vals|vals tango|musica criolla|criolla'],
  ]],
  ['Baladas y Románticas', 2, 'balada|ballad|romantica^1|romantico^1|romantic^1|musica romantica^1|lentos^1|lento^1|love songs^1|love song^1|baladas romanticas|balada romantica|slow^1|slow jams|melodico|musica melodica|baladas boleros|balada bolero|boleros baladas', [
    ['Baladas en español', 3, 'balada latina|balada en espanol|latin ballad|latin ballads|balada pop|latin romantic|romantica latina|balada latino|balada mexicana|balada argentina|canciones romanticas en espanol'],
    ['Baladas en inglés', 3, 'power ballad|power ballads|rock ballad|balada rock|baladas rock|pop ballad|soft pop|adult contemporary^1|contemporary adult^1|adulto contemporaneo^1'],
    ['Bolero', 3, 'boleros|bolero romantico|bolero latino'],
  ]],
  ['Música brasileña', 2, 'brasilera|brasilena|brasileira|musica brasilera|musica brasileira|brazilian|brazilian music|musica brasil|musica de brasil|brasilero|brasileno|musica brasilena|brasil music|brazil music|brazilian pop|pop brasileiro|pop brasileno', [
    ['Funk carioca', 3, 'baile funk|funk brasileiro|funk brasileno|funk brasilero|brazilian funk|funk brasil|mandelao|funk mandelao|funk paulista|favela funk|rio funk|funk ostentacao|brega funk|funk melody'],
    ['Samba', 3, 'samba enredo|samba brasil|samba rock|samba brasileira'],
    ['Pagode', 3, 'pagode baiano|samba pagode|pagode romantico|pagodao'],
    ['Axé', 3, 'axe music|axe bahia'],
    ['Carnaval carioca', 3, 'carnaval^2|carnival^2|marchinhas|batucada|carnaval brasil'],
    ['Sertanejo', 3, 'sertaneja|sertanejo universitario|musica sertaneja|arrocha|piseiro'],
    ['Forró', 3, 'forro universitario|baiao|xote|lambada|brega'],
    ['MPB', 3, 'musica popular brasileira|m p b'],
    ['Bossa nova', 3, 'bossa|bosanova|bossanova|bossa nova jazz'],
  ]],
  ['Regional mexicano', 2, 'regional mexican|traditional mexicano|mexicana|musica mexicana|mexicano|mexican|mexican music|regional mexicana|musica regional mexicana|tradicional mexicano|mexican traditional|musica regional|mexican regional', [
    ['Ranchera', 3, 'rancheras|musica ranchera|ranchero'],
    ['Mariachi', 3, 'mariachis|mariachi music'],
    ['Corridos', 3, 'corrido|narcocorrido|corridos nortenos|corrido mexicano'],
    ['Corridos tumbados', 3, 'corrido tumbado|trap corridos|corridos belicos|sad sierreno|sierreno|corrido belico'],
    ['Banda', 3, 'banda sinaloense|banda mexicana|musica de banda|banda sinaloa'],
    ['Norteño', 3, 'nortena|norteno sax|norteno banda|nortenas|musica nortena|conjunto norteno|norteno mexicano'],
    ['Tejano', 3, 'tex mex|texmex|tejana'],
    ['Duranguense y Grupera', 3, 'duranguense|grupero|grupera|quebradita|musica grupera|son jarocho'],
  ]],
  ['Reggae', 2, 'reggae music|reggae latino|reggae pop|reggae fusion|reggae roots dub|ragga reggae|reggae dancehall', [
    ['Reggae nacional', 3, 'reggae argentino|argentine reggae|reggae en espanol|spanish reggae|latin reggae'],
    ['Roots', 3, 'roots reggae|reggae roots|roots reggae clasico'],
    ['Dancehall', 3, 'dance hall|ragga|raggamuffin|modern dancehall|dancehall reggae'],
    ['Dub', 3, 'dub reggae|reggae dub'],
    ['Ska y Rocksteady', 3, 'ska|rocksteady|rock steady|skinhead reggae'],
    ['Lovers rock', 3, 'reggae romantico'],
  ]],
  ['Jazz', 2, 'jazz music|jazz blues|blues jazz|jazz vocal|vocal jazz|contemporary jazz|jazz contemporaneo|jazz general|traditional jazz', [
    ['Swing y Big band', 3, 'swing|big band|bigband|gypsy jazz|jive|big band swing|dixieland|new orleans jazz|ragtime|cabaret'],
    ['Smooth jazz', 3, 'cool jazz|jazz suave|crossover jazz'],
    ['Latin jazz', 3, 'jazz latino|afro cuban jazz|jazz latin'],
    ['Jazz fusión', 3, 'fusion^1|fast fusion|jazz fusion|acid jazz|jazz funk|nu jazz|jazz rock|jazzfunk|soul jazz|jazz electronica'],
    ['Bebop', 3, 'be bop|hard bop|bop|free jazz|avantgarde jazz|modal jazz|post bop'],
    ['Easy listening', 2, 'easy listening general|crooner|crooners|traditional pop|vocal pop|elevator music|orchestral pop'],
  ]],
  ['Blues', 2, 'blues music|blues argentino|blues clasico|blues general', [
    ['Blues rock', 3, 'rock blues|british blues|modern blues'],
    ['Delta y Chicago blues', 3, 'delta blues|chicago blues|electric blues|acoustic blues|country blues|texas blues'],
  ]],
  ['Country y Folk', 2, 'country|country music|country folk|folk country|americana|contemporary country|country general|country western', [
    ['Folk', 1, 'folk music|folk pop|contemporary folk|indie folk^2|folk acustico|anti folk|traditional folk|folk general|acoustic folk|modern folk'],
    ['Country pop', 3, 'country rock|alt country|pop country|country rap|outlaw country|alternative country'],
    ['Bluegrass', 3, 'western swing|hillbilly|honky tonk|bluegrass music'],
  ]],
  ['Clásica', 2, 'classical|clasica|musica clasica|classical music|classica|klassik|classique|clasica instrumental|contemporary classical|modern classical|neoclassical|neo classical|neo classique|clasica contemporanea|orquesta clasica|classical general', [
    ['Barroco', 3, 'baroque|musica barroca|barroca|renacentista|renaissance|early music|medieval'],
    ['Ópera', 3, 'opera|opereta|operetta|zarzuela|aria|lirica'],
    ['Sinfónica', 3, 'symphony|symphonic|sinfonia|orquestal|orchestral^1|orchestra^1|orquesta sinfonica|chamber music|musica de camara|sonata|concierto clasico|choral|coral|coro^1|chorus^1|slow classical'],
    ['Piano', 1, 'solo piano^3|piano solo^3|piano clasico^3|classical piano^3|piano music'],
  ]],
  ['Banda sonora', 1, 'soundtrack|soundtracks|ost|original soundtrack|bso|films games|film|film score|movie soundtrack|bandas sonoras|pelicula|peliculas|score|cine|stage screen|film soundtrack|original score|tv film|soundtrack score|television|tv soundtrack|tv music|sound track|movies|musica de peliculas|cine television', [
    ['Musicales', 2, 'musical theatre|broadway|show tunes|showtunes|showtune|teatro musical|musicals|comedia musical|musical theater'],
    ['Videojuegos', 3, 'video game music|videogame|video game|game^1|games^1|game music|chiptune|8 bit|vgm|videogames|musica de videojuegos|bitpop'],
    ['Series y TV', 3, 'tv^1|series^1|tv theme|cortinas|cortina musical|telenovela|trailer^1'],
    ['Disney', 3, 'disney songs|canciones disney|walt disney'],
    ['Anime', 3, 'anime soundtrack|anime music|anison|animegroove'],
  ]],
  ['Infantil', 2, 'kids|children|childrens|children s music|childrens music|musica infantil|canciones infantiles|para chicos|para ninos|ninos|kids music|kids family|infantiles|children music|enfants|kids songs', [
    ['Canciones de cuna', 3, 'lullaby|lullabies|cancion de cuna|bebes|nursery rhymes'],
  ]],
  ['Navidad', 2, 'christmas|xmas|navidena|epoca festiva|holiday|holidays|navideno|musica navidena|christmas music|musica de navidad|festivas|musica festiva|navidad ano nuevo|christmas songs|canciones de navidad|holiday music|christmas pop', [
    ['Villancicos', 3, 'villancico|christmas carol|christmas carols|carols'],
  ]],
  ['Cristiana', 2, 'christian|musica cristiana|cristiano|religious|religiosa|christian music|christian gospel|religion|contemporary christian|ccm|inspirational|inspiracional|musica religiosa|catolica|musica catolica|christian contemporary|latin christian', [
    ['Gospel', 3, 'christian gospel music|gospel music|black gospel|gospel soul'],
    ['Alabanza y Adoración', 3, 'worship|alabanza|adoracion|praise worship|alabanzas|praise|christian worship'],
    ['Rock y Pop cristiano', 3, 'christian rock|christian pop|rock cristiano|pop cristiano|christian metal|christian gangsta rap|christian hip hop|christian alternative|rap cristiano|reggaeton cristiano|cumbia cristiana|christian rock pop'],
  ]],
  ['Africana', 1, 'african|african music|musica africana|africano|afro^1|afro pop|afropop|africa music|traditional african', [
    ['Afrobeats', 3, 'afrobeat|afro beat|afro beats|afro fusion|naija|nigerian pop|afroswing|afro r b|afroton|afrotrap'],
    ['Amapiano', 3, 'piano amapiano|ama piano|gqom|kwaito|amapiano music'],
    ['Highlife', 3, 'soukous|juju|mbalax|makossa'],
    ['Kuduro', 3, 'afro kuduro|funana|batida'],
  ]],
  ['Asiática', 1, 'asian|asian music|asiatica|musica asiatica|c pop|cantopop|mandopop|chinese music|japanese music|v pop|thai pop', [
    ['Bollywood e India', 3, 'indian music|bollywood|bhangra|hindi|punjabi|filmi|desi|indian pop|india music|musica india|carnatic|hindustani'],
  ]],
  ['Flamenco y Rumba', 2, 'flamenco|rumba flamenca|flamenco music|rumba catalana|flamenca|gitana', [
    ['Flamenco pop', 3, 'flamenquito|new flamenco|nuevo flamenco|flamenco urbano|pop flamenco|flamenco fusion|flamenco chill'],
    ['Rumba', 3, 'rumbas|gypsy rumba|rumba gitana|rumba pop'],
    ['Copla y Sevillanas', 3, 'copla|sevillanas|sevillana'],
  ]],
  ['Música del mundo', 1, 'world|world music|worldbeat|worldwide|ethnic|etnica|national folk|musica etnica|musicas del mundo|musica mundial|folk world country|world general|ethnic music|global|native american', [
    ['Celta', 3, 'celtic|musica celta|irish|irish folk|irish music'],
    ['Árabe', 3, 'arabic|arabic music|arab|musica arabe|arabic pop|belly dance|rai|middle eastern|danza arabe'],
    ['Balcánica y Klezmer', 3, 'balkan|klezmer|balkan beats|musica judia|jewish|israeli|balkan music|musica gitana'],
    ['Polca', 3, 'polka|polkas|schlager|volksmusik'],
    ['Tarantela', 3, 'tarantella|tarantelas|folklore italiano|napolitana|neapolitan'],
    ['Griega', 3, 'greek|musica griega|sirtaki|greek music'],
    ['New age', 2, 'newage|meditacion|meditation|healing|yoga|relajacion|relax^1|relaxation^1|musica para relajarse|meditative'],
  ]],
  ['Humor y Hablado', 2, 'spoken word|spoken|speech|hablado', [
    ['Humor', 3, 'comedy|comedia|humour|satire|chistes|parodia|parody|prank|prank calls|dark comedy|sound clip|stand up comedy|standup comedy|novelty'],
    ['Podcast y Audiolibro', 3, 'podcast|podcasts|audiolibro|audiobook|audio book|audiobooks|poetry|poesia|audio theatre|audioteatro|radio show|programa de radio'],
  ]],
  ['Herramientas DJ', 2, 'dj tools|dj tool|tools|dj tools acapellas|herramientas para dj', [
    ['Acapellas', 3, 'acapella|a cappella|a capella|accapella|acappella|acapela'],
    ['Efectos y Samples', 3, 'fx|sfx|sound effects|sound fx|efectos|efectos de sonido|samples|sample|loops^1|loop^1|sound effect|dubplates|dj fx|sampler dj'],
    ['Separadores', 3, 'drops|jingle|jingles|separador|separadores dj|intros dj'],
    ['Karaoke', 3, 'pistas karaoke|karaokes|pistas^1'],
  ]],
];

/** Géneros ID3v1 (0-79 estándar, 80-191 extensión de Winamp). */
const ID3V1 = ('Blues|Classic Rock|Country|Dance|Disco|Funk|Grunge|Hip-Hop|Jazz|Metal|New Age|Oldies|Other|Pop|R&B|Rap|' +
  'Reggae|Rock|Techno|Industrial|Alternative|Ska|Death Metal|Pranks|Soundtrack|Euro-Techno|Ambient|Trip-Hop|Vocal|' +
  'Jazz+Funk|Fusion|Trance|Classical|Instrumental|Acid|House|Game|Sound Clip|Gospel|Noise|Alternative Rock|Bass|Soul|' +
  'Punk|Space|Meditative|Instrumental Pop|Instrumental Rock|Ethnic|Gothic|Darkwave|Techno-Industrial|Electronic|' +
  'Pop-Folk|Eurodance|Dream|Southern Rock|Comedy|Cult|Gangsta|Top 40|Christian Rap|Pop/Funk|Jungle|Native American|' +
  'Cabaret|New Wave|Psychedelic|Rave|Showtunes|Trailer|Lo-Fi|Tribal|Acid Punk|Acid Jazz|Polka|Retro|Musical|' +
  'Rock & Roll|Hard Rock|Folk|Folk-Rock|National Folk|Swing|Fast Fusion|Bebop|Latin|Revival|Celtic|Bluegrass|' +
  'Avantgarde|Gothic Rock|Progressive Rock|Psychedelic Rock|Symphonic Rock|Slow Rock|Big Band|Chorus|Easy Listening|' +
  'Acoustic|Humour|Speech|Chanson|Opera|Chamber Music|Sonata|Symphony|Booty Bass|Primus|Porn Groove|Satire|Slow Jam|' +
  'Club|Tango|Samba|Folklore|Ballad|Power Ballad|Rhythmic Soul|Freestyle|Duet|Punk Rock|Drum Solo|A Cappella|' +
  'Euro-House|Dance Hall|Goa|Drum & Bass|Club-House|Hardcore Techno|Terror|Indie|BritPop|Negerpunk|Polsk Punk|Beat|' +
  'Christian Gangsta Rap|Heavy Metal|Black Metal|Crossover|Contemporary Christian|Christian Rock|Merengue|Salsa|' +
  'Thrash Metal|Anime|JPop|Synthpop|Abstract|Art Rock|Baroque|Bhangra|Big Beat|Breakbeat|Chillout|Downtempo|Dub|EBM|' +
  'Eclectic|Electro|Electroclash|Emo|Experimental|Garage|Global|IDM|Illbient|Industro-Goth|Jam Band|Krautrock|' +
  'Leftfield|Lounge|Math Rock|New Romantic|Nu-Breakz|Post-Punk|Post-Rock|Psytrance|Shoegaze|Space Rock|Trop Rock|' +
  'World Music|Neoclassical|Audiobook|Audio Theatre|Neue Deutsche Welle|Podcast|Indie Rock|G-Funk|Dubstep|' +
  'Garage Rock|Psybient').split('|');

/** Palabras que no aportan al género: se descartan antes de comparar. */
const FILLER = words(`
  music musica musical musicales musics song songs cancion canciones tema temas track tracks genero generos genre genres style
  mix mixes mixed remix remixes remixed remixado edit edits version versions original extended radio bootleg mashup mashups
  enganchado enganchados enganchada megamix compilado compilados compilation compilacion seleccion pack dj djs set sets session sessions
  hit hits exito exitos lo mejor mejores best of greatest top the a an la el los las un una de del des di da do para por con en in for
  con lista playlist playlists carpeta coleccion collection album albums single singles disco1 cd cd1 cd2 vol volumen volume
  nuevo nueva nuevos nuevas new viejo vieja viejos viejas old older oldies oldie clasico clasicos clasicas classic classics retro recuerdo
  actual actuales moderno moderna modern contemporaneo contemporanea contemporary estreno estrenos novedades
  mis my tus favorite favorites favourite favourites favorito favoritos favoritas fav favs loved awesome cool good great nice amazing buena buenas bueno
  varios varias variado variados variada variadas various artist artists artista artistas interprete interpretes va
  general generic misc miscellaneous miscelanea other others otro otros otra otras unknown desconocido desconocida undefined null none na nan
  genreless ninguno ninguna sin clasificar unclassified uncategorized unclassifiable todo todos todas all everything
  fiesta fiestas party previa verano summer noche night happy sad feliz triste love amor bailable bailables bailar danceable para
  casamiento casamientos boda bodas wedding quinceanera quince cumple cumpleanos
  vocal vocals instrumental instrumentals solo duet dueto cover covers live vivo unplugged seen acustica
  female male vocalist vocalists voz singer singers cantante cantantes banda1 group grupo grupos band bands
  spanish espanol english ingles castellano idioma language internacional international nacional nacionales national local
  popular populares tradicional traditional comercial commercial mainstream viral trending tendencia tiktok
  argentina argentino argentinos argentinas argentine argentinian arg cordoba cordobes cordobesa buenos aires rosario
  uruguay uruguayo uruguayan chile chileno chilean peru peruano peruvian bolivia boliviano paraguay paraguayo colombia colombiano colombian
  venezuela venezolano venezuelan ecuador ecuatoriano mexico puerto rico rican puertorriqueno panama cuba dominicano dominican
  republica dominicana spain espana brasil brazil usa us eeuu american america estados unidos uk united kingdom states british britain england
  france french francia frances german germany alemania aleman italy italia italian italiano swedish sweden suecia dutch netherlands holanda
  japan japon japanese china chinese india indian russia russian canada canadian australia australian ireland belgian belgium
  portugal portuguese polish poland norwegian norway finnish finland denmark danish europe european europeo europa israel turkish turkey
  duet beat dream space retro revival cult eclectic avantgarde
  beautiful relaxing dancing chicas mujeres hombres one hit wonder wonders sexy hot chillin energetic upbeat catchy mood feel good energy
`);

/** Restos de páginas de descarga y similares: lo que los contenga no es un género. */
const JUNK = words(`
  mp3 mp4 m4a flac wav kbps descarga descargas descargar download downloads downloaded bajar bajado gratis free youtube youtu soundcloud
  spotify deezer itunes ares emule limewire torrent taringa facebook instagram whatsapp telegram blogspot wordpress www http https
  com net org genteflow flowactivo rips ripped rip webrip promo promos promocional subido upload uploaded by encoded
  records recordings label prueba test untitled titulo title carpeta favoritos asdf xxx
`);

/** Etiquetas completas que no son géneros aunque contengan palabras de género. */
const NOT_GENRES = new Set([
  'swedish house mafia', 'house of pain', 'pop smoke', 'house party', 'rock in rio', 'cosquin rock', 'hard rock cafe', 'kid rock',
  'chris rock', 'aesop rock', 'pete rock', 'c l smooth', 'fall out boy', 'black eyed peas', 'daft punk', 'the band', 'talk talk',
  'funk brothers', 'jazz a juan', 'jazzy jeff', 'latin lovers', 'metal gear solid', 'crowded house', 'iggy pop', 'pop evil',
  'soul asylum', 'soul ii soul', 'de la soul', 'collective soul', 'blues brothers', 'the blues brothers', 'moody blues',
  'the moody blues', 'club dogo', 'culture club', 'bombay bicycle club', 'buena vista social club', 'two door cinema club',
  'cinema', 'los autenticos decadentes', 'los fabulosos cadillacs', 'grupo sombras', 'los tekis', 'c c music factory',
  'cc music factory', 'electric light orchestra', 'trans siberian orchestra', 'jungle brothers', 'metal church', 'country joe',
  'orquesta', 'dance gavin dance', 'the disco biscuits', 'panic at the disco', 'panic disco', 'cypress hill', 'love of lesbian',
  'albums i own', 'my top songs', 'check out', 'under 2000 listeners', 'spotify', 'heard on pandora', 'favorite songs',
  'crossover', 'primus', 'drum solo', 'freestyle session', 'guilty pleasure', 'guilty pleasures',
].map((s) => keyOf(s)));

const GENRES = CATALOG.map(([name, , , subs]) => ({ name, subs: subs.map((s) => s[0]) }));

function words(text) {
  return new Set(text.trim().split(/\s+/));
}

function stripAccents(s) {
  return s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

/** Clave de comparación: minúsculas, sin acentos ni signos ni conectores. */
function keyOf(raw) {
  return stripAccents(String(raw).toLowerCase())
    .replace(/['’‘´`ʼ]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter((t, i, all) => t && !(all.length > 1 && (t === 'y' || t === 'and' || t === 'n' || t === 'und' || t === 'et')))
    .join(' ');
}

function singular(key) {
  return key.split(' ').map((t) => (t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t)).join(' ');
}

const INDEX = new Map(); // clave -> { genre, sub, specificity }
const COMPACT = new Map(); // clave sin espacios -> ídem
const CONFLICTS = []; // alias repetidos con distinto destino; los tests exigen que esté vacío
let MAX_WORDS = 1;

(function buildIndex() {
  const add = (alias, genre, sub, spec) => {
    const [text, override] = alias.split('^');
    const key = keyOf(text);
    const value = { genre, sub, specificity: override === undefined ? spec : Number(override) };
    const prev = INDEX.get(key);
    if (prev) {
      if (prev.genre !== genre || prev.sub !== sub) CONFLICTS.push(`${key}: ${prev.genre}/${prev.sub} <> ${genre}/${sub}`);
      return;
    }
    INDEX.set(key, value);
    MAX_WORDS = Math.max(MAX_WORDS, key.split(' ').length);
  };
  for (const [genre, spec, aliases, subs] of CATALOG) {
    // Los subgéneros van primero: "Disco" y "Funk" sueltos son subgéneros de "Disco y Funk".
    for (const [sub, subSpec, subAliases] of subs) {
      add(sub, genre, sub, subSpec);
      for (const a of (subAliases || '').split('|').filter(Boolean)) add(a, genre, sub, subSpec);
    }
    add(genre, genre, null, spec);
    for (const a of aliases.split('|').filter(Boolean)) add(a, genre, null, spec);
  }
  for (const [key, value] of INDEX) {
    for (const k of [key, singular(key)]) {
      const c = k.replace(/ /g, '');
      if (!COMPACT.has(c)) COMPACT.set(c, value);
    }
  }
})();

function lookup(key) {
  if (!key) return null;
  return INDEX.get(key) || INDEX.get(singular(key)) || COMPACT.get(key.replace(/ /g, '')) || COMPACT.get(singular(key).replace(/ /g, '')) || null;
}

/** true si a y b difieren en una sola edición (o una transposición). */
function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) {
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Tolera un error de tipeo, solo en palabras largas y si no hay ambigüedad. */
function fuzzy(key) {
  const k = key.replace(/ /g, '');
  if (k.length < 6) return null;
  let found = null;
  for (const [alias, value] of COMPACT) {
    if (alias.length < 6 || alias[0] !== k[0] || !oneEdit(alias, k)) continue;
    if (found && found.genre !== value.genre) return null;
    if (!found || value.specificity < found.specificity) found = value;
  }
  return found;
}

const isDecade = (t) => /^(?:\d{2}|\d{4})s?$/.test(t) || /^\d+$/.test(t);
const isFiller = (t) => FILLER.has(t) || isDecade(t) || t.length === 1;

const URLISH = /(?:https?:\/\/|www\.)\S*|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:com|net|org|info|biz|blogspot|fm|tv|co|me|io|ar|mx|es|cl|pe|br|uy|ru|to|cc|site|online|club|app)(?:\.[a-z]{2})?(?![\p{L}\p{N}])(?:\/\S*)?/giu;

function fixMojibake(s) {
  if (!/[ÃÂ][\u0080-\u00BF]/.test(s) || /[^\u0000-\u00FF]/.test(s)) return s;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  } catch {
    return s;
  }
}

/** Busca, dentro de un texto libre, las frases conocidas más largas. */
function scan(key) {
  const tokens = key.split(' ');
  const used = new Array(tokens.length).fill(false);
  const hits = [];
  for (let size = Math.min(MAX_WORDS, tokens.length); size >= 1; size--) {
    for (let i = 0; i + size <= tokens.length; i++) {
      if (used.slice(i, i + size).some(Boolean)) continue;
      const phrase = tokens.slice(i, i + size).join(' ');
      if (size === 1 && (isDecade(phrase) || phrase.length === 1)) continue;
      const hit = INDEX.get(phrase) || INDEX.get(singular(phrase)) || (size === 1 ? COMPACT.get(phrase) : null);
      if (!hit) continue;
      used.fill(true, i, i + size);
      hits.push({ hit, at: i });
    }
  }
  // Si casi todo el texto es otra cosa, el "rock" que aparece es casualidad.
  const covered = used.filter(Boolean).length;
  const foreign = tokens.filter((t, i) => !used[i] && !isFiller(t)).length;
  if (!hits.length || foreign > covered) return null;
  hits.sort((a, b) => a.at - b.at);
  return hits.map((h) => h.hit).reduce((best, h) => (h.specificity > best.specificity ? h : best));
}

function titleCase(text) {
  const small = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'e', 'en', 'and', 'of', 'the']);
  return text.split(' ').map((w, i) => {
    if (/^[\p{Lu}\p{N}]{2,4}$/u.test(w)) return w;
    const low = w.toLowerCase();
    return i > 0 && small.has(low) ? low : low.replace(/^([^\p{L}\p{N}]*)(\p{L})/u, (m, p, c) => p + c.toUpperCase());
  }).join(' ');
}

/** Texto apto para usarse como nombre de carpeta en Windows. */
function cleanName(text) {
  const t = text.replace(/[\u0000-\u001f<>:"/\\|?*\[\]{}()_]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.,;#-]+|[\s.,;-]+$/g, '');
  return titleCase(t);
}

const result = (v) => ({ genre: v.genre, sub: v.sub, specificity: v.specificity });

/** Devuelve entrada del índice, { unknown, genre } o null. */
function resolvePart(part) {
  const key = keyOf(part);
  if (!key || NOT_GENRES.has(key)) return null;
  const exact = lookup(key);
  if (exact) return exact;
  const rest = key.split(' ').filter((t) => !isFiller(t));
  if (!rest.length) return null;
  const restKey = rest.join(' ');
  // "Rock Nacional 80s": sin relleno queda "rock", pero la frase completa dice más.
  const direct = lookup(restKey);
  const inside = scan(key);
  const hit = direct && inside && inside.specificity > direct.specificity ? inside : direct || inside || fuzzy(key) || fuzzy(restKey);
  if (hit) return hit;
  if (rest.some((t) => JUNK.has(t)) || artistHint(part)) return null;
  const name = cleanName(part);
  const letters = (name.match(/\p{L}/gu) || []).length;
  if (letters < 3 || name.length > 40 || name.split(' ').length > 4) return null;
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) return null;
  return { genre: name, sub: null, specificity: 1, unknown: true };
}

/** Todos los géneros reconocidos en un valor, en orden de aparición. */
function resolveAll(raw) {
  if (raw === null || raw === undefined) return [];
  let text = fixMojibake(String(raw).slice(0, 500)).replace(/\uFFFD/g, '').trim();
  if (!text) return [];
  if (/^\d{1,3}$/.test(text) && Number(text) < ID3V1.length) text = ID3V1[Number(text)];

  // ID3v2.3: "(17)", "(17)Rock", "(51)(39)". El texto que acompaña al número lo refina.
  const numeric = [];
  text = text.replace(/\((\d{1,3}|RX|CR)\)/g, (m, id) => {
    if (ID3V1[id]) numeric.push(ID3V1[id]);
    return '\u0000';
  });
  text = text.replace(URLISH, ' ').trim();
  if (!numeric.length) {
    const key = keyOf(text);
    if (NOT_GENRES.has(key)) return [];
    // El valor completo puede ser un nombre compuesto conocido ("Rap/Hip Hop").
    // salvo que venga como lista explícita ("Reggaeton; Pop").
    const whole = /[\u0000-\u001f;|,]/.test(text) ? null : INDEX.get(key);
    if (whole) return [whole];
  }
  const parts = text.split(/[\u0000-\u001f;|/\\,·•>»+]+|\s[-–—:]\s/).filter((p) => p.trim()).concat(numeric);
  return parts.map(resolvePart).filter(Boolean);
}

/**
 * Convierte una etiqueta cualquiera en { genre, sub, specificity }, o null si no es un género.
 * Un valor verosímil que no está en el catálogo vuelve con unknown: true.
 */
function normalizeGenre(raw) {
  if (Array.isArray(raw)) raw = raw.join(';');
  const all = resolveAll(raw);
  const known = all.filter((r) => !r.unknown);
  if (known.length) return result(known.reduce((best, r) => (r.specificity > best.specificity ? r : best)));
  return all.length ? { ...result(all[0]), unknown: true } : null;
}

const VOTE = [0.15, 0.4, 1, 1.4]; // valor de un voto según su especificidad
const SUB_VOTE = [0.1, 0.3, 1, 2.5]; // ídem, para elegir subgénero dentro del género ganador
const REASONABLE = 0.25; // peso relativo con el que un género concreto desplaza a uno genérico
// Las plataformas globales casi no conocen el cuarteto: si alguien lo nombra, es cuarteto.
const TRUST = { Cuarteto: 2.6 };
// Etiquetas amplias que las tiendas usan para todo un grupo de géneros.
const UMBRELLA = {
  Latino: ['Cuarteto', 'Cumbia', 'Reggaetón', 'Dembow', 'Trap y Urbano', 'Salsa', 'Bachata', 'Merengue', 'Folklore', 'Tango', 'Regional mexicano', 'Música brasileña', 'Flamenco y Rumba'],
  'Trap y Urbano': ['Reggaetón', 'Dembow', 'Cumbia', 'Cuarteto'],
};
const CROWD_SOURCE = /last\.?\s?fm|musicbrainz|\bmb\b/i;

/**
 * Combina los votos de varias fuentes y elige un género.
 * @param {{raw: string|string[], weight: number, source: string}[]} candidates
 * @returns {{genre: string, sub: string|null, source: string, unknown?: true}|null}
 */
function pickGenre(candidates) {
  const votes = [];
  const unknowns = [];
  for (const cand of Array.isArray(candidates) ? candidates : []) {
    if (!cand) continue;
    const weight = cand.weight === undefined ? 1 : Number(cand.weight);
    if (!(weight > 0) || !Number.isFinite(weight)) continue;
    const source = cand.source || '';
    const seen = new Set();
    (Array.isArray(cand.raw) ? cand.raw : [cand.raw]).forEach((raw, pos) => {
      for (const r of resolveAll(raw)) {
        const id = `${r.genre}\u0000${r.sub}`;
        if (seen.has(id)) continue;
        seen.add(id);
        // Las listas vienen ordenadas por importancia: lo del final pesa menos.
        const vote = { ...r, weight: weight / (1 + 0.2 * pos), source };
        // En fuentes comunitarias lo desconocido suele ser un artista o una opinión.
        if (!r.unknown) votes.push(vote);
        else if (!CROWD_SOURCE.test(source)) unknowns.push(vote);
      }
    });
  }
  if (!votes.length) {
    if (!unknowns.length) return null;
    const best = unknowns.reduce((a, b) => (b.weight > a.weight ? b : a));
    return { genre: best.genre, sub: null, source: best.source, unknown: true };
  }

  const heaviest = (list) => list.reduce((m, v) => Math.max(m, v.weight), 0);
  const generic = votes.filter((v) => v.specificity === 0);
  const concrete = votes.filter((v) => v.specificity >= 2);
  let pool = votes;
  if (generic.length && heaviest(concrete) >= REASONABLE * heaviest(generic)) {
    const winners = new Set(concrete.map((v) => v.genre));
    pool = pool.filter((v) => v.specificity > 0 || winners.has(v.genre));
  }
  for (const [umbrella, children] of Object.entries(UMBRELLA)) {
    const own = pool.filter((v) => v.genre === umbrella);
    if (!own.length || own.some((v) => v.specificity >= 2)) continue;
    if (heaviest(pool.filter((v) => v.specificity >= 2 && children.includes(v.genre))) >= REASONABLE * heaviest(own)) {
      pool = pool.filter((v) => v.genre !== umbrella);
    }
  }

  // Cada fuente vota una vez por género, con su etiqueta más valiosa.
  const genres = new Map();
  for (const v of pool) {
    const value = v.weight * VOTE[v.specificity] * (TRUST[v.genre] || 1);
    if (!genres.has(v.genre)) genres.set(v.genre, new Map());
    const bySource = genres.get(v.genre);
    bySource.set(v.source, Math.max(bySource.get(v.source) || 0, value));
  }
  const total = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  let genre = null;
  let top = 0;
  for (const [name, bySource] of genres) {
    const score = total(bySource);
    if (score > top + 1e-9) [genre, top] = [name, score];
  }

  const subs = new Map();
  for (const v of pool) {
    if (v.genre !== genre) continue;
    if (!subs.has(v.sub)) subs.set(v.sub, { score: 0, source: v.source, best: 0 });
    const s = subs.get(v.sub);
    const value = v.weight * SUB_VOTE[v.specificity];
    s.score += value;
    if (value > s.best) [s.best, s.source] = [value, v.source];
  }
  // Una etiqueta sin subgénero no contradice a las que sí lo tienen.
  const named = [...subs].filter(([sub]) => sub !== null).sort((a, b) => b[1].score - a[1].score);
  const heaviestOfGenre = heaviest(pool.filter((v) => v.genre === genre));
  const relevant = (minSpec) => named.find(([sub]) => heaviest(pool.filter((v) => (
    v.genre === genre && v.sub === sub && v.specificity >= minSpec))) >= REASONABLE * heaviestOfGenre);
  // "House" es a la vez subgénero y padre de "Tech House": primero lo más fino.
  const chosen = relevant(3) || relevant(0);
  if (chosen) return { genre, sub: chosen[0], source: chosen[1].source };
  return { genre, sub: null, source: (subs.get(null) || named[0][1]).source };
}

/** Artistas argentinos (y algunos rioplatenses) cuyo género no admite dudas. */
const ARTIST_HINTS = Object.create(null);
const hint = (genre, sub, names) => {
  for (const n of names.split('|')) ARTIST_HINTS[n] = [genre, sub];
};
hint('Cuarteto', null, 'la mona jimenez|carlos la mona jimenez|carlos jimenez la mona|la mona|la barra|jean carlos|tru la la|trulala|chebere|sabroso|la banda de carlitos|lbc|banda xxi|el loco amato|gary|cachumba|monada|la fiesta cuarteto|vacomoloko|la pepa brizuela|simon aguirre|valentina marquez|chipote');
hint('Cuarteto', 'Cuarteto clásico', 'rodrigo|rodrigo bueno|walter olmos|cuarteto leo|cuarteto caracteristico leo|cuarteto de oro|carlitos rolan|cuarteto berna|cuarteto caracteristico berna');
hint('Cuarteto', 'Cuarteto moderno', 'ulises bueno|damian cordoba|la konga|la k onga|q lokura|euge quevedo|eugenia quevedo|luck ra|magui olave|desakta2|dale q va');
hint('Cumbia', null, 'gilda|rafaga|la nueva luna|amar azul|daniel agostini|antonio rios|ke personajes|angela leiva|rocio quiroz|sombras|grupo sombras|los charros|grupo volcan|el polaco|jambao|commanche|ricky maravilla|alcides|los totora');
hint('Cumbia', 'Cumbia villera', 'damas gratis|pibes chorros|los pibes chorros|yerba brava|flor de piedra|mala fama|supermerk2|pablo lescano|meta guacha|guachin|los gedes|nestor en bloque|altos cumbieros|el original|repiola|eh guacho');
hint('Cumbia', 'Cumbia santafesina', 'los palmeras|leo mattioli|los del fuego|sergio torres|mario pereyra|dalila|grupo cali|grupo trinidad|uriel lozano|los lirios|los leales|los del bohio|yuli y los girasoles|juan carlos denis|coty hernandez|los cumbiambas');
hint('Cumbia', 'Cumbia pop', 'marama|rombai|agapornis');
hint('Reggaetón', 'RKT', 'l gante|l gante keloke|callejero fino|la joaqui|kaleb di masi|dj alan gomez');
hint('Trap y Urbano', 'Trap argentino', 'duki|ysy a|neo pistea|modo diablo|lucho ssj');
hint('Rock', 'Rock nacional', 'soda stereo|gustavo cerati|cerati|charly garcia|luis alberto spinetta|spinetta|fito paez|andres calamaro|los redondos|patricio rey y sus redonditos de ricota|patricio rey|indio solari|el indio solari|los piojos|la renga|divididos|sumo|las pelotas|los rodriguez|sui generis|seru giran|virus|los abuelos de la nada|los enanitos verdes|enanitos verdes|los fabulosos cadillacs|los autenticos decadentes|bersuit vergarabat|la bersuit|attaque 77|babasonicos|catupecu machu|ciro y los persas|callejeros|no te va gustar|la vela puerca|las pastillas del abuelo|la beriso|guasones|viejas locas|intoxicados|pity alvarez|ratones paranoicos|los ratones paranoicos|juanse|los caballeros de la quema|los violadores|don osvaldo|el bordo|salta la banca|pappo|pappo s blues|riff|memphis la blusera|vox dei|almendra|pescado rabioso|invisible|manal|los gatos|miguel mateos|zas|git|g i t|la portuaria|leon gieco|david lebon|pedro aznar|miguel abuelo|estelares|el cuarteto de nos|cuarteto de nos|airbag|turf|los tipitos|arbol|kapanga|la mancha de rolando|el otro yo|eruca sativa|el mato a un policia motorizado|bandalos chinos|la 25|los gardelitos|jovenes pordioseros|la franela');
hint('Reggae', 'Reggae nacional', 'los cafres|nonpalidece|los pericos|dread mar i');
hint('Metal', 'Heavy metal', 'almafuerte|hermetica|rata blanca|v8|horcas|malon');
hint('Folklore', null, 'los nocheros|el chaqueno palavecino|chaqueno palavecino|soledad pastorutti|la sole|mercedes sosa|atahualpa yupanqui|los chalchaleros|horacio guarany|jorge rojas|los tekis|los huayra|peteco carabajal|los carabajal|duo coplanacu|raly barrionuevo|los fronterizos|cafrune|jorge cafrune|los manseros santiaguenos|los alonsitos|sergio galleguillo|el indio lucio rojas|lucio rojas|lazaro caballero|los cantores del alba|jose larralde|ariel ramirez|eduardo falu|destino san javier|ahyre|teresa parodi|los hermanos abalos|cuti y roberto carabajal|duo terral');
hint('Folklore', 'Chamamé', 'chango spasiuk|transito cocomarola|raul barboza|antonio tarrago ros|tarrago ros');
hint('Tango', null, 'carlos gardel|gardel|julio sosa|anibal troilo|osvaldo pugliese|juan d arienzo|roberto goyeneche|edmundo rivero|carlos di sarli|adriana varela|francisco canaro|tita merello|alberto castillo|hugo del carril|enrique santos discepolo|susana rinaldi');
hint('Tango', 'Tango nuevo', 'astor piazzolla|piazzolla|quinteto astor piazzolla');
hint('Tango', 'Tango electrónico', 'gotan project|bajofondo|bajofondo tango club');
hint('Electrónica', 'Progressive House', 'hernan cattaneo');
hint('Infantil', null, 'maria elena walsh|canticuenticos|pinon fijo|topa|adriana szusterman|pim pau|panam y circo');
hint('Baladas y Románticas', 'Baladas en español', 'pimpinela|sandro|sergio denis');

const artistKey = (s) => stripAccents(String(s).toLowerCase())
  .replace(/['’‘´`ʼ"]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

const ARTIST_INDEX = new Map();
for (const name of Object.keys(ARTIST_HINTS)) {
  const value = ARTIST_HINTS[name];
  const clean = artistKey(name);
  if (clean !== name) {
    delete ARTIST_HINTS[name];
    ARTIST_HINTS[clean] = value;
  }
  ARTIST_INDEX.set(clean.replace(/ /g, ''), value);
}

/** Género conocido de un artista argentino, o null. En colaboraciones manda el primero. */
function artistHint(artist) {
  if (Array.isArray(artist)) artist = artist[0];
  if (typeof artist !== 'string') return null;
  const find = (name) => ARTIST_INDEX.get(artistKey(name).replace(/ /g, ''));
  let hit = find(artist);
  for (const sep of [/[,;/|(\[]|\s(?:feat|ft|featuring|con|vs|x)\b\.?\s/i, /[,;/|(\[&+]|\s(?:feat|ft|featuring|con|vs|x|y|and|e)\b\.?\s/i]) {
    if (hit) break;
    const first = artist.trim().split(sep)[0];
    if (first && first !== artist) hit = find(first);
  }
  return hit ? { genre: hit[0], sub: hit[1] } : null;
}

module.exports = {
  GENRES,
  ARTIST_HINTS,
  ID3V1,
  normalizeGenre,
  pickGenre,
  artistHint,
  _internals: { INDEX, CONFLICTS, NOT_GENRES },
};
