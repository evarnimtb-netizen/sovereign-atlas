/**
 * Single source of truth for Meridian 1667's Asian Expansion:
 * 63 new playable Asian polities (+ Ottoman & Russian Asian provinces = 65 active polities in Asia,
 * 91 total playable polities across Eurasia).
 *
 * Zero national spirits, zero hardcoded bonuses: every polity derives power purely from
 * starting physical states, resources, buildings, ports, literacy, laws, treasury, and cabinet.
 */
import type { BuildingSeed, CabinetSeed, CountrySeed } from './scenario1667.ts';
import { IgId, IdeologyId } from './politics.ts';

export type AsiaRegion =
  | 'middle_east'
  | 'central_asia'
  | 'south_asia'
  | 'east_asia'
  | 'se_asia_mainland'
  | 'se_asia_maritime'
  | 'siberia';

export interface AsiaPolityMeta {
  readonly key: string;
  readonly name: string;
  readonly shortName: string;
  readonly color: string;
  readonly region: AsiaRegion;
  readonly cultureCode: number; // 8=Ottoman/Turkic, 9=Persian, 10=Arab, 11=Indic, 12=Steppe/Central Asian, 13=Han, 14=Korean, 15=Japanese, 16=Mainland SE Asian, 17=Maritime Malay
  readonly capitalHubName: string;
  readonly capitalLon: number;
  readonly capitalLat: number;
  readonly treasury: number;
  readonly techLevel: number;
  readonly baseLiteracy: number;
  readonly popScale: number;
  /** [Governance, Voting, EconomicSystem, TradePolicy, Taxation, Bureaucracy, LaborWelfare] */
  readonly laws: readonly [number, number, number, number, number, number, number];
  readonly taxRate: number;
  readonly tariffLevel: number;
  /** 1667 ruler name & surname (historically grounded) */
  readonly ruler1667: string;
  readonly ruler1836: string;
  readonly name1836?: string;
  readonly shortName1836?: string;
  readonly color1836?: string;
  readonly techLevel1836?: number;
  readonly cabinetSeed: readonly [string, string, string, string]; // chancellor, treasurer, marshal, admiral
  /** Starting flag pattern hint used by parametric SVG generator in flags.ts */
  readonly flagPrimary: string;
  readonly flagSecondary: string;
  readonly flagAccent: string;
  readonly flagMotif: 'crescent' | 'sun' | 'lion' | 'dragon' | 'lotus' | 'star' | 'chevron' | 'stripes' | 'tri' | 'wheel' | 'sword' | 'diamond';
}

