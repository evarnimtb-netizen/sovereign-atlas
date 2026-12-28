import type { BookmarkId } from '../types/sim.ts';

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
};

const CHRONICLES_1836: Readonly<Record<string, CountryChronicle>> = {
  venice: {
    prose:
      'Entering the Age of Steam, Venice adapts its lagoon docks, clearing banks, and renowned glass and textile ateliers to steamship trade across the Adriatic. Educated townsfolk and deep mercantile capital remain formidable assets, though competing rail corridors in the north demand swift industrial investment.',
    highlights: [
      { phrase: 'clearing banks', termKey: 'bank_reduction' },
      { phrase: 'rail corridors', termKey: 'infra_balance' },
    ],
  },
  genoa: {
    prose:
      'As steam packets quicken Mediterranean voyages, Genoa leverages its storied credit houses, deep port basins, and low-duty warehousing into northern Italy’s commercial gateway. Expanding coastal rail links into the Po Valley can turn banking liquidity into full-scale manufacturing.',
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
      'Adapting its storied Dalmatian port to steam navigation, Ragusa remains an educated, low-tariff commercial enclave linking Adriatic sea lanes with Balkan hinterlands. Agile merchant governance and clean public books sustain enviable prosperity on a slender strip of coast.',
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
};

const DEFAULT_CHRONICLE: CountryChronicle = {
  prose:
    'Shaped by its geography, trade routes, and civic institutions, this realm enters the era relying on local workshops, literate administrators, and careful statecraft to secure prosperity and standing across Europe.',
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
  return table[countryKey] ?? CHRONICLES_1667[countryKey] ?? DEFAULT_CHRONICLE;
}
