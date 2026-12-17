/**
 * NSE Listed Companies Directory & Official Domain Resolver
 * Resolves legal Indian corporate names (e.g. "Zydus Lifesciences Limited", "One 97 Communications Limited")
 * and NSE ticker symbols (e.g. CIPLA, SUNPHARMA, WIPRO, SWIGGY) to verified official domains & ATS portals.
 */

const LEGAL_SUFFIX_REGEX = /\b(limited|ltd\.?|private|pvt\.?|public|india|bhartiya|bharat|enterprises?|industries|industry|corporation|corp\.?|company|co\.?|holdings?|technologies|technology|techno|solutions?|services?|systems?|group|ventures?|global|international|intl|infrastructure|infra|projects?|engineering|engg|pharmaceuticals?|pharma|lifesciences?|chemicals?|financial|finance|securities|capital|motors?|auto|automotive|power|energy|steel|metals?|textiles?|mills?|foods?|agro|hospitality|hospitals?|healthcare|realty|developers?|properties|construct(ion)?|logistics?|telecom|communications?|media|entertainment|retail|consumer|products?|brands?|manufacturing|mfg|exports?|trading|commercial|investments?|associates?|consultancy|consulting|analytics|networks?|labs?|laboratories|plc|inc\.?|llc)\b/gi;

