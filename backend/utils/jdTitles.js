/**
 * JD Titles — pure honesty utils (round-4).
 * Real JD titles only from real bucket jobs; case-variant merge, generic
 * titles filtered BEFORE the cap, count>sample sanity drop, seniority mismatch
 * (no Senior/Lead/Director/VP for a junior). No invented title/count.
 */
const arr = (v) => (Array.isArray(v) ? v : [])
const CYRILLIC_LOOKALIKE = { 'а':'a','е':'e','о':'o','р':'p','с':'c','х':'x','у':'y','і':'i','ј':'j','ѕ':'s','һ':'h','к':'k','м':'m','н':'h','т':'t','в':'b','А':'A','В':'B','Е':'E','К':'K','М':'M','Н':'H','О':'O','Р':'P','С':'C','Т':'T','Х':'X','І':'I','Ј':'J','Ѕ':'S',
  // Round-9 Greek lookalikes too (α/ο/ρ/τ...) — a variant title will merge
  'α':'a','β':'b','ε':'e','ι':'i','κ':'k','ν':'v','ο':'o','ρ':'p','τ':'t','υ':'u','χ':'x','Α':'A','Β':'B','Ε':'E','Η':'H','Ι':'I','Κ':'K','Μ':'M','Ν':'N','Ο':'O','Ρ':'P','Τ':'T','Χ':'X','Ζ':'Z' }
// Round70: array title String() coercion se asal JD title/key/seniority fake
// banta tha (USP JD lane). Sirf asal string, baaki khaali/plain honest.
const s70 = (v) => (typeof v === 'string' ? v : '')
export const normalizeTitleText = (s) => s70(s).normalize('NFKC')
  .replace(/[аеорсхуіјѕһкмнтвАВЕКМНОРСТХІЈЅαβεικνορτυχΑΒΕΗΙΚΜΝΟΡΤΧΖ]/g, (ch) => CYRILLIC_LOOKALIKE[ch] || ch)
