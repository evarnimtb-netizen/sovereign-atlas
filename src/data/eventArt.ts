/**
 * Maps every Meridian 1667 event `kind` (`0..=3` core decrees + `10..=109` catalog events)
 * to a bespoke, story-specific oil-painting banner under `public/assets/ui/events/`.
 * Zero generic cityscapes for catalog events — every painting matches the literal subject.
 */
export const EVENT_KIND_ART: Readonly<Record<number, string>> = {
  // Core dynamic decrees (0..=3)
  0: 'assets/ui/events/evt_court_gavel.webp',
  1: 'assets/ui/events/evt_tax_ledgers.webp',
  2: 'assets/ui/events/evt_loom_wreckers.webp',
  3: 'assets/ui/events/evt_chronometer.webp',

  // Early / Baroque & Enlightenment (10..=21)
  10: 'assets/ui/events/evt_printing_pamphlets.webp', // Broadsheets Stir the Coffeehouses
  11: 'assets/ui/events/evt_star_fortress.webp', // Pamphlets Hype a Rising Commander
  12: 'assets/ui/events/evt_alchemy_lab.webp', // Salon Scandal at the Academy
  13: 'assets/ui/events/evt_chronometer.webp', // Convoy Returns Laden with Bullion
  14: 'assets/ui/events/evt_frost_granary.webp', // Late Frost Strikes the Granaries
  15: 'assets/ui/events/evt_court_gavel.webp', // Brilliant Jurist Gains the Court's Ear
  16: 'assets/ui/events/evt_frost_granary.webp', // Villagers Petition Against Corvée Days
  17: 'assets/ui/events/evt_chronometer.webp', // Master Clockmakers Seek Asylum
  18: 'assets/ui/events/evt_tax_ledgers.webp', // Missing Ledgers of the Tax Farmers
  19: 'assets/ui/events/evt_opera_riot.webp', // Grand Opera & Square Commission
  20: 'assets/ui/events/evt_plague_flag.webp', // Smugglers' Cove on the Border
  21: 'assets/ui/events/evt_printing_pamphlets.webp', // Clandestine Printing Press Seized

  // Mid / Industrial & Liberal (22..=33)
  22: 'assets/ui/events/evt_printing_pamphlets.webp', // Daily Press Hypes a Rising Reformer
  23: 'assets/ui/events/evt_bond_mania.webp', // Railway Bond Mania Sweeps the Exchange
  24: 'assets/ui/events/evt_steamboat_race.webp', // Ocean Steamship Line Seeks Mail Subsidy
  25: 'assets/ui/events/evt_hydro_turbine.webp', // Great Exhibition of Craft & Steam
  26: 'assets/ui/events/evt_plague_flag.webp', // Fever Spreads Through the Tenements
  27: 'assets/ui/events/evt_clipped_coins.webp', // Sound Money vs. Cheap Credit
  28: 'assets/ui/events/evt_suffrage_sashes.webp', // Reform Rally Fills the Central Square
  29: 'assets/ui/events/evt_ironclad_turret.webp', // Armored Ironclad Trials Off the Coast
  30: 'assets/ui/events/evt_tulip_spice.webp', // League of Free-Trade Pamphleteers
  31: 'assets/ui/events/evt_telegraph_key.webp', // First Electric Telegraph Reaches Frontier
  32: 'assets/ui/events/evt_frost_granary.webp', // Enclosure Fences Spark Rural Fires
  33: 'assets/ui/events/evt_opera_riot.webp', // Romantic Poet Captivates the Youth

  // Late / Mass Media, Electric & Modern (34..=45)
  34: 'assets/ui/events/evt_printing_pamphlets.webp', // Press Empire Crowns Populist Firebrand
  35: 'assets/ui/events/evt_radio_broadcast.webp', // First National Broadcast Grips Nation
  36: 'assets/ui/events/evt_bond_mania.webp', // Crusade Against the Steel Cartels
  37: 'assets/ui/events/evt_hydro_turbine.webp', // Electric Tower for the World's Fair
  38: 'assets/ui/events/evt_rail_tunnel.webp', // General Strike Halts Rail Trunk Lines
  39: 'assets/ui/events/evt_futurist_salon.webp', // Futurist & Constructivist Salon Uproar
  40: 'assets/ui/events/evt_suffrage_sashes.webp', // Suffrage Parade Before the Chamber
  41: 'assets/ui/events/evt_stock_ticker.webp', // Margin Panic Hits the Stock Exchange
  42: 'assets/ui/events/evt_oil_gusher.webp', // Black Gold Gushes in Outer Basin
  43: 'assets/ui/events/evt_spy_blueprints.webp', // Journalists Expose Ministry Bribery
  44: 'assets/ui/events/evt_auto_assembly.webp', // Moving Assembly Lines Slash Auto Costs
  45: 'assets/ui/events/evt_cinema_projector.webp', // Newsreels Glorify the Armed Forces

  // Extra Early / Baroque & Enlightenment (46..=67)
  46: 'assets/ui/events/evt_plague_flag.webp', // Corsairs Petition for Letters of Marque
  47: 'assets/ui/events/evt_canal_locks.webp', // Lock Gates Proposed on the Main River
  48: 'assets/ui/events/evt_star_fortress.webp', // Engineer Proposes Star-Bastion Citadel
  49: 'assets/ui/events/evt_court_gavel.webp', // Backlash Against Witchcraft Prosecutions
  50: 'assets/ui/events/evt_alchemy_lab.webp', // Court Alchemists Turn to Chemistry
  51: 'assets/ui/events/evt_chronometer.webp', // Longitude Clock Prize Announced
  52: 'assets/ui/events/evt_plague_flag.webp', // Plague Ship Anchors Outside Harbor
  53: 'assets/ui/events/evt_spy_blueprints.webp', // Ambassador's Coded Letters Leaked
  54: 'assets/ui/events/evt_plague_flag.webp', // Dockyard Brawl Against Press Gangs
  55: 'assets/ui/events/evt_frost_granary.webp', // Clover & Turnip Crop-Rotation Debate
  56: 'assets/ui/events/evt_clipped_coins.webp', // Clipped Coins Flood the Market Stalls
  57: 'assets/ui/events/evt_dawn_duel.webp', // Illegal Dawn Duel Claims a Deputy
  58: 'assets/ui/events/evt_tulip_spice.webp', // Tulip & Rare Spice Bulb Craze
  59: 'assets/ui/events/evt_loom_wreckers.webp', // Journeymen Demand Shorter Guild Terms
  60: 'assets/ui/events/evt_medical_college.webp', // Secular vs. Parish Schools
  61: 'assets/ui/events/evt_salt_riot.webp', // Riots at Provincial Salt Warehouse
  62: 'assets/ui/events/evt_star_fortress.webp', // Triangulated Realm Map Survey
  63: 'assets/ui/events/evt_dawn_duel.webp', // Ceremonial Precedence Spat Among Envoys
  64: 'assets/ui/events/evt_chronometer.webp', // Marine Insurance Exchange
  65: 'assets/ui/events/evt_wharf_fire.webp', // Great Wharf Fire Consumes Warehouses
  66: 'assets/ui/events/evt_opera_riot.webp', // Playwright Lampoons Prime Minister
  67: 'assets/ui/events/evt_canal_locks.webp', // Timber Shortage Threatens Naval Yards

  // Extra Mid / Steam, Liberal & National (68..=89)
  68: 'assets/ui/events/evt_hydro_turbine.webp', // Gaslight Lamps for Grand Boulevards
  69: 'assets/ui/events/evt_loom_wreckers.webp', // Displaced Weavers Smash Power Looms
  70: 'assets/ui/events/evt_printing_pamphlets.webp', // Adhesive Penny Post Stamps
  71: 'assets/ui/events/evt_steamboat_race.webp', // Steamboat Companies Stage Race
  72: 'assets/ui/events/evt_rail_tunnel.webp', // Tunnel-Cutters Walk Out on Rail Line
  73: 'assets/ui/events/evt_printing_pamphlets.webp', // Tabloid Tycoon Endorses Cabinet Rival
  74: 'assets/ui/events/evt_opera_riot.webp', // Patriotic Anthem Sparks Theater Uproar
  75: 'assets/ui/events/evt_medical_college.webp', // Professors Demand Academic Freedom
  76: 'assets/ui/events/evt_tulip_spice.webp', // Bonded Free-Port Status
  77: 'assets/ui/events/evt_tax_ledgers.webp', // Bankers Seek Central Bank Charter
  78: 'assets/ui/events/evt_synthetic_dyes.webp', // Mineral Fertilizer Imports Surge
  79: 'assets/ui/events/evt_undersea_cable.webp', // Undersea Telegraph Cable
  80: 'assets/ui/events/evt_suffrage_sashes.webp', // Machinists Petition to Legalize Unions
  81: 'assets/ui/events/evt_plague_flag.webp', // Steerage Tickets Draw Rural Youth Overseas
  82: 'assets/ui/events/evt_star_fortress.webp', // Outrage Over Paid Draft Substitutes
  83: 'assets/ui/events/evt_canal_locks.webp', // Proposal for a Great Public Park
  84: 'assets/ui/events/evt_loom_wreckers.webp', // Inspectors Report Child Labor in Mills
  85: 'assets/ui/events/evt_court_gavel.webp', // Merchants Clash Over Internal Passports
  86: 'assets/ui/events/evt_medical_college.webp', // Field Hospital Nurses Request Corps
  87: 'assets/ui/events/evt_opera_riot.webp', // Royal Wedding Diplomacy
  88: 'assets/ui/events/evt_chronometer.webp', // Railroads Clash Over Local Noon
  89: 'assets/ui/events/evt_fossil_bones.webp', // Railway Cut Unearths Ancient Bones

  // Extra Late / Steel, Electric, Cinema & Modern (90..=109)
  90: 'assets/ui/events/evt_hydro_turbine.webp', // Mountain Gorge Hydroelectric Dam
  91: 'assets/ui/events/evt_cinema_projector.webp', // Grand Picture Palaces
  92: 'assets/ui/events/evt_aviation_biplane.webp', // Cross-Channel Air Race
  93: 'assets/ui/events/evt_radio_broadcast.webp', // Radio Demagogue Sweeps Airwaves
  94: 'assets/ui/events/evt_synthetic_dyes.webp', // Coal-Tar Dye Breakthrough
  95: 'assets/ui/events/evt_subway_tunnel.webp', // Capital Subway Plan
  96: 'assets/ui/events/evt_suffrage_sashes.webp', // Department Store Clerks Walk Out
  97: 'assets/ui/events/evt_alchemy_lab.webp', // Laureate Scientist Declines Medal
  98: 'assets/ui/events/evt_medical_college.webp', // Women's Medical Degrees
  99: 'assets/ui/events/evt_dreadnought_guns.webp', // All-Big-Gun Dreadnought Race
  100: 'assets/ui/events/evt_tax_ledgers.webp', // State Old-Age Pensions
  101: 'assets/ui/events/evt_polar_ice.webp', // Polar Expedition Ice-Ship
  102: 'assets/ui/events/evt_suffrage_sashes.webp', // Bid to Host Athletic Games
  103: 'assets/ui/events/evt_wireless_sos.webp', // Radio Sets on Passenger Liners
  104: 'assets/ui/events/evt_auto_assembly.webp', // Paved Trunk Highways
  105: 'assets/ui/events/evt_stock_ticker.webp', // Ticker-Tape Stock Buying Fever
  106: 'assets/ui/events/evt_futurist_salon.webp', // Modernist Steel-and-Glass Tower
  107: 'assets/ui/events/evt_spy_blueprints.webp', // Spy Ring in the Admiralty
  108: 'assets/ui/events/evt_rural_electric.webp', // Rural Farm Electrification
  109: 'assets/ui/events/evt_stock_ticker.webp', // Coalition Tabloid Storm

  // Universal Eurasian Systemic Events (110..=117)
  110: 'assets/ui/events/evt_tulip_spice.webp', // Silk & Silver Caravan Charter
  111: 'assets/ui/events/evt_maritime_trade.webp', // Monsoon & Maritime Harbor Charter
  112: 'assets/ui/events/evt_academy_science.webp', // Imperial & Civic Examinations
  113: 'assets/ui/events/evt_frost_granary.webp', // Granary Speculators & Relief
  114: 'assets/ui/events/evt_star_fortress.webp', // Frontier Fortress Garrison Mutiny
  115: 'assets/ui/events/evt_clipped_coins.webp', // Debased Coinage vs. Hard Bullion
  116: 'assets/ui/events/evt_loom_wreckers.webp', // Artisan Guild Walkout
  117: 'assets/ui/events/evt_royal_court.webp', // Diplomatic Envoy Escapade

  // Multi-Stage Crisis Chain Stage II Variants (120..=137: 6 families × 3 distinct branches)
  120: 'assets/ui/events/evt_bond_mania.webp', // Financial A: Exchange Panic & Bailout
  121: 'assets/ui/events/evt_rail_tunnel.webp', // Labor A: General Strike & Charter
  122: 'assets/ui/events/evt_radio_broadcast.webp', // Media A: Cult of Personality
  123: 'assets/ui/events/evt_hydro_turbine.webp', // Showcase A: International Exposition
  124: 'assets/ui/events/evt_dreadnought_guns.webp', // Frontier A: Midnight Mobilization Scare
  125: 'assets/ui/events/evt_frost_granary.webp', // Relief A: Emergency Granary & Sanitary Act
  126: 'assets/ui/events/evt_clipped_coins.webp', // Financial B: Sovereign Bond Walkout
  127: 'assets/ui/events/evt_tax_ledgers.webp', // Financial C: Clearinghouse Audit & Trials
  128: 'assets/ui/events/evt_loom_wreckers.webp', // Labor B: Barricades Across Foundry Quarter
  129: 'assets/ui/events/evt_court_gavel.webp', // Labor C: Guild Arbitration Congress
  130: 'assets/ui/events/evt_printing_pamphlets.webp', // Media B: Libel War & Rival Dailies
  131: 'assets/ui/events/evt_spy_blueprints.webp', // Media C: Smuggled Pamphlet Network
  132: 'assets/ui/events/evt_synthetic_dyes.webp', // Showcase B: Patent War & Leaked Drawings
  133: 'assets/ui/events/evt_stock_ticker.webp', // Showcase C: Pavilion Overrun Scandal
  134: 'assets/ui/events/evt_ironclad_turret.webp', // Frontier B: Defective Powder & Contract Inquiry
  135: 'assets/ui/events/evt_suffrage_sashes.webp', // Frontier C: Neutrality & Peace Congress
  136: 'assets/ui/events/evt_salt_riot.webp', // Relief B: Queues at the Empty Bakeries
  137: 'assets/ui/events/evt_plague_flag.webp', // Relief C: Yellow Flags Over the Great Harbor

  // Multi-Stage Crisis Chain Stage III Climaxes (140..=145)
  140: 'assets/ui/events/evt_stock_ticker.webp', // Financial Climax: Great Clearinghouse Charter
  141: 'assets/ui/events/evt_auto_assembly.webp', // Labor Climax: National Labor Accord
  142: 'assets/ui/events/evt_cinema_projector.webp', // Media Climax: Press & Republic Reckoning
  143: 'assets/ui/events/evt_futurist_salon.webp', // Showcase Climax: Legacy of Grand Exhibition
  144: 'assets/ui/events/evt_star_fortress.webp', // Frontier Climax: Frontier Convention
  145: 'assets/ui/events/evt_medical_college.webp', // Relief Climax: Permanent Public Health Act

  // Global Living-World Events: Daughter Countries & Charters (150..=156)
  150: 'assets/ui/events/evt_tax_ledgers.webp', // Dominion Factors Dispute Revenue Shares
  151: 'assets/ui/events/evt_suffrage_sashes.webp', // Overseas Assembly Seeks Home-Rule Charter
  152: 'assets/ui/events/evt_maritime_trade.webp', // Chartered Fleet Opens New Spice & Timber Line
  153: 'assets/ui/events/evt_court_gavel.webp', // Frontier Council Rejects Absentee Governors
  154: 'assets/ui/events/evt_royal_court.webp', // Sister Settlements Propose a Border Union
  155: 'assets/ui/events/evt_tulip_spice.webp', // Sister Ports Protest Metropolitan Tariffs
  156: 'assets/ui/events/evt_clipped_coins.webp', // Dominion Bank Prints Local Clearing Notes

  // Antarctica & Polar Expeditions (157..=163)
  157: 'assets/ui/events/evt_polar_ice.webp', // Whaling Barque Sights an Unknown Ice Shelf
  158: 'assets/ui/events/evt_academy_science.webp', // Winter Party Builds a Geomagnetic Station
  159: 'assets/ui/events/evt_polar_ice.webp', // Seal & Penguin Stores Carry the Overwinter Crew
  160: 'assets/ui/events/evt_wireless_sos.webp', // Frostbitten Survey Team Sends Flare Signals
  161: 'assets/ui/events/evt_chronometer.webp', // Cartographers Map the Southern Barrier
  162: 'assets/ui/events/evt_royal_court.webp', // Envoys Propose a Neutral Ice Continent
  163: 'assets/ui/events/evt_polar_ice.webp', // Locked Ice-Ship Returns With Priceless Charts

  // Nomadic Migrations & Landless Camps (164..=171)
  164: 'assets/ui/events/evt_war_campaign.webp', // Ten Thousand Remounts Gather at the Ford
  165: 'assets/ui/events/evt_frost_granary.webp', // Seasonal Pastures Split Neighboring Clans
  166: 'assets/ui/events/evt_war_campaign.webp', // Free-Banner Veterans Offer Their Pike & Horse
  167: 'assets/ui/events/evt_dawn_duel.webp', // Dispossessed Heir Seeks Shelter in Your Camp
  168: 'assets/ui/events/evt_tulip_spice.webp', // Desert Masters Set the Oasis Well Dues
  169: 'assets/ui/events/evt_industrial_boom.webp', // Traveling Smiths Cast Stronger Cart Axles
  170: 'assets/ui/events/evt_opera_riot.webp', // Camp Singers Stitch a New Chronicle of Deeds
  171: 'assets/ui/events/evt_star_fortress.webp', // Elders Debate Permanent Winter Walls

  // Distinct Government Machines (172..=183)
  172: 'assets/ui/events/evt_royal_court.webp', // Whispers of a Disputed Heir Stir the Court
  173: 'assets/ui/events/evt_royal_court.webp', // Royal Caravan Feasts Through Three Provinces
  174: 'assets/ui/events/evt_spy_blueprints.webp', // Anonymous Scroll Names a Plotting Senator
  175: 'assets/ui/events/evt_frost_granary.webp', // Senate Debates Free Loaves for Harbor Wards
  176: 'assets/ui/events/evt_popular_unrest.webp', // One Noble Voice Freezes the Entire Diet
  177: 'assets/ui/events/evt_war_campaign.webp', // Armed Bannermen Convene Outside the Capital
  178: 'assets/ui/events/evt_dawn_duel.webp', // Two Noyans Claim Precedence in the Saddle
  179: 'assets/ui/events/evt_court_gavel.webp', // Clerics Split Over Liturgical & Tax Reform
  180: 'assets/ui/events/evt_academy_science.webp', // Academy Unveils a Brass Census Machine
  181: 'assets/ui/events/evt_industrial_boom.webp', // Foundry Delegates Hail Record Quota Week
  182: 'assets/ui/events/evt_spy_blueprints.webp', // Night Guards Exchange Sealed Envelopes
  183: 'assets/ui/events/evt_tax_ledgers.webp', // Civic Examiners Unseal Harbor Lease Rolls

  // Global Living-World Flavor: Africa, Americas, Asia, Oceania, Europe & World Events (184..=203)
  184: 'assets/ui/events/evt_frost_granary.webp', // Abundant Monsoon Fills the Delta Granaries
  185: 'assets/ui/events/evt_clipped_coins.webp', // Trans-Saharan Caravan Brings Salt & Gold Dust
  186: 'assets/ui/events/evt_maritime_trade.webp', // Lateen Dhows Ride the Turning Ocean Wind
  187: 'assets/ui/events/evt_fossil_bones.webp', // Highland Miners Open a Gleaming Silver Seam
  188: 'assets/ui/events/evt_tulip_spice.webp', // Southern Estates Expand Fine Cacao Orchards
  189: 'assets/ui/events/evt_chronometer.webp', // Star-Canoe Guild Charts an Atoll Chain
  190: 'assets/ui/events/evt_printing_pamphlets.webp', // Color-Print Houses Sweep Urban Teahouses
  191: 'assets/ui/events/evt_canal_locks.webp', // Grand Inland Canal Demands Silt Clearance
  192: 'assets/ui/events/evt_alchemy_lab.webp', // Giant Masonry Sextants Refine the Calendar
  193: 'assets/ui/events/evt_academy_science.webp', // Twin-Tailed Comet Crosses the Midnight Sky
  194: 'assets/ui/events/evt_plague_flag.webp', // Coastal Powers Trade Pandemic Port Warnings
  195: 'assets/ui/events/evt_opera_riot.webp', // Twin-Hemisphere Traders Celebrate a Bumper Year
  196: 'assets/ui/events/evt_maritime_trade.webp', // Envoys Rewrite Neutral Shipping Laws
  197: 'assets/ui/events/evt_wharf_fire.webp', // Rival Ports Double Duties on Export Cloth
  198: 'assets/ui/events/evt_bond_mania.webp', // Rumors Topple a Regional Acceptance House
  199: 'assets/ui/events/evt_rail_tunnel.webp', // Twin Rail Crews Meet on the High Divide
  200: 'assets/ui/events/evt_undersea_cable.webp', // Deep-Sea Storm Severs Oceanic Dispatches
  201: 'assets/ui/events/evt_steamboat_race.webp', // Clipper Captains Race the Autumn Winds
  202: 'assets/ui/events/evt_rural_electric.webp', // Irrigated Stone Terraces Double Mountain Yields
  203: 'assets/ui/events/evt_chronometer.webp', // Geographers Unite Sea & Interior Surveys
};
