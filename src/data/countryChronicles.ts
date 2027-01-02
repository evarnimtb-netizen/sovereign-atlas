import type { BookmarkId } from '../types/sim.ts';
import { ASIA_POLITY_BY_KEY, type AsiaRegion } from './asiaPolities.ts';
import { WORLD_POLITY_BY_KEY, type WorldRegion } from './worldPolities.ts';

export interface CountryChronicle {
  /** Evocative 2–3 sentence historical prehistory capturing the realm's economy, governance & strategic position cleanly without jargon boxes. */
  prose: string;
  /** Optional 2–3 inline concept highlights (substring appearing verbatim in prose -> concept tooltip term key) so players can hover/middle-click key words inside the prose if curious! */
  highlights?: Array<{ phrase: string; termKey: string }>;
}

const CHRONICLES_1667: Readonly<Record<string, CountryChronicle>> = {
  venice: {
    prose:
      'From its lagoon shipyards and marble exchanges, the Most Serene Republic still commands Adriatic commerce through seasoned merchant councils, clearing banks, and canal-linked workshops. High urban literacy sustains fine glass, silk, and printing guilds, yet Ottoman pressure at sea tests whether civic wealth can outlast rising territorial crowns.',
    highlights: [
      { phrase: 'clearing banks', termKey: 'bank_reduction' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  genoa: {
    prose:
      'Wedged between steep Ligurian ridges and the Tyrrhenian Sea, Genoa thrives not on farmland but on its famed banking houses, bonded warehouses, and low-tariff port. Merchant oligarchs finance European courts at modest interest, though narrow hinterlands make the republic acutely reliant on uninterrupted maritime access.',
    highlights: [
      { phrase: 'banking houses', termKey: 'bank_reduction' },
      { phrase: 'maritime access', termKey: 'market_access' },
    ],
  },
  dutch: {
    prose:
      'Behind engineered sea-dikes and dense tow-canals, the Seven Provinces enjoy Europe’s deepest commercial credit, busiest North Sea harbors, and highest urban literacy. Republican regents under Johan de Witt favor open trade and wind-powered sawmills, even as jealous royal navies encircle their sea lanes.',
    highlights: [
      { phrase: 'commercial credit', termKey: 'credit_apr' },
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'sea lanes', termKey: 'market_access' },
    ],
  },
  france: {
    prose:
      'At Versailles and Paris, young Louis XIV and Finance Minister Colbert centralize a populous kingdom of rich grain plains, Lyonnais silk looms, and royal academies. Heavy customs duties and royal intendants strengthen the crown’s reach, while marshals stand poised to press France’s weight across every frontier.',
    highlights: [
      { phrase: 'Finance Minister', termKey: 'minister_reduction' },
      { phrase: 'crown’s reach', termKey: 'control' },
    ],
  },
  england: {
    prose:
      'Restored to the Stuart throne after civil war, England pairs parliamentary governance with London’s booming Thames docks, woollen workshops, and expanding merchant exchanges. Rising literacy and skilled Treasury officials steady public credit, positioning the island kingdom to contest Dutch mastery of Atlantic trade.',
    highlights: [
      { phrase: 'parliamentary governance', termKey: 'legitimacy' },
      { phrase: 'public credit', termKey: 'credit_apr' },
    ],
  },
  spain: {
    prose:
      'Beneath the regency of Madrid, the Spanish Monarchy still spans Iberia, Naples, and Flanders, yet neglected roads, noble tax exemptions, and strained treasuries sap its rural heartland. Reforming local administration and reviving Seville and Barcelona’s workshops offers the only sure path back to European preeminence.',
    highlights: [
      { phrase: 'tax exemptions', termKey: 'tax_waste' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  portugal: {
    prose:
      'Fresh from securing independence along the Atlantic coast, Portugal anchors its prosperity in Lisbon’s deepwater quays, bonded warehouses, and chartered merchant houses. Modest inland soils limit agrarian revenue, placing the kingdom’s future on oceanic brokerage, disciplined credit, and careful diplomacy with stronger neighbors.',
    highlights: [
      { phrase: 'bonded warehouses', termKey: 'market_access' },
      { phrase: 'disciplined credit', termKey: 'credit_apr' },
    ],
  },
  austria: {
    prose:
      'From Vienna and Prague, the Habsburg Monarchy rules a mosaic of Alpine duchies, Bohemian workshops, and Danubian estates guarding Central Europe’s southeastern marches. Fragmented provincial privileges blunt imperial tax collection, forcing Emperor Leopold’s ministers to balance frontier defense against slow administrative unification.',
    highlights: [
      { phrase: 'tax collection', termKey: 'effective_tax' },
      { phrase: 'administrative unification', termKey: 'control' },
    ],
  },
  prussia: {
    prose:
      'Across scattered sandy estates from the Rhine to Königsberg, the Great Elector welds Brandenburg-Prussia through a disciplined civil service, punctual taxation, and Berlin’s growing arms foundries. Sparse natural wealth leaves little margin for error, making administrative efficiency and military readiness the twin pillars of survival.',
    highlights: [
      { phrase: 'civil service', termKey: 'bureaucracy' },
      { phrase: 'administrative efficiency', termKey: 'admin_efficiency' },
    ],
  },
  bavaria: {
    prose:
      'Anchored along the upper Danube and Alpine foothills, Catholic Bavaria blends fertile river valleys with Munich’s courtly patronage and quiet guild craft. Wedged between Habsburg Vienna and ambitious German rivals, the Electorate relies on steady fiscal stewardship and road links to expand its modest prosperity.',
    highlights: [
      { phrase: 'road links', termKey: 'proximity' },
      { phrase: 'prosperity', termKey: 'sol' },
    ],
  },
  saxony: {
    prose:
      'Rich in Erzgebirge ore, educated townsfolk, and Dresden’s lively textile and tool workshops, Saxony stands as an industrious crossroads of central Germany. High urban literacy and university scholars nurture early craft innovation, though exposed plains demand shrewd alliances amid rival northern crowns.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'craft innovation', termKey: 'qual_ratio' },
    ],
  },
  sweden: {
    prose:
      'Mastering Baltic sea lanes from Stockholm’s busy dockyards, Sweden punches far above its sparse northern population through high-grade iron mines, royal foundries, and an unusually efficient bureaucracy. Maintaining garrisoned Baltic provinces strains the treasury unless exports of bar iron and timber stay flowing.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'bureaucracy', termKey: 'bureaucracy' },
    ],
  },
  denmark: {
    prose:
      'Straddling the Sound between the North Sea and the Baltic, Denmark-Norway commands lucrative maritime tolls from Copenhagen’s fortified harbor and merchant warehouses. Newly consolidated royal administration and literate port towns give the crown reliable revenue, even as Swedish dominance across the water looms close.',
    highlights: [
      { phrase: 'maritime tolls', termKey: 'effective_tax' },
      { phrase: 'royal administration', termKey: 'admin_efficiency' },
    ],
  },
  poland: {
    prose:
      'The vast Polish-Lithuanian Commonwealth feeds Western Europe with Vistula grain floated down from noble estates, yet magnate veto power leaves royal coffers thin and provincial governance decentralized. Reclaiming effective state control before predatory neighbors close in is the supreme trial of Warsaw’s parliament.',
    highlights: [
      { phrase: 'royal coffers', termKey: 'tax_waste' },
      { phrase: 'state control', termKey: 'control' },
    ],
  },
  russia: {
    prose:
      'Stretching from Moscow’s timbered fortresses across endless steppe and forest rivers, the Tsardom holds immense manpower and fertile black-earth frontiers still largely untapped. Low rural literacy and vast overland distances hamper tax collection, inviting bold state-led reform to connect distant provinces and open warm seas.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'overland distances', termKey: 'proximity' },
    ],
  },
  ottoman: {
    prose:
      'From Constantinople’s bustling Golden Horn docks and covered bazaars, the Sublime Porte governs Europe’s largest imperial market across the Balkans and Anatolia. Energetic Köprülü viziers restore fiscal order and army discipline, though holding sprawling frontier provinces demands steady supply lines and modernizing workshops.',
    highlights: [
      { phrase: 'imperial market', termKey: 'market_access' },
      { phrase: 'supply lines', termKey: 'supply_health' },
    ],
  },
  papal: {
    prose:
      'Seated in Rome amid ancient universities, chanceries, and charitable hospitals, the Papal States blend spiritual diplomacy with central Italian agrarian estates and urban craft. Limited industrial scale keeps public revenues modest, leaving stability tied to administrative order and balanced Italian politics.',
    highlights: [
      { phrase: 'chanceries', termKey: 'bureaucracy' },
      { phrase: 'administrative order', termKey: 'admin_efficiency' },
    ],
  },
  savoy: {
    prose:
      'Guarding the strategic Alpine passes from fortified Turin, the Duchy of Savoy balances between French armies to the west and Habsburg Lombardy to the east. Tight ducal finances, disciplined garrisons, and cautious road building give this compact principality leverage far beyond its size.',
    highlights: [
      { phrase: 'road building', termKey: 'infra_balance' },
      { phrase: 'ducal finances', termKey: 'effective_tax' },
    ],
  },
  switzerland: {
    prose:
      'Sheltered by Alpine valleys and governed by federated cantonal assemblies, the Swiss Confederacy cultivates high literacy, precision watchmaking, and cautious Zurich and Basel banking houses. Neutrality and modest tax burdens sustain quiet prosperity, provided trade corridors across mountain passes remain open.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'banking houses', termKey: 'bank_reduction' },
    ],
  },
  ragusa: {
    prose:
      'Perched behind limestone sea-walls on the Dalmatian coast, the Republic of Ragusa prospers as an agile neutral entrepôt bridging Ottoman Balkan caravans with Italian ports. Sharp diplomacy, disciplined civil registers, and low customs tariffs allow a single-city republic to thrive among empires.',
    highlights: [
      { phrase: 'civil registers', termKey: 'admin_efficiency' },
      { phrase: 'entrepôt', termKey: 'market_access' },
    ],
  },
  hamburg: {
    prose:
      'At the tidal mouth of the Elbe, the Free City of Hamburg channels German timber, grain, and cloth onto Atlantic voyages through its renowned Giro bank and bustling free docks. Patrician merchant governance, strong literacy, and minimal tariffs keep capital flowing into its warehouses.',
    highlights: [
      { phrase: 'Giro bank', termKey: 'bank_reduction' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  lubeck: {
    prose:
      'Once Queen of the Hanseatic League, the Free City of Lübeck still commands rich Baltic warehousing, disciplined civic administration, and skilled maritime brokerage along the Trave. Though Dutch and Swedish rivals contest northern seas, low debt and literate burghers preserve its commercial resilience.',
    highlights: [
      { phrase: 'civic administration', termKey: 'bureaucracy' },
      { phrase: 'low debt', termKey: 'debt_to_gdp' },
    ],
  },
  tuscany: {
    prose:
      'Under Medici patronage, the Grand Duchy of Tuscany pairs Florence’s silk looms, scholarly academies, and banking heritage with the lively free port of Livorno. High urban skills and sound treasury reserves offer a refined foundation for commercial expansion across the Mediterranean.',
    highlights: [
      { phrase: 'banking heritage', termKey: 'bank_reduction' },
      { phrase: 'urban skills', termKey: 'qual_ratio' },
    ],
  },
  frankfurt: {
    prose:
      'Situated where Main river barges meet Europe’s busiest imperial trade fairs, the Free City of Frankfurt flourishes as an inland hub of bill-of-exchange banking, printing presses, and fine craft guilds. Free from coastal risk, its prosperity rests on low commercial friction and open overland roads.',
    highlights: [
      { phrase: 'banking', termKey: 'bank_reduction' },
      { phrase: 'overland roads', termKey: 'infra_balance' },
    ],
  },
  danzig: {
    prose:
      'Guarding the mouth of the Vistula, the Free City of Danzig serves as the Baltic’s grand granary, storing Polish rye in towering brick warehouses before shipping it west. Prosperous merchant councils, skilled artisans, and canal-fed quays thrive whenever regional peace keeps river trade flowing.',
    highlights: [
      { phrase: 'brick warehouses', termKey: 'market_access' },
      { phrase: 'skilled artisans', termKey: 'qual_ratio' },
    ],
  },
  lucca: {
    prose:
      'Ringed by broad Renaissance ramparts in northern Tuscany, the compact Republic of Lucca preserves its independence through celebrated silk weaving, nimble merchant banks, and frugal civic rule. High literacy and specialized guilds generate enviable per-capita wealth despite tiny territory.',
    highlights: [
      { phrase: 'merchant banks', termKey: 'bank_reduction' },
      { phrase: 'per-capita wealth', termKey: 'gdp_per_capita' },
    ],
  },
  geneva: {
    prose:
      'At the outlet of Lake Léman, the Republic of Geneva unites Europe’s highest urban literacy with renowned horology guilds, printing houses, and international private banking. Governed by austere republican councils, its prosperity grows from intellectual capital and spotless credit rather than broad acres.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'spotless credit', termKey: 'credit_apr' },
    ],
  },
  malta: {
    prose:
      'Carved from honey-colored limestone at the waist of the Mediterranean, the Knights of Malta guard Valletta’s deep fortified harbor with disciplined garrisons, naval arsenals, and famed hospitals. Relying on sea imports for grain, the Order’s strength lies in maritime reach and formidable coastal defenses.',
    highlights: [
      { phrase: 'maritime reach', termKey: 'supply_health' },
      { phrase: 'sea imports', termKey: 'market_access' },
    ],
  },
  // ---- Asian Polities (1667) ----
  qing: {
    prose:
      'Under the young Kangxi Emperor, the Great Qing Empire consolidates China’s fertile river basins, Grand Canal grain barges, and thriving Jiangnan silk and porcelain workshops. Restoring coastal maritime trade and balancing Manchu banners with scholar-official administration will decide whether imperial revenue matches the realm’s vast scale.',
    highlights: [
      { phrase: 'maritime trade', termKey: 'market_access' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  pingnan: {
    prose:
      'From Canton’s deep Pearl River quays and bonded merchant warehouses, the Pingnan Feudatory commands southern China’s busiest maritime gateway to Southeast Asia and the Indian Ocean. Prosperous artisan guilds and port tariffs sustain strong finances, though delicate politics with Beijing shadow every move.',
    highlights: [
      { phrase: 'port tariffs', termKey: 'effective_tax' },
      { phrase: 'maritime gateway', termKey: 'market_access' },
    ],
  },
  jingnan: {
    prose:
      'Anchored at Fuzhou’s timbered shipyards and terraced tea valleys, the Jingnan Feudatory pairs coastal shipping with skilled rural craft. Tightly hemmed by mountains inland, its prosperity depends on keeping coastal docks open and balancing tributary obligations with regional autonomy.',
    highlights: [
      { phrase: 'coastal docks', termKey: 'market_access' },
      { phrase: 'regional autonomy', termKey: 'control' },
    ],
  },
  wu_zhou: {
    prose:
      'Ruling Yunnan’s copper mines and highland caravan passes from Kunming, Wu Sangui’s Pingxi Feudatory guards the Qing Empire’s rugged southwestern frontier. Mineral wealth and battle-hardened garrisons give the court potent leverage, provided mountain roads and grain supplies hold.',
    highlights: [
      { phrase: 'mountain roads', termKey: 'proximity' },
      { phrase: 'grain supplies', termKey: 'sol' },
    ],
  },
  tungning: {
    prose:
      'Across the Taiwan Strait at Tainan, the Kingdom of Tungning sustains Ming loyalist fleets, thriving sugar plantations, and maritime merchant networks linking Fujian, Nagasaki, and Manila. Naval discipline and low-tariff trade keep coffers resilient against continental blockade.',
    highlights: [
      { phrase: 'low-tariff trade', termKey: 'market_access' },
      { phrase: 'Naval discipline', termKey: 'supply_health' },
    ],
  },
  tokugawa: {
    prose:
      'From Edo’s castle wards and Osaka’s famed rice exchanges, the Tokugawa Shogunate presides over high urban literacy, disciplined domain roads, and flourishing artisan guilds. Controlled foreign trade through Nagasaki and domestic merchant credit offer a sturdy springboard whenever the realm chooses wider maritime engagement.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'merchant credit', termKey: 'bank_reduction' },
    ],
  },
  joseon: {
    prose:
      'Centered on Hanyang and the port of Busan, Joseon Korea combines Confucian scholarly academies and unusually broad literacy with terraced rice basins and northern ironworks. Reforming conservative tax exemptions and expanding coastal warehousing can unlock steady commercial growth.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'tax exemptions', termKey: 'tax_waste' },
    ],
  },
  mughal: {
    prose:
      'At the height of its territorial expanse under Aurangzeb, the Mughal Empire commands Delhi’s imperial treasury, Gujarat’s cotton looms, and Surat’s bustling Indian Ocean shipyards. Managing distant Deccan campaigns without straining provincial tax collection and rural living standards is the court’s supreme test.',
    highlights: [
      { phrase: 'tax collection', termKey: 'effective_tax' },
      { phrase: 'living standards', termKey: 'sol' },
    ],
  },
  maratha: {
    prose:
      'From the hill forts of Pune and Konkan ports near Bombay, Chhatrapati Shivaji’s Maratha Confederacy pairs agile cavalry and disciplined revenue officers with growing coastal commerce. Consolidating Deccan estates and expanding urban workshops equips the realm to challenge imperial hegemony.',
    highlights: [
      { phrase: 'revenue officers', termKey: 'admin_efficiency' },
      { phrase: 'coastal commerce', termKey: 'market_access' },
    ],
  },
  bengal: {
    prose:
      'Straddling the fertile Ganges delta and Calcutta’s riverine quays, Bengal produces the finest muslins, indigo, and rice surpluses on the Indian Ocean littoral. Deep artisanal skill and river transport drive formidable trade revenues whenever port access stays open.',
    highlights: [
      { phrase: 'river transport', termKey: 'market_access' },
      { phrase: 'trade revenues', termKey: 'effective_tax' },
    ],
  },
  mysore: {
    prose:
      'Seated on the fertile Kaveri plateau, the Kingdom of Mysore blends fortified highland citadels with irrigated agriculture, ironworking, and growing southern trade links. Investing in state administration and manufacturing positions Mysore as a decisive power in southern India.',
    highlights: [
      { phrase: 'state administration', termKey: 'bureaucracy' },
      { phrase: 'trade links', termKey: 'market_access' },
    ],
  },
  golconda: {
    prose:
      'Famed across Eurasia for Hyderabad’s gem markets, fine chintz textiles, and coastal Coromandel brokerage, the Sultanate of Golconda enjoys strong mercantile wealth and disciplined finance. Fortifying its northern frontiers is essential to safeguard prosperous trade corridors.',
    highlights: [
      { phrase: 'mercantile wealth', termKey: 'bank_reduction' },
      { phrase: 'trade corridors', termKey: 'market_access' },
    ],
  },
  tanjore: {
    prose:
      'Anchor of the fertile Kaveri delta and Madras’s busy coastal factories, the Thanjavur court pairs literate temple-town craftspeople with thriving Bay of Bengal shipping. Open maritime tariffs and specialized weavers keep per-capita output high.',
    highlights: [
      { phrase: 'shipping', termKey: 'market_access' },
      { phrase: 'literate', termKey: 'literacy' },
    ],
  },
  sikh: {
    prose:
      'Rooted in the fertile five-river plains of Lahore and Punjab, the rising Sikh Misls unite resilient peasant cultivators with disciplined martial fraternities along the overland caravan corridor. Turning agrarian plenty into organized statecraft promises lasting regional strength.',
    highlights: [
      { phrase: 'caravan corridor', termKey: 'proximity' },
      { phrase: 'statecraft', termKey: 'control' },
    ],
  },
  safavid: {
    prose:
      'From Isfahan’s vaulted bazaars and silk ateliers, Safavid Persia bridges Mediterranean, Russian, and Indian Ocean trade across the Iranian plateau. Steady caravan roads, guild craftsmanship, and fiscal reform are vital to balance nomadic frontier levies against court expenses.',
    highlights: [
      { phrase: 'caravan roads', termKey: 'proximity' },
      { phrase: 'fiscal reform', termKey: 'effective_tax' },
    ],
  },
  oman: {
    prose:
      'Guarding the Strait of Hormuz from Muscat’s fortified harbor, the Imamate of Oman commands nimble ocean dhows linking Persian Gulf pearls, East African ivory, and Indian cottons. Maritime access and low customs duties turn a compact coast into an Indian Ocean power.',
    highlights: [
      { phrase: 'Maritime access', termKey: 'market_access' },
      { phrase: 'low customs', termKey: 'effective_tax' },
    ],
  },
  ayutthaya: {
    prose:
      'From Chao Phraya river quays at Bangkok and Ayutthaya, King Narai’s court prospers as mainland Southeast Asia’s cosmopolitan entrepôt, welcoming Chinese junks, Persian merchants, and European factors alike. Sound rice harvests and royal trade monopolies underwrite an ambitious, literate state.',
    highlights: [
      { phrase: 'entrepôt', termKey: 'market_access' },
      { phrase: 'literate', termKey: 'literacy' },
    ],
  },
  dai_viet_trinh: {
    prose:
      'Centered on Hanoi and the densely farmed Red River Delta, Đại Việt (Trịnh) sustains high rural population density, scholarly civil examinations, and disciplined border armies. Expanding craft workshops and resolving the long division with the southern Nguyễn lords defines the realm’s destiny.',
    highlights: [
      { phrase: 'civil examinations', termKey: 'bureaucracy' },
      { phrase: 'rural population', termKey: 'sol' },
    ],
  },
  dai_viet_nguyen: {
    prose:
      'From Hue’s imperial citadel and Saigon’s thriving Mekong Delta harbors, the Nguyễn lords cultivate open maritime trade, sugar and silk exports, and fertile frontier settlement. Agile coastal shipping offsets a smaller northern tax base.',
    highlights: [
      { phrase: 'maritime trade', termKey: 'market_access' },
      { phrase: 'tax base', termKey: 'effective_tax' },
    ],
  },
  toungoo: {
    prose:
      'Commanding the Irrawaddy valley from Ava to Pegu’s teak shipyards, Toungoo Burma pairs rich rice plains and precious ruby mines with riverine logistics. Consolidating highland Shan tributaries and coastal trade keeps imperial armies well supplied.',
    highlights: [
      { phrase: 'riverine logistics', termKey: 'proximity' },
      { phrase: 'well supplied', termKey: 'supply_health' },
    ],
  },
  aceh: {
    prose:
      'At the northern threshold of the Strait of Malacca, the Sultanate of Aceh commands pepper harvests, tin exports, and deep maritime diplomacy across the Indian Ocean. Guarding sea lanes and port revenues preserves independence against rival fleets.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'port revenues', termKey: 'effective_tax' },
    ],
  },
  banten: {
    prose:
      'Facing the Sunda Strait from Batavia and western Java’s spice ports, Banten thrives on pepper brokerage, cosmopolitan shipping, and fertile volcanic soils. Investing harbor profits into workshops and defenses secures Java’s richest maritime crossroads.',
    highlights: [
      { phrase: 'harbor profits', termKey: 'market_access' },
      { phrase: 'defenses', termKey: 'supply_health' },
    ],
  },
  johor: {
    prose:
      'Astraddle the Strait of Malacca, the Sultanate of Johor channels spice, tin, and China-bound silk through bustling entrepôts. Low tariffs and agile coastal fleets give this maritime kingdom influence across the archipelago.',
    highlights: [
      { phrase: 'Low tariffs', termKey: 'market_access' },
      { phrase: 'coastal fleets', termKey: 'supply_health' },
    ],
  },
  mataram: {
    prose:
      'Anchored in central Java’s volcanic rice terraces around Yogyakarta, the Sultanate of Mataram commands the archipelago’s deepest agrarian manpower and artisan traditions. Linking inland estates to coastal ports unlocks balanced domestic prosperity.',
    highlights: [
      { phrase: 'manpower', termKey: 'sol' },
      { phrase: 'coastal ports', termKey: 'market_access' },
    ],
  },
  manila: {
    prose:
      'Built around Manila’s deep sheltered bay, the Captaincy links trans-Pacific silver shipments with Chinese silk, Philippine timber, and Southeast Asian spices. Strong port docks and customs brokerage make it East Asia’s premier silver-for-silk clearinghouse.',
    highlights: [
      { phrase: 'port docks', termKey: 'market_access' },
      { phrase: 'brokerage', termKey: 'bank_reduction' },
    ],
  },
  bukhara: {
    prose:
      'Seated along the oasis gardens of the Zeravshan, the Khanate of Bukhara commands the western Silk Road’s famed madrasas, cotton textiles, and caravan warehouses. Maintaining overland transit and irrigated farmland sustains prosperity across Transoxiana.',
    highlights: [
      { phrase: 'overland transit', termKey: 'proximity' },
      { phrase: 'caravan warehouses', termKey: 'market_access' },
    ],
  },
  kazakh: {
    prose:
      'Spanning the vast Kazakh Steppe from Turkestan to the Irtysh, the Kazakh Khanate commands swift cavalry, livestock herds, and northern caravan trails. Organizing oasis trade hubs and border defense protects steppe autonomy against expanding empires.',
    highlights: [
      { phrase: 'caravan trails', termKey: 'proximity' },
      { phrase: 'border defense', termKey: 'control' },
    ],
  },
  zunghar: {
    prose:
      'From the Ili Valley at Ghulja, the Zunghar Khanate welds Oirat cavalry with oasis agriculture, ironworking, and Trans-Eurasian caravan brokerage. Balancing steppe mobility with steady workshop production fuels its Central Asian ascent.',
    highlights: [
      { phrase: 'caravan brokerage', termKey: 'market_access' },
      { phrase: 'workshop production', termKey: 'qual_ratio' },
    ],
  },
  tibet: {
    prose:
      'High atop the Tibetan Plateau at Lhasa, the Ganden Phodrang unites monastic scholarship, wool and salt caravans, and Himalayan pass trade. Careful diplomacy and reliable mountain supply routes sustain stability across lofty valleys.',
    highlights: [
      { phrase: 'pass trade', termKey: 'proximity' },
      { phrase: 'scholarship', termKey: 'literacy' },
    ],
  },
  // ---- Global Headline Polities: Africa, Americas & Oceania (1667) ----
  morocco: {
    prose:
      'Uniting Fez’s scholarly madrasas with Marrakesh’s caravan gates and Atlantic corsair harbors, the Alaouite Sultanate bridges Mediterranean diplomacy with trans-Saharan gold and salt trade. Disciplined royal administration and fortified ports shield the Maghreb against European pressure.',
    highlights: [
      { phrase: 'caravan gates', termKey: 'proximity' },
      { phrase: 'royal administration', termKey: 'admin_efficiency' },
    ],
  },
  egypt: {
    prose:
      'Anchored by Cairo’s dense artisanal bazaars and Alexandria’s grain quays, Egypt turns annual Nile floods into the eastern Mediterranean’s richest agrarian and transit economy. Restoring central tax discipline lets the delta’s commerce finance fleets and workshops alike.',
    highlights: [
      { phrase: 'transit economy', termKey: 'market_access' },
      { phrase: 'tax discipline', termKey: 'effective_tax' },
    ],
  },
  ethiopia: {
    prose:
      'From the stone castles of Gondar atop the misty Abyssinian plateau, the Ethiopian Empire preserves ancient Christian literacy, fertile highland estates, and formidable natural ramparts. Opening Red Sea caravan links through Massawa multiplies trade without surrendering mountain sovereignty.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'caravan links', termKey: 'market_access' },
    ],
  },
  ashanti: {
    prose:
      'Rising from the gold-bearing forests around Kumasi, the Ashanti Confederacy welds disciplined stools, royal roads, and coastal brokers into West Africa’s most cohesive inland state. Turning bullion revenues into arms foundries and literacy keeps both rivals and Atlantic forts in check.',
    highlights: [
      { phrase: 'royal roads', termKey: 'proximity' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  kongo: {
    prose:
      'Seated above the lower Congo basin at Mbanza Kongo, the Kingdom blends raffia-cloth ateliers, provincial governance, and longstanding Atlantic diplomacy. Guarding harbor access and curbing internal factionalism secures the realm’s trade and independence.',
    highlights: [
      { phrase: 'provincial governance', termKey: 'control' },
      { phrase: 'harbor access', termKey: 'market_access' },
    ],
  },
  zanzibar: {
    prose:
      'Blessed with sheltered monsoon roadsteads facing the East African mainland, Zanzibar exchanges ivory, cloves, and timber with Omani dhows, Indian bankers, and Arabian ports. Low tariffs and maritime brokerage turn a compact island into the Indian Ocean’s gateway.',
    highlights: [
      { phrase: 'Low tariffs', termKey: 'market_access' },
      { phrase: 'brokerage', termKey: 'bank_reduction' },
    ],
  },
  new_spain: {
    prose:
      'Centered on Mexico City’s highland plateau, the Viceroyalty of New Spain anchors silver mines, textile obrajes, and twin oceanic fleets sailing from Veracruz and Acapulco. Streamlining colonial roads and urban education unlocks formidable industrial scale.',
    highlights: [
      { phrase: 'oceanic fleets', termKey: 'market_access' },
      { phrase: 'colonial roads', termKey: 'proximity' },
    ],
  },
  new_france: {
    prose:
      'Perched atop Cap Diamant above the St. Lawrence narrows, New France links vast Great Lakes fur rivers with Quebec’s fortified quays and Montreal’s trading posts. Sparse winter settlements reward disciplined river logistics and resilient indigenous alliances.',
    highlights: [
      { phrase: 'river logistics', termKey: 'proximity' },
      { phrase: 'trading posts', termKey: 'market_access' },
    ],
  },
  iroquois: {
    prose:
      'Uniting the Five Nations under the Great Law of Peace across the Finger Lakes, the Haudenosaunee Confederacy combines fertile maize towns with shrewd diplomacy astride the Mohawk trade corridor. Balancing rival European colonies turns compact territory into commanding regional leverage.',
    highlights: [
      { phrase: 'Great Law of Peace', termKey: 'legitimacy' },
      { phrase: 'trade corridor', termKey: 'market_access' },
    ],
  },
  cherokee: {
    prose:
      'Nestled among the southern Appalachian valleys, the Cherokee Nation sustains prosperous riverine towns, council governance, and expanding overland trade across the Piedmont frontier. Protecting highland autonomy while investing in literacy lays sturdy groundwork for modernization.',
    highlights: [
      { phrase: 'council governance', termKey: 'legitimacy' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  peru: {
    prose:
      'From Lima’s walled Pacific harbor to Cusco’s highland terraces and Andean silver veins, the Viceroyalty of Peru rests on rich mining wealth and ancient mountain road networks. Lowering internal freight friction unites coast and sierra into a balanced imperial economy.',
    highlights: [
      { phrase: 'road networks', termKey: 'proximity' },
      { phrase: 'freight friction', termKey: 'market_access' },
    ],
  },
  rio_de_janeiro: {
    prose:
      'Framed by Guanabara Bay’s deep natural harbor, Rio de Janeiro channels Brazilian sugar, timber, and inland mineral wealth across the South Atlantic. Expanding dockyards, coastal shipping, and urban credit prepares the colony to eclipse older Iberian centers.',
    highlights: [
      { phrase: 'natural harbor', termKey: 'market_access' },
      { phrase: 'urban credit', termKey: 'credit_apr' },
    ],
  },
  chile: {
    prose:
      'Stretched along fertile central valleys between the high Andes and Pacific rollers, Chile pairs dependable wheat surpluses with copper deposits and brisk coastal ports at Valparaíso. Tight civic administration turns a slender geography into South America’s steadiest economy.',
    highlights: [
      { phrase: 'coastal ports', termKey: 'market_access' },
      { phrase: 'civic administration', termKey: 'admin_efficiency' },
    ],
  },
  rio_de_la_plata: {
    prose:
      'Guarding the wide muddy estuary of the Río de la Plata, Buenos Aires feeds vast grassy pampas through riverine hides, grain, and Atlantic trade. Building reliable customs revenues and overland routes inland unlocks the basin’s sweeping potential.',
    highlights: [
      { phrase: 'Atlantic trade', termKey: 'market_access' },
      { phrase: 'customs revenues', termKey: 'effective_tax' },
    ],
  },
  hawaii: {
    prose:
      'Commanding the central crossroads of the North Pacific, the Hawaiian islands combine irrigated taro terraces, skilled oceanic navigators, and deep volcanic anchorages. Disciplined chiefdom unity positions the archipelago as the ocean’s premier refitting and trade hub.',
    highlights: [
      { phrase: 'trade hub', termKey: 'market_access' },
      { phrase: 'unity', termKey: 'control' },
    ],
  },
  tahiti: {
    prose:
      'At the heart of Polynesia’s Society Islands, Tahiti pairs fertile volcanic valleys with renowned voyaging canoes and refined ceremonial statecraft. Open reef harbors and maritime trade link distant archipelagos across the South Pacific.',
    highlights: [
      { phrase: 'reef harbors', termKey: 'market_access' },
      { phrase: 'statecraft', termKey: 'legitimacy' },
    ],
  },
  fiji_bau: {
    prose:
      'Anchored by the chiefly islet of Bau, Fiji commands high-island agriculture, skilled twin-hull canoe builders, and the strategic maritime junction between Melanesia and Tonga. Expanding coastal commerce turns island diplomacy into regional hegemony.',
    highlights: [
      { phrase: 'coastal commerce', termKey: 'market_access' },
      { phrase: 'regional hegemony', termKey: 'control' },
    ],
  },
  ngapuhi: {
    prose:
      'Dominating the sheltered bays of northern Aotearoa, Ngāpuhi blends thriving kūmara cultivation, fortified hilltop pā, and early maritime trade along the Tasman approaches. Disciplined leadership and literacy open swift paths to regional strength.',
    highlights: [
      { phrase: 'maritime trade', termKey: 'market_access' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
};

const CHRONICLES_1836: Readonly<Record<string, CountryChronicle>> = {
  venice: {
    prose:
      'Within the Kingdom of Lombardy-Venetia, Venice adapts its lagoon docks, clearing banks, and renowned glass and textile ateliers to steamship trade across the Adriatic. Educated townsfolk and deep mercantile capital remain formidable assets as northern rail corridors begin linking the Po Valley.',
    highlights: [
      { phrase: 'clearing banks', termKey: 'bank_reduction' },
      { phrase: 'rail corridors', termKey: 'infra_balance' },
    ],
  },
  genoa: {
    prose:
      'As steam packets quicken Mediterranean voyages, the Duchy of Genoa leverages its storied credit houses, deep port basins, and low-duty warehousing into northern Italy’s commercial gateway. Expanding coastal rail links into Piedmont can turn banking liquidity into full-scale manufacturing.',
    highlights: [
      { phrase: 'credit houses', termKey: 'credit_apr' },
      { phrase: 'rail links', termKey: 'market_access' },
    ],
  },
  dutch: {
    prose:
      'Reconstituted as a constitutional kingdom, the Netherlands combines Amsterdam’s global clearing houses and Rotterdam’s steam-era docks with educated citizens and dense canal networks. Low borrowing costs and open trade foster steady prosperity, even as coal-rich neighbors race ahead in heavy industry.',
    highlights: [
      { phrase: 'borrowing costs', termKey: 'credit_apr' },
      { phrase: 'prosperity', termKey: 'sol' },
    ],
  },
  france: {
    prose:
      'Under Louis-Philippe’s July Monarchy, France balances booming textile mills, Parisian finance, and expanding rail surveys against restless urban artisans and rural conservatism. Skilled ministers and rising literacy fuel steady industrial growth, while constitutional politics demand careful management of public legitimacy.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'public legitimacy', termKey: 'legitimacy' },
    ],
  },
  england: {
    prose:
      'First to harness deep coal seams, Bessemer-bound ironworks, power looms, and trunk railways, the United Kingdom stands as the workshop and clearinghouse of the world. London’s banks and parliamentary stability deliver cheap sovereign credit, challenging ministers to keep wages, trade, and global logistics ahead of rising rivals.',
    highlights: [
      { phrase: 'trunk railways', termKey: 'infra_balance' },
      { phrase: 'sovereign credit', termKey: 'credit_apr' },
    ],
  },
  spain: {
    prose:
      'Shaken by dynastic strife and colonial loss, Spain enters the Victorian era with fertile plains and emerging Catalan cotton mills held back by rugged terrain and strained state finances. Extending rail infrastructure and curbing tax leakage are vital to awaken Iberian industry.',
    highlights: [
      { phrase: 'rail infrastructure', termKey: 'market_access' },
      { phrase: 'tax leakage', termKey: 'tax_waste' },
    ],
  },
  portugal: {
    prose:
      'Emerging from constitutional civil war, Portugal rebuilds through Lisbon and Porto’s Atlantic quays, liberalized trade policies, and cautious fiscal reform. Modest coal reserves steer the kingdom toward maritime commerce, wine and textile exports, and steady improvements in public education.',
    highlights: [
      { phrase: 'fiscal reform', termKey: 'effective_tax' },
      { phrase: 'education', termKey: 'literacy' },
    ],
  },
  austria: {
    prose:
      'Guided by Chancellor Metternich’s conservative diplomacy, the Austrian Empire presides over Bohemian textile towns, Alpine ironworks, and vast Danubian farmland under one imperial crown. Rising nationalist ferment and uneven provincial development test whether Vienna can modernize its railways without fracturing imperial control.',
    highlights: [
      { phrase: 'nationalist ferment', termKey: 'turmoil_premium' },
      { phrase: 'imperial control', termKey: 'control' },
    ],
  },
  prussia: {
    prose:
      'Armed with Europe’s highest public literacy, Ruhr and Silesian coalfields, and a disciplined civil service, the Kingdom of Prussia leads German economic integration through early railways and steel foundries. Efficient taxation and skilled engineers poise Berlin to reshape the continent’s balance of power.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'skilled engineers', termKey: 'qual_ratio' },
    ],
  },
  bavaria: {
    prose:
      'A proud constitutional kingdom along the Danube, Bavaria pairs productive agriculture and Munich’s polytechnic schools with early southern German railways. Surrounded by Austrian and Prussian giants, its security depends on educated crafts, solvent credit, and deft trade diplomacy.',
    highlights: [
      { phrase: 'polytechnic schools', termKey: 'qual_ratio' },
      { phrase: 'solvent credit', termKey: 'credit_apr' },
    ],
  },
  saxony: {
    prose:
      'Dense with coal pits, mechanized textile mills, and engineering academies around Dresden and Leipzig, Saxony is among Central Europe’s earliest industrial powerhouses. High literacy and brisk book-and-machinery exports deliver rising living standards within a compact, well-connected heartland.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'living standards', termKey: 'sol' },
    ],
  },
  sweden: {
    prose:
      'Anchored by world-prized iron ore, vast timber reserves, and a remarkably literate populace, Sweden channels early steam engineering into modern foundries and Baltic shipping. Peaceful borders and clean administration let Stockholm invest directly in railways and industrial growth.',
    highlights: [
      { phrase: 'literate populace', termKey: 'literacy' },
      { phrase: 'clean administration', termKey: 'admin_efficiency' },
    ],
  },
  denmark: {
    prose:
      'Centered on Copenhagen’s strategic straits, Denmark pairs high rural education and thriving dairy and grain exports with busy merchant banking. Navigating German unification pressures to the south while modernizing ports and railways defines the kingdom’s industrial century.',
    highlights: [
      { phrase: 'education', termKey: 'literacy' },
      { phrase: 'merchant banking', termKey: 'bank_reduction' },
    ],
  },
  poland: {
    prose:
      'Rich in Silesian coal, Vistula grain, and proud urban universities from Warsaw to Krakow, Poland seeks to weave its agrarian estates and budding textile towns into a modern industrial market. Strengthening fiscal bureaucracy and trunk rail lines is essential to safeguard sovereignty.',
    highlights: [
      { phrase: 'fiscal bureaucracy', termKey: 'bureaucracy' },
      { phrase: 'rail lines', termKey: 'proximity' },
    ],
  },
  russia: {
    prose:
      'Under Tsar Nicholas I, the Russian Empire commands Europe’s largest standing armies and boundless timber, grain, and Ural mineral wealth, yet serfdom, scarce railways, and low literacy brake industrial takeoff. Closing the technological gulf without igniting domestic unrest is the empire’s defining gamble.',
    highlights: [
      { phrase: 'low literacy', termKey: 'literacy' },
      { phrase: 'domestic unrest', termKey: 'turmoil_premium' },
    ],
  },
  ottoman: {
    prose:
      'At the dawn of the Tanzimat reforms, Sultan Mahmud II’s ministers race to modernize imperial administration, tax assessment, and army logistics from Constantinople across the Balkans and Anatolia. Deep-rooted provincial autonomy and foreign commercial pressures make every institutional reform urgent.',
    highlights: [
      { phrase: 'imperial administration', termKey: 'admin_efficiency' },
      { phrase: 'tax assessment', termKey: 'effective_tax' },
    ],
  },
  papal: {
    prose:
      'Presiding over Rome and the central Italian marches, the Papal States lean on traditional agrarian revenues, historic universities, and careful diplomatic patronage in an era of sweeping liberal nationalism. Without industrial coal or railways, fiscal discipline and urban order remain paramount.',
    highlights: [
      { phrase: 'liberal nationalism', termKey: 'turmoil_premium' },
      { phrase: 'fiscal discipline', termKey: 'debt_to_gdp' },
    ],
  },
  savoy: {
    prose:
      'Now styled the Kingdom of Sardinia-Piedmont, Turin’s modernizing ministers—including a young Count Cavour—champion constitutional reform, Alpine rail tunnels, and industrial workshops. Combining disciplined administration with growing credit, Piedmont stands poised to lead Italy’s economic awakening.',
    highlights: [
      { phrase: 'modernizing ministers', termKey: 'minister_reduction' },
      { phrase: 'growing credit', termKey: 'credit_apr' },
    ],
  },
  switzerland: {
    prose:
      'Backed by Europe’s finest universal schooling, precision machinery, and discreet Alpine banking houses, Switzerland overcomes its lack of coal through high-value engineering and water-powered textile mills. Sound cantonal credit and rail engineering turn mountain geography into enduring prosperity.',
    highlights: [
      { phrase: 'universal schooling', termKey: 'literacy' },
      { phrase: 'banking houses', termKey: 'bank_reduction' },
    ],
  },
  ragusa: {
    prose:
      'Organized as the Dalmatian Circle along the Adriatic coast, the port of Ragusa adapts its maritime trade to steam navigation while linking coastal shipping with Balkan hinterlands. Agile merchant governance and educated townsfolk sustain steady commerce on a slender strip of coast.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'prosperity', termKey: 'gdp_per_capita' },
    ],
  },
  hamburg: {
    prose:
      'Boasting steamship docks, deep merchant banks, and a fiercely independent free-port charter, Hamburg funnels Central Europe’s industrial imports and exports through the Elbe estuary. Elite urban literacy and minimal customs friction turn the city-state into a powerhouse of finance and shipping.',
    highlights: [
      { phrase: 'merchant banks', termKey: 'bank_reduction' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  lubeck: {
    prose:
      'Preserving its free-city charter on the Baltic shore, Lübeck combines educated burgher institutions, disciplined municipal credit, and established northern shipping houses. Linking its venerable warehouses to Germany’s emerging railway web offers a fresh lease on maritime commerce.',
    highlights: [
      { phrase: 'municipal credit', termKey: 'credit_apr' },
      { phrase: 'railway web', termKey: 'infra_balance' },
    ],
  },
  tuscany: {
    prose:
      'Blending Florence’s fine textiles, publishing houses, and banks with Livorno’s bustling steamship harbor, the Grand Duchy of Tuscany enjoys enlightened administration and high urban skills. Sound public finances leave it well positioned to mechanize workshops and extend regional rail lines.',
    highlights: [
      { phrase: 'urban skills', termKey: 'qual_ratio' },
      { phrase: 'enlightened administration', termKey: 'admin_efficiency' },
    ],
  },
  frankfurt: {
    prose:
      'Home to Europe’s premier bond exchanges and a thriving free-city press, Frankfurt turns financial liquidity and central rail junctions into effortless capital formation. Though small in acreage, its low borrowing spreads and skilled clerks exert continental reach.',
    highlights: [
      { phrase: 'financial liquidity', termKey: 'bank_reduction' },
      { phrase: 'skilled clerks', termKey: 'qual_ratio' },
    ],
  },
  danzig: {
    prose:
      'At the Baltic outlet of the Vistula, the Free City of Danzig adapts its historic grain elevators and shipyards for iron hulls and rail-borne hinterland trade. High literacy and free-port brokerage maintain brisk per-capita output between larger northern monarchies.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'per-capita output', termKey: 'gdp_per_capita' },
    ],
  },
  lucca: {
    prose:
      'Behind its tree-lined ramparts, the compact Republic of Lucca pairs renowned silk mills and fine paper crafts with conservative banking and educated citizens. Expanding rail access to Tuscan ports lets this high-skill enclave compete cleanly in an industrializing peninsula.',
    highlights: [
      { phrase: 'rail access', termKey: 'market_access' },
      { phrase: 'educated citizens', termKey: 'qual_ratio' },
    ],
  },
  geneva: {
    prose:
      'A beacon of scientific academies, precision horology, and international clearing banks, Geneva enters the steam age with Europe’s highest literacy and rock-solid sovereign credit. Without heavy ores, its wealth multiplies through human skill, low tax waste, and open continental finance.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'sovereign credit', termKey: 'credit_apr' },
    ],
  },
  malta: {
    prose:
      'Stationed astride the central Mediterranean’s vital steamship corridor, Malta upgrades Valletta’s stone dockyards into a fortified coaling station, naval arsenal, and maritime entrepôt. Dependent on imported food and fuel, its fortunes rise with open sea lanes and disciplined port logistics.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'port logistics', termKey: 'supply_health' },
    ],
  },
  // ---- Asian Polities (1836) ----
  qing: {
    prose:
      'Under the Daoguang Emperor, the Great Qing Empire oversees vast agrarian surpluses, bustling Canton and Shanghai docks, and unmatched craft output—yet rising silver outflows, internal tax friction, and foreign steam fleets challenge imperial administration. Modernizing workshops and coastal defense is the defining test of the age.',
    highlights: [
      { phrase: 'silver outflows', termKey: 'market_access' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  pingnan: {
    prose:
      'As the Liangguang Viceroyalty centered at Canton, southern China’s premier maritime customs hub handles immense tea, silk, and foreign silver exchange. Balancing booming commercial revenue against smugglers and mounting diplomatic pressure tests Viceroy Deng Tingzhen’s administration.',
    highlights: [
      { phrase: 'customs hub', termKey: 'effective_tax' },
      { phrase: 'commercial revenue', termKey: 'market_access' },
    ],
  },
  jingnan: {
    prose:
      'Under the Min-Zhe Viceroyalty at Fuzhou, coastal shipyards, tea hills, and porcelain kilns sustain brisk maritime trade across the East China Sea. Upgrading port defenses and domestic manufactories strengthens Fujian’s strategic sea lanes.',
    highlights: [
      { phrase: 'maritime trade', termKey: 'market_access' },
      { phrase: 'port defenses', termKey: 'supply_health' },
    ],
  },
  wu_zhou: {
    prose:
      'Governed as the Yun-Gui Viceroyalty from Kunming, southwestern China’s mineral-rich highlands supply copper, iron, and overland caravan trade with Burma and Sichuan. Improving mountain roads and local administration unlocks its industrial potential.',
    highlights: [
      { phrase: 'mountain roads', termKey: 'proximity' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  tungning: {
    prose:
      'Administered as Taiwan Prefecture from Tainan, the island pairs fertile sugar and rice estates with bustling strait shipping across to Fujian and Manila. Strengthening harbor warehouses and coastal garrisons preserves prosperity along East Asia’s busiest sea corridor.',
    highlights: [
      { phrase: 'harbor warehouses', termKey: 'market_access' },
      { phrase: 'coastal garrisons', termKey: 'supply_health' },
    ],
  },
  tokugawa: {
    prose:
      'Entering 1836 with unmatched East Asian urban literacy, Osaka’s credit exchanges, and disciplined craft guilds, the Tokugawa Shogunate stands poised for rapid industrialization. Opening commerce and channeling domestic capital into steam workshops can vault Japan ahead of approaching rivals.',
    highlights: [
      { phrase: 'literacy', termKey: 'literacy' },
      { phrase: 'credit exchanges', termKey: 'bank_reduction' },
    ],
  },
  safavid: {
    prose:
      'Under Mohammad Shah Qajar, Persia rebuilds Isfahan and Tehran’s commercial corridors while navigating Russian and British rivalry on opposite borders. Fiscal centralization, artisan textiles, and reliable caravan logistics are vital to preserve sovereignty.',
    highlights: [
      { phrase: 'Fiscal centralization', termKey: 'effective_tax' },
      { phrase: 'caravan logistics', termKey: 'proximity' },
    ],
  },
  sikh: {
    prose:
      'At its zenith under Maharaja Ranjit Singh, the Sikh Empire fields a modernized European-drilled army backed by Punjab’s rich irrigated grain, Lahore’s foundries, and steady treasury reserves. Extending industry and securing diplomatic borders shapes northern India’s balance of power.',
    highlights: [
      { phrase: 'treasury reserves', termKey: 'effective_tax' },
      { phrase: 'industry', termKey: 'qual_ratio' },
    ],
  },
  bengal: {
    prose:
      'Centered on Calcutta’s bustling deepwater docks and Ganges trade networks, British Bengal pairs vast textile and indigo output with steam river packets and growing commercial banking. Managing agrarian living standards alongside rising industrial trade defines its economy.',
    highlights: [
      { phrase: 'commercial banking', termKey: 'bank_reduction' },
      { phrase: 'living standards', termKey: 'sol' },
    ],
  },
  ayutthaya: {
    prose:
      'Under Rama III, Rattanakosin Siam thrives on Bangkok’s busy junk trade, sugar and rice exports, and shrewd statecraft balancing Western envoys with regional neighbors. Investing port profits into education and workshops secures enduring independence.',
    highlights: [
      { phrase: 'port profits', termKey: 'market_access' },
      { phrase: 'education', termKey: 'literacy' },
    ],
  },
  dai_viet_trinh: {
    prose:
      'United under Emperor Minh Mạng’s Nguyễn court, Vietnam pairs Hanoi and Hue’s disciplined civil bureaucracy with fertile Red and Mekong Delta granaries. Centralizing infrastructure and coastal shipping equips the realm for the Age of Steam.',
    highlights: [
      { phrase: 'civil bureaucracy', termKey: 'bureaucracy' },
      { phrase: 'coastal shipping', termKey: 'market_access' },
    ],
  },
  banten: {
    prose:
      'Governed from Batavia’s fortified spice and coffee docks, the Dutch East Indies channels Java’s immense agrarian and plantation wealth into global maritime trade. Expanding port logistics while curbing local unrest remains the colony’s central challenge.',
    highlights: [
      { phrase: 'port logistics', termKey: 'market_access' },
      { phrase: 'local unrest', termKey: 'turmoil_premium' },
    ],
  },
  // ---- Global Headline Polities (1836) ----
  egypt: {
    prose:
      'Under Muhammad Ali Pasha, the Khedivate of Egypt builds cotton monopolies, Alexandria’s steamship yards, and modern state arsenals along the Nile. Balancing rapid industrialization against fiscal strain and Great Power diplomacy defines the realm’s bid for lasting sovereignty.',
    highlights: [
      { phrase: 'steamship yards', termKey: 'market_access' },
      { phrase: 'fiscal strain', termKey: 'debt_to_gdp' },
    ],
  },
  new_spain: {
    prose:
      'Newly independent as the Republic of Mexico, the nation inherits vast silver districts, bustling Veracruz docks, and fertile central valleys—yet fragile public credit and internal regionalism test every reform. Stabilizing fiscal order and extending transport links unlocks North America’s southern powerhouse.',
    highlights: [
      { phrase: 'public credit', termKey: 'credit_apr' },
      { phrase: 'fiscal order', termKey: 'effective_tax' },
    ],
  },
  rio_de_janeiro: {
    prose:
      'Crowned as the Empire of Brazil under young Pedro II, Rio governs a continent-spanning realm fueled by booming coffee estates, deep Atlantic ports, and unified imperial institutions. Expanding coastal shipping, credit banks, and railways binds far-flung provinces into one industrializing market.',
    highlights: [
      { phrase: 'credit banks', termKey: 'bank_reduction' },
      { phrase: 'railways', termKey: 'infra_balance' },
    ],
  },
  rio_de_la_plata: {
    prose:
      'As the Argentine Confederation enters 1836, Buenos Aires channels booming pampas beef and hide exports through the Plate estuary while balancing federalist provinces inland. Investing customs receipts in literacy and transport sets the stage for dramatic late-century growth.',
    highlights: [
      { phrase: 'customs receipts', termKey: 'effective_tax' },
      { phrase: 'literacy', termKey: 'literacy' },
    ],
  },
  new_granada: {
    prose:
      'Following the dissolution of Gran Colombia, the Republic of New Granada relies on Bogotá’s highland institutions, Cartagena’s Caribbean docks, and overland mountain commerce. Bridging rugged cordilleras with improved roads and public schools underpins national cohesion.',
    highlights: [
      { phrase: 'mountain commerce', termKey: 'proximity' },
      { phrase: 'public schools', termKey: 'literacy' },
    ],
  },
  chile: {
    prose:
      'Consolidated under a stable conservative constitution, the Republic of Chile transforms Valparaíso into the South Pacific’s premier port while copper mines and grain valleys fund sound sovereign credit. Fiscal prudence and disciplined administration propel it ahead of neighboring republics.',
    highlights: [
      { phrase: 'sovereign credit', termKey: 'credit_apr' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  peru: {
    prose:
      'Seeking steady footing in the early republican era, Peru balances Callao’s Pacific trade and rich coastal resources against steep Andean logistics and provincial rivalries. Strengthening central treasury control clears the way for railway and educational investment.',
    highlights: [
      { phrase: 'Andean logistics', termKey: 'proximity' },
      { phrase: 'treasury control', termKey: 'effective_tax' },
    ],
  },
};

const REGION_FALLBACK_CHRONICLES: Readonly<Record<AsiaRegion, CountryChronicle>> = {
  middle_east: {
    prose:
      'Crossroads of maritime straits and overland caravan highways, this Middle Eastern realm relies on bazaar guilds, coastal entrepôts, and fiscal stewardship to turn regional trade into enduring state strength.',
    highlights: [
      { phrase: 'caravan highways', termKey: 'proximity' },
      { phrase: 'coastal entrepôts', termKey: 'market_access' },
    ],
  },
  central_asia: {
    prose:
      'Anchored by irrigated oasis cities and Silk Road steppe corridors, this Central Asian polity balances overland caravan brokerage, cavalry mobility, and resilient local crafts to safeguard its autonomy.',
    highlights: [
      { phrase: 'caravan brokerage', termKey: 'market_access' },
      { phrase: 'steppe corridors', termKey: 'proximity' },
    ],
  },
  south_asia: {
    prose:
      'Blessed with fertile monsoon river plains, skilled textile artisans, and Indian Ocean trade connections, this South Asian realm builds wealth through agricultural surplus, urban bazaars, and disciplined administration.',
    highlights: [
      { phrase: 'trade connections', termKey: 'market_access' },
      { phrase: 'administration', termKey: 'admin_efficiency' },
    ],
  },
  east_asia: {
    prose:
      'Sustained by dense agrarian heartlands, literate scholar-officials, and vibrant craft guilds, this East Asian realm balances internal order with maritime commerce and technological adaptation.',
    highlights: [
      { phrase: 'scholar-officials', termKey: 'bureaucracy' },
      { phrase: 'maritime commerce', termKey: 'market_access' },
    ],
  },
  se_asia_mainland: {
    prose:
      'Centered along fertile monsoon river valleys and busy Gulf sea lanes, this Southeast Asian kingdom draws strength from rice granaries, timber yards, and cosmopolitan port brokerage.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'granaries', termKey: 'sol' },
    ],
  },
  se_asia_maritime: {
    prose:
      'Positioned along the spice-rich archipelagic straits, this maritime sultanate thrives on low-duty harbor entrepôts, nimble shipping fleets, and high-value tropical exports.',
    highlights: [
      { phrase: 'harbor entrepôts', termKey: 'market_access' },
      { phrase: 'shipping fleets', termKey: 'supply_health' },
    ],
  },
  siberia: {
    prose:
      'Spanning vast northern rivers, timberlands, and frontier trading posts, this realm turns fur, ore, and overland logistics into steady frontier development.',
    highlights: [
      { phrase: 'overland logistics', termKey: 'proximity' },
      { phrase: 'frontier development', termKey: 'control' },
    ],
  },
};

const WORLD_REGION_FALLBACK_CHRONICLES: Readonly<Record<WorldRegion, CountryChronicle>> = {
  north_africa: {
    prose:
      'Anchored between Mediterranean harbors and trans-Saharan caravan tracks, this North African polity leverages oasis grain, guild workshops, and coastal brokerage to balance regional autonomy and oceanic trade.',
    highlights: [
      { phrase: 'caravan tracks', termKey: 'proximity' },
      { phrase: 'coastal brokerage', termKey: 'market_access' },
    ],
  },
  west_africa: {
    prose:
      'Positioned along goldfields, savanna trade roads, and bustling Guinea coast roadsteads, this West African realm draws strength from disciplined markets, craft ironworking, and resilient regional diplomacy.',
    highlights: [
      { phrase: 'trade roads', termKey: 'proximity' },
      { phrase: 'markets', termKey: 'market_access' },
    ],
  },
  central_africa: {
    prose:
      'Linked by sweeping river highways, mineral plateaus, and dense equatorial forests, this Central African polity relies on regional tribute, copper and cloth guilds, and riverine logistics to unite distant settlements.',
    highlights: [
      { phrase: 'riverine logistics', termKey: 'proximity' },
      { phrase: 'guilds', termKey: 'qual_ratio' },
    ],
  },
  east_africa: {
    prose:
      'Shaped by seasonal monsoon winds, highland citadels, and Swahili stone ports, this East African realm connects interior resources with vibrant Indian Ocean maritime commerce.',
    highlights: [
      { phrase: 'maritime commerce', termKey: 'market_access' },
      { phrase: 'stone ports', termKey: 'supply_health' },
    ],
  },
  southern_africa: {
    prose:
      'Rooted in fertile highland pastures, mineral ridges, and Cape-facing sea lanes, this Southern African realm sustains resilient pastoral and mining communities while safeguarding overland routes.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'overland routes', termKey: 'proximity' },
    ],
  },
  north_america: {
    prose:
      'Spanning fertile river valleys, dense timberlands, and sheltered Atlantic or Pacific bays, this North American polity turns fur, grain, and growing port commerce into durable frontier growth.',
    highlights: [
      { phrase: 'port commerce', termKey: 'market_access' },
      { phrase: 'frontier growth', termKey: 'control' },
    ],
  },
  central_america: {
    prose:
      'Straddling the narrow tropical isthmus between two oceans, this Central American realm thrives on cacao, indigo, highland estates, and strategic inter-oceanic trade passages.',
    highlights: [
      { phrase: 'trade passages', termKey: 'market_access' },
      { phrase: 'highland estates', termKey: 'sol' },
    ],
  },
  caribbean: {
    prose:
      'Seated amid warm trade winds and deep coral harbors, this Caribbean polity depends on sugar and maritime brokerage, keeping customs discipline and open sea lanes central to prosperity.',
    highlights: [
      { phrase: 'sea lanes', termKey: 'market_access' },
      { phrase: 'customs discipline', termKey: 'effective_tax' },
    ],
  },
  andes: {
    prose:
      'Rising across terraced valleys and silver-veined cordilleras, this Andean realm unites high-altitude agriculture, stone road networks, and mineral exports into a resilient mountain economy.',
    highlights: [
      { phrase: 'road networks', termKey: 'proximity' },
      { phrase: 'mineral exports', termKey: 'market_access' },
    ],
  },
  brazil: {
    prose:
      'Extending from lush Atlantic bays into sweeping forested river basins, this Brazilian realm builds wealth through tropical exports, timber yards, and expanding coastal shipping.',
    highlights: [
      { phrase: 'coastal shipping', termKey: 'market_access' },
      { phrase: 'river basins', termKey: 'proximity' },
    ],
  },
  rio_de_la_plata: {
    prose:
      'Positioned along wide navigable estuaries and rich temperate plains, this Platine polity converts livestock, grain surpluses, and riverine trade into rising commercial vigor.',
    highlights: [
      { phrase: 'riverine trade', termKey: 'market_access' },
      { phrase: 'grain surpluses', termKey: 'sol' },
    ],
  },
  northern_south_america: {
    prose:
      'Linking Caribbean ports with Andean passes and tropical river valleys, this northern South American realm draws prosperity from cacao, gold, and disciplined maritime brokerage.',
    highlights: [
      { phrase: 'maritime brokerage', termKey: 'market_access' },
      { phrase: 'Andean passes', termKey: 'proximity' },
    ],
  },
  patagonia: {
    prose:
      'Swept by brisk southern winds between jagged cordilleras and icy channels, this Patagonian polity sustains resilient coastal and steppe communities guarding the hemisphere’s farthest straits.',
    highlights: [
      { phrase: 'farthest straits', termKey: 'market_access' },
      { phrase: 'steppe communities', termKey: 'sol' },
    ],
  },
  australia: {
    prose:
      'Anchored along sunlit coastal harbors and vast interior plains, this Australian polity relies on maritime resupply, rich grazing or mineral lands, and careful stewardship of water and roads.',
    highlights: [
      { phrase: 'coastal harbors', termKey: 'market_access' },
      { phrase: 'water and roads', termKey: 'proximity' },
    ],
  },
  new_zealand: {
    prose:
      'Framed by emerald fjords, sheltered harbors, and fertile volcanic soils across Aotearoa, this polity pairs skilled maritime navigation with disciplined agriculture and coastal trade.',
    highlights: [
      { phrase: 'coastal trade', termKey: 'market_access' },
      { phrase: 'sheltered harbors', termKey: 'supply_health' },
    ],
  },
  pacific_islands: {
    prose:
      'Surrounded by expansive ocean horizons and sheltered reef lagoons, this Pacific polity depends on master voyaging, island agriculture, and open trans-oceanic trade routes.',
    highlights: [
      { phrase: 'trade routes', termKey: 'market_access' },
      { phrase: 'master voyaging', termKey: 'supply_health' },
    ],
  },
  antarctica: {
    prose:
      'An unclaimed expanse of towering ice shelves, polar seas, and windswept nunataks reserved for maritime charting and scientific discovery.',
    highlights: [
      { phrase: 'scientific discovery', termKey: 'literacy' },
    ],
  },
};

const DEFAULT_CHRONICLE: CountryChronicle = {
  prose:
    'Shaped by its geography, trade routes, and civic institutions, this realm enters the era relying on local workshops, literate administrators, and careful statecraft to secure prosperity and standing.',
  highlights: [
    { phrase: 'trade routes', termKey: 'market_access' },
    { phrase: 'prosperity', termKey: 'sol' },
  ],
};

export function getCountryChronicle(
  countryKey: string,
  bookmarkId: BookmarkId,
): CountryChronicle {
  const table = bookmarkId === '1836' ? CHRONICLES_1836 : CHRONICLES_1667;
  const direct = table[countryKey] ?? CHRONICLES_1667[countryKey];
  if (direct) return direct;
  const asiaMeta = ASIA_POLITY_BY_KEY.get(countryKey);
  if (asiaMeta) {
    return REGION_FALLBACK_CHRONICLES[asiaMeta.region] ?? DEFAULT_CHRONICLE;
  }
  const worldMeta = WORLD_POLITY_BY_KEY.get(countryKey);
  if (worldMeta) {
    return WORLD_REGION_FALLBACK_CHRONICLES[worldMeta.region] ?? DEFAULT_CHRONICLE;
  }
  return DEFAULT_CHRONICLE;
}