// Curated official registry for major NSE-listed employers across Nifty 50 / Nifty Next 50 / Nifty 500
// verified against official corporate sites and public ATS career portals.
const NSE_RAW_ENTRIES = [
  // IT & Digital Engineering
  { symbol: 'TCS', names: ['Tata Consultancy Services Limited'], website: 'https://www.tcs.com', careerUrl: 'https://ibegin.tcsapps.com/candidate/', aliases: ['tcs', 'tata consultancy'] },
  { symbol: 'INFY', names: ['Infosys Limited'], website: 'https://www.infosys.com', careerUrl: 'https://career.infosys.com/joblist', aliases: ['infosys'] },
  { symbol: 'WIPRO', names: ['Wipro Limited'], website: 'https://www.wipro.com', careerUrl: 'https://careers.wipro.com/search/', ats: 'SAP SuccessFactors', aliases: ['wipro'] },
  { symbol: 'HCLTECH', names: ['HCL Technologies Limited'], website: 'https://www.hcltech.com', careerUrl: 'https://www.hcltech.com/careers', aliases: ['hcltech', 'hcl'] },
  { symbol: 'TECHM', names: ['Tech Mahindra Limited'], website: 'https://www.techmahindra.com', careerUrl: 'https://careers.techmahindra.com/', aliases: ['tech mahindra', 'techmahindra'] },
  { symbol: 'LTM', names: ['LTM Limited', 'LTIMindtree Limited'], website: 'https://www.ltimindtree.com', careerUrl: 'https://www.ltimindtree.com/careers/', aliases: ['ltimindtree', 'l&t'] },
  { symbol: 'PERSISTENT', names: ['Persistent Systems Limited'], website: 'https://www.persistent.com', careerUrl: 'https://careers.persistent.com/search/', ats: 'SAP SuccessFactors', aliases: ['persistent'] },
  { symbol: 'COFORGE', names: ['Coforge Limited'], website: 'https://www.coforge.com', careerUrl: 'https://www.coforge.com/careers', aliases: ['coforge'] },
  { symbol: 'MPHASIS', names: ['MphasiS Limited'], website: 'https://www.mphasis.com', careerUrl: 'https://careers.mphasis.com/home.html', aliases: ['mphasis'] },
  { symbol: 'BSOFT', names: ['BIRLASOFT LIMITED', 'Birlasoft Limited'], website: 'https://www.birlasoft.com', careerUrl: 'https://jobs.birlasoft.com/search/', ats: 'SAP SuccessFactors', aliases: ['birlasoft'] },
  { symbol: 'LTTS', names: ['L&T Technology Services Limited'], website: 'https://www.ltts.com', careerUrl: 'https://www.ltts.com/careers', aliases: ['ltts'] },
  { symbol: 'KPITTECH', names: ['KPIT Technologies Limited'], website: 'https://www.kpit.com', careerUrl: 'https://www.kpit.com/careers/', aliases: ['kpit'] },
  { symbol: 'TATAELXSI', names: ['Tata Elxsi Limited'], website: 'https://www.tataelxsi.com', careerUrl: 'https://www.tataelxsi.com/careers', aliases: ['tata elxsi'] },
  { symbol: 'TATATECH', names: ['Tata Technologies Limited'], website: 'https://www.tatatechnologies.com', careerUrl: 'https://www.tatatechnologies.com/careers/', aliases: ['tata technologies'] },
  { symbol: 'CYIENT', names: ['Cyient Limited'], website: 'https://www.cyient.com', careerUrl: 'https://www.cyient.com/careers', aliases: ['cyient'] },
  { symbol: 'ZENSARTECH', names: ['Zensar Technologies Limited'], website: 'https://www.zensar.com', careerUrl: 'https://www.zensar.com/careers', aliases: ['zensar'] },
  { symbol: 'HAPPSTMNDS', names: ['Happiest Minds Technologies Limited'], website: 'https://www.happiestminds.com', careerUrl: 'https://www.happiestminds.com/careers/', aliases: ['happiest minds'] },
  { symbol: 'NEWGEN', names: ['Newgen Software Technologies Limited'], website: 'https://newgensoft.com', careerUrl: 'https://newgensoft.com/company/careers/', aliases: ['newgen'] },
  { symbol: 'INTELLECT', names: ['Intellect Design Arena Limited'], website: 'https://www.intellectdesign.com', careerUrl: 'https://www.intellectdesign.com/careers/', aliases: ['intellect'] },
  { symbol: 'MASTEK', names: ['Mastek Limited'], website: 'https://www.mastek.com', careerUrl: 'https://www.mastek.com/careers', aliases: ['mastek'] },
  { symbol: 'SONATSOFTW', names: ['Sonata Software Limited'], website: 'https://www.sonata-software.com', careerUrl: 'https://www.sonata-software.com/about-us/careers', aliases: ['sonata'] },
  { symbol: 'OFSS', names: ['Oracle Financial Services Software Limited'], website: 'https://www.oracle.com', careerUrl: 'https://careers.oracle.com/', aliases: ['oracle'] },
  { symbol: 'AFFLE', names: ['Affle 3i Limited', 'Affle (India) Limited'], website: 'https://affle.com', careerUrl: 'https://affle.com/careers', aliases: ['affle'] },
  { symbol: 'TANLA', names: ['Tanla Platforms Limited'], website: 'https://www.tanla.com', careerUrl: 'https://www.tanla.com/careers', aliases: ['tanla'] },
  { symbol: 'ROUTE', names: ['ROUTE MOBILE LIMITED'], website: 'https://www.routemobile.com', careerUrl: 'https://www.routemobile.com/careers/', aliases: ['route mobile'] },
  { symbol: 'LATENTVIEW', names: ['Latent View Analytics Limited'], website: 'https://www.latentview.com', careerUrl: 'https://www.latentview.com/careers/', aliases: ['latentview'] },
  { symbol: 'ECLERX', names: ['eClerx Services Limited'], website: 'https://eclerx.com', careerUrl: 'https://eclerx.com/careers/', aliases: ['eclerx'] },
  { symbol: 'FSL', names: ['Firstsource Solutions Limited'], website: 'https://www.firstsource.com', careerUrl: 'https://www.firstsource.com/careers/', aliases: ['firstsource'] },
  { symbol: 'HEXT', names: ['Hexaware Technologies Limited'], website: 'https://hexaware.com', careerUrl: 'https://jobs.hexaware.com/', aliases: ['hexaware'] },
  { symbol: 'FRACTAL', names: ['Fractal Analytics Limited'], website: 'https://fractal.ai', careerUrl: 'https://fractal.ai/careers/', aliases: ['fractal'] },

  // Consumer Tech, Startups & New-Age NSE Listings
  { symbol: 'SWIGGY', names: ['Swiggy Limited'], website: 'https://www.swiggy.com', careerUrl: 'https://careers.smartrecruiters.com/Swiggy', ats: 'SmartRecruiters', atsToken: 'Swiggy', aliases: ['swiggy'] },
  { symbol: 'MEESHO', names: ['Meesho Limited'], website: 'https://www.meesho.com', careerUrl: 'https://jobs.lever.co/meesho', ats: 'Lever', atsToken: 'meesho', aliases: ['meesho'] },
  { symbol: 'PAYTM', names: ['One 97 Communications Limited', 'Paytm'], website: 'https://paytm.com', careerUrl: 'https://jobs.lever.co/paytm', ats: 'Lever', atsToken: 'paytm', aliases: ['paytm', 'one97'] },
  { symbol: 'GROWW', names: ['Billionbrains Garage Ventures Limited', 'Groww'], website: 'https://groww.in', careerUrl: 'https://job-boards.eu.greenhouse.io/groww', ats: 'Greenhouse', atsToken: 'groww', aliases: ['groww', 'billionbrains'] },
  { symbol: 'ETERNAL', names: ['ETERNAL LIMITED', 'Zomato Limited'], website: 'https://www.eternal.com', careerUrl: 'https://www.eternal.com/careers', aliases: ['eternal', 'zomato', 'blinkit'] },
  { symbol: 'NYKAA', names: ['FSN E-Commerce Ventures Limited', 'Nykaa'], website: 'https://www.nykaa.com', careerUrl: 'https://www.nykaa.com/careers', aliases: ['nykaa', 'fsn'] },
  { symbol: 'POLICYBZR', names: ['PB Fintech Limited', 'Policybazaar'], website: 'https://www.pbfintech.in', careerUrl: 'https://www.policybazaar.com/careers/', aliases: ['policybazaar', 'pbfintech'] },
  { symbol: 'DELHIVERY', names: ['Delhivery Limited'], website: 'https://www.delhivery.com', careerUrl: 'https://www.delhivery.com/careers', aliases: ['delhivery'] },
  { symbol: 'FIRSTCRY', names: ['Brainbees Solutions Limited', 'FirstCry'], website: 'https://www.firstcry.com', careerUrl: 'https://www.firstcry.com/careers', aliases: ['firstcry', 'brainbees'] },
  { symbol: 'LENSKART', names: ['Lenskart Solutions Limited'], website: 'https://www.lenskart.com', careerUrl: 'https://hiring.lenskart.com/', aliases: ['lenskart'] },
  { symbol: 'URBANCO', names: ['Urban Company Limited'], website: 'https://www.urbancompany.com', careerUrl: 'https://careers.urbancompany.com/', aliases: ['urban company', 'urbancompany'] },
  { symbol: 'NAUKRI', names: ['Info Edge (India) Limited'], website: 'https://www.infoedge.in', careerUrl: 'https://www.infoedge.in/careers', aliases: ['info edge', 'infoedge'] },
  { symbol: 'INDIAMART', names: ['Indiamart Intermesh Limited'], website: 'https://corporate.indiamart.com', careerUrl: 'https://corporate.indiamart.com/careers/', aliases: ['indiamart'] },
  { symbol: 'JUSTDIAL', names: ['Just Dial Limited'], website: 'https://www.justdial.com', careerUrl: 'https://www.justdial.com/careers', aliases: ['justdial'] },
  { symbol: 'CARTRADE', names: ['Cartrade Tech Limited'], website: 'https://www.cartradetech.com', careerUrl: 'https://www.cartradetech.com/careers', aliases: ['cartrade'] },
  { symbol: 'IXIGO', names: ['Le Travenues Technology Limited', 'ixigo'], website: 'https://www.ixigo.com', careerUrl: 'https://www.ixigo.com/about/careers', aliases: ['ixigo', 'travenues'] },
  { symbol: 'EASEMYTRIP', names: ['Easy Trip Planners Limited'], website: 'https://www.easemytrip.com', careerUrl: 'https://www.easemytrip.com/careers.html', aliases: ['easemytrip'] },
  { symbol: 'YATRA', names: ['Yatra Online Limited'], website: 'https://www.yatra.com', careerUrl: 'https://www.yatra.com/fresco/about-us/careers', aliases: ['yatra'] },
  { symbol: 'MOBIKWIK', names: ['One Mobikwik Systems Limited'], website: 'https://www.mobikwik.com', careerUrl: 'https://www.mobikwik.com/careers', aliases: ['mobikwik'] },
  { symbol: 'PINELABS', names: ['Pine Labs Limited'], website: 'https://www.pinelabs.com', careerUrl: 'https://www.pinelabs.com/careers/', aliases: ['pinelabs'] },
  { symbol: 'BLACKBUCK', names: ['BLACKBUCK LIMITED', 'Zinka Logistics Solutions Limited'], website: 'https://www.blackbuck.com', careerUrl: 'https://www.blackbuck.com/careers', aliases: ['blackbuck'] },
  { symbol: 'OLAELEC', names: ['Ola Electric Mobility Limited'], website: 'https://www.olaelectric.com', careerUrl: 'https://www.olacabs.com/careers', aliases: ['ola electric', 'ola'] },
  { symbol: 'ATHERENERG', names: ['Ather Energy Limited'], website: 'https://www.atherenergy.com', careerUrl: 'https://www.atherenergy.com/careers', aliases: ['ather'] },
  { symbol: 'HONASA', names: ['Honasa Consumer Limited', 'Mamaearth'], website: 'https://honasa.in', careerUrl: 'https://honasa.in/careers', aliases: ['honasa', 'mamaearth'] },
  { symbol: 'PWL', names: ['Physicswallah Limited'], website: 'https://www.pw.live', careerUrl: 'https://www.pw.live/careers', aliases: ['physicswallah', 'physics wallah'] },
  { symbol: 'WAKEFIT', names: ['Wakefit Innovations Limited'], website: 'https://www.wakefit.co', careerUrl: 'https://www.wakefit.co/careers', aliases: ['wakefit'] },

  // Pharma, Life Sciences & Healthcare
  { symbol: 'CIPLA', names: ['Cipla Limited'], website: 'https://www.cipla.com', careerUrl: 'https://careers.cipla.com/search/', ats: 'SAP SuccessFactors', aliases: ['cipla'] },
  { symbol: 'SUNPHARMA', names: ['Sun Pharmaceutical Industries Limited'], website: 'https://sunpharma.com', careerUrl: 'https://careers.sunpharma.com/search/', ats: 'SAP SuccessFactors', aliases: ['sun pharma', 'sunpharma'] },
  { symbol: 'DRREDDY', names: ["Dr. Reddy's Laboratories Limited"], website: 'https://www.drreddys.com', careerUrl: 'https://careers.drreddys.com/', aliases: ['dr reddy', 'drreddys'] },
  { symbol: 'ZYDUSLIFE', names: ['Zydus Lifesciences Limited'], website: 'https://www.zyduslife.com', careerUrl: 'https://zydusgroup.darwinbox.in/ms/candidate/careers', ats: 'Darwinbox', atsToken: 'zydusgroup', aliases: ['zydus', 'zyduslife'] },
  { symbol: 'ZYDUSWELL', names: ['Zydus Wellness Limited'], website: 'https://www.zyduswellness.com', careerUrl: 'https://www.zyduswellness.com/careers', aliases: ['zydus'] },
  { symbol: 'LUPIN', names: ['Lupin Limited'], website: 'https://www.lupin.com', careerUrl: 'https://www.lupin.com/careers/', aliases: ['lupin'] },
  { symbol: 'AUROPHARMA', names: ['Aurobindo Pharma Limited'], website: 'https://www.aurobindo.com', careerUrl: 'https://www.aurobindo.com/careers/', aliases: ['aurobindo'] },
  { symbol: 'BIOCON', names: ['Biocon Limited'], website: 'https://www.biocon.com', careerUrl: 'https://www.biocon.com/careers/', aliases: ['biocon'] },
  { symbol: 'DIVISLAB', names: ["Divi's Laboratories Limited"], website: 'https://www.divislabs.com', careerUrl: 'https://www.divislabs.com/careers/', aliases: ['divi'] },
  { symbol: 'ALKEM', names: ['Alkem Laboratories Limited'], website: 'https://www.alkemlabs.com', careerUrl: 'https://www.alkemlabs.com/careers/', aliases: ['alkem'] },
  { symbol: 'TORNTPHARM', names: ['Torrent Pharmaceuticals Limited'], website: 'https://www.torrentpharma.com', careerUrl: 'https://www.torrentpharma.com/index.php/careers/join_us', aliases: ['torrent pharma'] },
  { symbol: 'GLENMARK', names: ['Glenmark Pharmaceuticals Limited'], website: 'https://glenmarkpharma.com', careerUrl: 'https://glenmarkpharma.com/careers/', aliases: ['glenmark'] },
  { symbol: 'MANKIND', names: ['Mankind Pharma Limited'], website: 'https://www.mankindpharma.com', careerUrl: 'https://www.mankindpharma.com/careers/', aliases: ['mankind'] },
  { symbol: 'SYNGENE', names: ['Syngene International Limited'], website: 'https://www.syngeneintl.com', careerUrl: 'https://www.syngeneintl.com/careers/', aliases: ['syngene'] },
  { symbol: 'LAURUSLABS', names: ['Laurus Labs Limited'], website: 'https://www.lauruslabs.com', careerUrl: 'https://www.lauruslabs.com/careers/', aliases: ['laurus'] },
  { symbol: 'AJANTPHARM', names: ['Ajanta Pharma Limited'], website: 'https://ajantapharma.com', careerUrl: 'https://ajantapharma.com/ajanta/Careers/index', aliases: ['ajanta'] },
  { symbol: 'ABBOTINDIA', names: ['Abbott India Limited'], website: 'https://www.abbott.co.in', careerUrl: 'https://abbott.wd5.myworkdayjobs.com/abbottcareers', ats: 'Workday', aliases: ['abbott'] },
  { symbol: 'ASTRAZEN', names: ['AstraZeneca Pharma India Limited'], website: 'https://www.astrazeneca.in', careerUrl: 'https://astrazeneca.wd3.myworkdayjobs.com/Careers', ats: 'Workday', aliases: ['astrazeneca'] },
  { symbol: 'SANOFI', names: ['Sanofi India Limited'], website: 'https://www.sanofi.in', careerUrl: 'https://sanofi.wd3.myworkdayjobs.com/SanofiCareers', ats: 'Workday', aliases: ['sanofi'] },
  { symbol: 'SANOFICONR', names: ['Sanofi Consumer Healthcare India Limited'], website: 'https://www.sanofi.in', careerUrl: 'https://sanofi.wd3.myworkdayjobs.com/SanofiCareers', ats: 'Workday', aliases: ['sanofi'] },
  { symbol: 'PFIZER', names: ['Pfizer Limited'], website: 'https://www.pfizerltd.co.in', careerUrl: 'https://pfizer.wd1.myworkdayjobs.com/PfizerCareers', ats: 'Workday', aliases: ['pfizer'] },
  { symbol: 'GLAXO', names: ['GlaxoSmithKline Pharmaceuticals Limited'], website: 'https://www.gsk-india.com', careerUrl: 'https://gsk.wd5.myworkdayjobs.com/GSKCareers', ats: 'Workday', aliases: ['gsk', 'glaxosmithkline'] },
  { symbol: 'APOLLOHOSP', names: ['Apollo Hospitals Enterprise Limited'], website: 'https://www.apollohospitals.com', careerUrl: 'https://careers-myhr-apollo.peoplestrong.com/job/joblist', ats: 'PeopleStrong', aliases: ['apollo hospitals'] },
  { symbol: 'MAXHEALTH', names: ['Max Healthcare Institute Limited'], website: 'https://www.maxhealthcare.in', careerUrl: 'https://www.maxhealthcare.in/careers', aliases: ['max healthcare'] },
  { symbol: 'FORTIS', names: ['Fortis Healthcare Limited'], website: 'https://www.fortishealthcare.com', careerUrl: 'https://www.fortishealthcare.com/careers', aliases: ['fortis'] },
  { symbol: 'LALPATHLAB', names: ['Dr. Lal Path Labs Ltd.'], website: 'https://www.lalpathlabs.com', careerUrl: 'https://www.lalpathlabs.com/careers', aliases: ['lal path'] },
  { symbol: 'MEDANTA', names: ['Global Health Limited'], website: 'https://www.medanta.org', careerUrl: 'https://www.medanta.org/careers', aliases: ['medanta'] },

  // Industrial, MNC Manufacturing, Engineering & Capital Goods
  { symbol: 'ABB', names: ['ABB India Limited'], website: 'https://new.abb.com/indian-subcontinent', careerUrl: 'https://abb.wd3.myworkdayjobs.com/External_Career_Page', ats: 'Workday', aliases: ['abb'] },
  { symbol: 'SIEMENS', names: ['Siemens Limited'], website: 'https://www.siemens.com/in', careerUrl: 'https://jobs.siemens.com/careers', ats: 'Eightfold AI', aliases: ['siemens'] },
  { symbol: 'BOSCHLTD', names: ['Bosch Limited'], website: 'https://www.bosch.in', careerUrl: 'https://careers.smartrecruiters.com/BoschGroup', ats: 'SmartRecruiters', atsToken: 'BoschGroup', aliases: ['bosch'] },
  { symbol: '3MINDIA', names: ['3M India Limited'], website: 'https://www.3mindia.in', careerUrl: 'https://3m.wd1.myworkdayjobs.com/Search', ats: 'Workday', aliases: ['3m'] },
  { symbol: 'TIMKEN', names: ['Timken India Limited'], website: 'https://www.timken.com/en-in/', careerUrl: 'https://careers.timken.com/search/', ats: 'SAP SuccessFactors', aliases: ['timken'] },
  { symbol: 'SCHAEFFLER', names: ['Schaeffler India Limited'], website: 'https://www.schaeffler.co.in', careerUrl: 'https://jobs.schaeffler.com/', aliases: ['schaeffler'] },
  { symbol: 'SKFINDIA', names: ['SKF India Limited'], website: 'https://www.skf.com/in', careerUrl: 'https://jobs.skf.com/', aliases: ['skf'] },
  { symbol: 'CUMMINSIND', names: ['Cummins India Limited'], website: 'https://www.cummins.com/en/in', careerUrl: 'https://www.cummins.com/careers', aliases: ['cummins'] },
  { symbol: 'HONAUT', names: ['Honeywell Automation India Limited'], website: 'https://www.honeywell.com/in/en', careerUrl: 'https://careers.honeywell.com/', aliases: ['honeywell'] },
  { symbol: 'SCHNEIDER', names: ['Schneider Electric Infrastructure Limited'], website: 'https://www.se.com/in/en/', careerUrl: 'https://careers.se.com/', aliases: ['schneider'] },
  { symbol: 'LINDEINDIA', names: ['Linde India Limited'], website: 'https://www.linde.in', careerUrl: 'https://www.linde.com/careers', aliases: ['linde'] },
  { symbol: 'BASF', names: ['BASF India Limited'], website: 'https://www.basf.com/in/en.html', careerUrl: 'https://www.basf.com/global/en/careers.html', aliases: ['basf'] },
  { symbol: 'BAYERCROP', names: ['Bayer Cropscience Limited'], website: 'https://www.bayer.in', careerUrl: 'https://www.bayer.com/en/careers', aliases: ['bayer'] },
  { symbol: 'LT', names: ['Larsen & Toubro Limited'], website: 'https://www.larsentoubro.com', careerUrl: 'https://www.larsentoubro.com/corporate/careers/', aliases: ['larsen', 'l&t'] },
  { symbol: 'BHEL', names: ['Bharat Heavy Electricals Limited'], website: 'https://www.bhel.com', careerUrl: 'https://careers.bhel.in/', aliases: ['bhel'] },
  { symbol: 'BEL', names: ['Bharat Electronics Limited'], website: 'https://bel-india.in', careerUrl: 'https://bel-india.in/careers/', aliases: ['bharat electronics', 'bel'] },
  { symbol: 'HAL', names: ['Hindustan Aeronautics Limited'], website: 'https://hal-india.co.in', careerUrl: 'https://hal-india.co.in/Career/M__51', aliases: ['hal', 'hindustan aeronautics'] },
  { symbol: 'HAVELLS', names: ['Havells India Limited'], website: 'https://havells.com', careerUrl: 'https://havells.com/careers', aliases: ['havells'] },
  { symbol: 'VOLTAS', names: ['Voltas Limited'], website: 'https://www.voltas.com', careerUrl: 'https://www.voltas.com/about-us/careers', aliases: ['voltas'] },
  { symbol: 'POLYCAB', names: ['Polycab India Limited'], website: 'https://polycab.com', careerUrl: 'https://polycab.com/about-us/careers/', aliases: ['polycab'] },
  { symbol: 'DIXON', names: ['Dixon Technologies (India) Limited'], website: 'https://www.dixoninfo.com', careerUrl: 'https://www.dixoninfo.com/careers.php', aliases: ['dixon'] },
  { symbol: 'CROMPTON', names: ['Crompton Greaves Consumer Electricals Limited'], website: 'https://www.crompton.co.in', careerUrl: 'https://www.crompton.co.in/careers/', aliases: ['crompton'] },
  { symbol: 'WHIRLPOOL', names: ['Whirlpool of India Limited'], website: 'https://www.whirlpoolindia.com', careerUrl: 'https://www.whirlpoolcareers.com/', aliases: ['whirlpool'] },

  // Banking, Finance & Insurance
  { symbol: 'HDFCBANK', names: ['HDFC Bank Limited'], website: 'https://www.hdfcbank.com', careerUrl: 'https://www.hdfcbank.com/personal/about-us/careers', aliases: ['hdfc bank', 'hdfcbank'] },
  { symbol: 'HDFCAMC', names: ['HDFC Asset Management Company Limited'], website: 'https://www.hdfcfund.com', careerUrl: 'https://www.hdfcfund.com/about-us/careers', aliases: ['hdfc'] },
  { symbol: 'HDFCLIFE', names: ['HDFC Life Insurance Company Limited'], website: 'https://www.hdfclife.com', careerUrl: 'https://www.hdfclife.com/about-us/careers', aliases: ['hdfc life'] },
  { symbol: 'ICICIBANK', names: ['ICICI Bank Limited'], website: 'https://www.icicibank.com', careerUrl: 'https://www.icicicareers.com/', aliases: ['icici'] },
  { symbol: 'ICICIGI', names: ['ICICI Lombard General Insurance Company Limited'], website: 'https://www.icicilombard.com', careerUrl: 'https://www.icicilombard.com/careers', aliases: ['icici lombard'] },
  { symbol: 'ICICILIFE', names: ['ICICI Life Insurance Limited', 'ICICI Prudential Life Insurance Company Limited'], website: 'https://www.iciciprulife.com', careerUrl: 'https://www.iciciprulife.com/about-us/careers.html', aliases: ['icici prudential'] },
  { symbol: 'SBIN', names: ['State Bank of India'], website: 'https://sbi.co.in', careerUrl: 'https://sbi.co.in/web/careers', aliases: ['sbi', 'state bank'] },
  { symbol: 'AXISBANK', names: ['Axis Bank Limited'], website: 'https://www.axisbank.com', careerUrl: 'https://www.axisbank.com/careers', aliases: ['axis bank'] },
  { symbol: 'KOTAKBANK', names: ['Kotak Mahindra Bank Limited'], website: 'https://www.kotak.com', careerUrl: 'https://www.kotak.com/en/careers.html', aliases: ['kotak'] },
  { symbol: 'YESBANK', names: ['Yes Bank Limited'], website: 'https://www.yesbank.in', careerUrl: 'https://www.yesbank.in/about-us/careers', aliases: ['yes bank', 'yesbank'] },
  { symbol: 'INDUSINDBK', names: ['IndusInd Bank Limited'], website: 'https://www.indusind.com', careerUrl: 'https://www.indusind.com/in/en/about-us/careers.html', aliases: ['indusind'] },
  { symbol: 'IDFCFIRSTB', names: ['IDFC First Bank Limited'], website: 'https://www.idfcfirstbank.com', careerUrl: 'https://www.idfcfirstbank.com/careers', aliases: ['idfc'] },
  { symbol: 'BANDHANBNK', names: ['Bandhan Bank Limited'], website: 'https://bandhanbank.com', careerUrl: 'https://bandhanbank.com/careers', aliases: ['bandhan'] },
  { symbol: 'AUBANK', names: ['AU Small Finance Bank Limited'], website: 'https://www.aubank.in', careerUrl: 'https://www.aubank.in/careers', aliases: ['au bank'] },
  { symbol: 'FEDERALBNK', names: ['The Federal Bank Limited', 'The Federal Bank  Limited'], website: 'https://www.federalbank.co.in', careerUrl: 'https://www.federalbank.co.in/career', aliases: ['federal bank'] },
  { symbol: 'BANKBARODA', names: ['Bank of Baroda'], website: 'https://www.bankofbaroda.in', careerUrl: 'https://www.bankofbaroda.in/career', aliases: ['bank of baroda'] },
  { symbol: 'PNB', names: ['Punjab National Bank'], website: 'https://www.pnbindia.in', careerUrl: 'https://www.pnbindia.in/Recruitments.aspx', aliases: ['pnb'] },
  { symbol: 'BAJFINANCE', names: ['Bajaj Finance Limited'], website: 'https://www.bajajfinserv.in', careerUrl: 'https://www.bajajfinserv.in/careers', aliases: ['bajaj'] },
  { symbol: 'BAJAJFINSV', names: ['Bajaj Finserv Limited'], website: 'https://www.bajajfinserv.in', careerUrl: 'https://www.bajajfinserv.in/careers', aliases: ['bajaj'] },
  { symbol: 'JIOFIN', names: ['Jio Financial Services Limited'], website: 'https://www.jfs.in', careerUrl: 'https://www.jfs.in/careers/', aliases: ['jio'] },
  { symbol: 'SBICARD', names: ['SBI Cards and Payment Services Limited'], website: 'https://www.sbicard.com', careerUrl: 'https://www.sbicard.com/en/about-us/careers.page', aliases: ['sbi card'] },
  { symbol: 'SBILIFE', names: ['SBI Life Insurance Company Limited'], website: 'https://www.sbilife.co.in', careerUrl: 'https://www.sbilife.co.in/en/about-us/careers', aliases: ['sbi life'] },
  { symbol: 'LICI', names: ['Life Insurance Corporation Of India'], website: 'https://licindia.in', careerUrl: 'https://licindia.in/careers', aliases: ['lic'] },
  { symbol: 'ANGELONE', names: ['Angel One Limited'], website: 'https://www.angelone.in', careerUrl: 'https://www.angelone.in/careers', aliases: ['angel one', 'angelone'] },
  { symbol: 'MOTILALOFS', names: ['Motilal Oswal Financial Services Limited'], website: 'https://www.motilaloswal.com', careerUrl: 'https://www.motilaloswal.com/careers', aliases: ['motilal oswal'] },

  // FMCG, Retail, Paint & Apparel
  { symbol: 'NESTLEIND', names: ['Nestle India Limited'], website: 'https://www.nestle.in', careerUrl: 'https://jobdetails.nestle.com/search/', ats: 'SAP SuccessFactors', aliases: ['nestle'] },
  { symbol: 'COLPAL', names: ['Colgate Palmolive (India) Limited'], website: 'https://www.colgatepalmolive.co.in', careerUrl: 'https://jobs.colgate.com/search/', ats: 'SAP SuccessFactors', aliases: ['colgate'] },
  { symbol: 'PGHH', names: ['Procter & Gamble Hygiene and Health Care Limited'], website: 'https://in.pg.com', careerUrl: 'https://pg.wd5.myworkdayjobs.com/1000', ats: 'Workday', aliases: ['pg', 'procter'] },
  { symbol: 'PGHL', names: ['Procter & Gamble Health Limited'], website: 'https://in.pg.com', careerUrl: 'https://pg.wd5.myworkdayjobs.com/1000', ats: 'Workday', aliases: ['pg', 'procter'] },
  { symbol: 'HINDUNILVR', names: ['Hindustan Unilever Limited'], website: 'https://www.hul.co.in', careerUrl: 'https://careers.unilever.com/', aliases: ['unilever', 'hul'] },
  { symbol: 'ITC', names: ['ITC Limited'], website: 'https://www.itcportal.com', careerUrl: 'https://www.itcportal.com/careers/', aliases: ['itc'] },
  { symbol: 'BRITANNIA', names: ['Britannia Industries Limited'], website: 'https://www.britannia.co.in', careerUrl: 'https://www.britannia.co.in/careers', aliases: ['britannia'] },
  { symbol: 'DABUR', names: ['Dabur India Limited'], website: 'https://www.dabur.com', careerUrl: 'https://www.dabur.com/careers', aliases: ['dabur'] },
  { symbol: 'MARICO', names: ['Marico Limited'], website: 'https://marico.com', careerUrl: 'https://marico.com/india/careers/work-with-us', aliases: ['marico'] },
  { symbol: 'GODREJCP', names: ['Godrej Consumer Products Limited'], website: 'https://www.godrejcp.com', careerUrl: 'https://www.godrejcareers.com/', aliases: ['godrej'] },
  { symbol: 'TATACONSUM', names: ['TATA CONSUMER PRODUCTS LIMITED'], website: 'https://www.tataconsumer.com', careerUrl: 'https://www.tataconsumer.com/careers', aliases: ['tata consumer'] },
  { symbol: 'ASIANPAINT', names: ['Asian Paints Limited'], website: 'https://www.asianpaints.com', careerUrl: 'https://careers.asianpaints.com/', ats: 'SAP SuccessFactors', aliases: ['asian paints'] },
  { symbol: 'PIDILITIND', names: ['Pidilite Industries Limited'], website: 'https://www.pidilite.com', careerUrl: 'https://www.pidilite.com/careers/', aliases: ['pidilite'] },
  { symbol: 'BERGEPAINT', names: ['Berger Paints (I) Limited'], website: 'https://www.bergerpaints.com', careerUrl: 'https://www.bergerpaints.com/careers', aliases: ['berger'] },
  { symbol: 'TITAN', names: ['Titan Company Limited'], website: 'https://www.titancompany.in', careerUrl: 'https://careers.titan.co.in/', aliases: ['titan'] },
  { symbol: 'TRENT', names: ['Trent Limited'], website: 'https://trentlimited.com', careerUrl: 'https://trentlimited.com/pages/careers', aliases: ['trent'] },
  { symbol: 'DMART', names: ['Avenue Supermarts Limited', 'DMart'], website: 'https://www.dmartindia.com', careerUrl: 'https://www.dmartindia.com/careers', aliases: ['dmart', 'avenue supermarts'] },
  { symbol: 'JUBLFOOD', names: ['Jubilant Foodworks Limited'], website: 'https://www.jubilantfoodworks.com', careerUrl: 'https://www.jubilantfoodworks.com/careers', aliases: ['jubilant'] },
  { symbol: 'VBL', names: ['Varun Beverages Limited'], website: 'https://www.varunbeverages.com', careerUrl: 'https://www.varunbeverages.com/careers/', aliases: ['varun beverages'] },

  // Conglomerates, Energy, Telecom, Auto, Metals, Cement & Travel
  { symbol: 'RELIANCE', names: ['Reliance Industries Limited'], website: 'https://www.ril.com', careerUrl: 'https://careers.ril.com/', aliases: ['reliance', 'jio'] },
  { symbol: 'BHARTIARTL', names: ['Bharti Airtel Limited'], website: 'https://www.airtel.in', careerUrl: 'https://careers.airtel.com/', aliases: ['airtel', 'bharti'] },
  { symbol: 'ADANIENT', names: ['Adani Enterprises Limited'], website: 'https://www.adani.com', careerUrl: 'https://www.adani.com/careers', aliases: ['adani'] },
  { symbol: 'ADANIPORTS', names: ['Adani Ports and Special Economic Zone Limited'], website: 'https://www.adaniports.com', careerUrl: 'https://www.adani.com/careers', aliases: ['adani'] },
  { symbol: 'ADANIGREEN', names: ['Adani Green Energy Limited'], website: 'https://www.adanigreenenergy.com', careerUrl: 'https://www.adani.com/careers', aliases: ['adani'] },
  { symbol: 'ADANIPOWER', names: ['Adani Power Limited'], website: 'https://www.adanipower.com', careerUrl: 'https://www.adani.com/careers', aliases: ['adani'] },
  { symbol: 'TATASTEEL', names: ['Tata Steel Limited'], website: 'https://www.tatasteel.com', careerUrl: 'https://www.tatasteel.com/careers/', aliases: ['tata steel'] },
  { symbol: 'TATAPOWER', names: ['Tata Power Company Limited'], website: 'https://www.tatapower.com', careerUrl: 'https://www.tatapower.com/careers/', aliases: ['tata power'] },
  { symbol: 'TATACOMM', names: ['Tata Communications Limited'], website: 'https://www.tatacommunications.com', careerUrl: 'https://jobs.tatacommunications.com/', aliases: ['tata communications'] },
  { symbol: 'TMCV', names: ['Tata Motors Limited'], website: 'https://www.tatamotors.com', careerUrl: 'https://www.tatamotors.com/careers/', aliases: ['tata motors'] },
  { symbol: 'TMPV', names: ['Tata Motors Passenger Vehicles Limited'], website: 'https://www.tatamotors.com', careerUrl: 'https://www.tatamotors.com/careers/', aliases: ['tata motors'] },
  { symbol: 'MARUTI', names: ['Maruti Suzuki India Limited'], website: 'https://www.marutisuzuki.com', careerUrl: 'https://www.marutisuzuki.com/corporate/careers', aliases: ['maruti'] },
  { symbol: 'M&M', names: ['Mahindra & Mahindra Limited'], website: 'https://www.mahindra.com', careerUrl: 'https://jobs.mahindracareers.com/', aliases: ['mahindra'] },
  { symbol: 'BAJAJ-AUTO', names: ['Bajaj Auto Limited'], website: 'https://www.bajajauto.com', careerUrl: 'https://www.bajajauto.com/careers', aliases: ['bajaj auto'] },
  { symbol: 'HEROMOTOCO', names: ['Hero MotoCorp Limited'], website: 'https://www.heromotocorp.com', careerUrl: 'https://www.heromotocorp.com/en-in/company/careers.html', aliases: ['hero'] },
  { symbol: 'TVSMOTOR', names: ['TVS Motor Company Limited'], website: 'https://www.tvsmotor.com', careerUrl: 'https://www.tvsmotor.com/careers', aliases: ['tvs'] },
  { symbol: 'EICHERMOT', names: ['Eicher Motors Limited'], website: 'https://www.eichermotors.com', careerUrl: 'https://www.eichermotors.com/careers', aliases: ['eicher', 'royal enfield'] },
  { symbol: 'ASHOKLEY', names: ['Ashok Leyland Limited'], website: 'https://www.ashokleyland.com', careerUrl: 'https://www.ashokleyland.com/in/en/careers', aliases: ['ashok leyland'] },
  { symbol: 'HYUNDAI', names: ['Hyundai Motor India Limited'], website: 'https://www.hyundai.com/in/en', careerUrl: 'https://www.hyundai.com/in/en/hyundai-story/career', aliases: ['hyundai'] },
  { symbol: 'JSWSTEEL', names: ['JSW Steel Limited'], website: 'https://www.jsw.in', careerUrl: 'https://careers.jsw.in/', aliases: ['jsw'] },
  { symbol: 'HINDALCO', names: ['Hindalco Industries Limited'], website: 'https://www.hindalco.com', careerUrl: 'https://www.hindalco.com/careers', aliases: ['hindalco'] },
  { symbol: 'VEDL', names: ['Vedanta Limited'], website: 'https://www.vedantalimited.com', careerUrl: 'https://www.vedantalimited.com/eng/careers.php', aliases: ['vedanta'] },
  { symbol: 'ULTRACEMCO', names: ['UltraTech Cement Limited'], website: 'https://www.ultratechcement.com', careerUrl: 'https://www.ultratechcement.com/about-us/careers', aliases: ['ultratech'] },
  { symbol: 'GRASIM', names: ['Grasim Industries Limited'], website: 'https://www.grasim.com', careerUrl: 'https://www.grasim.com/careers', aliases: ['grasim'] },
  { symbol: 'NTPC', names: ['NTPC Limited'], website: 'https://www.ntpc.co.in', careerUrl: 'https://careers.ntpc.co.in/', aliases: ['ntpc'] },
  { symbol: 'ONGC', names: ['Oil & Natural Gas Corporation Limited'], website: 'https://ongcindia.com', careerUrl: 'https://ongcindia.com/web/eng/career', aliases: ['ongc'] },
  { symbol: 'IOC', names: ['Indian Oil Corporation Limited'], website: 'https://iocl.com', careerUrl: 'https://iocl.com/latest-job-opening', aliases: ['indian oil', 'iocl'] },
  { symbol: 'BPCL', names: ['Bharat Petroleum Corporation Limited'], website: 'https://www.bharatpetroleum.in', careerUrl: 'https://www.bharatpetroleum.in/careers/current-openings.aspx', aliases: ['bpcl'] },
  { symbol: 'COALINDIA', names: ['Coal India Limited'], website: 'https://www.coalindia.in', careerUrl: 'https://www.coalindia.in/career-cil/', aliases: ['coal india'] },
  { symbol: 'POWERGRID', names: ['Power Grid Corporation of India Limited'], website: 'https://www.powergrid.in', careerUrl: 'https://www.powergrid.in/job-opportunities-0', aliases: ['powergrid'] },
  { symbol: 'INDIGO', names: ['InterGlobe Aviation Limited', 'IndiGo'], website: 'https://www.goindigo.in', careerUrl: 'https://goindigo.in/careers.html', aliases: ['indigo', 'interglobe'] },
  { symbol: 'INDHOTEL', names: ['The Indian Hotels Company Limited'], website: 'https://www.ihcltata.com', careerUrl: 'https://www.ihcltata.com/careers/', aliases: ['ihcl', 'taj'] },
  { symbol: 'DLF', names: ['DLF Limited'], website: 'https://www.dlf.in', careerUrl: 'https://www.dlf.in/careers/', aliases: ['dlf'] },
  { symbol: 'CASTROLIND', names: ['Castrol India Limited'], website: 'https://www.castrol.com', careerUrl: 'https://www.bp.com/en/global/corporate/careers.html', aliases: ['castrol', 'bp'] },
  { symbol: '20MICRONS', names: ['20 Microns Limited'], website: 'https://www.20microns.com', careerUrl: 'https://www.20microns.com/career', aliases: ['20microns', '20 microns'] },
  { symbol: '3IINFOLTD', names: ['3i Infotech Limited'], website: 'https://www.3i-infotech.com', careerUrl: 'https://www.3i-infotech.com/careers/', aliases: ['3i infotech'] },
  { symbol: '5PAISA', names: ['5Paisa Capital Limited'], website: 'https://www.5paisa.com', careerUrl: 'https://www.5paisa.com/careers', aliases: ['5paisa'] },
  { symbol: '63MOONS', names: ['63 moons technologies limited'], website: 'https://www.63moons.com', careerUrl: 'https://www.63moons.com/careers.html', aliases: ['63 moons'] },
  { symbol: 'AARTIIND', names: ['Aarti Industries Limited'], website: 'https://www.aarti-industries.com', careerUrl: 'https://www.aarti-industries.com/careers', aliases: ['aarti'] },
  { symbol: 'AARTIDRUGS', names: ['Aarti Drugs Limited'], website: 'https://www.aartidrugs.co.in', careerUrl: 'https://www.aartidrugs.co.in/careers/', aliases: ['aarti drugs'] },
  { symbol: 'ABCAPITAL', names: ['Aditya Birla Capital Limited'], website: 'https://www.adityabirlacapital.com', careerUrl: 'https://www.adityabirlacapital.com/about-us/careers', aliases: ['aditya birla'] },
  { symbol: 'ABFRL', names: ['Aditya Birla Fashion and Retail Limited'], website: 'https://www.abfrl.com', careerUrl: 'https://www.abfrl.com/careers/', aliases: ['abfrl', 'aditya birla'] },
  { symbol: 'AJAXENGG', names: ['Ajax Engineering Limited'], website: 'https://www.ajax-engg.com', careerUrl: 'https://www.ajax-engg.com/ajax-careers', aliases: ['ajax engineering'] },
  { symbol: 'ACE', names: ['Action Construction Equipment Limited'], website: 'https://www.ace-cranes.com', careerUrl: 'https://www.ace-cranes.com/career', aliases: ['ace cranes'] },
  { symbol: 'ALLCARGO', names: ['Allcargo Logistics Limited'], website: 'https://www.allcargologistics.com', careerUrl: 'https://www.allcargologistics.com/about-us/careers', aliases: ['allcargo'] },
  { symbol: 'AMBER', names: ['Amber Enterprises India Limited'], website: 'https://www.ambergroupindia.com', careerUrl: 'https://www.ambergroupindia.com/careers/', aliases: ['amber enterprises'] },
  { symbol: 'ADDIND', names: ['Addi Industries Limited'], website: 'https://www.addiindustries.com', careerUrl: '', aliases: ['addi industries'] },
  { symbol: 'ANNAPURNA', names: ['Annapurna Swadisht Limited'], website: 'https://www.annapurnaswadisht.com', careerUrl: '', aliases: ['annapurna swadisht'] },
  { symbol: 'ARIES', names: ['Aries Agro Limited'], website: 'https://www.ariesagro.com', careerUrl: '', aliases: ['aries agro'] },
];

