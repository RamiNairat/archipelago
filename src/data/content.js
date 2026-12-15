// Every professional fact on the site, in one place: the portfolio pages, the in-world destination panels,
// the project exhibits on Project airspace, the page metadata and the tests all read from here.
// Pure data (no imports) so node tests can check it. Copy rule: no em or en dashes anywhere.

/** External links. Change a URL here and every button follows. `null` means "not public yet": no button is drawn. */
export const LINKS = {
  site: 'https://rami-portfolio-puce.vercel.app/',
  email: 'rami.nairatt@gmail.com',
  linkedin: 'https://www.linkedin.com/in/raminairatt/',
  // The handle may become RamiNairatt later: edit it here only.
  github: 'https://github.com/RamiNairat',
  resume: '/Rami-Nairatt-Resume-2026.pdf',
  /** Public source repositories. The tracker is not public yet. */
  repos: { meridian: 'https://github.com/RamiNairat/meridian', archipelago: 'https://github.com/RamiNairat/archipelago', tracker: null },
  /** Hosted demos. Archipelago is this site; Meridian runs locally only. */
  demos: { meridian: null, tracker: null },
};

export const PROFILE = {
  name: 'Rami Nairatt',
  first: 'Rami',
  location: 'Mississauga, Ontario, Canada',
  shortLocation: 'Mississauga, ON',
  title: 'Data analytics, engineering and interactive development',
  pageTitle: 'Rami Nairatt | Data Analytics, Engineering & Interactive Development',
  description: 'Rami Nairatt is a Digital Enterprise Management and Statistics student at the University of Toronto Mississauga who builds software, analyses data and explores how technology can improve business decisions.',
  intro: 'I’m Rami, a Digital Enterprise Management and Statistics student at the University of Toronto. I build software, analyse data, and explore how technology can improve business decisions.',
  interests: ['Data Analytics', 'Data Engineering', 'Business Intelligence', 'Applied Statistics', 'Product Analytics', 'Technology Consulting', 'Software Engineering', 'Digital Business'],
};

export const EDUCATION = {
  school: 'University of Toronto Mississauga',
  university: 'University of Toronto',
  campus: 'Mississauga, Ontario',
  degree: 'Honours Bachelor of Arts (HBA)',
  degreeShort: 'HBA',
  specialist: 'Digital Enterprise Management',
  major: 'Statistics',
  expected: 'August 2028',
  /** The one-line version used in tight spaces. */
  line: 'Digital Enterprise Management Specialist | Statistics Major',
};

export const ABOUT = {
  intro: 'I’m a Digital Enterprise Management and Statistics student at the University of Toronto with an interest in data engineering, analytics and software development. I enjoy building tools that turn complicated information into practical decisions.',
  more: 'My work ranges from retail inventory optimization and automated analytics pipelines to interactive 3D applications. Alongside my studies, I’ve gained experience in technology sales, e‑commerce and marketplace compliance.',
  /** Three figures, each labelled with what it actually measures. Synthetic data is called synthetic. */
  stats: [
    { value: '5M+', label: 'Synthetic records processed in Meridian’s warehouse scale test', note: 'Synthetic' },
    { value: '30+', label: 'Amazon sellers advised through Averis Compliance', note: 'Client work' },
    { value: '64', label: 'Paired inventory simulation scenarios evaluated in Meridian', note: 'Synthetic' },
  ],
};

/* ---------------------------------------------------------------- projects */
// Three case studies. Every figure below comes from the project's own saved results:
// Meridian from its V2.1 release files (RELIABILITY.md, BENCHMARKS.md, docs/VALIDATION.md, results/v21),
// Archipelago from this repository, the tracker from Rami's own description of it.

/** Optimizer minus greedy contribution (CAD) for each of the 64 paired trials of Meridian's strict research run
 *  (results/v21/runs/research-bb63a204…json, seeds 93200 to 93263). Synthetic retailer. */
export const MERIDIAN_PAIRED = [-44.04, 66.17, 7.29, 115.99, 122.96, 26.18, -43.96, 21, 22.24, 12.17, 88.9, -110.91, -81.35, 98.94, 13.05, 153.77, 82.83, 12.2, -2.9, 4.92, 38.96, 115.19, 76.96, -4.48, 58.35, -21.73, -39.78, 95.8, -37.32, 38.9, -21.86, 5.76, 12.07, 41.55, 14.79, 29.71, -30.46, 33.57, -21.54, -20.59, 75.37, 23.67, 16.96, 3.3, 0.81, -7.74, 23.44, 16.09, -113.29, 52.35, 29.29, 14.49, 9.55, 55.47, 18.47, 26.99, 50.4, 0.53, 31.35, 9.34, -19.38, -47.58, 6.4, -30.17];

