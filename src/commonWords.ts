/**
 * Common English base forms that are never offered as key words.
 * ponytail: about 1,000 words written by hand, so some easy words slip through ("I know it"
 * removes them for good). For better coverage, swap in the New General Service List
 * (2,809 words, CC BY-SA 4.0: keep the authors' names next to it).
 */
export const COMMON_WORDS = new Set(
  `able about above accept access according account achieve across act action active activity actual
actually add addition additional address adjust advance advantage affect after afternoon again against
age ago agree ahead aim air all allow almost alone along already also alternative although always among
amount analysis and animal another answer any anybody anyone anything anyway anywhere apart appear
application apply approach appropriate area argue argument arm around arrange arrive art article ask
aspect associate assume attach attack attempt attention author available average avoid away baby back
background bad balance ball bank base basic basis be bear beat beautiful because become bed before begin
beginning behavior behaviour behind believe below benefit beside best better between beyond big bill bit
black block blood blue board body book both bother bottom box boy brain branch break brief bring broad
brother build building burn business busy but buy by call can capital car card care careful carefully
carry case catch cause center central centre century certain certainly chain chair challenge chance
change chapter character charge cheap check child choice choose circle city claim class clean clear
clearly close code cold collect collection color colour column combination combine come comfortable
command comment common community company compare comparison complete completely complex complicated
computer concept concern condition confirm connect connection consider consist constant contact contain
content context continue contrast control conversation cook cool copy corner correct correctly cost could
count country couple course cover create cross cry cup current currently customer cut daily damage danger
dangerous dark data date daughter day dead deal death decade decide decision deep define definition degree
deliver demand depend describe description design desire desk despite detail detailed determine develop
developer development device die differ difference different differently difficult difficulty dinner direct
direction directly discover discuss discussion display distance divide document dog dollar door double
doubt down draw dream dress drink drive drop dry due during each early earth ease easily east easy eat
economic edge education effect effective effort eight either electric element eleven else email empty
enable encourage end energy engineer english enjoy enough ensure enter entire entirely entry environment
equal equally error escape especially essential establish etc even evening event eventually ever every
everybody everyone everything everywhere evidence exact exactly examine example excellent except exchange
exercise exist existing expect expensive experience experiment expert explain explanation express extend
extra extremely eye face fact factor fail failure fair fall false familiar family famous far farm fast
father favor favorite fear feature feed feel feeling few field fifth fight figure file fill final finally
find fine finger finish fire firm first fish fit five fix flat floor flow fly focus follow following food
foot for force foreign forest forget form formal former forward four fourth frame free freedom frequent
frequently fresh friend from front full fully function further future gain game garden gas gather general
generally generate get girl give glass global goal gold good government gradually grand great green ground
group grow growth guess guide hair half hand handle hang happen happy hard hardly have head health hear
heart heat heavy height help hence here hide high highly hill history hit hold hole home hope hospital
host hot hotel hour house how however huge human hundred husband idea ideal identify identity if ignore
image imagine immediate immediately impact importance important impossible improve improvement include
including income increase increasingly indeed independent indicate individual industry influence inform
information initial initially input inside instance instead instruction integrate intend interest
interesting internal international internet into introduce introduction involve island issue item its
itself job join judge jump just keep key kid kill kind kitchen know knowledge label lack lady land
language large largely last late later laugh law layer lead leader learn least leave left leg legal length
less lesson let letter level lie life light like likely limit limited line link list listen literature
little live local location logic logical long look lose loss lot loud love low machine main mainly maintain
major make man manage management manager manner manual many map mark market marry mass match material
matter maximum may maybe mean meaning means measure measurement medical medium meet meeting member memory
mention message method middle might mile military milk million mind minimum minor minute miss missing
mistake mix mobile mode model modern modify moment money month more moreover morning most mostly mother
mountain mouth move movement much multiple music must myself name narrow nation national natural naturally
nature near nearby nearly necessarily necessary neck need negative neighbor neither network never
nevertheless new news next nice night nine nobody noise none nor normal normally north nose not note
nothing notice now number object observe obtain obvious obviously occur of off offer office officer often
oil old on once one online only onto open operate operation opinion opportunity opposite option or orange
order ordinary organization organize origin original other otherwise ought our out output outside over
overall own owner package page pain paint pair paper paragraph parent park part particular particularly
partly party pass past path patient pattern pause pay peace people per percent percentage perfect perfectly
perform performance perhaps period permanent permission permit person personal phone photo phrase physical
pick picture piece place plan plane plant plate play player please plenty plus pocket point police policy
political poor popular population position positive possibility possible possibly post potential
potentially power powerful practical practice prefer prepare presence present press pressure pretty
prevent previous previously price primarily primary print private probably problem procedure process
produce product production professional program programmer programming progress project promise proper
properly property propose protect protection prove provide public publish pull purchase pure purpose push
put quality quantity quarter question quick quickly quiet quite race radio rain raise random range rapid
rapidly rare rarely rate rather reach react read reader reading ready real reality realize really reason
reasonable reasonably receive recent recently recognize recommend record red reduce refer reference
reflect regard regular regularly relate related relation relationship relative relatively release relevant
reliable rely remain remember remind remove repeat replace reply report represent request require
requirement research reserve resource respect respond response responsibility responsible rest restaurant
result return reveal review rich ride right ring rise risk river road rock role roll room root rough
roughly round row rule run safe safety same sample save say scale scene school science scientific scientist
sea search season seat second secret section secure security see seek seem select selection self sell send
sense sentence separate separately series serious seriously serve service session set setting settle seven
several shall shape share sharp she ship shirt shoe shoot shop short shot should shoulder shout show shut
sick side sight sign signal significant significantly similar similarly simple simplify simply since sing
single sister sit site situation six size skill skin sky sleep slightly slow slowly small smart smell
smile smooth snow social society soft software soil solution solve some somebody somehow someone something
sometimes somewhat somewhere son song soon sort sound source south space speak special specific
specifically specify speech speed spend split sport spot spread spring square stable staff stage stand
standard star start state statement station status stay step stick still stone stop store story straight
strange strategy street strength stress strong strongly structure student study stuff style subject
success successful successfully such sudden suddenly suffer sufficient suggest suggestion suit suitable
sum summary summer sun supply support suppose sure surface surprise surprising system table take talk tall
target task taste teach teacher team technical technique technology telephone television tell temperature
temporary ten tend term test text than thank that the their them themselves then theory there therefore
these they thick thin thing think third this those though thought thousand three through throughout throw
thus ticket tie tight time tiny tired title to today together tomorrow tonight too tool top topic total
touch tough toward towards town track trade traditional traffic train training transfer translate travel
treat treatment tree trip trouble true truly trust truth try turn twelve twenty twice two type typical
typically under understand understanding unfortunately unique unit university unknown unless unlike until
unusual up update upon upper use used useful useless user usual usually valid valuable value variable
variety various vary version versus very via video view village visit visual voice volume vote wait walk
wall want war warm warn warning wash waste watch water way we weak wear weather web website week weekend
weight welcome well west wet what whatever wheel when whenever where whereas wherever whether which while
white who whole whom whose why wide widely wife wild will willing win wind window winter wish with within
without woman wonder wood word work worker working world worry worse worst worth would write writer writing
wrong yard yeah year yellow yes yesterday yet you young your yourself zero
been being does doing done were was has had did made said went gone taken given seen shown known left
worse children people men women themselves himself herself ourselves`.split(/\s+/)
);
