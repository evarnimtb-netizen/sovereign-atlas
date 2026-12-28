export interface GlossaryEntry {
  key: string;
  title: string;
  description: string;
  relatedTerms?: readonly string[];
}

export const GLOSSARY: Readonly<Record<string, GlossaryEntry>> = {
  effective_tax: {
    key: 'effective_tax',
    title: 'Effective Tax Rate',
    description:
      'Actual revenue share collected from the realm after subtracting administrative Tax Waste.',
    relatedTerms: ['tax_waste', 'admin_efficiency'],
  },
  tax_waste: {
    key: 'tax_waste',
    title: 'Tax Waste',
    description:
      'Uncollected revenue lost to weak bureaucracy, smuggling, distance from capital, and low state control.',
    relatedTerms: ['admin_efficiency', 'bureaucracy'],
  },
  admin_efficiency: {
    key: 'admin_efficiency',
    title: 'Administrative Efficiency',
    description:
      'Governed universally by Chancery & Administration buildings, Paper supply, Literacy, and Meritocratic Civil Service.',
    relatedTerms: ['bureaucracy'],
  },
  credit_apr: {
    key: 'credit_apr',
    title: 'Sovereign Credit APR',
    description:
      'Annualized interest rate on national debt. Lowered by Banks/Exchanges and skilled Finance Ministers; raised by Debt/GDP and Turmoil.',
    relatedTerms: ['debt_to_gdp', 'bank_reduction'],
  },
  debt_to_gdp: {
    key: 'debt_to_gdp',
    title: 'Debt-to-GDP Ratio',
    description:
      'Total borrowed principal relative to the economy’s productive output. Approaching 100% triggers steep risk premiums.',
  },
  bank_reduction: {
    key: 'bank_reduction',
    title: 'Banking Liquidity',
    description:
      'Merchant Banks, Giro Clearing Houses, and Bourses deepen capital markets and cut sovereign borrowing costs.',
  },
  minister_reduction: {
    key: 'minister_reduction',
    title: 'Finance Minister Skill',
    description:
      'A high-Economy Treasurer reassures creditors and directly lowers sovereign interest spreads.',
  },
  turmoil_premium: {
    key: 'turmoil_premium',
    title: 'Turmoil Risk Premium',
    description:
      'Civil unrest, angry Interest Groups, and radicals raise default fear among creditors.',
  },
  market_access: {
    key: 'market_access',
    title: 'Market Access',
    description:
      'Share of local production and demand connected to the national market. Driven by Roads, Ports, Canals, and Railways.',
    relatedTerms: ['infra_balance'],
  },
  infra_balance: {
    key: 'infra_balance',
    title: 'Infrastructure Balance',
    description:
      'Local transport capacity minus demand from population and industry. Negative balance traps prices locally.',
  },
  qual_ratio: {
    key: 'qual_ratio',
    title: 'Qualification Ratio',
    description:
      'Availability of literate Clerks, Engineers, and Academics required to staff advanced Production Methods.',
    relatedTerms: ['literacy'],
  },
  bureaucracy: {
    key: 'bureaucracy',
    title: 'Bureaucracy Capacity',
    description:
      'Surplus funds institutions, trade routes, and low Tax Waste. Negative balance causes nationwide revenue leakage.',
    relatedTerms: ['tax_waste'],
  },
  legitimacy: {
    key: 'legitimacy',
    title: 'Government Legitimacy',
    description:
      'Coalition support weighted by Interest Group clout, Voting Law, and Head of State standing.',
  },
  gdp_per_capita: {
    key: 'gdp_per_capita',
    title: 'GDP per Capita (£/cap)',
    description:
      'Annualized real value-added per inhabitant across extraction, industry, logistics, commerce, and civic institutions.',
  },
  sol: {
    key: 'sol',
    title: 'Standard of Living',
    description:
      'Household prosperity index (1–30) derived from wages, dividends, tax burden, and local goods prices.',
  },
  literacy: {
    key: 'literacy',
    title: 'Literacy',
    description:
      'Share of adults able to read and train into skilled professions. Raised by Universities, Press, and Education.',
  },
  supply_health: {
    key: 'supply_health',
    title: 'Theater Supply Health',
    description:
      'Fraction of required Arms, Grain, Steel, and Convoys reaching the front along the live logistics graph.',
  },
  control: {
    key: 'control',
    title: 'State Control',
    description:
      'Effective crown/republican reach over a state. Higher Control raises tax collection efficiency and cuts Tax Waste; driven by Proximity and local Administration.',
    relatedTerms: ['proximity', 'tax_waste'],
  },
  proximity: {
    key: 'proximity',
    title: 'Capital Proximity',
    description:
      'Distance-decay reach from the capital along land, rivers, and sea lanes. Building Roads, Canals, Ports, and Railways slashes transit cost and raises Proximity.',
    relatedTerms: ['control', 'market_access'],
  },
};