/**
 * @typedef {{value:string,label:string}} Metric
 * @typedef {{title:string,text:string}} Step
 * @typedef {{src:string,w:number,h:number,alt:string,caption:string}} Screen
 * @typedef {{id:'meridian'|'archipelago'|'tracker',number:string,title:string,subtitle:string,dates:string,kind:string,summary:string,question:string,why:string,
 *   metrics:Metric[],approach:Step[],architecture:string[],decisions:string[],details:{label:string,value:string}[],stack:string[],limitations:string[],
 *   finding?:{title:string,text:string,why:string,caveat:string},sample?:{label:string,code:string},
 *   links:{repo:string|null,demo:string|null},screens:Screen[]}} Project
 */
/** @type {Project[]} */
export const PROJECTS = [
  {
    id: 'meridian',
    number: '01',
    title: 'Meridian',
    subtitle: 'Retail Intelligence & Inventory Optimization Platform',
    dates: 'Dec 2026 to Present',
    kind: 'Decision support · Data engineering · Optimization',
    summary: 'Meridian is a retail decision-support platform that combines demand forecasting, inventory optimization and business intelligence to help evaluate purchasing decisions under limited budgets and uncertain demand.',
    question: 'A buyer has CAD 15,000 for next week and 120 store and product lines competing for it. Which packs should arrive, and is a sophisticated optimizer actually better than a simple rule?',
    why: 'Most inventory dashboards stop at reporting. I wanted to follow a decision all the way through: from raw sales, to a forecast with honest uncertainty, to a budget-constrained order, to a replay that shows what that order would have done.',
    metrics: [
      { value: '5,006,880', label: 'synthetic warehouse rows in the scale test' },
      { value: '541,909', label: 'real transaction lines in the UCI forecasting study' },
      { value: '64', label: 'paired simulation scenarios' },
      { value: '96', label: 'passing Python tests, 83% combined coverage' },
    ],
    approach: [
      { title: 'Ingest and validate', text: 'Python loads sales, stock and supplier data, types and validates every column, and a rejected file leaves the last good data in place. Staging lands in Parquet and a DuckDB analytical warehouse, with dbt models and tests on top.' },
      { title: 'Forecast with evidence', text: 'Simple baselines such as weekday naive and 28-day means compete with pooled gradient boosting across rolling 28-day validation windows. The lowest validation error is selected, and an 80% interval travels with every forecast.' },
      { title: 'Optimize under constraints', text: 'Whole packs, one shared weekly cash budget, supplier caps and lead times. Each review is solved by dynamic programming or a mixed-integer linear program (HiGHS). If a proof runs out of time, a fallback is used and validated so it never scores below the greedy plan.' },
      { title: 'Replay and compare', text: 'Four-week replays constrain sales by available stock, add supplier delays and compare the optimizer with greedy, cover-rule and proportional policies on identical demand paths.' },
    ],
    architecture: ['Retail data ingestion', 'Data validation', 'DuckDB warehouse', 'Forecasting', 'Constrained optimization', 'Decision dashboard'],
    finding: {
      title: 'The optimizer won, by very little',
      text: 'Across 64 paired synthetic scenarios, the optimizer beat the greedy strategy in 46 and lost in 18. The average contribution improvement was CAD 18.37, about 0.0272% of a greedy average near CAD 67,445, with an approximate paired 95% interval of CAD 5.59 to 31.14.',
      why: 'The interval excludes zero, so the difference is real within the simulation, but it is economically tiny. The honest conclusion is that complex optimization has to be measured against a simpler baseline before it earns its extra compute and complexity.',
      caveat: 'Retailer purchasing outcomes are synthetic. They are not realized revenue, verified savings or deployed business impact. The UCI study uses real historical transactions and is separate from the purchasing simulation.',
    },
    decisions: [
      'Certify every weekly decision. A plan only counts as optimal when the solver proves it; anything else is labelled as a fallback and kept out of the certified benchmark.',
      'Separate research and interactive solver limits, so a slow proof never blocks the buyer’s screen.',
      'Score forecasts on signed bias as well as error, because a lower error that consistently underforecasts leaves shelves empty.',
      'Reconcile everything: three execution modes replay the same 64 scenario paths and 768 weekly decision records are checked for spend and the greedy floor.',
    ],
    details: [
      { label: 'Strict research run', value: '256 of 256 weekly decisions certified optimal, 0 fallbacks' },
      { label: 'Decision ledger', value: '768 weekly records across three execution modes on the same 64 paths' },
      { label: 'Warehouse scale test', value: '5,006,880 synthetic daily rows, reconciled between releases with matching input hashes' },
      { label: 'Forecasting study', value: 'UCI Online Retail: 541,909 lines reconciled to sales, returns, non-product codes and invalid prices' },
      { label: 'Testing', value: '96 Python tests passing, 83% branch-aware combined coverage, 99% for the solver' },
      { label: 'Reporting', value: 'dbt transformations and a Power BI ready star schema (eight Parquet tables and DAX measures)' },
    ],
    stack: ['Python', 'SQL', 'DuckDB', 'dbt', 'FastAPI', 'React', 'TypeScript', 'Dynamic programming', 'MILP', 'Gradient boosting'],
    limitations: [
      'The three-store Toronto retailer and every CAD outcome are simulated.',
      'A Power BI ready data model and measures exist. A finished Power BI Desktop report has not been built or validated.',
      'Docker execution and hosted CI are configured but not yet verified. Meridian currently runs locally.',
    ],
    links: { repo: 'meridian', demo: 'meridian' },
    screens: [
      { src: '/projects/meridian/overview.webp', w: 1440, h: 900, alt: 'Meridian executive overview: net revenue, margin, inventory turns, stockout frequency and forecast error for a simulated three-store retailer, with a daily performance chart and store table.', caption: 'Executive overview' },
      { src: '/projects/meridian/order.webp', w: 1440, h: 900, alt: 'Meridian order plan for a CAD 15,000 budget: 72 ordered lines, expected fill of 80.7%, a deferred-lines warning and the recommendation for one product with its forecast band.', caption: 'Order plan' },
      { src: '/projects/meridian/policy.webp', w: 1366, h: 768, alt: 'Meridian policy lab: expected contribution plotted against service weight, with the selected plan’s investment, fill rate and solver status.', caption: 'Policy lab' },
      { src: '/projects/meridian/paired.webp', w: 1366, h: 768, alt: 'Meridian paired simulation table comparing optimizer, greedy, cover rule and proportional policies, with solver status for each weekly review and a warning that fallback runs cannot replace the certified benchmark.', caption: 'Paired simulation' },
      { src: '/projects/meridian/forecast.webp', w: 1366, h: 768, alt: 'Meridian forecast lab on the UCI UK retail study: observed daily sales, forecast and 80% interval, with rolling forecast error by validation window.', caption: 'Forecast lab' },
    ],
  },
  {
    id: 'archipelago',
    number: '02',
    title: 'Archipelago',
    subtitle: 'Multiplayer 3D Portfolio & Flight Simulator',
    dates: 'Sep 2026 to Present',
    kind: 'Real-time 3D · Networking · Simulation',
    summary: 'An interactive browser-based world that transforms a personal portfolio into an explorable archipelago, combining flight simulation, real-time multiplayer and environmental systems.',
    question: 'Can a portfolio be something people want to explore, without making a recruiter work to find the facts?',
    why: 'I wanted one project that exercised everything at once: rendering, physics, networking, state machines, persistence and accessibility. It is also this site, so every visitor is a user.',
    metrics: [
      { value: '6', label: 'connected island destinations' },
      { value: '25', label: 'explorers per room, overflowing into new rooms' },
      { value: '8', label: 'race courses, four by air and four by sea' },
      { value: '12', label: 'mission templates across three job types' },
    ],
    approach: [
      { title: 'Rendering', text: 'React Three Fiber over three.js. Every island, building, tree, boat and person is generated in code, so there are no model downloads. Instanced meshes draw the islanders, and a shared stylised lighting patch keeps materials consistent.' },
      { title: 'Simulation', text: 'A pure JavaScript flight model handles lift, stalls, flaring, ground roll, wheel brakes and reverse. Landing is fully manual and judged on touchdown. On foot and at sea, a traversal state machine moves you between plane, walker and boat.' },
      { title: 'Multiplayer', text: 'A WebSocket relay on Cloudflare Workers Durable Objects. Rooms hold 25 explorers and overflow automatically. Every message is size checked, rate limited and sanitised, and the room keeps one shared clock for weather and events.' },
      { title: 'Systems', text: 'Deterministic weather and world events from the shared clock, scripted islanders with daily routines, race courses with gate validation and ghosts, and mini missions with offers that everyone in a room sees at the same time.' },
    ],
    architecture: ['React UI', 'Game loop', 'Flight model', 'Traversal', 'three.js renderer', 'WebSocket relay'],
    decisions: [
      'Keep simulation logic pure and separate from rendering, so the flight model, landing judge, race timing and mission state machines run under Node tests.',
      'Validate races on the relay as well as the client: gates, timing and leaderboard entries are checked before they count.',
      'Derive weather and events from one schedule shared by relay and browser, so every explorer in a room sees the same storm.',
      'Treat the portfolio as the priority. The recruiter route is one click from the landing screen, and devices that cannot run the world get the full portfolio instead of a broken canvas.',
    ],
    details: [
      { label: 'Front end', value: 'React 19, TypeScript, Vite 7, React Three Fiber 9, three.js 0.180, Web Audio API' },
      { label: 'Back end', value: 'PartyServer on Cloudflare Workers Durable Objects, PartySocket client' },
      { label: 'Racing', value: 'Air and boat time trials, multiplayer lobbies, personal best ghosts and global leaderboards' },
      { label: 'Missions', value: 'Package deliveries, boat passengers and lighthouse supply runs driven by weather, night and world events' },
      { label: 'World', value: 'Six weather types, day and night, aurora, whales, cargo flights and 16 scripted islanders' },
      { label: 'Persistence', value: 'A versioned local save (v3) with migrations, merged safely across browser tabs' },
    ],
    stack: ['TypeScript', 'React', 'three.js', 'React Three Fiber', 'Vite', 'Cloudflare Workers', 'Durable Objects', 'WebSockets', 'Web Audio'],
    limitations: [
      'The world needs a keyboard, WebGL 2 and a window at least 760 px wide. Phones and unsupported browsers get the portfolio and this gameplay reel instead.',
      'Progress is saved per browser. There are no accounts by design.',
    ],
    links: { repo: 'archipelago', demo: null },
    screens: [],
  },
  {
    id: 'tracker',
    number: '03',
    title: 'Social Media Analytics Tracker',
    subtitle: 'Automated Analytics Pipeline & Historical Growth Tracking',
    dates: 'Jan 2026 to Present',
    kind: 'Data pipeline · Time series · REST API',
    summary: 'An automated analytics application that collects hourly follower snapshots across more than 20 social media accounts and transforms historical data into growth comparisons, rankings and performance insights.',
    question: 'A follower count is a single snapshot. How do you turn it into growth you can compare fairly across accounts and over time?',
    why: 'Public profiles only show the current number. Growth, momentum and rank only exist if someone records the history consistently, so I built the collector and the analysis around it.',
    metrics: [
      { value: 'Hourly', label: 'scheduled follower snapshots' },
      { value: '20+', label: 'accounts tracked' },
      { value: 'SQL', label: 'growth, change and ranking calculations' },
    ],
    approach: [
      { title: 'Scheduled collection', text: 'A scheduled Node.js job collects a follower snapshot for every tracked account each hour, so more than 20 accounts build a consistent, timestamped history.' },
      { title: 'Time-series storage', text: 'Snapshots are stored as time-series records in SQLite, in a database schema I designed around follower metrics so history can be queried by account and by period.' },
      { title: 'SQL analysis', text: 'SQL compares recent snapshots with earlier ones to calculate growth, so accounts can be ranked and compared over the same period.' },
      { title: 'REST API', text: 'Express REST endpoints serve the leaderboard rankings and historical growth comparisons to the front end.' },
    ],
    architecture: ['Hourly scheduler', 'SQLite snapshots', 'SQL growth queries', 'Express REST API', 'Leaderboard'],
    decisions: [
      'Keep the full snapshot history rather than only the latest count, because growth, momentum and rank can only be calculated from history.',
      'Do the growth maths in SQL, close to the data, and keep the API responsible for serving results.',
    ],
    details: [],
    stack: ['JavaScript', 'Node.js', 'Express', 'SQLite', 'SQL', 'REST APIs'],
    limitations: [
      'The tracked accounts and their data are private, so no live demo or real figures are shown here.',
      'The repository is not public yet.',
    ],
    /** A simplified query in the spirit of the tracker. Labelled as illustrative wherever it is shown. */
    sample: {
      label: 'Illustrative query, simplified for this page. Not copied from the project’s source.',
      code: `SELECT a.handle,
       latest.followers                       AS followers,
       latest.followers - earlier.followers   AS gained,
       ROUND(100.0 * (latest.followers - earlier.followers)
             / earlier.followers, 2)          AS growth_pct
FROM accounts a
JOIN snapshots latest  ON latest.account_id  = a.id
                      AND latest.taken_at  = :now
JOIN snapshots earlier ON earlier.account_id = a.id
                      AND earlier.taken_at = :week_ago
ORDER BY growth_pct DESC;`,
    },
    links: { repo: 'tracker', demo: 'tracker' },
    screens: [],
  },
];