// Fast lookup maps built once at module load
const BY_SYMBOL = new Map();
const BY_NORM_NAME = new Map();
const BY_STRIPPED_NAME = new Map();

function normalizeKey(str = '') {
  return String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Strip Indian / corporate legal suffixes so "Zydus Lifesciences Limited" -> "zydus" / "zyduslifesciences"
 */
export function stripLegalSuffixes(name = '') {
  const raw = String(name || '').trim();
  // Remove bracketed parts like "(India)" or "(I)" cleanly when building fallback domains
  const withoutParens = raw.replace(/\([^)]*\)/g, ' ');
  const cleaned = withoutParens
    .replace(LEGAL_SUFFIX_REGEX, ' ')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(/[\s-]+/).filter(Boolean);
  const fullNoLimit = raw
    .replace(/\((india|i|pvt|ltd)\)/gi, ' ')
    .replace(/\b(limited|ltd\.?|private|pvt\.?|public|plc|inc\.?|llc|corp\.?|corporation)\b/gi, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const noLimitSlug = normalizeKey(fullNoLimit);
  const coreSlug = normalizeKey(cleaned);
  const brandWords = words.filter((w) => w.length >= 2);
  const primaryWord = brandWords[0] ? brandWords[0].toLowerCase() : coreSlug;

  const brandTokens = [...new Set([coreSlug, noLimitSlug, primaryWord, ...brandWords.map((w) => w.toLowerCase())].filter((t) => t && t.length >= 2))];

  return {
    cleanName: cleaned || fullNoLimit || raw,
    primarySlug: coreSlug || noLimitSlug || normalizeKey(raw),
    noLimitSlug: noLimitSlug || coreSlug || normalizeKey(raw),
    brandTokens,
  };
}

for (const entry of NSE_RAW_ENTRIES) {
  if (entry.symbol) {
    BY_SYMBOL.set(entry.symbol.toUpperCase(), entry);
  }
  for (const n of entry.names || []) {
    BY_NORM_NAME.set(normalizeKey(n), entry);
    const { noLimitSlug } = stripLegalSuffixes(n);
    if (noLimitSlug && noLimitSlug.length >= 3 && !BY_STRIPPED_NAME.has(noLimitSlug)) {
      BY_STRIPPED_NAME.set(noLimitSlug, entry);
    }
  }
}

/**
 * Look up an NSE company by symbol or legal name.
 */
export function lookupNseCompany(name = '', symbol = '') {
  const cleanSym = String(symbol || '').trim().toUpperCase();
  if (cleanSym && BY_SYMBOL.has(cleanSym)) {
    return BY_SYMBOL.get(cleanSym);
  }
  const verifySymbolCompat = (entry) => {
    if (!entry) return null;
    if (cleanSym && entry.symbol && entry.symbol.toUpperCase() !== cleanSym) {
      return null;
    }
    return entry;
  };
  const norm = normalizeKey(name);
  if (norm && BY_NORM_NAME.has(norm)) {
    return verifySymbolCompat(BY_NORM_NAME.get(norm));
  }
  const stripped = stripLegalSuffixes(name);
  if (stripped.noLimitSlug && BY_STRIPPED_NAME.has(stripped.noLimitSlug)) {
    return verifySymbolCompat(BY_STRIPPED_NAME.get(stripped.noLimitSlug));
  }
  return null;
}

/**
 * Detect whether an existing website URL was previously fabricated by concatenating
 * a full legal company name + ".com" (e.g. "https://zyduslifescienceslimited.com").
 */
export function isAutoGuessedDeadLegalDomain(website = '', companyName = '') {
  if (!website || !companyName) return false;
  try {
    const u = new URL(website.startsWith('http') ? website : `https://${website}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const hostSlug = host.split('.')[0];
    const fullNameSlug = normalizeKey(companyName);
    const hasLegalEnding = /(limited|ltd|pvt|private|corporation|enterprises|industries)$/i.test(hostSlug);
    if (hostSlug === fullNameSlug && hasLegalEnding) {
      return true;
    }
    if (hasLegalEnding && fullNameSlug.includes(hostSlug) && hostSlug.length > 10) {
      return true;
    }
  } catch {}
  return false;
}

// In-memory cache for Wikidata P856 lookups so repeated scans never re-query
const wikidataCache = new Map();

/**
 * Free, legitimate official website lookup via Wikidata API (P856 = official website).
 * Verifies country (P17 = Q668 for Indian companies) & label token match to avoid foreign homonyms.
 */
export async function resolveOfficialWebsiteViaWikidata(companyName = '', symbol = '') {
  const cleanQuery = String(companyName || '')
    .replace(/\b(limited|ltd\.?|private|pvt\.?)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanQuery || cleanQuery.length < 2) return null;

  const isIndianCompany =
    Boolean(symbol) ||
    /\b(india|bharat|bhartiya)\b/i.test(companyName) ||
    /\blimited\b/i.test(companyName);

  const cacheKey = `${cleanQuery.toLowerCase()}|${isIndianCompany ? 'IN' : 'GL'}`;
  if (wikidataCache.has(cacheKey)) {
    return wikidataCache.get(cacheKey);
  }

  const labelStop = new Set(['limited', 'ltd', 'private', 'pvt', 'india', 'company', 'corp', 'inc', 'the', 'and', 'for', 'of']);
  const qWords = [...new Set(cleanQuery.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !labelStop.has(w)))];

  try {
    const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(cleanQuery)}&language=en&format=json&limit=5`;
    const searchRes = await fetch(searchUrl, {
      headers: { 'User-Agent': 'LucoHireBot/1.0 (+https://lucohire.com)' },
      signal: AbortSignal.timeout(5500),
    });
    if (!searchRes.ok) {
      wikidataCache.set(cacheKey, null);
      return null;
    }
    const searchJson = await searchRes.json();
    const ids = (searchJson?.search || []).map((s) => s.id).filter(Boolean);
    if (ids.length === 0) {
      wikidataCache.set(cacheKey, null);
      return null;
    }

    const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=claims|descriptions|labels&languages=en&format=json`;
    const entityRes = await fetch(entityUrl, {
      headers: { 'User-Agent': 'LucoHireBot/1.0 (+https://lucohire.com)' },
      signal: AbortSignal.timeout(5500),
    });
    if (!entityRes.ok) {
      wikidataCache.set(cacheKey, null);
      return null;
    }
    const entityJson = await entityRes.json();
    const entities = entityJson?.entities || {};

    for (const id of ids) {
      const ent = entities[id];
      const label = String(ent?.labels?.en?.value || '').toLowerCase();
      const desc = String(ent?.descriptions?.en?.value || '').toLowerCase();

      // Skip non-corporate / unrelated entities
      if (desc && /(song|album|film|movie|studio|television|video game|record label|village|town|city|person|actor|cricketer|politician|musician|band|novel|book|church|university|school)/i.test(desc)) {
        continue;
      }

      const p17Ids = (ent?.claims?.P17 || [])
        .map((c) => c?.mainsnak?.datavalue?.value?.id)
        .filter(Boolean);

      if (isIndianCompany) {
        if (
          desc &&
          /(american|u\.s\.|united states|colombian|colombia|german|germany|ukrainian|ukraine|british|canadian|australian|french|japanese|chinese|brazilian|spanish|italian|dutch|swedish|swiss|korean|california|texas|idaho|utah|new york)/i.test(desc) &&
          !/\bindia/i.test(desc)
        ) {
          continue;
        }
        if (p17Ids.length > 0 && !p17Ids.includes('Q668')) {
          continue;
        }
      }

      if (qWords.length >= 2) {
        const labelNorm = normalizeKey(label);
        const labelWords = new Set(label.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean));
        const matchedWords = qWords.filter((w) => labelWords.has(w) || (labelNorm && labelNorm.includes(w)));
        const isExactNorm = Boolean(labelNorm && labelNorm === normalizeKey(cleanQuery));
        const hasIndiaClaim = p17Ids.includes('Q668');
        if (!isExactNorm && matchedWords.length < 2 && !(hasIndiaClaim && label && (labelWords.has(qWords[0]) || labelNorm.includes(qWords[0])))) {
          continue;
        }
      }

      const p856Claims = ent?.claims?.P856 || [];
      for (const c of p856Claims) {
        const rawUrl = c?.mainsnak?.datavalue?.value;
        if (typeof rawUrl === 'string' && /^https?:\/\//i.test(rawUrl)) {
          try {
            const parsed = new URL(rawUrl);
            const host = parsed.hostname.toLowerCase();
            if (!/(linkedin\.com|facebook\.com|twitter\.com|instagram\.com|wikipedia\.org|naukri\.com|indeed\.com)/i.test(host)) {
              const result = parsed.origin;
              wikidataCache.set(cacheKey, result);
              return result;
            }
          } catch {}
        }
      }
    }
  } catch {}

  wikidataCache.set(cacheKey, null);
  return null;
}

/**
 * Probe candidate live domains across .co.in, .in, .com using distinctive slugs.
 * Uses GET + HTML identity verification on .com domains for Indian NSE companies to prevent foreign homonym collisions.
 */
export async function probeLiveDomainCandidates(companyName = '', symbol = '') {
  const { primarySlug, noLimitSlug } = stripLegalSuffixes(companyName);
  const symSlug = normalizeKey(symbol);

  const candidatesSlugs = [noLimitSlug];
  if (symSlug && symSlug.length >= 6) candidatesSlugs.push(symSlug);
  if (primarySlug && (primarySlug === noLimitSlug || (!symbol && primarySlug.length >= 6))) {
    candidatesSlugs.push(primarySlug);
  }
  const slugs = [...new Set(candidatesSlugs.filter((s) => s && s.length >= 3 && s.length <= 24))];
  if (slugs.length === 0) return null;

  const tlds = symbol ? ['.co.in', '.in', '.com'] : ['.com', '.co.in', '.in'];
  const candidates = [];
  for (const slug of slugs.slice(0, 2)) {
    for (const tld of tlds) {
      candidates.push(`https://www.${slug}${tld}`);
    }
  }

  const probeStop = new Set(['limited', 'ltd', 'private', 'pvt', 'india', 'company', 'corp', 'inc', 'the', 'and', 'for', 'of']);
  const distinctiveWords = [...new Set(
    String(companyName || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !probeStop.has(w))
  )];

  for (let i = 0; i < candidates.length; i += 3) {
    const chunk = candidates.slice(i, i + 3);
    const results = await Promise.allSettled(
      chunk.map(async (url) => {
        const res = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0' },
          signal: AbortSignal.timeout(4500),
        });
        if (!(res.ok || res.status === 403 || res.status === 405)) {
          throw new Error(`HTTP ${res.status}`);
        }
        const finalUrlStr = res.url || url;
        const parsedFinal = new URL(finalUrlStr);
        const finalOrigin = parsedFinal.origin;
        if (/(godaddy|sedoparking|hugedomains|dan\.com|afternic)/i.test(finalOrigin)) {
          throw new Error('Parked domain host');
        }

        const html = (await res.text().catch(() => '')).slice(0, 24000);
        const plainText = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
        if (/(godaddy|sedoparking|hugedomains|dan\.com|afternic|domain is for sale|buy this domain|this domain may be for sale)/i.test(plainText)) {
          throw new Error('Parked domain content');
        }

        // Strict verification for .com domains when resolving Indian NSE companies
        if (symbol && parsedFinal.hostname.toLowerCase().endsWith('.com')) {
          const hasIndiaSignal = /\b(india|mumbai|delhi|new delhi|bengaluru|bangalore|hyderabad|chennai|pune|ahmedabad|kolkata|gurgaon|gurugram|noida|jaipur|surat|vadodara|coimbatore|indore|chandigarh|nse|bse|cin\s*[:\-]?|sebi|\+91)\b/i.test(plainText);
          if (/(meridian,\s*id|ogden,\s*ut|salt lake city|colombia|kyiv|aachen|köln)/i.test(plainText) && !hasIndiaSignal) {
            throw new Error('Foreign location detected');
          }

          const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
          const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
          const headText = `${titleMatch?.[1] || ''} ${h1Match?.[1] || ''} ${metaDescMatch?.[1] || ''}`.replace(/<[^>]+>/g, ' ').toLowerCase();
          const matchedWords = distinctiveWords.filter((w) => headText.includes(w));

          if (!hasIndiaSignal && matchedWords.length < Math.min(2, distinctiveWords.length || 2)) {
            throw new Error('Unverified .com for Indian NSE company');
          }
        }

        return finalOrigin;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) {
        return r.value;
      }
    }
  }

  return null;
}