export const ASIA_POLITIES: readonly AsiaPolityMeta[] = [
  // ── Middle East & Caucasus (10 new polities; Ottoman holds Anatolia/Levant/Iraq core) ──
  {
    key: 'safavid', name: 'Safavid Persia', shortName: 'Persia',
    color: '#2c7d63', region: 'middle_east', cultureCode: 9,
    capitalHubName: 'Isfahan', capitalLon: 51.67, capitalLat: 32.65,
    treasury: 2900, techLevel: 0, baseLiteracy: 0.24, popScale: 1.05,
    laws: [0, 0, 5, 1, 4, 3, 1], taxRate: 0.26, tariffLevel: 0.16,
    ruler1667: 'Suleiman I', ruler1836: 'Mohammad Shah Qajar', name1836: 'Qajar Persia',
    cabinetSeed: ['Shaykh Ali Khan', 'Mirza Taqi', 'Rostam Khan', 'Imam Quli Khan'],
    flagPrimary: '#2c7d63', flagSecondary: '#d8b45c', flagAccent: '#8e2d2d', flagMotif: 'lion',
  },
  {
    key: 'kartli', name: 'Kingdom of Kartli', shortName: 'Georgia',
    color: '#9b3a4c', region: 'middle_east', cultureCode: 8,
    capitalHubName: 'Tbilisi', capitalLon: 44.80, capitalLat: 41.72,
    treasury: 680, techLevel: 0, baseLiteracy: 0.22, popScale: 0.80,
    laws: [0, 0, 0, 1, 3, 1, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Vakhtang V', ruler1836: 'Giorgi Bagrationi', name1836: 'Georgia',
    cabinetSeed: ['Sulkhan-Saba Orbeliani', 'Papuna Tsitsishvili', 'Givi Amilakhvari', 'Zurab Eristavi'],
    flagPrimary: '#f2ece1', flagSecondary: '#9b3a4c', flagAccent: '#c49a3c', flagMotif: 'diamond',
  },
  {
    key: 'erevan', name: 'Khanate of Erivan', shortName: 'Armenia',
    color: '#c26d38', region: 'middle_east', cultureCode: 9,
    capitalHubName: 'Erivan', capitalLon: 44.51, capitalLat: 40.18,
    treasury: 620, techLevel: 0, baseLiteracy: 0.22, popScale: 0.78,
    laws: [0, 0, 0, 1, 3, 1, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Najaf Quli Khan', ruler1836: 'Khachatur Abovian',
    cabinetSeed: ['Hakob Jughayetsi', 'Simeon Yerevantsi', 'David Bek', 'Mkhitar Sparapet'],
    flagPrimary: '#a83e32', flagSecondary: '#35547a', flagAccent: '#d9993a', flagMotif: 'stripes',
  },
  {
    key: 'oman', name: 'Imamate of Oman', shortName: 'Oman',
    color: '#8f4758', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Muscat', capitalLon: 58.54, capitalLat: 23.59,
    treasury: 1450, techLevel: 0, baseLiteracy: 0.22, popScale: 0.85,
    laws: [0, 0, 1, 3, 2, 2, 1], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Sultan bin Saif', ruler1836: 'Said bin Sultan', name1836: 'Sultanate of Muscat',
    cabinetSeed: ['Bil Arab bin Sultan', 'Saif bin Malik', 'Khamis al-Bahrani', 'Nasir al-Yarubi'],
    flagPrimary: '#8e2b33', flagSecondary: '#f0ece1', flagAccent: '#d4af52', flagMotif: 'sword',
  },
  {
    key: 'yemen', name: 'Zaydi Imamate of Yemen', shortName: 'Yemen',
    color: '#a36b43', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Sanaa', capitalLon: 44.21, capitalLat: 15.35,
    treasury: 980, techLevel: 0, baseLiteracy: 0.18, popScale: 0.88,
    laws: [0, 0, 0, 2, 3, 1, 0], taxRate: 0.23, tariffLevel: 0.14,
    ruler1667: 'Al-Mutawakkil Ismail', ruler1836: 'Al-Mansur Ali',
    cabinetSeed: ['Ahmad al-Mutawakkil', 'Salih al-Makrami', 'Husayn al-Hadi', 'Qasim al-Adani'],
    flagPrimary: '#94352f', flagSecondary: '#f2efe6', flagAccent: '#2b2b2b', flagMotif: 'stripes',
  },
  {
    key: 'hejaz', name: 'Sharifate of Mecca', shortName: 'Hejaz',
    color: '#4c7548', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Mecca', capitalLon: 39.83, capitalLat: 21.42,
    treasury: 1120, techLevel: 0, baseLiteracy: 0.22, popScale: 0.85,
    laws: [0, 0, 1, 2, 2, 2, 1], taxRate: 0.20, tariffLevel: 0.10,
    ruler1667: 'Saad bin Zayd', ruler1836: 'Muhammad ibn Awn',
    cabinetSeed: ['Zayd ibn Muhsin', 'Barakat al-Hasani', 'Ghalib al-Sharif', 'Uthman al-Jiddawi'],
    flagPrimary: '#2f6a44', flagSecondary: '#efe7d2', flagAccent: '#d6b256', flagMotif: 'crescent',
  },
  {
    key: 'najd', name: 'Emirate of Najd', shortName: 'Najd',
    color: '#b59656', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Diriyah', capitalLon: 46.58, capitalLat: 24.73,
    treasury: 520, techLevel: 0, baseLiteracy: 0.14, popScale: 0.72,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.12,
    ruler1667: 'Watban al-Muqrin', ruler1836: 'Faisal bin Turki',
    cabinetSeed: ['Muhammad al-Saud', 'Sulayman al-Tamimi', 'Mishari al-Anazi', 'Hamad al-Najdi'],
    flagPrimary: '#2d683f', flagSecondary: '#f3eee0', flagAccent: '#c49d46', flagMotif: 'sword',
  },
  {
    key: 'basra', name: 'Emirate of Basra', shortName: 'Basra',
    color: '#4e6c7a', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Basra', capitalLon: 47.78, capitalLat: 30.51,
    treasury: 940, techLevel: 0, baseLiteracy: 0.20, popScale: 0.85,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'Husayn Afrasiyab', ruler1836: 'Daud Pasha',
    cabinetSeed: ['Ali Pasha Afrasiyab', 'Sulayman al-Basri', 'Muntafiq Shaykh', 'Salim al-Zubayri'],
    flagPrimary: '#365868', flagSecondary: '#e5cf94', flagAccent: '#f0ece1', flagMotif: 'crescent',
  },
  {
    key: 'ardalan', name: 'Principality of Ardalan', shortName: 'Kurdistan',
    color: '#7a5c3a', region: 'middle_east', cultureCode: 9,
    capitalHubName: 'Sanandaj', capitalLon: 47.00, capitalLat: 35.31,
    treasury: 640, techLevel: 0, baseLiteracy: 0.18, popScale: 0.80,
    laws: [0, 0, 0, 1, 3, 1, 0], taxRate: 0.23, tariffLevel: 0.14,
    ruler1667: 'Sulayman Khan Ardalan', ruler1836: 'Khosrow Khan Ardalan',
    cabinetSeed: ['Mirza Hidayat', 'Ahmad Beg', 'Baban Mir', 'Mustafa Sorani'],
    flagPrimary: '#c69a38', flagSecondary: '#2d6847', flagAccent: '#99342d', flagMotif: 'sun',
  },
  {
    key: 'hormuz_gulf', name: 'Gulf Sheikhdoms', shortName: 'Al-Ahsa',
    color: '#3f7c7c', region: 'middle_east', cultureCode: 10,
    capitalHubName: 'Hofuf', capitalLon: 49.58, capitalLat: 25.38,
    treasury: 860, techLevel: 0, baseLiteracy: 0.19, popScale: 0.78,
    laws: [0, 0, 1, 3, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Barrak ibn Ghurayr', ruler1836: 'Khalifa ibn Shakhbut',
    cabinetSeed: ['Urayir al-Khalidi', 'Hamad al-Qasimi', 'Rashid al-Nuaimi', 'Jasim al-Bahrani'],
    flagPrimary: '#8c3138', flagSecondary: '#f2ece1', flagAccent: '#2f6a6c', flagMotif: 'diamond',
  },

  // ── Central Asia & Steppe (9 new polities) ──
  {
    key: 'bukhara', name: 'Khanate of Bukhara', shortName: 'Bukhara',
    color: '#b88c32', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Bukhara', capitalLon: 64.42, capitalLat: 39.77,
    treasury: 1380, techLevel: 0, baseLiteracy: 0.20, popScale: 0.92,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.12,
    ruler1667: 'Abd al-Aziz Khan', ruler1836: 'Nasrullah Khan',
    cabinetSeed: ['Subhan Quli', 'Muhammad Rahim', 'Yalangtush Bahadur', 'Qushbegi Ataliq'],
    flagPrimary: '#b88c32', flagSecondary: '#2d5c48', flagAccent: '#f2e8cc', flagMotif: 'crescent',
  },
  {
    key: 'khiva', name: 'Khanate of Khiva', shortName: 'Khiva',
    color: '#768f4c', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Khiva', capitalLon: 60.36, capitalLat: 41.38,
    treasury: 820, techLevel: 0, baseLiteracy: 0.18, popScale: 0.80,
    laws: [0, 0, 0, 1, 3, 1, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Anusha Khan', ruler1836: 'Allah Quli Khan',
    cabinetSeed: ['Abu al-Ghazi', 'Qutlugh Murad', 'Ilbars Bahadur', 'Shir Ghazi'],
    flagPrimary: '#527c6c', flagSecondary: '#d9bc6a', flagAccent: '#2b3d38', flagMotif: 'crescent',
  },
  {
    key: 'kokand', name: 'Fergana & Kokand', shortName: 'Kokand',
    color: '#8f6b47', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Tashkent', capitalLon: 69.24, capitalLat: 41.30,
    treasury: 880, techLevel: 0, baseLiteracy: 0.18, popScale: 0.86,
    laws: [0, 0, 0, 2, 3, 1, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Rustam Bi', ruler1836: 'Madali Khan',
    cabinetSeed: ['Shahrukh Bi', 'Alimqul Mingbashi', 'Umar Khan', 'Mirza Hakim'],
    flagPrimary: '#2f6c58', flagSecondary: '#c7a44a', flagAccent: '#94352e', flagMotif: 'star',
  },
  {
    key: 'kazakh', name: 'Kazakh Khanate', shortName: 'Kazakhs',
    color: '#4c7ea8', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Turkestan', capitalLon: 68.25, capitalLat: 43.30,
    treasury: 950, techLevel: 0, baseLiteracy: 0.12, popScale: 0.72,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.12,
    ruler1667: 'Tauke Khan', ruler1836: 'Kenesary Qasymov',
    cabinetSeed: ['Tole Bi', 'Kazybek Bi', 'Ayteke Bi', 'Bogenbay Batyr'],
    flagPrimary: '#3e7da8', flagSecondary: '#e5be54', flagAccent: '#f2efe6', flagMotif: 'sun',
  },
  {
    key: 'zunghar', name: 'Zunghar Khanate', shortName: 'Zunghar',
    color: '#9c783c', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Ghulja', capitalLon: 81.32, capitalLat: 43.92,
    treasury: 1180, techLevel: 0, baseLiteracy: 0.14, popScale: 0.78,
    laws: [0, 0, 0, 1, 3, 2, 0], taxRate: 0.22, tariffLevel: 0.14,
    ruler1667: 'Sengge Khan', ruler1836: 'Jahangir Khoja', name1836: 'Altishahr',
    cabinetSeed: ['Galdan Boshugtu', 'Tsewang Rabtan', 'Tseren Dondub', 'Amursana'],
    flagPrimary: '#946c2e', flagSecondary: '#e8d08e', flagAccent: '#384f6e', flagMotif: 'sun',
  },
  {
    key: 'yarkand', name: 'Yarkent Khanate', shortName: 'Yarkand',
    color: '#b8764a', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Kashgar', capitalLon: 75.99, capitalLat: 39.47,
    treasury: 900, techLevel: 0, baseLiteracy: 0.17, popScale: 0.80,
    laws: [0, 0, 1, 2, 2, 1, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'Abdullah Khan', ruler1836: 'Zuhur ad-Din',
    cabinetSeed: ['Afaq Khoja', 'Ismail Khan', 'Yulbars Beg', 'Mirza Haidar'],
    flagPrimary: '#36759c', flagSecondary: '#f0ece1', flagAccent: '#d6a444', flagMotif: 'crescent',
  },
  {
    key: 'turkmen', name: 'Turkmen Confederation', shortName: 'Merv',
    color: '#a85a48', region: 'central_asia', cultureCode: 12,
    capitalHubName: 'Merv', capitalLon: 62.19, capitalLat: 37.66,
    treasury: 580, techLevel: 0, baseLiteracy: 0.12, popScale: 0.72,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.12,
    ruler1667: 'Tekke Khan', ruler1836: 'Nurberdi Khan',
    cabinetSeed: ['Gowshut Khan', 'Oraz Serdar', 'Kushid Khan', 'Atabay Beg'],
    flagPrimary: '#8c3130', flagSecondary: '#d8b464', flagAccent: '#2b2420', flagMotif: 'diamond',
  },
  {
    key: 'durrani', name: 'Afghan Emirates', shortName: 'Kabul',
    color: '#5c6b42', region: 'central_asia', cultureCode: 9,
    capitalHubName: 'Kabul', capitalLon: 69.21, capitalLat: 34.55,
    treasury: 1020, techLevel: 0, baseLiteracy: 0.16, popScale: 0.88,
    laws: [0, 0, 0, 1, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Khushal Khan Khattak', ruler1836: 'Dost Mohammad Khan', name1836: 'Emirate of Afghanistan',
    cabinetSeed: ['Mirwais Hotak', 'Ahmad Shah', 'Akbar Khan', 'Wazir Yar'],
    flagPrimary: '#242220', flagSecondary: '#a8342e', flagAccent: '#366844', flagMotif: 'tri',
  },
  {
    key: 'kalat', name: 'Khanate of Kalat', shortName: 'Baloch',
    color: '#9c8256', region: 'central_asia', cultureCode: 9,
    capitalHubName: 'Kalat', capitalLon: 66.59, capitalLat: 29.02,
    treasury: 540, techLevel: 0, baseLiteracy: 0.14, popScale: 0.72,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.21, tariffLevel: 0.12,
    ruler1667: 'Mir Ahmad Khan', ruler1836: 'Mehrab Khan II',
    cabinetSeed: ['Nasir Khan', 'Samandar Khan', 'Chakar Rind', 'Balaach Marri'],
    flagPrimary: '#3c6e4c', flagSecondary: '#a83832', flagAccent: '#e2c468', flagMotif: 'crescent',
  },

  // ── South Asia (15 new polities) ──
  {
    key: 'mughal', name: 'Mughal Empire', shortName: 'Mughals',
    color: '#346a44', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Delhi', capitalLon: 77.21, capitalLat: 28.61,
    treasury: 4600, techLevel: 0, baseLiteracy: 0.22, popScale: 1.45,
    laws: [0, 0, 5, 2, 4, 3, 1], taxRate: 0.27, tariffLevel: 0.14,
    ruler1667: 'Aurangzeb Alamgir', ruler1836: 'Akbar Shah II',
    cabinetSeed: ['Asad Khan', 'Raghunath Das', 'Shaista Khan', 'Mir Jumla'],
    flagPrimary: '#2c663a', flagSecondary: '#e5bc52', flagAccent: '#a8322c', flagMotif: 'sun',
  },
  {
    key: 'maratha', name: 'Maratha Confederacy', shortName: 'Maratha',
    color: '#c46a2c', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Pune', capitalLon: 73.86, capitalLat: 18.52,
    treasury: 1850, techLevel: 0, baseLiteracy: 0.22, popScale: 1.15,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.25, tariffLevel: 0.14,
    ruler1667: 'Chhatrapati Shivaji', ruler1836: 'Pratap Singh',
    cabinetSeed: ['Moropant Pingle', 'Ramchandra Amatya', 'Hambirrao Mohite', 'Kanhoji Angre'],
    flagPrimary: '#c46a2c', flagSecondary: '#f0b842', flagAccent: '#6b2c1a', flagMotif: 'chevron',
  },
  {
    key: 'bijapur', name: 'Sultanate of Bijapur', shortName: 'Bijapur',
    color: '#5a4e7c', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Bijapur', capitalLon: 75.71, capitalLat: 16.83,
    treasury: 1180, techLevel: 0, baseLiteracy: 0.20, popScale: 1.00,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Ali Adil Shah II', ruler1836: 'Sikandar Adil',
    cabinetSeed: ['Khawas Khan', 'Abdul Karim', 'Bahlol Khan', 'Sidi Masud'],
    flagPrimary: '#524472', flagSecondary: '#d8b85a', flagAccent: '#f0ece1', flagMotif: 'crescent',
  },
  {
    key: 'golconda', name: 'Sultanate of Golconda', shortName: 'Golconda',
    color: '#32788a', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Hyderabad', capitalLon: 78.49, capitalLat: 17.39,
    treasury: 1750, techLevel: 0, baseLiteracy: 0.22, popScale: 1.05,
    laws: [0, 0, 1, 3, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.10,
    ruler1667: 'Abdullah Qutb Shah', ruler1836: 'Nasir-ud-Daula', name1836: 'Hyderabad State',
    cabinetSeed: ['Madanna Pandit', 'Akkanna', 'Muhammad Ibrahim', 'Abul Hasan'],
    flagPrimary: '#2f6d7d', flagSecondary: '#e8c458', flagAccent: '#a84232', flagMotif: 'diamond',
  },
  {
    key: 'mysore', name: 'Kingdom of Mysore', shortName: 'Mysore',
    color: '#9c3a32', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Mysore', capitalLon: 76.64, capitalLat: 12.30,
    treasury: 1260, techLevel: 0, baseLiteracy: 0.22, popScale: 1.02,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.12,
    ruler1667: 'Dodda Devaraja', ruler1836: 'Krishnaraja III',
    cabinetSeed: ['Nanjarajiah', 'Purnaiya', 'Hyder Ali', 'Mir Sadiq'],
    flagPrimary: '#94322b', flagSecondary: '#c48c32', flagAccent: '#f2eadc', flagMotif: 'sun',
  },
  {
    key: 'travancore', name: 'Kingdom of Travancore', shortName: 'Kerala',
    color: '#3c7a62', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Cochin', capitalLon: 76.27, capitalLat: 9.93,
    treasury: 1080, techLevel: 0, baseLiteracy: 0.28, popScale: 0.98,
    laws: [0, 0, 1, 3, 2, 2, 1], taxRate: 0.22, tariffLevel: 0.08,
    ruler1667: 'Aditya Varma', ruler1836: 'Swathi Thirunal',
    cabinetSeed: ['Ramayyan Dalawa', 'Kesava Pillai', 'Velu Thampi', 'Marthanda Pillai'],
    flagPrimary: '#7d282c', flagSecondary: '#e5cf94', flagAccent: '#2f6a52', flagMotif: 'lotus',
  },
  {
    key: 'madurai', name: 'Madurai Nayaks', shortName: 'Madurai',
    color: '#b8823c', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Madurai', capitalLon: 78.12, capitalLat: 9.93,
    treasury: 1040, techLevel: 0, baseLiteracy: 0.24, popScale: 1.00,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Chokkanatha Nayak', ruler1836: 'Tondaiman Raja',
    cabinetSeed: ['Ariyanatha Mudaliar', 'Mangammal', 'Dalavai Narasappaya', 'Vengala Aiyar'],
    flagPrimary: '#b8823c', flagSecondary: '#8c2f2c', flagAccent: '#f2eadc', flagMotif: 'lotus',
  },
  {
    key: 'tanjore', name: 'Thanjavur Marathas', shortName: 'Tanjore',
    color: '#a84f5c', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Madras', capitalLon: 80.27, capitalLat: 13.08,
    treasury: 1120, techLevel: 0, baseLiteracy: 0.25, popScale: 1.00,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'Vijayaraghava Nayak', ruler1836: 'Serfoji II',
    cabinetSeed: ['Ekoji Bhonsle', 'Raghunatha Pandit', 'Govinda Dikshita', 'Dattaji'],
    flagPrimary: '#a84a54', flagSecondary: '#e5bf58', flagAccent: '#2f5c4a', flagMotif: 'chevron',
  },
  {
    key: 'rajputana', name: 'Rajput Confederacy', shortName: 'Rajputana',
    color: '#b85a4a', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Jaipur', capitalLon: 75.79, capitalLat: 26.91,
    treasury: 1220, techLevel: 0, baseLiteracy: 0.20, popScale: 0.96,
    laws: [0, 0, 0, 1, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Maharana Raj Singh', ruler1836: 'Sawai Jai Singh III',
    cabinetSeed: ['Jaswant Singh', 'Durgadas Rathore', 'Jai Singh II', 'Sangram Singh'],
    flagPrimary: '#b85042', flagSecondary: '#e8bc52', flagAccent: '#f2ece1', flagMotif: 'sun',
  },
  {
    key: 'sikh', name: 'Punjab Misls', shortName: 'Punjab',
    color: '#3c5882', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Lahore', capitalLon: 74.35, capitalLat: 31.52,
    treasury: 1380, techLevel: 0, baseLiteracy: 0.20, popScale: 1.05,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Guru Tegh Bahadur', ruler1836: 'Maharaja Ranjit Singh', name1836: 'Sikh Empire',
    cabinetSeed: ['Hari Singh Nalwa', 'Dhyan Singh Dogra', 'Fakir Azizuddin', 'Akali Phula Singh'],
    flagPrimary: '#365480', flagSecondary: '#e2a43c', flagAccent: '#f2efe6', flagMotif: 'wheel',
  },
  {
    key: 'awadh', name: 'Subah of Awadh', shortName: 'Awadh',
    color: '#7c8f4c', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Lucknow', capitalLon: 80.95, capitalLat: 26.85,
    treasury: 1280, techLevel: 0, baseLiteracy: 0.20, popScale: 1.15,
    laws: [0, 0, 0, 2, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.12,
    ruler1667: 'Saadat Khan', ruler1836: 'Nasir-ud-Din Haidar',
    cabinetSeed: ['Safdar Jang', 'Shuja-ud-Daula', 'Raja Tikait Rai', 'Almas Ali Khan'],
    flagPrimary: '#2f6a44', flagSecondary: '#e8c454', flagAccent: '#94322e', flagMotif: 'crescent',
  },
  {
    key: 'bengal', name: 'Subah of Bengal', shortName: 'Bengal',
    color: '#467a8a', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Calcutta', capitalLon: 88.36, capitalLat: 22.57,
    treasury: 2450, techLevel: 0, baseLiteracy: 0.24, popScale: 1.38,
    laws: [0, 0, 1, 3, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.10,
    ruler1667: 'Shaista Khan', ruler1836: 'Lord Auckland', name1836: 'British Bengal',
    cabinetSeed: ['Murshid Quli Khan', 'Jagat Seth', 'Alivardi Khan', 'Mirza Najaf'],
    flagPrimary: '#2f667a', flagSecondary: '#d8b658', flagAccent: '#f2ece1', flagMotif: 'lotus',
  },
  {
    key: 'ahom', name: 'Ahom Kingdom', shortName: 'Assam',
    color: '#526e58', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Guwahati', capitalLon: 91.74, capitalLat: 26.14,
    treasury: 720, techLevel: 0, baseLiteracy: 0.18, popScale: 0.88,
    laws: [0, 0, 0, 1, 3, 2, 0], taxRate: 0.22, tariffLevel: 0.14,
    ruler1667: 'Chakradhwaj Singha', ruler1836: 'Purandar Singha',
    cabinetSeed: ['Lachit Borphukan', 'Atan Burhagohain', 'Momai Tamuli', 'Ruchinath Burhagohain'],
    flagPrimary: '#4a6b4e', flagSecondary: '#e2bd58', flagAccent: '#943a2e', flagMotif: 'dragon',
  },
  {
    key: 'nepal', name: 'Gorkha & Nepal', shortName: 'Nepal',
    color: '#8f3a44', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Kathmandu', capitalLon: 85.32, capitalLat: 27.72,
    treasury: 640, techLevel: 0, baseLiteracy: 0.18, popScale: 0.82,
    laws: [0, 0, 0, 1, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.14,
    ruler1667: 'Pratap Malla', ruler1836: 'Rajendra Bikram Shah', name1836: 'Kingdom of Nepal',
    cabinetSeed: ['Bhimsen Thapa', 'Amar Singh Thapa', 'Prithvi Narayan', 'Kalu Pande'],
    flagPrimary: '#942e38', flagSecondary: '#2d4c7a', flagAccent: '#f2ece1', flagMotif: 'sun',
  },
  {
    key: 'kandy', name: 'Kingdom of Kandy', shortName: 'Ceylon',
    color: '#9c5a38', region: 'south_asia', cultureCode: 11,
    capitalHubName: 'Colombo', capitalLon: 79.86, capitalLat: 6.93,
    treasury: 920, techLevel: 0, baseLiteracy: 0.26, popScale: 0.90,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.22, tariffLevel: 0.08,
    ruler1667: 'Rajasinha II', ruler1836: 'Sri Vikrama',
    cabinetSeed: ['Pilima Talauve', 'Ehelepola', 'Keppetipola', 'Wickremesinghe'],
    flagPrimary: '#8c2f34', flagSecondary: '#e2bd56', flagAccent: '#c46b2c', flagMotif: 'lion',
  },

  // ── East Asia (12 new polities) ──
  {
    key: 'qing', name: 'Great Qing Empire', shortName: 'Qing',
    color: '#c49b36', region: 'east_asia', cultureCode: 13,
    capitalHubName: 'Beijing', capitalLon: 116.41, capitalLat: 39.90,
    treasury: 5800, techLevel: 0, baseLiteracy: 0.28, popScale: 1.55,
    laws: [0, 0, 5, 0, 4, 4, 1], taxRate: 0.25, tariffLevel: 0.22,
    ruler1667: 'Kangxi Emperor', ruler1836: 'Daoguang Emperor',
    cabinetSeed: ['Oboi', 'Mingzhu', 'Suoni', 'Shi Lang'],
    flagPrimary: '#d9b044', flagSecondary: '#2d5c8c', flagAccent: '#a82c26', flagMotif: 'dragon',
  },
  {
    key: 'wu_zhou', name: 'Pingxi Feudatory', shortName: 'Yunnan',
    color: '#6e5282', region: 'east_asia', cultureCode: 13,
    capitalHubName: 'Kunming', capitalLon: 102.71, capitalLat: 25.04,
    treasury: 1420, techLevel: 0, baseLiteracy: 0.22, popScale: 1.05,
    laws: [0, 0, 1, 1, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Wu Sangui', ruler1836: 'Lin Zexu',
    name1836: 'Yun-Gui Viceroyalty', shortName1836: 'Yun-Gui',
    cabinetSeed: ['Wu Yingxiong', 'Ma Bao', 'Guo Zhuangtu', 'Xia Guoxiang'],
    flagPrimary: '#634878', flagSecondary: '#e2c262', flagAccent: '#f0ece1', flagMotif: 'dragon',
  },
  {
    key: 'pingnan', name: 'Pingnan Feudatory', shortName: 'Canton',
    color: '#347d78', region: 'east_asia', cultureCode: 13,
    capitalHubName: 'Canton', capitalLon: 113.26, capitalLat: 23.13,
    treasury: 1780, techLevel: 0, baseLiteracy: 0.28, popScale: 1.25,
    laws: [0, 0, 1, 2, 3, 3, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Shang Kexi', ruler1836: 'Deng Tingzhen',
    name1836: 'Liangguang Viceroyalty', shortName1836: 'Liangguang',
    cabinetSeed: ['Shang Zhixin', 'Shen Shangda', 'Wang Guoguang', 'Li Xi'],
    flagPrimary: '#2d6f6a', flagSecondary: '#e8c458', flagAccent: '#a8342e', flagMotif: 'lotus',
  },
  {
    key: 'jingnan', name: 'Jingnan Feudatory', shortName: 'Fujian',
    color: '#4c789c', region: 'east_asia', cultureCode: 13,
    capitalHubName: 'Fuzhou', capitalLon: 119.30, capitalLat: 26.07,
    treasury: 1460, techLevel: 0, baseLiteracy: 0.28, popScale: 1.15,
    laws: [0, 0, 1, 2, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Geng Jimao', ruler1836: 'Chen Huacheng',
    name1836: 'Min-Zhe Viceroyalty', shortName1836: 'Min-Zhe',
    cabinetSeed: ['Geng Jingzhong', 'Zeng Yangxing', 'Xu Zhen', 'Liu Jinzhong'],
    flagPrimary: '#3e6b90', flagSecondary: '#e8cc6c', flagAccent: '#f2ece1', flagMotif: 'sun',
  },
  {
    key: 'tungning', name: 'Kingdom of Tungning', shortName: 'Taiwan',
    color: '#a8423a', region: 'east_asia', cultureCode: 13,
    capitalHubName: 'Tainan', capitalLon: 120.21, capitalLat: 22.99,
    treasury: 1280, techLevel: 0, baseLiteracy: 0.28, popScale: 0.96,
    laws: [0, 0, 1, 3, 2, 2, 1], taxRate: 0.21, tariffLevel: 0.08,
    ruler1667: 'Zheng Jing', ruler1836: 'Yao Ying',
    name1836: 'Taiwan Prefecture', shortName1836: 'Taiwan',
    cabinetSeed: ['Chen Yonghua', 'Liu Guoxuan', 'Feng Xifan', 'Zheng Kexue'],
    flagPrimary: '#94342e', flagSecondary: '#e2bd56', flagAccent: '#f2eadc', flagMotif: 'sun',
  },
  {
    key: 'tibet', name: 'Ganden Phodrang (Tibet)', shortName: 'Tibet',
    color: '#9c4e2e', region: 'east_asia', cultureCode: 12,
    capitalHubName: 'Lhasa', capitalLon: 91.11, capitalLat: 29.65,
    treasury: 860, techLevel: 0, baseLiteracy: 0.22, popScale: 0.72,
    laws: [0, 0, 0, 0, 2, 2, 0], taxRate: 0.20, tariffLevel: 0.18,
    ruler1667: '5th Dalai Lama', ruler1836: '10th Dalai Lama',
    cabinetSeed: ['Desi Sangye Gyatso', 'Sonam Rapten', 'Polhane', 'Shatra'],
    flagPrimary: '#94322a', flagSecondary: '#e5bd4c', flagAccent: '#2f5884', flagMotif: 'lotus',
  },
  {
    key: 'khoshut', name: 'Khoshut Khanate', shortName: 'Amdo',
    color: '#b88c52', region: 'east_asia', cultureCode: 12,
    capitalHubName: 'Xining', capitalLon: 101.78, capitalLat: 36.62,
    treasury: 640, techLevel: 0, baseLiteracy: 0.14, popScale: 0.68,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.14,
    ruler1667: 'Dayan Khan', ruler1836: 'Lobsang Danjin',
    cabinetSeed: ['Tenzin Dalai', 'Lhabzang Khan', 'Gushi Noyan', 'Batur Erdeni'],
    flagPrimary: '#a87c42', flagSecondary: '#f2eadc', flagAccent: '#365878', flagMotif: 'sun',
  },
  {
    key: 'khalkha', name: 'Khalkha Mongolia', shortName: 'Mongolia',
    color: '#4c6a8f', region: 'east_asia', cultureCode: 12,
    capitalHubName: 'Urga', capitalLon: 106.92, capitalLat: 47.92,
    treasury: 780, techLevel: 0, baseLiteracy: 0.14, popScale: 0.68,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.14,
    ruler1667: 'Chakhundorj', ruler1836: 'Bogd Gegeen',
    cabinetSeed: ['Zanabazar', 'Sholoi Ubashi', 'Tsetsen Khan', 'Jasagtu Khan'],
    flagPrimary: '#365c8a', flagSecondary: '#c43e32', flagAccent: '#e5bf52', flagMotif: 'sun',
  },
  {
    key: 'joseon', name: 'Joseon Korea', shortName: 'Joseon',
    color: '#3e548a', region: 'east_asia', cultureCode: 14,
    capitalHubName: 'Seoul', capitalLon: 126.98, capitalLat: 37.57,
    treasury: 1850, techLevel: 0, baseLiteracy: 0.34, popScale: 1.12,
    laws: [0, 0, 5, 0, 3, 4, 1], taxRate: 0.24, tariffLevel: 0.22,
    ruler1667: 'King Hyeonjong', ruler1836: 'King Heonjong',
    cabinetSeed: ['Song Si-yeol', 'Heo Jeok', 'Kim Yuk', 'Yun Hyu'],
    flagPrimary: '#f2eee6', flagSecondary: '#365890', flagAccent: '#a83430', flagMotif: 'sun',
  },
  {
    key: 'tokugawa', name: 'Tokugawa Shogunate', shortName: 'Japan',
    color: '#9c3642', region: 'east_asia', cultureCode: 15,
    capitalHubName: 'Edo', capitalLon: 139.77, capitalLat: 35.68,
    treasury: 2950, techLevel: 0, baseLiteracy: 0.42, popScale: 1.25,
    laws: [0, 0, 5, 0, 3, 4, 1], taxRate: 0.25, tariffLevel: 0.24,
    ruler1667: 'Tokugawa Ietsuna', ruler1836: 'Tokugawa Ienari',
    cabinetSeed: ['Hoshina Masayuki', 'Sakai Tadakiyo', 'Inaba Masanori', 'Matsudaira Nobutsuna'],
    flagPrimary: '#f4efe6', flagSecondary: '#9c2c34', flagAccent: '#2b2420', flagMotif: 'sun',
  },
  {
    key: 'ryukyu', name: 'Ryukyu Kingdom', shortName: 'Ryukyu',
    color: '#6b4e8c', region: 'east_asia', cultureCode: 15,
    capitalHubName: 'Naha', capitalLon: 127.68, capitalLat: 26.21,
    treasury: 560, techLevel: 0, baseLiteracy: 0.30, popScale: 0.85,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Shō Shitsu', ruler1836: 'Shō Iku',
    cabinetSeed: ['Shō Shōken', 'Tei Junsoku', 'Sai On', 'Gima Shinjo'],
    flagPrimary: '#365884', flagSecondary: '#e5bd52', flagAccent: '#f2ece1', flagMotif: 'diamond',
  },
  {
    key: 'ainu', name: 'Ezo & Ainu Kotan', shortName: 'Ezo',
    color: '#4e6f62', region: 'east_asia', cultureCode: 15,
    capitalHubName: 'Sapporo', capitalLon: 141.35, capitalLat: 43.06,
    treasury: 420, techLevel: 0, baseLiteracy: 0.14, popScale: 0.62,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.18, tariffLevel: 0.12,
    ruler1667: 'Shakushain', ruler1836: 'Matsumae Akihiro',
    cabinetSeed: ['Onibishi', 'Menashi Kamui', 'Chikap', 'Kamuiyukar'],
    flagPrimary: '#365c52', flagSecondary: '#d9c496', flagAccent: '#f0ece1', flagMotif: 'chevron',
  },

  // ── Mainland SE Asia (9 new polities) ──
  {
    key: 'ayutthaya', name: 'Kingdom of Ayutthaya', shortName: 'Siam',
    color: '#467ca8', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Bangkok', capitalLon: 100.50, capitalLat: 13.76,
    treasury: 1680, techLevel: 0, baseLiteracy: 0.26, popScale: 1.05,
    laws: [0, 0, 1, 3, 3, 2, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'King Narai', ruler1836: 'Rama III', name1836: 'Rattanakosin Siam',
    cabinetSeed: ['Kosa Pan', 'Constantine Phaulkon', 'Phetracha', 'Kosa Lek'],
    flagPrimary: '#942e32', flagSecondary: '#e5bf52', flagAccent: '#f2ece1', flagMotif: 'wheel',
  },
  {
    key: 'toungoo', name: 'Toungoo Burma', shortName: 'Burma',
    color: '#a8643a', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Ava', capitalLon: 96.09, capitalLat: 21.86,
    treasury: 1340, techLevel: 0, baseLiteracy: 0.24, popScale: 1.02,
    laws: [0, 0, 0, 2, 3, 2, 0], taxRate: 0.24, tariffLevel: 0.12,
    ruler1667: 'Pye Min', ruler1836: 'Bagyidaw', name1836: 'Konbaung Burma',
    cabinetSeed: ['Maha Bandula', 'Binnya Dala', 'Minye Kyawhtin', 'Kyawswa'],
    flagPrimary: '#a8522e', flagSecondary: '#e8c456', flagAccent: '#2f6a44', flagMotif: 'sun',
  },
  {
    key: 'arakan', name: 'Kingdom of Mrauk U', shortName: 'Arakan',
    color: '#6e7e5c', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Mrauk U', capitalLon: 93.19, capitalLat: 20.60,
    treasury: 680, techLevel: 0, baseLiteracy: 0.20, popScale: 0.86,
    laws: [0, 0, 1, 2, 2, 1, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'Sanda Thudhamma', ruler1836: 'Kyaw Htwe',
    cabinetSeed: ['Thiri Thudhamma', 'Maha Pyinnya Kyaw', 'Min Raza', 'Ugga Bala'],
    flagPrimary: '#526842', flagSecondary: '#d8b658', flagAccent: '#943a2e', flagMotif: 'lotus',
  },
  {
    key: 'lan_na', name: 'Kingdom of Lan Na', shortName: 'Lan Na',
    color: '#789448', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Chiang Mai', capitalLon: 98.99, capitalLat: 18.79,
    treasury: 720, techLevel: 0, baseLiteracy: 0.22, popScale: 0.88,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.21, tariffLevel: 0.12,
    ruler1667: 'Phra Saen Mueang', ruler1836: 'Phutta Wong',
    cabinetSeed: ['Kawila', 'Thammalangka', 'Setthirat', 'Chao Inthap'],
    flagPrimary: '#4a7042', flagSecondary: '#e8c456', flagAccent: '#a8342e', flagMotif: 'lotus',
  },
  {
    key: 'lan_xang', name: 'Kingdom of Lan Xang', shortName: 'Laos',
    color: '#9c5a7a', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Vientiane', capitalLon: 102.63, capitalLat: 17.97,
    treasury: 740, techLevel: 0, baseLiteracy: 0.20, popScale: 0.86,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.21, tariffLevel: 0.12,
    ruler1667: 'Sourigna Vongsa', ruler1836: 'Anouvong',
    cabinetSeed: ['Chao Fa Ngum', 'Phra Maha Thep', 'Nokaeo', 'Chao Ratsavong'],
    flagPrimary: '#8c324e', flagSecondary: '#f2eadc', flagAccent: '#e2bd56', flagMotif: 'lotus',
  },
  {
    key: 'dai_viet_trinh', name: 'Đại Việt (Trịnh)', shortName: 'Tonkin',
    color: '#b84238', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Hanoi', capitalLon: 105.85, capitalLat: 21.03,
    treasury: 1320, techLevel: 0, baseLiteracy: 0.28, popScale: 1.15,
    laws: [0, 0, 1, 2, 3, 3, 0], taxRate: 0.24, tariffLevel: 0.14,
    ruler1667: 'Trịnh Tạc', ruler1836: 'Minh Mạng', name1836: 'Nguyễn Vietnam',
    cabinetSeed: ['Trịnh Căn', 'Phạm Công Trứ', 'Lê Huyền Tông', 'Nguyễn Trãi'],
    flagPrimary: '#a8342e', flagSecondary: '#e5bf52', flagAccent: '#f2eadc', flagMotif: 'sun',
  },
  {
    key: 'dai_viet_nguyen', name: 'Đàng Trong (Nguyễn)', shortName: 'Cochinchina',
    color: '#cc8238', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Hue', capitalLon: 107.59, capitalLat: 16.46,
    treasury: 1180, techLevel: 0, baseLiteracy: 0.26, popScale: 1.04,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.22, tariffLevel: 0.10,
    ruler1667: 'Nguyễn Phúc Tần', ruler1836: 'Nguyễn Công Trứ',
    cabinetSeed: ['Đào Duy Từ', 'Nguyễn Hữu Tiến', 'Nguyễn Phúc Thái', 'Lê Văn Duyệt'],
    flagPrimary: '#cc8238', flagSecondary: '#942e2a', flagAccent: '#f2eadc', flagMotif: 'dragon',
  },
  {
    key: 'cambodia', name: 'Kingdom of Cambodia', shortName: 'Cambodia',
    color: '#6b4c8c', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Phnom Penh', capitalLon: 104.92, capitalLat: 11.56,
    treasury: 720, techLevel: 0, baseLiteracy: 0.22, popScale: 0.90,
    laws: [0, 0, 0, 2, 2, 1, 0], taxRate: 0.22, tariffLevel: 0.12,
    ruler1667: 'Barom Reachea VIII', ruler1836: 'Ang Mey',
    cabinetSeed: ['Chey Chettha', 'Oknha Chakrey', 'Ang Duong', 'Kralahom'],
    flagPrimary: '#364d84', flagSecondary: '#a83430', flagAccent: '#f2ece1', flagMotif: 'lotus',
  },
  {
    key: 'shan', name: 'Shan States', shortName: 'Shan',
    color: '#9c8c5c', region: 'se_asia_mainland', cultureCode: 16,
    capitalHubName: 'Taunggyi', capitalLon: 97.04, capitalLat: 20.79,
    treasury: 560, techLevel: 0, baseLiteracy: 0.16, popScale: 0.80,
    laws: [0, 0, 0, 1, 2, 1, 0], taxRate: 0.21, tariffLevel: 0.12,
    ruler1667: 'Sao Hso Hom', ruler1836: 'Sao Hkun Kyi',
    cabinetSeed: ['Hsipaw Saopha', 'Yawnghwe Saopha', 'Kengtung Saopha', 'Hsenwi Saopha'],
    flagPrimary: '#c49c36', flagSecondary: '#2d6a44', flagAccent: '#94322e', flagMotif: 'sun',
  },

  // ── Maritime SE Asia (10 new polities) ──
  {
    key: 'aceh', name: 'Sultanate of Aceh', shortName: 'Aceh',
    color: '#346a4e', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Banda Aceh', capitalLon: 95.32, capitalLat: 5.55,
    treasury: 1120, techLevel: 0, baseLiteracy: 0.24, popScale: 0.94,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.21, tariffLevel: 0.08,
    ruler1667: 'Safiatuddin Syah', ruler1836: 'Alauddin Mansur',
    cabinetSeed: ['Abdurrauf as-Singkili', 'Panglima Polem', 'Teuku Umar', 'Laksamana Keumalahayati'],
    flagPrimary: '#8c2b30', flagSecondary: '#f2ece1', flagAccent: '#e2bd56', flagMotif: 'crescent',
  },
  {
    key: 'johor', name: 'Sultanate of Johor', shortName: 'Johor',
    color: '#2e587d', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Malacca', capitalLon: 102.25, capitalLat: 2.19,
    treasury: 1240, techLevel: 0, baseLiteracy: 0.26, popScale: 0.96,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.20, tariffLevel: 0.06,
    ruler1667: 'Abdul Jalil III', ruler1836: 'Hussein Shah',
    cabinetSeed: ['Tun Sri Lanang', 'Laksamana Abdul Jamil', 'Bendahara Habib', 'Temenggong Ibrahim'],
    flagPrimary: '#24466c', flagSecondary: '#9c2c34', flagAccent: '#f2ece1', flagMotif: 'crescent',
  },
  {
    key: 'kedah', name: 'Kedah & Patani', shortName: 'Kedah',
    color: '#8f4842', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Kedah', capitalLon: 100.37, capitalLat: 6.12,
    treasury: 680, techLevel: 0, baseLiteracy: 0.22, popScale: 0.86,
    laws: [0, 0, 1, 3, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Rijaluddin Muhammad', ruler1836: 'Ahmad Tajuddin',
    cabinetSeed: ['Raja Hijau', 'Dato Bendahara', 'Wan Muhammad', 'Syed Alwi'],
    flagPrimary: '#8c342e', flagSecondary: '#e5bf52', flagAccent: '#2f6a44', flagMotif: 'crescent',
  },
  {
    key: 'banten', name: 'Sultanate of Banten', shortName: 'Banten',
    color: '#52786a', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Batavia', capitalLon: 106.85, capitalLat: -6.21,
    treasury: 1320, techLevel: 0, baseLiteracy: 0.24, popScale: 1.06,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.21, tariffLevel: 0.06,
    ruler1667: 'Ageng Tirtayasa', ruler1836: 'Johannes van den Bosch', name1836: 'Dutch East Indies',
    cabinetSeed: ['Sheikh Yusuf', 'Pangeran Purbaya', 'Kyai Tapa', 'Ratu Bagus'],
    flagPrimary: '#365c52', flagSecondary: '#e5bf52', flagAccent: '#f2ece1', flagMotif: 'crescent',
  },
  {
    key: 'mataram', name: 'Sultanate of Mataram', shortName: 'Mataram',
    color: '#7d5232', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Yogyakarta', capitalLon: 110.36, capitalLat: -7.80,
    treasury: 1380, techLevel: 0, baseLiteracy: 0.24, popScale: 1.18,
    laws: [0, 0, 0, 2, 3, 2, 0], taxRate: 0.23, tariffLevel: 0.12,
    ruler1667: 'Amangkurat I', ruler1836: 'Pakubuwono VII',
    cabinetSeed: ['Trunajaya', 'Diponegoro', 'Tumenggung Baureksa', 'Pangeran Mangkubumi'],
    flagPrimary: '#8c322b', flagSecondary: '#f2ece1', flagAccent: '#c49c36', flagMotif: 'diamond',
  },
  {
    key: 'brunei', name: 'Bruneian Empire', shortName: 'Brunei',
    color: '#b89438', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Brunei', capitalLon: 114.94, capitalLat: 4.90,
    treasury: 860, techLevel: 0, baseLiteracy: 0.22, popScale: 0.86,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Abdul Hakkul Mubin', ruler1836: 'Omar Ali Saifuddien II',
    cabinetSeed: ['Muhyiddin', 'Pengiran Muda Hashim', 'Pengiran Bendahara', 'Dato Khamis'],
    flagPrimary: '#d9b444', flagSecondary: '#242220', flagAccent: '#a82c26', flagMotif: 'stripes',
  },
  {
    key: 'banjar', name: 'Sultanate of Banjar', shortName: 'Banjar',
    color: '#5a7042', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Banjarmasin', capitalLon: 114.59, capitalLat: -3.32,
    treasury: 640, techLevel: 0, baseLiteracy: 0.18, popScale: 0.82,
    laws: [0, 0, 1, 3, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.08,
    ruler1667: 'Sultan Rakyatullah', ruler1836: 'Adam Al-Watsiq',
    cabinetSeed: ['Pangeran Antasari', 'Ratu Zaleha', 'Aria Trenggana', 'Kiai Martadipura'],
    flagPrimary: '#d9b444', flagSecondary: '#242220', flagAccent: '#2f6a44', flagMotif: 'stripes',
  },
  {
    key: 'makassar', name: 'Sultanate of Gowa', shortName: 'Makassar',
    color: '#9c3a4c', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Makassar', capitalLon: 119.43, capitalLat: -5.14,
    treasury: 940, techLevel: 0, baseLiteracy: 0.22, popScale: 0.90,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.20, tariffLevel: 0.06,
    ruler1667: 'Sultan Hasanuddin', ruler1836: 'I Kumala',
    cabinetSeed: ['Karaeng Pattingalloang', 'Arung Palakka', 'Karaeng Galesong', 'Karaeng Karunrung'],
    flagPrimary: '#942e38', flagSecondary: '#f2ece1', flagAccent: '#365884', flagMotif: 'crescent',
  },
  {
    key: 'ternate', name: 'Maluku Spice Sultanates', shortName: 'Ternate',
    color: '#6e3a52', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Ternate', capitalLon: 127.38, capitalLat: 0.79,
    treasury: 820, techLevel: 0, baseLiteracy: 0.20, popScale: 0.80,
    laws: [0, 0, 1, 3, 2, 1, 0], taxRate: 0.20, tariffLevel: 0.06,
    ruler1667: 'Mandar Syah', ruler1836: 'Muhammad Zain',
    cabinetSeed: ['Sultan Nuku', 'Sultan Saifuddin', 'Kapita Pattimura', 'Kaicil Sibori'],
    flagPrimary: '#633248', flagSecondary: '#e5bf52', flagAccent: '#f2ece1', flagMotif: 'star',
  },
  {
    key: 'manila', name: 'Captaincy of Manila', shortName: 'Philippines',
    color: '#8f6c3c', region: 'se_asia_maritime', cultureCode: 17,
    capitalHubName: 'Manila', capitalLon: 120.98, capitalLat: 14.60,
    treasury: 1380, techLevel: 0, baseLiteracy: 0.26, popScale: 0.96,
    laws: [0, 0, 1, 3, 2, 2, 0], taxRate: 0.21, tariffLevel: 0.08,
    ruler1667: 'Diego de Salcedo', ruler1836: 'Gabriel de Torres', name1836: 'Spanish Philippines',
    cabinetSeed: ['Manuel de Leon', 'Francisco Laksamana', 'Miguel de Loarca', 'Juan de Salcedo'],
    flagPrimary: '#942e2a', flagSecondary: '#e2bd56', flagAccent: '#365884', flagMotif: 'sun',
  },
];

const ASIA_1836_TECH1_KEYS = new Set<string>([
  'qing',
  'tokugawa',
  'joseon',
  'safavid',
  'mughal',
  'maratha',
  'sikh',
  'bengal',
  'golconda',
  'mysore',
  'ayutthaya',
  'dai_viet_trinh',
  'oman',
  'manila',
  'banten',
  'pingnan',
  'jingnan',
  'wu_zhou',
]);

/** Converts `ASIA_POLITIES` into full `CountrySeed[]` matching `scenario1667.ts` / `scenario1836.ts`. */
export function buildAsiaCountrySeeds(startId: number, year: 1667 | 1836): CountrySeed[] {
  return ASIA_POLITIES.map((p, idx) => {
    const id = startId + idx;
    const is1836 = year === 1836;
    const rulerName = is1836 ? p.ruler1836 : p.ruler1667;
    const name = is1836 && p.name1836 ? p.name1836 : p.name;
    const shortName = is1836 && p.shortName1836 ? p.shortName1836 : p.shortName;
    const color = is1836 && p.color1836 ? p.color1836 : p.color;
    const treasury = Math.round(p.treasury * (is1836 ? 1.45 : 1.0));
    const baseLiteracy = Math.min(0.75, p.baseLiteracy + (is1836 ? 0.08 : 0.0));
    const popScale = p.popScale * (is1836 ? 1.18 : 1.0);
    const cabinet: CabinetSeed[] = [
      { name: rulerName, role: 'ruler', igId: IgId.Landowners, ideologyId: IdeologyId.Traditionalist, age: 38 + (idx % 18), admin: 5 + (idx % 4), econ: 5 + ((idx + 1) % 4), diplo: 5 + ((idx + 2) % 4), military: 5 + ((idx + 3) % 4) },
      { name: p.cabinetSeed[0], role: 'chancellor', igId: IgId.Intelligentsia, ideologyId: IdeologyId.Statist, age: 42 + (idx % 15), admin: 6 + (idx % 3), econ: 5 + ((idx + 1) % 3), diplo: 6 + ((idx + 2) % 3), military: 4 + (idx % 3) },
      { name: p.cabinetSeed[1], role: 'treasurer', igId: IgId.Industrialists, ideologyId: IdeologyId.Mercantile, age: 40 + (idx % 14), admin: 5 + (idx % 3), econ: 7 + (idx % 3), diplo: 5 + (idx % 3), military: 3 + (idx % 3) },
      { name: p.cabinetSeed[2], role: 'marshal', igId: IgId.ArmedForces, ideologyId: IdeologyId.Militarist, age: 39 + (idx % 16), admin: 4 + (idx % 3), econ: 4 + (idx % 2), diplo: 5 + (idx % 3), military: 6 + (idx % 4) },
      { name: p.cabinetSeed[3], role: 'admiral', igId: IgId.ArmedForces, ideologyId: IdeologyId.Mercantile, age: 37 + (idx % 15), admin: 4 + (idx % 3), econ: 5 + (idx % 3), diplo: 5 + (idx % 3), military: 6 + (idx % 3) },
    ];
    const techLevel = is1836
      ? Math.min(2, p.techLevel1836 ?? (p.techLevel + (ASIA_1836_TECH1_KEYS.has(p.key) ? 1 : 0)))
      : p.techLevel;
    return {
      id,
      key: p.key,
      name,
      shortName,
      color,
      capitalHubName: p.capitalHubName,
      treasury,
      techLevel,
      baseLiteracy,
      popScale,
      laws: p.laws,
      taxRate: p.taxRate,
      tariffLevel: p.tariffLevel,
      cabinet,
    };
  });
}

export const ASIA_POLITY_BY_KEY: ReadonlyMap<string, AsiaPolityMeta> = new Map(
  ASIA_POLITIES.map((p) => [p.key, p]),
);

export const ASIA_REGION_LABELS: Record<AsiaRegion | 'europe' | 'all', string> = {
  all: 'All Eurasia',
  europe: 'Europe',
  middle_east: 'Middle East',
  central_asia: 'Central Asia',
  south_asia: 'South Asia',
  east_asia: 'East Asia',
  se_asia_mainland: 'Indochina',
  se_asia_maritime: 'East Indies',
  siberia: 'Siberia',
};

/** Default starting building seeds for Asian capital hubs so Silk Road/Indian Ocean hubs thrive from day 1. */
export const ASIA_CAPITAL_BUILDING_BONUS: Partial<Record<string, readonly BuildingSeed[]>> = {
  qing: [{ buildingId: 0 as BuildingSeed['buildingId'], level: 2 }],
  tokugawa: [{ buildingId: 0 as BuildingSeed['buildingId'], level: 2 }],
  mughal: [{ buildingId: 0 as BuildingSeed['buildingId'], level: 2 }],
};