/* -------------------------------------------------------------- experience */
export const EXPERIENCE = [
  {
    company: 'Bell', role: 'Sales Representative', dates: 'Sep 2026 to Present', location: 'Mississauga, ON',
    summary: 'Helping customers choose connected technology that fits how they live and what they can spend.',
    points: [
      'Consult customers on mobile devices, wireless plans, accessories and home services, recommending solutions around individual needs and budgets.',
      'Handle new activations, hardware upgrades, account changes and device setup across the complete sales process.',
      'Drive sales across plans, devices, accessories and home services in a high-volume retail environment while keeping service standards high.',
    ],
    tags: ['Technology sales', 'Customer needs analysis'],
  },
  {
    company: 'Averis Compliance', role: 'Founder & Operator', dates: 'Jan 2026 to Present', location: 'Mississauga, ON',
    summary: 'Turning marketplace compliance rules into steps sellers can act on.',
    points: [
      'Advised 30+ Amazon sellers on marketplace compliance requirements (CE, FCC, CPC, UN38.3), translating complex regulatory documentation into actionable guidance.',
      'Produced written guides covering product certification workflows, listing approval requirements and documentation standards for North American and European markets.',
      'Analysed seller listings against Amazon policy standards to identify account health risks and documentation gaps, helping sellers avoid listing removals and policy violations.',
    ],
    tags: ['Marketplace compliance', 'Entrepreneurship', '30+ sellers advised'],
  },
  {
    company: 'Best Buy', role: 'Mobile and Smart Living Advisor', dates: 'Jun 2025 to Jan 2026', location: 'Etobicoke, ON',
    summary: 'Matching people with technology that works for them, and fixing it when it does not.',
    points: [
      'Completed mobile activations, upgrades and device setups across major Canadian carriers, with consistent management recognition for activation and sales numbers.',
      'Diagnosed and resolved device, account and carrier issues, including data transfers, setup troubleshooting and post-sale technical support.',
      'Recommended technology across the Mobile, Computers and Accessories departments, matching devices and plans to customer needs and budgets.',
    ],
    tags: ['Technical problem solving', 'Retail technology'],
  },
  {
    company: 'Candēla', role: 'Web Development Intern', dates: 'May 2024 to Aug 2024', location: 'Mississauga, ON',
    summary: 'A faster, clearer storefront for an independent business.',
    points: [
      'Redesigned and maintained a Shopify storefront, improving layout, navigation and mobile responsiveness while site impressions grew from 90K to 300K.',
      'Customized product pages through theme changes and image compression for faster loading and better site performance.',
      'Worked directly with the owner to align the site with the brand and its customers.',
    ],
    tags: ['Shopify', 'Website performance', 'E-commerce operations'],
  },
];