export const MAX_JD_SAMPLE = 100000
/** Sample strict: only a real integer number 1..MAX. true/[10]/'10'/1e9 is not an honest claim. */
export const isValidJdSample = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_JD_SAMPLE
export const jdTitleKey = (s) => normalizeTitleText(s).toLowerCase().replace(/[^a-z0-9+#.]/g, '').replace(/\.+$/, '')

/** Only a valid title string — non-string (number/object) rejected, never String() coerced. */
const TITLE_GEO_SUFFIX = new Set(('austin dallas houston chicago boston seattle denver atlanta phoenix miami london toronto sydney singapore dubai mumbai delhi bangalore bengaluru hyderabad chennai pune kolkata ahmedabad jaipur indore surat texas california washington oregon nevada arizona utah colorado georgia florida virginia maryland pennsylvania ohio michigan illinois wisconsin minnesota missouri kentucky tennessee india usa america remote hybrid onsite ' +
  // Round-10 big cities: NYC/San Francisco/New York/Los Angeles/Salt Lake City etc.
  'nyc san francisco new york los angeles salt lake city bay area silicon valley fort worth las vegas jose diego antonio kansas oklahoma philadelphia columbus charlotte indianapolis jacksonville nashville baltimore milwaukee albuquerque tucson fresno sacramento mesa omaha tulsa arlington tampa orleans wichita bakersfield riverside stockton lexington henderson greensboro plano newark lincoln orlando irvine cincinnati pittsburgh anchorage honolulu boise reno spokane tacoma richmond rochester buffalo worcester birmingham rochester des moines grand rapids providence knoxville chattanooga worcester vancouver calgary montreal ottawa edmonton winnipeg berlin munich hamburg paris amsterdam dublin zurich madrid barcelona milan rome vienna warsaw prague budapest lisbon athens stockholm oslo copenhagen helsinki reykjavik tokyo osaka seoul beijing shanghai shenzhen hong kong taipei bangkok jakarta manila kualalumpur hanoi saigon dhaka karachi lahore islamabad kathmandu colombo perth adelaide brisbane canberra auckland wellington johannesburg capetown cairo lagos nairobi accra casablanca tunis algiers riyadh jeddah doha kuwait muscat manama sharjah abudhabi').split(' '))
for (const w of ['bay', 'area', 'silicon', 'valley']) TITLE_GEO_SUFFIX.add(w) // Round-11 Bay Area / Silicon Valley bare suffix
// Round-18 geo suffix US/EMEA/UK/Global/APAC/EU bare/dash/paren all
for (const w of ['us', 'uk', 'emea', 'apac', 'eu', 'global', 'worldwide', 'united', 'states', 'england', 'scotland', 'wales', 'ireland',
  // Round-19 geo LATAM/Canada/ANZ + nearby regions
  'latam', 'canada', 'anz', 'australia', 'zealand', 'mexico', 'brazil',
  'argentina', 'chile', 'colombia', 'peru',
  // Round-20 geo MENA/DACH/Nordics/North America
  'mena', 'dach', 'nordics', 'nordic', 'north',
  // Round-21 geo GCC/ASEAN/Benelux/CEE
  'gcc', 'asean', 'benelux', 'cee',
  // Round-22 geo NORAM/NOAM
  'noram', 'noam']) TITLE_GEO_SUFFIX.add(w)
// Round-12 Indian state geo: Pune Maharashtra / Bengaluru Karnataka /
// Hyderabad Telangana suffix will be cleaned
for (const w of ('ghaziabad noida gurugram faridabad rohtak hisar ajmer bikaner gandhinagar bhavnagar jamnagar junagadh anand bharuch navsari valsad mehsana morbi surendranagar porbandar dahod godhra palanpur patan amreli botad ujjain sagar rewa satna mangaluru mangalore prayagraj jalandhar ludhiana amritsar karnal panipat ambala udaipur nashik solapur nagpur coimbatore bhubaneswar guwahati patna ranchi raipur dehradun shimla panaji mysuru vijayawada vadodara bhopal kanpur agra varanasi meerut rajkot jodhpur madurai salem warangal guntur nellore jabalpur gwalior kota lucknow kochi maharashtra karnataka telangana gujarat rajasthan punjab haryana kerala ' +
  'tamil nadu madhya pradesh uttar andhra west bengal bihar odisha assam jharkhand ' +
  'chhattisgarh uttarakhand himachal goa delhi').split(' ')) TITLE_GEO_SUFFIX.add(w)
// R37-fix45 geo city-state is generic: Thane MH/
// Kozhikode KL/Hubballi KA/Visakhapatnam AP/Cuttack OD/
// Siliguri WB/Srinagar JK/Agartala TR/Shillong ML/
// Aizawl MZ/Kohima NL/Imphal MN/Gangtok SK and UP
// cities (Bareilly/Aligarh/Moradabad/Saharanpur/
// Gorakhpur/Jhansi/Muzaffarnagar/Mathura/Rampur/
// Shahjahanpur/Farrukhabad/Mau/Hapur/Etawah) suffix
// will be cleaned, the state code is the same set
for (const w of ('thane kozhikode hubballi visakhapatnam cuttack siliguri srinagar agartala shillong aizawl kohima imphal gangtok bareilly aligarh moradabad saharanpur gorakhpur jhansi muzaffarnagar mathura rampur shahjahanpur farrukhabad mau hapur etawah tiruchirappalli tirunelveli karimnagar nizamabad khammam patiala bathinda haridwar roorkee haldwani dharamshala solan margao bhilai bilaspur jamshedpur dhanbad gaya bhagalpur muzaffarpur dibrugarh silchar jorhat itanagar jammu leh port blair puducherry kavaratti daman silvassa chandigarh ayodhya yamunanagar alwar sikar ratlam dewas kolhapur amravati akola latur belagavi davanagere ballari erode vellore').split(' ')) TITLE_GEO_SUFFIX.add(w)
const TITLE_STATE_ABBR = new Set(('al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc mp gj mh kl rj od jh cg uk hp ka ap wb hr pb ts dl as up br ga jk tr ml mz nl mn sk ar tg an py ld dd dn ch la').split(' ')) // R37-fix41 Indian state code is the same too: Indore MP/Surat GJ/Nagpur MH/Kochi KL/Coimbatore TN/Lucknow UP/Jaipur RJ/Bhubaneswar OD/Guwahati AS/Patna BR/Ranchi JH/Raipur CG/Dehradun UK/Shimla HP/Panaji GA/Mysuru KA/Vijayawada AP suffix+prefix is clean
const PLURAL_ROLE = { analysts:'Analyst', engineers:'Engineer', managers:'Manager', scientists:'Scientist', developers:'Developer', specialists:'Specialist', associates:'Associate', consultants:'Consultant', architects:'Architect', designers:'Designer', administrators:'Administrator', representatives:'Representative', coordinators:'Coordinator', executives:'Executive', officers:'Officer', directors:'Director', leads:'Lead', partners:'Partner', founders:'Founder', owners:'Owner', teachers:'Teacher', nurses:'Nurse', accountants:'Accountant', recruiters:'Recruiter' }
export function cleanJdTitle(v) {
  if (typeof v !== 'string') return ''
  // Round-9: standalone Greek letter suffix/prefix ('Data Analyst α') is a variant
  let t = v.replace(/(^|\s)[\u0370-\u03ff](?=\s|$)/g, ' ')
  t = normalizeTitleText(t).replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ')
    .trim().replace(/\s+/g, ' ')
  // Merge variants: |Remote / ,Remote / (Remote) prefix-suffix, 'Remote | Title',
  // 'Title Remote', and no-separator prefix 'Remote/Contract/Hybrid Data Analyst',
  // combo prefix 'Hybrid-Contract Data Analyst' (round-9).
  // Round-24 JD APAC/EMEA/evening/morning shift (with JD night/US shift mode): Night Shift/US Shift/Graveyard
  // Shift prefix-suffix will be cut, Night Manager/Shift Lead FP will survive
  const MODE = '(?:hybrid[- ]mode|remote[- ]mode|onsite[- ]mode|in[- ]office|work[- ]from[- ]office|night[- ]shift|us[- ]shift|u\\.s\\.[- ]shift|graveyard[- ]shift|rotational[- ]shift|uk[- ]shift|eu[- ]shift|apac[- ]shift|emea[- ]shift|latam[- ]shift|gcc[- ]shift|evening[- ]shift|morning[- ]shift|afternoon[- ]shift|day[- ]shift|swing[- ]shift|urgent(?:ly)?(?:[- ]hiring)?|immediate(?:ly)?(?:[- ](?:hiring|opening|joiners?|requirement))?|fully[- ]remote|100%[- ]remote|remote[- ]first|work[- ]from[- ]home|work[- ]from[- ]office|hybrid[- ]work|remote[- ]work|wfh|wfo|remote|hybrid|on[- ]?site|onsite|contract[- ]to[- ]hire|contract|full[- ]?time|part[- ]?time|temporary|permanent|freelance|w2[- ]only|c2c[- ]only|only[- ]w2|only[- ]c2c|w2|c2c|corp[- ]to[- ]corp|1099)'
  // Round-10 Contract-to-Hire mangling stopped: generic MODE separator logic
  // used to eat 'Contract' and leave 'to-Hire Data Analyst' — first remove the whole
  // phrase from prefix/suffix/paren.
  // Round-12 mangling safe: Remote Sensing / Hybrid Cloud /
  // Temporary Staffing is a real title — the mode word will not be cut.
  // Round-17 FP: Remote Patient (Monitoring) / Hybrid Vehicle is a real
  // domain title, not work-mode — will not be cut.
  const protectedModeTitle = /^(remote sensing|remote patient|hybrid cloud|hybrid vehicle|hybrid car|temporary staffing)\b/i.test(t) ||
    /^contract\s+(law|legal|compliance)\b/i.test(t)
  // Round-13 legit geo titles mangling stopped: Goa Tourism / Punjab
  // National Bank / Delhi Metro — the geo word is part of the title.
  // Round-14 legit general pattern: Contract Law / Metro Police /
  // in a domain title like Tourism, the first word is not mode/geo.
  const protectedGeoTitle = /^(goa tourism|punjab national bank|delhi metro)\b/i.test(t) ||
    // Round-18 New York Times / San Francisco Chronicle mangling stopped
    /^(new york|san francisco|los angeles|washington|chicago|boston|seattle|denver|houston|dallas|miami|atlanta|global|india)\s+(times|chronicle|post|journal|herald|tribune|gazette|globe|sun|news|magazine|today|university|college|hospital|library|museum)\b/i.test(t) ||
    /^\S+\s+(metro|police|tourism|bank|railway|transport)\b/i.test(t) ||
    /^contract\s+(law|legal|compliance)\b/i.test(t)
  // Round-17 remove remote-first / fully-remote prefix-suffix straight away
  if (!protectedModeTitle) {
    t = t.replace(/^(?:remote[- ]first|fully[- ]remote|100%[- ]remote)\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:remote[- ]first|fully[- ]remote|100%[- ]remote)\)?\s*$/i, '')
  }
  // Round-19 [US]/[LATAM]/[Canada]/[ANZ] bracket geo alone as prefix/suffix
  t = t.replace(/^\[\s*(?:us|usa|u\.s\.|india|uk|eu|emea|apac|latam|canada|anz|global|worldwide|mena|dach|nordics?|gcc|asean|benelux|cee|noram|noam|north\s+america|us\s*[/&+]\s*canada|canada\s*[/&+]\s*us)\s*\]\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  t = t.replace(/\s*\[\s*(?:us|usa|u\.s\.|india|uk|eu|emea|apac|latam|canada|anz|global|worldwide|mena|dach|nordics?|gcc|asean|benelux|cee|noram|noam|north\s+america|us\s*[/&+]\s*canada|canada\s*[/&+]\s*us)\s*\]\s*$/i, '')
  // Round-19 Hybrid (Austin) / Hybrid - Austin prefix
  if (!protectedModeTitle) {
    t = t.replace(/^(?:hybrid|remote|onsite|on[- ]site)\s*(?:\(\s*[A-Za-z .'-]+\s*\)|[-–—]\s*[A-Za-z]+)\s+(?=[A-Za-z])/i, '')
  }
  // Round-20 geo/mode family: MENA/DACH/Nordics/North America/US-Canada
  // prefix/suffix/paren, Remote LATAM, Hybrid Austin truncation
  // (Hybrid - Austin, TX / Hybrid Austin, TX - / Data Analyst - Hybrid,
  // Austin), Immediate Joiners plural.
  const GEO_REGION = '(?:mena|dach|nordics?|north\\s+america|latam|canada|anz|emea|apac|gcc|asean|benelux|cee|us\\s*[/&+]\\s*canada|canada\\s*[/&+]\\s*us)'
  if (!protectedModeTitle) {
    t = t.replace(new RegExp(`^(?:fully[- ]remote|remote|hybrid|onsite|on[- ]site)\\s*(?:[-–—|,/]\\s*|\\(\\s*|\\s+)${GEO_REGION}\\s*\\)?\\s*(?:[-–—|,/:/]\\s*)?(?=[A-Za-z])`, 'i'), '')
    t = t.replace(new RegExp(`\\s*(?:[-–—|,/]\\s*)?\\(?(?:fully[- ]remote|remote|hybrid|onsite|on[- ]site)\\s*(?:[-–—|,/]\\s*|\\s+)${GEO_REGION}\\)?\\s*$`, 'i'), '')
    t = t.replace(/^(?:hybrid|remote|onsite|on[- ]site)\s*(?:[-–—]\s*)?[A-Za-z]+(?:\s+[A-Za-z]+)?,\s*[A-Z]{2}(?![A-Za-z])\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*[-–—|,/]\s*\(?(?:hybrid|remote|onsite|on[- ]site)\s*,\s*[A-Za-z]+(?:\s+[A-Za-z]+)?\)?\s*$/i, '')
    t = t.replace(/^immediate\s+joiners?\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?immediate\s+joiners?\)?\s*$/i, '')
    // Round-22 walk-in: Walk-in/Walkin Drive/Interview prefix-suffix
    // is mode, not title. Territory FP: Territory Manager/Sales
    // is a real title — only a bracket/dash territory suffix will be cut.
    t = t.replace(/^(?:walk[- ]?in)(?:\s+(?:drive|interview|interviews|hiring))?\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:walk[- ]?in)(?:\s+(?:drive|interview|interviews|hiring))?\)?\s*$/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)\(?territory\)?\s*$/i, '')
    t = t.replace(/\s+\(\s*territory\s*\)\s*$/i, '')
    // Round-22 city state code: Austin TX / Bengaluru KA without a comma
    // prefix/suffix (including Hybrid Austin TX)
    t = t.replace(/^(?:hybrid|remote|onsite|on[- ]site)\s*(?:[-–—]\s*)?[A-Za-z]+(?:\s+[A-Za-z]+)?\s+[A-Z]{2}(?![A-Za-z])\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:hybrid|remote|onsite|on[- ]site)\s*,?\s*[A-Za-z]+(?:\s+[A-Za-z]+)?\s+[A-Z]{2}\)?\s*$/i, '')

    // Round-21 Hybrid Bengaluru, Karnataka: mode + city, state-name
    // prefix/suffix (Hybrid - Bengaluru, Karnataka / Data Analyst -
    // Hybrid, Bengaluru, Karnataka included)
    const STATE_NAME = '(?:karnataka|maharashtra|telangana|tamil\\s+nadu|kerala|gujarat|rajasthan|punjab|haryana|uttar\\s+pradesh|madhya\\s+pradesh|west\\s+bengal|andhra\\s+pradesh|bihar|odisha|assam|goa|delhi|texas|california|washington|new\\s+york|florida|illinois|georgia|arizona|colorado|virginia|maryland|pennsylvania|ohio|michigan)'
    t = t.replace(new RegExp(`^(?:hybrid|remote|onsite|on[- ]site)\\s*(?:[-–—]\\s*)?[A-Za-z]+(?:\\s+[A-Za-z]+)?,\\s*${STATE_NAME}\\s*(?:[-–—|,/:/]\\s*)?(?=[A-Za-z])`, 'i'), '')
    t = t.replace(new RegExp(`\\s*[-–—|,/]\\s*\\(?(?:hybrid|remote|onsite|on[- ]site)\\s*,?\\s*[A-Za-z]+(?:\\s+[A-Za-z]+)?,\\s*${STATE_NAME}\\)?\\s*$`, 'i'), '')
  }
  t = t.replace(new RegExp(`^\\(?${GEO_REGION}\\)?\\s*(?:[-–—|,/:/]\\s*)(?=[A-Za-z])`, 'i'), '')
  t = t.replace(new RegExp(`\\s*(?:[-–—|,/]\\s*)\\(?${GEO_REGION}\\)?\\s*$`, 'i'), '')
  t = t.replace(new RegExp(`\\s+\\(\\s*${GEO_REGION}\\s*\\)\\s*$`, 'i'), '')
  // US & Canada / North America no-separator prefix is also geo
  t = t.replace(/^(?:us\s*[/&+]\s*canada|canada\s*[/&+]\s*us|north\s+america|mena|dach|nordics?|gcc|asean|benelux|cee|noram|noam)\s+(?=[A-Za-z])/i,
    (m, offset, whole) => (whole.slice(m.length).trim().split(/\s+/).length >= 2 ? '' : m))
  // Round-12 duration + contract-to-hire: 6-month contract-to-hire prefix
  t = t.replace(/^\(?\d+[- ]?(?:months?|mo|years?|yrs?|weeks?)[- ]contract[- ]to[- ]hire\)?\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?\d+[- ]?(?:months?|mo|years?|yrs?|weeks?)[- ]contract[- ]to[- ]hire\)?\s*$/i, '')
  // Round-13 contract to hire (spaces) / C2H shapes too
  t = t.replace(/^\(?(?:contract[- ]to[- ]hire|contract\s+to\s+hire|c2h)\)?\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:contract[- ]to[- ]hire|contract\s+to\s+hire|c2h)\)?\s*$/i, '')
  // Round-14 contract-to-perm / temp-to-hire (spaces/hyphen) is also mode
  const PERM_MODE = '(?:contract[- ]to[- ]perm(?:anent)?|contract\\s+to\\s+perm(?:anent)?|temp[- ]to[- ]hire|temp\\s+to\\s+hire|temp[- ]to[- ]perm(?:anent)?|c2p|t2h)'
  t = t.replace(new RegExp(`^\\(?${PERM_MODE}\\)?\\s*(?:[-–—|,/:/]\\s*)?(?=[A-Za-z])`, 'i'), '')
  t = t.replace(new RegExp(`\\s*(?:[-–—|,/]\\s*)?\\(?${PERM_MODE}\\)?\\s*$`, 'i'), '')
  t = t.replace(new RegExp(`\\s*\\(\\s*${PERM_MODE}\\s*\\)\\s*$`, 'i'), '')
  // Round-15 [Remote, US] bracket prefix/suffix and Remote (US)
  // prefix clean — a mode/geo bracket is not part of the title.
  t = t.replace(/^\[\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*(?:[,/|\-–—]\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide))?\s*\]\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  t = t.replace(/\s*\[\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*(?:[,/|\-–—]\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide))?\s*\]\s*$/i, '')
  t = t.replace(/^\[\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac)\s*[,/|\-–—]\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\]\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  if (!protectedModeTitle) {
    t = t.replace(/^(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\(\s*(?:us|usa|u\.s\.|india|uk|eu|emea|apac|global|worldwide)\s*\)\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/^(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\[\s*(?:us|usa|india|uk|eu|emea|apac)\s*\]\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  }
  // Round-16 Remote | US | Title / Title | Remote | US clean
  if (!protectedModeTitle) {
    t = t.replace(/^(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\|\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide)\s*\|\s*(?=[A-Za-z])/i, '')
    t = t.replace(/^(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac)\s*\|\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\|\s*(?=[A-Za-z])/i, '')
    t = t.replace(/\s*\|\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\|\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide)\s*$/i, '')
  }
  // Round-14 (Remote, US) / (US, Remote) paren suffix/prefix clean
  t = t.replace(/\s*\(\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*[,/|\-–—]\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide)\s*\)\s*$/i, '')
  t = t.replace(/\s*\(\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac|global|worldwide)\s*[,/|\-–—]\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*\)\s*$/i, '')
  t = t.replace(/^\(\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*[,/|\-–—]\s*(?:us|usa|u\.s\.|united states|india|uk|eu|emea|apac)\s*\)\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  // Round-14 <geo>-based prefix/suffix clean (Bangalore-based Analyst)
  const basedPrefix = t.match(/^([A-Za-z]+(?:\s[A-Za-z]+)?)-based\s+(?=[A-Za-z])/i)
  if (basedPrefix) {
    const geoWords = basedPrefix[1].toLowerCase().split(/\s+/)
    if (geoWords.every((w) => TITLE_GEO_SUFFIX.has(w)) ||
        ['home', 'office', 'us', 'usa', 'india', 'remote'].includes(geoWords[geoWords.length - 1])) {
      t = t.slice(basedPrefix[0].length)
    }
  }
  t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?([A-Za-z]+)-based\)?\s*$/i, (m, geo) =>
    (TITLE_GEO_SUFFIX.has(geo.toLowerCase()) ||
     ['home', 'office', 'us', 'usa', 'india', 'remote'].includes(geo.toLowerCase())) ? '' : m)
  // Round-12 US Remote / Remote US prefix clean
  if (!protectedModeTitle) {
    t = t.replace(/^(?:us|usa|u\.s\.)[- ]+(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\b\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/^(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)[- ]+(?:us|usa|u\.s\.)\b\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:us|usa)[- ]+(?:remote|hybrid)\)?\s*$/i, '')
    t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?(?:remote|hybrid)[- ]+(?:us|usa)\)?\s*$/i, '')
    // Round-13 bare suffix: Data Analyst Remote US / US Remote
    t = t.replace(/\s+(?:remote|hybrid)\s+(?:us|usa|u\.s\.)\s*$/i, '')
    t = t.replace(/\s+(?:us|usa|u\.s\.)\s+(?:remote|hybrid)\s*$/i, '')
    t = t.replace(/^(?:remote|hybrid)\s*[-–—/]\s*(?:us|usa)\b\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  }
  // Round-11 mangling stopped: '6 month contract Data Analyst' /
  // 'Data Analyst - 6 months contract' / 'Hybrid-Austin Data Analyst' /
  // 'Data Analyst (Hybrid - Austin)' / W2-C2C prefix-suffix.
  const DUR = '\\d+[- ]?(?:month|months|mo|year|years|yr|yrs|week|weeks)(?:\\s*(?:contract|contractor|role|position|assignment))?'
  t = t.replace(new RegExp(`^\\(?${DUR}\\)?\\s*(?:[-–—|,/:/]\\s*)?(?=[A-Za-z])`, 'i'), '')
  t = t.replace(new RegExp(`\\s*(?:[-–—|,/]\\s*)?\\(?${DUR}\\)?\\s*$`, 'i'), '')
  t = t.replace(/^\(?contract\s+\d+\s*(?:months?|years?|weeks?)\)?\s*(?:[-–—|,/:/]\s*)?(?=[A-Za-z])/i, '')
  t = t.replace(/\s*(?:[-–—|,/]\s*)?\(?contract\s+\d+\s*(?:months?|years?|weeks?)\)?\s*$/i, '')
  const GEO1 = '(?:austin|dallas|houston|chicago|boston|seattle|denver|atlanta|phoenix|miami|nyc|remote|bay area|silicon valley|san francisco|new york|los angeles)'
  t = t.replace(new RegExp(`^(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)[-–—/ ]${GEO1}\\s+(?=[A-Za-z])`, 'i'), '')
  t = t.replace(new RegExp(`\\s*[-–—|,/]\\s*\\(?(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)[-–—/ ]${GEO1}\\)?\\s*$`, 'i'), '')
  t = t.replace(/\s*\(\s*(?:fully[- ]remote|remote|hybrid|wfh|work[- ]from[- ]home|on[- ]?site|onsite)\s*[-–—/]\s*[A-Za-z .'-]+\)\s*$/i, '')
  if (!protectedModeTitle) {
    t = t.replace(new RegExp(`^(?:\\(${MODE}\\)\\s*|${MODE}(?:\\s*[-/]\\s*${MODE})*\\s*[|,/\\-–—:]\\s*)`, 'i'), '')
    t = t.replace(new RegExp(`^(${MODE}(?:\\s*[-/]\\s*${MODE})*)\\s+(?=[A-Za-z])`, 'i'),
      (m, _mode, offset, whole) => (whole.slice(m.length).trim().split(/\s+/).length >= 2 ? '' : m))
  }
  // Round-10 iterative suffix: '- Remote (US)' / ', Remote - Austin' like
  // a two-layer suffix did not come off in one pass — clean it in a loop.
  for (let i = 0; i < 4; i++) {
    const before = t
    t = t.replace(new RegExp(`\\s*[|,/]\\s*\\(?${MODE}\\)?\\s*$`, 'i'), '')
    t = t.replace(new RegExp(`\\s*\\(${MODE}(?:\\s*\\([^)]*\\))?\\)\\s*$`, 'i'), '')
    t = t.replace(new RegExp(`\\s*[-–—]\\s*${MODE}(?:\\s*\\([^)]*\\))?\\s*$`, 'i'), '')
    t = t.replace(new RegExp(`\\s+${MODE}(?:\\s*\\([^)]*\\))?\\s*$`, 'i'), '')
    t = t.replace(/\s*\((?:us|usa|u\.s\.|india|uk|eu|emea|apac|global|worldwide)\)\s*$/i, '')
    if (t === before) break
  }
  // Location suffix variant: 'Data Analyst - Austin' / ', Austin, TX' / '(Austin)'
  // — an insane-count dropped title will not come back via a location variant.
  t = t.replace(/\s*[-–—|]\s*\(?([A-Za-z][A-Za-z .',-]*?)\)?\s*$/, (m, loc) => {
    const words = loc.trim().toLowerCase().split(/[\s,]+/).filter(Boolean)
    const isGeo = words.length > 0 && words.length <= 4 &&
      words.every((w) => TITLE_GEO_SUFFIX.has(w) || TITLE_STATE_ABBR.has(w))
    return isGeo ? '' : m
  })
  t = t.replace(/\s*\(([A-Za-z][A-Za-z .',-]*)\)\s*$/, (m, loc) => {
    const words = loc.trim().toLowerCase().split(/[\s,]+/).filter(Boolean)
    return words.length && words.every((w) => TITLE_GEO_SUFFIX.has(w) || TITLE_STATE_ABBR.has(w)) ? '' : m
  })
  // Round-10 comma geo suffix: 'Data Analyst, New York' / ', NYC'
  t = t.replace(/,\s*([A-Za-z][A-Za-z .'-]*?)\s*$/, (m, loc) => {
    const words = loc.trim().toLowerCase().split(/[\s,]+/).filter(Boolean)
    return words.length && words.length <= 4 &&
      words.every((w) => TITLE_GEO_SUFFIX.has(w) || TITLE_STATE_ABBR.has(w)) ? '' : m
  })
  // Round-10 bare geo suffix: 'Data Analyst San Francisco' / '... NYC'
  // (only if at least a 2-word title remains)
  if (!protectedGeoTitle) {
    const words = t.split(' ')
    let geoCount = 0
    while (geoCount < Math.min(3, words.length - 2) &&
           TITLE_GEO_SUFFIX.has(words[words.length - 1 - geoCount].toLowerCase().replace(/,$/, ''))) geoCount++
    if (geoCount > 0) t = words.slice(0, words.length - geoCount).join(' ')
  }
  // After the geo comes off, if a mode suffix remains, clean again (', Remote - Austin')
  for (let i = 0; i < 3; i++) {
    const before = t
    t = t.replace(new RegExp(`\\s*[-–—|,/]\\s*\\(?${MODE}\\)?\\s*$`, 'i'), '')
    t = t.replace(new RegExp(`\\s+${MODE}\\s*$`, 'i'), '')
    t = t.replace(/,\s*([A-Za-z][A-Za-z .'-]*?)\s*$/, (m, loc) => {
      const words = loc.trim().toLowerCase().split(/[\s,]+/).filter(Boolean)
      return words.length && words.length <= 4 &&
        words.every((w) => TITLE_GEO_SUFFIX.has(w) || TITLE_STATE_ABBR.has(w)) ? '' : m
    })
    if (t === before) break
  }
  // Round-22 city state code prefix before the geo-loop (otherwise only the
  // city would be cut and 'TX Data Analyst' would remain)
  {
    const w = t.split(' ')
    // R37-fix46 two-word city + state code prefix
    // (Port Blair, AN - Data Analyst) is the same geo too
    if (!protectedGeoTitle && w.length >= 5 &&
        TITLE_GEO_SUFFIX.has((w[0] || '').toLowerCase().replace(/,$/, '')) &&
        TITLE_GEO_SUFFIX.has((w[1] || '').toLowerCase().replace(/,$/, '')) &&
        TITLE_STATE_ABBR.has((w[2] || '').toLowerCase().replace(/,$/, ''))) {
      t = w.slice(3).join(' ')
    }
    if (!protectedGeoTitle && w.length >= 4 &&
        TITLE_GEO_SUFFIX.has((w[0] || '').toLowerCase().replace(/,$/, '')) &&
        (TITLE_STATE_ABBR.has((w[1] || '').toLowerCase()) ||
         (/^[A-Z]{2}$/.test(w[1] || '') &&
          /^(ka|mh|ts|tn|kl|gj|rj|up|mp|wb|hr|pb|ap|br|od|as|jh|cg|ga|dl|uk|hp)$/.test(w[1].toLowerCase())))) {
      t = w.slice(2).join(' ')
    }
  }
  // Location prefix variant: '(Austin) Data Analyst' / 'Austin Data Analyst'
  t = t.replace(/^\(([A-Za-z][A-Za-z .',-]*)\)\s+/, (m, loc) => {
    const words = loc.trim().toLowerCase().split(/[\s,]+/).filter(Boolean)
    return words.length && words.every((w) => TITLE_GEO_SUFFIX.has(w) || TITLE_STATE_ABBR.has(w)) ? '' : m
  })
  if (!protectedModeTitle && !protectedGeoTitle) {
    const words = t.split(' ')
    let geoCount = 0
    while (geoCount < Math.min(3, words.length - 2) &&
           TITLE_GEO_SUFFIX.has(words[geoCount].toLowerCase().replace(/,$/, '')) &&
           // Round-19 FP: Global/India prefix is a scope title, geo will not be cut
           !['global', 'india', 'worldwide'].includes(words[geoCount].toLowerCase())) geoCount++
    if (geoCount > 0) t = words.slice(geoCount).join(' ')
  }
  // Round-22 city state code bare: 'Data Analyst Austin TX' /
  // 'Austin TX Data Analyst' — city geo + state code both will be cut,
  // only if at least a 2-word title remains
  {
    const words = t.split(' ')
    if (words.length >= 4 &&
        (TITLE_STATE_ABBR.has((words[words.length - 1] || '').toLowerCase()) ||
         (/^[A-Z]{2}$/.test(words[words.length - 1] || '') &&
          /^(ka|mh|ts|tn|kl|gj|rj|up|mp|wb|hr|pb|ap|br|od|as|jh|cg|ga|dl|uk|hp)$/.test(words[words.length - 1].toLowerCase()))) &&
        TITLE_GEO_SUFFIX.has((words[words.length - 2] || '').toLowerCase())) {
      t = words.slice(0, -2).join(' ')
    }
    const words2 = t.split(' ')
    if (!protectedGeoTitle && words2.length >= 4 &&
        TITLE_GEO_SUFFIX.has((words2[0] || '').toLowerCase().replace(/,$/, '')) &&
        TITLE_STATE_ABBR.has((words2[1] || '').toLowerCase())) {
      t = words2.slice(2).join(' ')
    }
  }
  // Round-19 Expert/Team suffix: 'Data Analyst Expert'/'Data Analyst
  // Team' — the real role is Data Analyst (Expert seniority is separate)
  t = t.replace(/\s*[-–—|,/]\s*(?:expert|team)\s*$/i, '')
  if (t.split(' ').length >= 3) t = t.replace(/\s+(?:expert|team)\s*$/i, '')
  t = t.replace(/[\s.,;:!?|\-–—]+$/, '').replace(/^[\s.,;:!?|\-–—]+/, '').trim()
  // Plural role variant merges onto the singular ('Data Analysts' = 'Data Analyst')
  const parts = t.split(' ')
  const last = (parts[parts.length - 1] || '').toLowerCase()
  if (PLURAL_ROLE[last]) parts[parts.length - 1] = PLURAL_ROLE[last]
  t = parts.join(' ')
  return t.length >= 3 && t.length <= 80 ? t : ''
}

/** Generic OTW titles: Specialist/II/III/IV suffix or a bare generic word. */
const GENERIC_SUFFIX = /(?:\b(?:specialist|x{1,3}(?:ix|iv|v?i{0,3})|ix|iv|v(?:i{1,3})?|i{1,3})\s*$|\b(?:level|grade|tier|band)[-\s]?(?:\d+|[a-z]|ii|iii|iv|v|vi|vii|viii|ix|x)\s*$|\bL\d+\s*$|\s\d+(?:\.\d+)?\s*$)/i
const GENERIC_BARE = new Set(['specialist', 'professional', 'consultant', 'associate', 'executive', 'manager', 'analyst', 'engineer', 'coordinator', 'administrator', 'representative', 'officer', 'clerk', 'assistant', 'technician', 'operator', 'supervisor', 'advisor', 'adviser', 'strategist', 'researcher', 'tester', 'practitioner', 'expert', 'guru', 'ninja', 'rockstar', 'wizard', 'evangelist', 'champion', 'ambassador', 'advocate', 'liaison', 'facilitator', 'moderator', 'mediator', 'arbitrator', 'negotiator', 'inspector', 'surveyor', 'estimator', 'scheduler', 'dispatcher', 'expeditor', 'developer', 'designer', 'attendant', 'mechanic', 'driver', 'guard', 'auditor', 'accountant', 'recruiter', 'trainer', 'instructor', 'lecturer', 'professor', 'scientist', 'writer', 'editor', 'translator', 'interpreter', 'photographer', 'videographer', 'animator', 'illustrator', 'copywriter', 'planner', 'intern', 'trainee', 'apprentice', 'volunteer', 'freelancer', 'contractor', 'helper', 'worker', 'labourer', 'laborer', 'peon', 'watchman', 'sweeper', 'cleaner', 'cook', 'chef', 'waiter', 'bartender', 'cashier', 'salesman', 'saleswoman', 'shopkeeper', 'storekeeper', 'courier', 'postman', 'policeman', 'constable', 'plumber', 'electrician', 'carpenter', 'mason', 'welder', 'painter'])
export function isGenericJdTitle(title) {
  const t = cleanJdTitle(title)
  if (!t) return true
  if (GENERIC_SUFFIX.test(t)) return true
  // Round-9 generic: Band B / Tier II / Level II / Grade II / Analyst 2.0
  if (/\b(?:level|grade|tier|band)[-\s]?(?:\d+|[a-z]|ii|iii|iv|v|vi|vii|viii|ix|x)\b/i.test(t)) return true
  if (/\bL\d+\b/.test(t)) return true
  return GENERIC_BARE.has(t.toLowerCase())
}

/**
 * Seniority level: 0 junior, 1 plain, 2 senior/manager, 3 lead/staff/
 * principal/architect, 4 director/head/VP/chief.
 * Round-5 manager rule (simple, honest): EVERY manager title is senior-
 * equivalent level-2 — Product Manager too, Engineering/Data
 * Analytics Manager too. No separate level for the manager track: on 3+ YOE
 * (allowed>=2) manager titles are available, on 1yr/unknown they are not.
 * A Lead/Principal prefix keeps a manager at level-3, an Associate/Junior
 * prefix at level-0 (Associate Product Manager can go to a junior).
 */
export function titleSeniorityLevel(title) {
  // Round-17 V.P. dotted acronym normalize (Assistant V.P. = AVP)
  const t = ` ${s70(title).toLowerCase().replace(/\bv\.p\./g, 'vp').replace(/\bs\.v\.p\./g, 'svp')} `
  // Round-9 FP: Account Executive (sales plain) / Executive Assistant (junior)
  // They do not become senior from the word 'Executive' — before the executive check.
  // Round-10: a Senior/Lead prefix makes Account Executive / Executive Assistant
  // senior; plain shapes stay FP-safe.
  if (/\b(?:senior|sr\.?|lead|principal|staff)\s+(?:executive assistant|account executive)\b/.test(t)) {
    return /\b(?:lead|principal|staff)\s+(?:executive assistant|account executive)\b/.test(t) ? 3 : 2
  }
  if (/\bexecutive assistant\b/.test(t)) return 0
  if (/\baccount executive\b/.test(t)) return 1
  // Round-18 seniority FP: Junior Architect is junior, Associate
  // Lead is plain, President/CTO Assistant is junior, Assistant
  // Chief is senior-equivalent, Staff Pharmacist is plain
  if (/\b(?:junior|jr\.?)\s+(?:architect|lead|principal|staff|manager|director)\b/.test(t)) return 0
  // Round-19 seniority: Expert senior-equivalent (2), Assistant/Deputy
  // Team Lead senior-equivalent (2), Team Lead lead-level (3, below)
  // Round-20 Junior Team Lead is junior (not team lead level)
  if (/\b(?:junior|jr\.?)\s+team\s+lead\b/.test(t)) return 0
  // Round-22 seniority Trainee/Intern Lead junior, Associate Manager
  // plain (like Assistant Manager), Principal Lead lead-level,
  // Assistant Director senior-equivalent (below Associate Director)
  if (/\b(?:trainee|intern)\s+(?:team\s+)?lead\b/.test(t)) return 0
  if (/\b(?:trainee|intern)\s+(?:manager|director)\b/.test(t)) return 0
  if (/\bassociate\s+manager\b/.test(t)) return 1
  if (/\bprincipal\s+(?:team\s+)?lead\b/.test(t)) return 3
  if (/\b(?:assistant|deputy)\s+team\s+lead\b/.test(t)) return 2
  // Round-21 Associate/Assistant/Deputy Lead seniority
  if (/\bassociate\s+team\s+lead\b/.test(t)) return 1
  if (/\b(?:assistant|deputy)\s+lead\b/.test(t)) return 2
  if (/\b(?:junior|jr\.?)\s+expert\b/.test(t)) return 0
  if (/\bassociate\s+expert\b/.test(t)) return 1
  if (/\bexpert\b/.test(t) && !/\b(?:lead|principal|staff|architect|director|vp|head|chief)\b/.test(t)) return 2
  if (/\bassociate\s+lead\b/.test(t)) return 1
  if (/\b(?:president|cto|ceo|cfo|coo|cmo|chief|chairman|chairperson)'?s?\s+assistant\b/.test(t)) return 0
  if (/\bassistant\s+chief\b/.test(t)) return 2
  if (/\bstaff\s+(?:pharmacist|therapist|technician|physiotherapist|radiographer)\b/.test(t)) return 1
  // Round-11 seniority FP stopped: Director's Assistant is junior (not director),
  // in Lead Generation, Lead is work, not a level; Founder
  // Associate junior, Partner Manager manager-level, Executive
  // Recruiter plain — no senior level will be made from these words.
  if (/\bdirector'?s\s+assistant\b/.test(t) || /\bassistant\s+to\s+(?:the\s+)?(?:director|vp|chief|ceo|founder)\b/.test(t)) return 0
  if (/\bfounder\s+associate\b/.test(t)) return 0
  if (/\bpartner\s+manager\b/.test(t)) return 2
  if (/\bexecutive\s+recruiter\b/.test(t) && !/\b(?:senior|lead|principal|staff)\s+executive\s+recruiter\b/.test(t)) return 1
  const tNoLeadGen = t.replace(/\blead\s+generation\b/g, ' demand generation ')
  // Round-10 junior FP stopped: Founder's Associate is junior, Partner
  // Success Manager is manager-level (2) — from the words Founder/Partner they
  // will not become level-4.
  if (/\bfounder'?s\s+associate\b/.test(t)) return 0
  if (/\bpartner\s+success\s+manager\b/.test(t)) return 2
  // Round-12 seniority FP stopped: Assistant/Associate/Deputy Director
  // not director-level, Assistant GM/VP also not; VP/Director/Manager
  // Assistant is junior, Staff Accountant/Nurse is not staff-level,
  // Senior Living/Care is industry, Partner Success/Founder's Office
  // Associate junior, Shift/Lead Cook not lead-level.
  if (/\b(?:vp|vice president|director|general manager|gm|manager|chief|ceo|founder)'?s?\s+assistant\b/.test(t)) return 0
  if (/\bassistant\s+director\b/.test(t)) return 2
  if (/\b(?:associate|deputy)\s+director\b/.test(t)) return 3
  if (/\bassistant\s+(?:general manager|gm)\b/.test(t)) return 3
  // Round-15 Assistant VP / AVP level correct: below VP (4),
  // above manager (2) — lead-equivalent 3. The AVP acronym is the same too,
  // it will not become level-4 from the generic VP check.
  // R37-fix40 Assistant VP is level-2 (manifest
  // reconcile, the old level-3 superseded), AVP likewise
  if (/\b(?:assistant|asst\.?)\s+(?:vp|v\.p\.?|vice[- ]president)\b/.test(t)) return 2
  if (/\bavp\b/.test(t)) return 3
  // Round-17 Associate Deputy VP / Deputy VP / Associate VP level 3
  // (below VP 4), GM (general manager) level 4, Admin Assistant
  // junior handled above, Jr suffix is junior.
  if (/\b(?:associate\s+deputy|deputy|associate)\s+(?:vp|vice[- ]president)\b/.test(t)) return 3
  if (/\bgm\b/.test(t) && !/\b(?:assistant|deputy)\s+gm\b/.test(t)) return 4
  if (/\bstaff\s+(?:accountant|nurse|auditor)\b/.test(t)) return 1
  // R37-fix40 Staff Data Analyst is plain level-1
  // (staff here is not seniority, the old level-3
  // is superseded)
  if (/\bstaff\s+(?:data\s+)?analyst\b/.test(t)) return 1
  if (/\bpartner\s+success\s+associate\b/.test(t)) return 0
  if (/\bfounder'?s\s+office\s+associate\b/.test(t)) return 0
  if (/\bshift\s+lead\b/.test(t) || /\blead\s+cook\b/.test(t)) return 1
  // Round-13 seniority: Deputy GM not director-level (3), Lead Nurse
  // senior-equivalent (2, not lead-level 3), Admin/Administrative
  // Assistant junior (0)
  if (/\bdeputy\s+(?:general manager|gm)\b/.test(t)) return 3
  if (/\blead\s+nurse\b/.test(t)) return 2
  if (/\b(?:admin|administrative)\s+assistant\b/.test(t)) return 0
  // Round-14 seniority correct level: Head/Charge Nurse senior-equivalent
  // (2, not director 4 from Head), Admin Executive plain (1, not senior
  // from the word Executive), Office Assistant junior (0),
  // Assistant Manager plain (1, below manager 2, above junior 0)
  if (/\b(?:head|charge)\s+nurse\b/.test(t)) return 2
  // Round-15 Senior Admin Executive is senior (2) — plain Admin
  // Executive alone is 1; the Senior prefix will not be cut by the plain rule.
  if (/\b(?:lead|principal|staff)\s+admin(?:istrative)?\s+executive\b/.test(t)) return 3
  if (/\b(?:senior|sr\.?)\s+admin(?:istrative)?\s+executive\b/.test(t)) return 2
  if (/\badmin(?:istrative)?\s+executive\b/.test(t)) return 1
  if (/\boffice\s+assistant\b/.test(t)) return 0
  if (/\bassistant\s+manager\b/.test(t)) return 1
  // R37-fix42 Assistant Product Manager is plain
  // (below manager 2), Associate/Assistant
  // Architect plain/junior (architect not 3);
  // Assistant Director/VP/GM held above
  if (/\bassistant\s+(?:product\s+)?manager\b/.test(t)) return 1
  // R37-fix43 Assistant <domain> Manager is plain
  // (below operations/program/product manager 2)
  if (/\bassistant\s+[a-z]+\s+manager\b/.test(t)) return 1
  if (/\bassociate\s+architect\b/.test(t)) return 0
  if (/\bassistant\s+architect\b/.test(t)) return 1
  const tNoSeniorIndustry = t.replace(/\bsenior\s+(living|care)\b/g, ' elder$1 ')
  if (tNoSeniorIndustry !== t) {
    if (/\bassociate\b/.test(tNoSeniorIndustry)) return 0
    if (/\bmanager\b/.test(tNoSeniorIndustry)) return 2
    if (/\b(?:director|vp|vice president|head)\b/.test(tNoSeniorIndustry)) return 4
    return 1
  }
  // Associate suffix is junior (Associate Director handled above,
  // Senior Associate is senior) — not level-4 from the words Partner/Founder.
  if (/\bassociate\s*$/.test(t.trim()) && !/\b(?:senior|lead|principal|staff)\b/.test(t)) return 0
  // Round-9 senior: Partner/Founder/Owner/C-Suite also senior (level-4)
  if (/\b(chief|cxo|ceo|cto|cfo|coo|cmo|svp|evp|vp|vice president|director|head|president|general manager|managing partner|partner|founder|co[- ]?founder|owner|c[- ]suite|c[- ]level)\b/.test(t)) return 4
  // Round-8 senior forms: Distinguished/Fellow/Executive/Snr.
  if (/\b(distinguished|fellow)\b/.test(t)) return 3
  // Round-17 Lead Senior / Senior Lead / Staff / Architect level 3 —
  // The word Senior will not drop Lead/Staff/Architect to level 2.
  // Lead suffix ('Data Analyst Lead') is also level 3.
  // R37-fix44 Architect ladder: bare Architect plain
  // (1), Senior Architect senior (2), Lead/Principal
  // Architect lead (3, below), domain Architect
  // (Solutions/Cloud) the old lead-level is held
  if (/^\s*(?:senior|sr\.?)\s+architect\s*$/.test(t)) return 2
  if (/^\s*architect\s*$/.test(t)) return 1
  if (/\b(lead|staff|principal|architect)\b/.test(tNoLeadGen)) return 3
  if (/\b(executive|snr\.?|senior)\b/.test(t)) return 2
  if (/\b(senior|sr\.?|experienced)\b/.test(t)) return 2
  if (/\b(junior|jr\.?|associate|intern|entry[- ]level|trainee|graduate|apprentice)\b/.test(t)) return 0
  if (/\bmanager\b/.test(t)) return 2
  return 1
}
/** YOE -> allowed max seniority. Unknown YOE = up to plain (no VP/Director/Head/Lead/Senior). */
export function allowedSeniorityForYoe(years) {
  // Round48: Number([10])=10 se garbage YOE par VP/Director titles allow
  // ho jaate the — sirf asal number ya saaf numeric string.
  const y = typeof years === 'number' ? years
    : typeof years === 'string' && /^-?\d+(\.\d+)?$/.test(years.trim()) ? Number(years.trim()) : NaN
  if (!Number.isFinite(y) || y <= 0) return 1
  if (y < 3) return 1
  if (y < 6) return 2
  if (y < 8) return 3
  return 4
}
export const BUCKET_REPRESENTATIVE_YEARS = { '0-2': 1, '3-5': 4, '5-8': 6, '6-8': 7, '8+': 9 }

/** Best casing: Title Case > mixed > ALL CAPS / all lower. */
function casingScore(t) {
  let score = 0
  for (const w of t.split(/\s+/)) {
    if (/^[A-Z][a-z]+$/.test(w)) score += 3
    else if (/^[A-Z]{2,4}$/.test(w)) score += 2 // BI, SQL, AI acronyms fine
    else if (/[a-z][A-Z]/.test(w)) score += 1
    else if (/^[A-Z]+$/.test(w) || /^[a-z]+$/.test(w)) score -= 2
  }
  return score
}

/**
 * Merge count entries: case-variants into one, add duplicate counts,
 * generic + seniority-mismatch filtered BEFORE the cap, count>sample drop.
 * entries: [{title,count}] or string[] (count=1).
 * opts: { sample, cap=10, allowedSeniority=4 }
 * Returns { counts: [{title,count}], filteredGeneric, filteredSeniority, droppedInsane }
 */
export function mergeJdTitleCounts(entries, { sample = null, cap = 10, allowedSeniority = 4 } = {}) {
  const byKey = new Map()
  for (const e of arr(entries)) {
    const rawTitle = typeof e === 'string' ? e : e?.title ?? e?.name
    const title = cleanJdTitle(rawTitle)
    if (!title) continue // non-string / invalid reject
    // Round-10 count type strict: '5'/true/[5] not coerced — only a real integer
    const count = typeof e === 'string' ? 1
      : (typeof e?.count === 'number' && Number.isInteger(e.count) ? e.count : NaN)
    if (!Number.isFinite(count) || count <= 0) continue
    const k = jdTitleKey(title)
    if (!k) continue
    const prev = byKey.get(k)
    if (prev) {
      prev.count += count
      if (casingScore(title) > casingScore(prev.title)) prev.title = title
    } else byKey.set(k, { title, count })
  }
  let filteredGeneric = 0, filteredSeniority = 0, droppedInsane = 0
  const droppedTitleKeys = []
  // Round-9 sample type strict: true/[10]/'10'/1e9/0/-5/Infinity all invalid
  const sampleNum = isValidJdSample(sample) ? sample : 0
  const hasSample = isValidJdSample(sample)
  const zeroSample = sample !== null && sample !== undefined && !hasSample
  // Round-12 counts sum pre-filter: generic/seniority filtered counts
  // the TOTAL sum including them must be <= sample — showing a smaller sum after the filter
  // will not let false data pass.
  const preFilterSum = [...byKey.values()].reduce((a, c) => a + c.count, 0)
  const sumInsane = hasSample && preFilterSum > sampleNum
  // Round-13 without a sample, count cap strict: if the sample is not verified, a big
  // count claim is not honest — per-title small cap (100) and total
  // sum cap (1000); data bigger than that will be dropped as insane. Title-only
  // string entries (count 1) are not affected by this.
  const NO_SAMPLE_COUNT_CAP = 100
  const noSampleSumInsane = !hasSample && !zeroSample && preFilterSum > 1000
  const kept = []
  for (const c of byKey.values()) {
    // Round-12 without a sample, no huge count claim: if the count is bigger than the sample cap,
    // the data is insane; drop the title too (re-entry stopped).
    if (c.count > MAX_JD_SAMPLE) { droppedInsane++; droppedTitleKeys.push(jdTitleKey(c.title)); continue }
    if (!hasSample && !zeroSample && (c.count > NO_SAMPLE_COUNT_CAP || noSampleSumInsane)) {
      droppedInsane++; droppedTitleKeys.push(jdTitleKey(c.title)); continue
    }
    if (sumInsane) { droppedInsane++; droppedTitleKeys.push(jdTitleKey(c.title)); continue }
    if (isGenericJdTitle(c.title)) { filteredGeneric++; continue }
    if (titleSeniorityLevel(c.title) > allowedSeniority) { filteredSeniority++; continue }
    if (zeroSample || (hasSample && c.count > sampleNum)) { droppedInsane++; droppedTitleKeys.push(jdTitleKey(c.title)); continue } // count bigger than sample = false data, drop
    kept.push(c)
  }
  kept.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))
  return { counts: kept.slice(0, cap), filteredGeneric, filteredSeniority, droppedInsane, droppedTitleKeys }
}

/**
 * Real JD titles from bucket jobs.
 * Sample = only titled jobs (with a valid string title) — untitled/non-string not counted.
 */
export function jdTitlesFromBucketJobs(jobs, { cap = 10, allowedSeniority = 4 } = {}) {
  const titled = []
  for (const j of arr(jobs)) {
    const t = cleanJdTitle(j?.title)
    if (t) titled.push(t)
  }
  const sample = titled.length
  const merged = mergeJdTitleCounts(titled, { sample, cap, allowedSeniority })
  return {
    jdTitles: merged.counts.map((c) => c.title),
    jdTitleCounts: merged.counts,
    jdTitlesSample: merged.counts.length ? sample : null,
    titledJobs: sample,
    filteredGeneric: merged.filteredGeneric,
    filteredSeniority: merged.filteredSeniority,
  }
}