/* ------------------------------------------------------------------ skills */
// `where` says where a skill was actually used, so project experience is not dressed up as job proficiency.
export const SKILLS = [
  { id: 'data', title: 'Data & analytics', items: ['Python', 'SQL', 'Excel', 'Data cleaning', 'Data visualization', 'Statistical analysis', 'Demand forecasting', 'Forecast evaluation'], where: 'Statistics coursework, Meridian and the analytics tracker' },
  { id: 'engineering', title: 'Data engineering & databases', items: ['DuckDB', 'SQLite', 'dbt', 'Data pipelines', 'ETL workflows', 'Dimensional modelling', 'Data validation'], where: 'Meridian and the analytics tracker' },
  { id: 'software', title: 'Software development', items: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express', 'FastAPI', 'REST APIs', 'HTML', 'CSS', 'Git'], where: 'All three projects and the Candēla internship' },
  { id: 'optimization', title: 'Optimization & modelling', items: ['Dynamic programming', 'Mixed-integer linear programming', 'Inventory simulation', 'Scenario analysis'], where: 'Meridian' },
  { id: 'business', title: 'Business & e‑commerce', items: ['Shopify', 'Marketplace operations', 'Digital strategy', 'Business analysis', 'E-commerce compliance'], where: 'Averis Compliance, Candēla, Best Buy and Bell' },
  { id: 'interactive', title: 'Interactive development', items: ['three.js', 'React Three Fiber', 'WebGL', 'GLSL shaders', 'WebSockets', 'Cloudflare Workers', 'Web Audio API', 'Real-time simulation'], where: 'Archipelago' },
];

/** Plain-text rule the tests enforce on everything above. */
export const DASHES = /[–—]/;
