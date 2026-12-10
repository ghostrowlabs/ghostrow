/** Word lists for value models. Synthetic by construction: names are combined at random, emails use reserved domains. */

export const FIRST_NAMES = [
  "Aiko", "Amara", "Anika", "Arjun", "Ayesha", "Bea", "Bilal", "Bruno", "Camila", "Chen", "Chiara", "Dana", "Daniel", "Dilan", "Elena", "Emeka", "Emil", "Farah",
  "Felix", "Grace", "Hana", "Hiro", "Imani", "Ines", "Isaac", "Ivan", "Jae", "Jana", "Jonas", "Kai", "Kavya", "Kofi", "Lars", "Leila", "Lena", "Luca", "Maya",
  "Mateo", "Mei", "Nadia", "Nikhil", "Nina", "Noah", "Olu", "Omar", "Priya", "Rafael", "Rania", "Ravi", "Rosa", "Ruwan", "Sakura", "Samir", "Sana", "Sofia",
  "Tariq", "Tara", "Thilini", "Tomas", "Uma", "Valentina", "Vikram", "Wei", "Yara", "Yusuf", "Zara", "Zoe", "Ada", "Alan", "Grace", "Linus", "Margaret", "Hedy",
];

export const LAST_NAMES = [
  "Abebe", "Alvarez", "Andersson", "Bakshi", "Bauer", "Castillo", "Chowdhury", "Costa", "Dias", "Dubois", "Eriksen", "Fernando", "Fischer", "Gupta", "Haddad",
  "Hansen", "Ito", "Iyer", "Jayasinghe", "Jensen", "Kaur", "Kim", "Kowalski", "Lindqvist", "Lopez", "Mendis", "Meyer", "Moreau", "Nakamura", "Nguyen", "Novak",
  "Okafor", "Oliveira", "Park", "Perera", "Petrov", "Quinn", "Rahman", "Rossi", "Santos", "Schmidt", "Silva", "Singh", "Tanaka", "Thomsen", "Varga", "Wang",
  "Weber", "Wijesinghe", "Yamada", "Yilmaz", "Zhou", "Zielinski", "Lovelace", "Hopper", "Turing",
];

export const COMPANY_WORDS = ["Northwind", "Bluepeak", "Ironleaf", "Lumen", "Harbor", "Quartz", "Cedar", "Atlas", "Copperline", "Silverbay", "Kestrel", "Meridian", "Orbit", "Pinecrest", "Redwood", "Summit", "Tidal", "Vantage", "Willow", "Zenith"];
export const COMPANY_SUFFIX = ["Labs", "Systems", "Logistics", "Foods", "Analytics", "Health", "Energy", "Studio", "Partners", "Retail", "Software", "Holdings", "Works", "Group"];
export const COMPANY_TYPE = ["Inc.", "Ltd", "LLC", "GmbH", "Pvt Ltd", "S.A.", "Co."];

export const JOB_TITLES = ["Software Engineer", "Product Manager", "Data Analyst", "Account Executive", "Customer Success Manager", "Operations Lead", "QA Engineer", "Designer", "Finance Manager", "Support Specialist", "Marketing Coordinator", "HR Partner", "Site Reliability Engineer", "Sales Director", "Research Scientist"];

export const PRODUCT_ADJ = ["Compact", "Classic", "Wireless", "Organic", "Premium", "Everyday", "Travel", "Smart", "Recycled", "Ergonomic", "Portable", "Heavy-duty", "Slim", "Waterproof", "Studio"];
export const PRODUCT_NOUN = ["Backpack", "Desk Lamp", "Notebook", "Water Bottle", "Headphones", "Keyboard", "Coffee Grinder", "Jacket", "Monitor Stand", "Charger", "Tea Set", "Running Shoes", "Chair", "Camera Strap", "Planter"];

export const WORDS = [
  "account", "update", "order", "review", "delivery", "invoice", "team", "project", "report", "request", "schedule", "release", "service", "change", "support",
  "payment", "customer", "product", "feature", "issue", "plan", "quarter", "summary", "meeting", "draft", "approval", "inventory", "shipment", "renewal", "contract",
  "weekly", "monthly", "new", "pending", "final", "urgent", "internal", "regional", "annual", "quick", "detailed", "revised", "shared", "priority", "standard",
];

export const SENTENCES = [
  "Delivered on time and in good condition.",
  "Please confirm the shipping address before dispatch.",
  "Customer asked for an itemised invoice.",
  "Follow up next week about the renewal.",
  "Discount applied at checkout.",
  "Replacement sent after the first unit arrived damaged.",
  "Needs approval from the finance team.",
  "Imported from the previous system.",
  "Prefers contact by email in the morning.",
  "Bulk order for the new office.",
  "Gift wrapping requested.",
  "Awaiting stock from the supplier.",
  "Recurring order, same as last month.",
  "Address verified by phone.",
  "Escalated to second-line support.",
];

export const CITIES: [string, string, string][] = [
  ["Colombo", "Western", "LK"], ["Kandy", "Central", "LK"], ["Galle", "Southern", "LK"], ["Berlin", "Berlin", "DE"], ["Munich", "Bavaria", "DE"],
  ["London", "England", "GB"], ["Manchester", "England", "GB"], ["Paris", "Île-de-France", "FR"], ["Lyon", "Auvergne-Rhône-Alpes", "FR"], ["Madrid", "Madrid", "ES"],
  ["Lisbon", "Lisbon", "PT"], ["Amsterdam", "North Holland", "NL"], ["Stockholm", "Stockholm", "SE"], ["Oslo", "Oslo", "NO"], ["Warsaw", "Masovia", "PL"],
  ["New York", "NY", "US"], ["Austin", "TX", "US"], ["Seattle", "WA", "US"], ["Chicago", "IL", "US"], ["Toronto", "ON", "CA"], ["Vancouver", "BC", "CA"],
  ["São Paulo", "SP", "BR"], ["Mexico City", "CDMX", "MX"], ["Bengaluru", "Karnataka", "IN"], ["Mumbai", "Maharashtra", "IN"], ["Singapore", "Singapore", "SG"],
  ["Tokyo", "Tokyo", "JP"], ["Osaka", "Osaka", "JP"], ["Seoul", "Seoul", "KR"], ["Sydney", "NSW", "AU"], ["Melbourne", "VIC", "AU"], ["Auckland", "Auckland", "NZ"],
  ["Cape Town", "Western Cape", "ZA"], ["Nairobi", "Nairobi", "KE"], ["Lagos", "Lagos", "NG"], ["Dubai", "Dubai", "AE"],
];

export const COUNTRIES: Record<string, string> = {
  LK: "Sri Lanka", DE: "Germany", GB: "United Kingdom", FR: "France", ES: "Spain", PT: "Portugal", NL: "Netherlands", SE: "Sweden", NO: "Norway", PL: "Poland",
  US: "United States", CA: "Canada", BR: "Brazil", MX: "Mexico", IN: "India", SG: "Singapore", JP: "Japan", KR: "South Korea", AU: "Australia", NZ: "New Zealand",
  ZA: "South Africa", KE: "Kenya", NG: "Nigeria", AE: "United Arab Emirates",
};

export const STREETS = ["Main Street", "Station Road", "Park Avenue", "Galle Road", "High Street", "Market Street", "Lake View", "Church Lane", "Hill Street", "Harbour Road", "Elm Close", "King's Road", "Temple Road", "Mill Lane"];

export const CURRENCIES = ["USD", "EUR", "GBP", "LKR", "INR", "JPY", "AUD", "CAD", "SGD", "CHF"];
export const LANGUAGES = ["en", "de", "fr", "es", "pt", "si", "ta", "hi", "ja", "ko", "nl", "sv"];
export const TIMEZONES = ["UTC", "Europe/Berlin", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Colombo", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney", "Africa/Nairobi"];
export const MIME_TYPES = ["application/pdf", "image/png", "image/jpeg", "text/csv", "application/json", "text/plain", "application/zip"];
export const COLORS = ["#1F6FEB", "#2DA44E", "#BF3989", "#D4A72C", "#8250DF", "#CF222E", "#57606A", "#0E8A16", "#FB8500", "#023047"];
export const DOMAINS = ["example.com", "example.org", "example.net", "mail.example", "work.example"];

/** Category values for status-like columns, by the column's last word. First values are the most common. */
export const CATEGORY_VALUES: Record<string, string[]> = {
  status: ["active", "pending", "inactive", "archived"],
  state: ["open", "in_progress", "closed"],
  priority: ["medium", "low", "high", "urgent"],
  severity: ["minor", "major", "critical"],
  gender: ["female", "male", "non_binary", "unspecified"],
  sex: ["F", "M"],
  role: ["member", "admin", "viewer", "owner"],
  plan: ["free", "plus", "pro", "max"],
  tier: ["standard", "silver", "gold", "platinum"],
  level: ["beginner", "intermediate", "advanced"],
  type: ["standard", "premium", "basic"],
  kind: ["standard", "special"],
  category: ["general", "electronics", "home", "outdoors", "books"],
  channel: ["web", "mobile", "email", "store"],
  source: ["organic", "referral", "ads", "partner"],
  method: ["card", "bank_transfer", "wallet"],
  mode: ["auto", "manual"],
  phase: ["planning", "build", "review", "done"],
  stage: ["lead", "qualified", "proposal", "won", "lost"],
  visibility: ["public", "private", "internal"],
};

/* ------------------------------------------------------------------ locales */

/**
 * Curated value packs for `--locale` (or `locale:` in the rules file). Without a locale (or with
 * en-US) the international mix above is used, exactly as before. Names are combined at random;
 * phone numbers use ranges set aside for fiction where a country has one (UK: Ofcom's 07700 900xxx).
 */
export interface LocaleData {
  tag: string;
  country: string;
  countryName: string;
  first: string[];
  last: string[];
  /** Latin spelling of names in another script, for emails and usernames. */
  latin?: Record<string, string>;
  /** [city, region, postcode base] */
  cities: [string, string, string][];
  streets: string[];
}

/** Names written in another script, with the Latin spelling used for emails and usernames. */
const script = (pairs: [string, string][]) => ({ names: pairs.map((p) => p[0]), latin: Object.fromEntries(pairs) as Record<string, string> });

const LK_FIRST_LATIN = ["Kasun", "Nimal", "Saman", "Chamara", "Tharindu", "Dilini", "Nadeesha", "Ishara", "Sanduni", "Ruwan", "Thilini", "Chathura", "Amali", "Kavindi", "Sachini", "Arun", "Priya", "Fathima", "Rizwan", "Nuwan"];
const LK_LAST_LATIN = ["Perera", "Fernando", "Silva", "Jayasinghe", "Wickramasinghe", "Bandara", "Dissanayake", "Gunawardena", "Rathnayake", "Herath", "Senanayake", "Wijesinghe", "Mendis", "Kumara", "Ranasinghe", "Sivakumar", "Nadarajah", "Mohideen"];
const LK_CITIES_LATIN: [string, string, string][] = [
  ["Colombo", "Western", "00100"], ["Negombo", "Western", "11500"], ["Kandy", "Central", "20000"], ["Nuwara Eliya", "Central", "22200"], ["Galle", "Southern", "80000"],
  ["Matara", "Southern", "81000"], ["Kurunegala", "North Western", "60000"], ["Anuradhapura", "North Central", "50000"], ["Ratnapura", "Sabaragamuwa", "70000"],
  ["Badulla", "Uva", "90000"], ["Jaffna", "Northern", "40000"], ["Vavuniya", "Northern", "43000"], ["Trincomalee", "Eastern", "31000"], ["Batticaloa", "Eastern", "30000"],
];

const SI_FIRST = script([
  ["කසුන්", "Kasun"], ["නිමල්", "Nimal"], ["සමන්", "Saman"], ["චමර", "Chamara"], ["තරිඳු", "Tharindu"], ["දිලිනි", "Dilini"], ["නදීෂා", "Nadeesha"], ["ඉෂාරා", "Ishara"],
  ["සඳුනි", "Sanduni"], ["රුවන්", "Ruwan"], ["කමල්", "Kamal"], ["සුනිල්", "Sunil"], ["චතුර", "Chathura"], ["අමාලි", "Amali"], ["නුවන්", "Nuwan"], ["සචිනි", "Sachini"],
]);
const SI_LAST = script([
  ["පෙරේරා", "Perera"], ["ප්‍රනාන්දු", "Fernando"], ["සිල්වා", "Silva"], ["ජයසිංහ", "Jayasinghe"], ["වික්‍රමසිංහ", "Wickramasinghe"], ["බණ්ඩාර", "Bandara"],
  ["දිසානායක", "Dissanayake"], ["ගුණවර්ධන", "Gunawardena"], ["රත්නායක", "Rathnayake"], ["හේරත්", "Herath"], ["සේනානායක", "Senanayake"], ["විජේසිංහ", "Wijesinghe"],
  ["කුමාර", "Kumara"], ["රණසිංහ", "Ranasinghe"],
]);
const TA_FIRST = script([
  ["அருண்", "Arun"], ["கார்த்திக்", "Karthik"], ["பிரியா", "Priya"], ["கவிதா", "Kavitha"], ["சுரேஷ்", "Suresh"], ["ரமேஷ்", "Ramesh"], ["லட்சுமி", "Lakshmi"], ["மீனா", "Meena"],
  ["விஜய்", "Vijay"], ["அனிதா", "Anitha"], ["செந்தில்", "Senthil"], ["தர்ஷினி", "Tharshini"], ["நிரோஷன்", "Niroshan"], ["கீர்த்தனா", "Keerthana"],
]);
const TA_LAST = script([
  ["சிவகுமார்", "Sivakumar"], ["ரவிச்சந்திரன்", "Ravichandran"], ["சண்முகம்", "Shanmugam"], ["செல்வராஜ்", "Selvaraj"], ["கந்தையா", "Kandiah"], ["ராஜரத்னம்", "Rajaratnam"],
  ["நடராஜா", "Nadarajah"], ["கனகரத்னம்", "Kanagaratnam"], ["பாலசிங்கம்", "Balasingham"], ["மகேந்திரன்", "Mahendran"], ["தேவராஜா", "Devaraja"], ["அருளம்பலம்", "Arulampalam"],
]);

export const LOCALES: Record<string, LocaleData> = {
  "en-GB": {
    tag: "en-GB",
    country: "GB",
    countryName: "United Kingdom",
    first: ["Oliver", "George", "Harry", "Jack", "Thomas", "James", "William", "Arthur", "Alfie", "Noah", "Amelia", "Olivia", "Isla", "Ava", "Emily", "Sophie", "Charlotte", "Freya", "Mia", "Evie", "Priya", "Aisha"],
    last: ["Smith", "Jones", "Taylor", "Brown", "Williams", "Wilson", "Johnson", "Davies", "Robinson", "Wright", "Thompson", "Evans", "Walker", "White", "Roberts", "Green", "Hall", "Wood", "Jackson", "Clarke", "Patel", "Khan"],
    cities: [
      ["London", "England", "SW"], ["Manchester", "England", "M"], ["Birmingham", "England", "B"], ["Leeds", "England", "LS"], ["Bristol", "England", "BS"], ["Liverpool", "England", "L"],
      ["Sheffield", "England", "S"], ["Nottingham", "England", "NG"], ["Edinburgh", "Scotland", "EH"], ["Glasgow", "Scotland", "G"], ["Cardiff", "Wales", "CF"], ["Belfast", "Northern Ireland", "BT"],
    ],
    streets: ["High Street", "Station Road", "Church Lane", "Victoria Road", "Mill Lane", "Park Road", "London Road", "The Crescent", "Queen's Road", "Manor Way", "Green Lane", "King Street"],
  },
  "en-LK": {
    tag: "en-LK",
    country: "LK",
    countryName: "Sri Lanka",
    first: LK_FIRST_LATIN,
    last: LK_LAST_LATIN,
    cities: LK_CITIES_LATIN,
    streets: ["Galle Road", "Kandy Road", "Temple Road", "Station Road", "Main Street", "Hospital Road", "Lake Road", "Duplication Road", "Baseline Road", "Flower Road", "School Lane", "Dharmapala Mawatha"],
  },
  "si-LK": {
    tag: "si-LK",
    country: "LK",
    countryName: "ශ්‍රී ලංකාව",
    first: SI_FIRST.names,
    last: SI_LAST.names,
    latin: { ...SI_FIRST.latin, ...SI_LAST.latin },
    cities: [
      ["කොළඹ", "බස්නාහිර", "00100"], ["මීගමුව", "බස්නාහිර", "11500"], ["මහනුවර", "මධ්‍යම", "20000"], ["නුවරඑළිය", "මධ්‍යම", "22200"], ["ගාල්ල", "දකුණු", "80000"],
      ["මාතර", "දකුණු", "81000"], ["කුරුණෑගල", "වයඹ", "60000"], ["අනුරාධපුරය", "උතුරු මැද", "50000"], ["රත්නපුර", "සබරගමුව", "70000"], ["බදුල්ල", "ඌව", "90000"],
      ["යාපනය", "උතුරු", "40000"], ["ත්‍රිකුණාමලය", "නැගෙනහිර", "31000"],
    ],
    streets: ["ගාලු පාර", "මහනුවර පාර", "පන්සල පාර", "දුම්රියපොළ පාර", "ප්‍රධාන වීදිය", "රෝහල පාර", "වැව පාර", "පාසල් පටුමග", "ධර්මපාල මාවත", "මල් පාර"],
  },
  "ta-LK": {
    tag: "ta-LK",
    country: "LK",
    countryName: "இலங்கை",
    first: TA_FIRST.names,
    last: TA_LAST.names,
    latin: { ...TA_FIRST.latin, ...TA_LAST.latin },
    cities: [
      ["கொழும்பு", "மேல்", "00100"], ["யாழ்ப்பாணம்", "வடக்கு", "40000"], ["வவுனியா", "வடக்கு", "43000"], ["மன்னார்", "வடக்கு", "41000"], ["கிளிநொச்சி", "வடக்கு", "44000"],
      ["திருகோணமலை", "கிழக்கு", "31000"], ["மட்டக்களப்பு", "கிழக்கு", "30000"], ["கண்டி", "மத்திய", "20000"], ["நுவரெலியா", "மத்திய", "22200"], ["காலி", "தெற்கு", "80000"],
    ],
    streets: ["காலி வீதி", "கண்டி வீதி", "பிரதான வீதி", "கோவில் வீதி", "புகையிரத நிலைய வீதி", "ஆஸ்பத்திரி வீதி", "பாடசாலை வீதி", "கடற்கரை வீதி", "ஸ்டான்லி வீதி", "பருத்தித்துறை வீதி"],
  },
  "en-IN": {
    tag: "en-IN",
    country: "IN",
    countryName: "India",
    first: ["Aarav", "Vivaan", "Aditya", "Arjun", "Rohan", "Ishaan", "Rahul", "Vikram", "Karan", "Siddharth", "Ananya", "Diya", "Priya", "Saanvi", "Kavya", "Aditi", "Neha", "Pooja", "Sneha", "Meera"],
    last: ["Sharma", "Verma", "Gupta", "Patel", "Reddy", "Iyer", "Nair", "Singh", "Kumar", "Das", "Mehta", "Joshi", "Rao", "Menon", "Chatterjee", "Banerjee", "Pillai", "Desai", "Kulkarni", "Khan"],
    cities: [
      ["Mumbai", "Maharashtra", "400"], ["Pune", "Maharashtra", "411"], ["Delhi", "Delhi", "110"], ["Bengaluru", "Karnataka", "560"], ["Chennai", "Tamil Nadu", "600"],
      ["Hyderabad", "Telangana", "500"], ["Kolkata", "West Bengal", "700"], ["Ahmedabad", "Gujarat", "380"], ["Jaipur", "Rajasthan", "302"], ["Kochi", "Kerala", "682"], ["Lucknow", "Uttar Pradesh", "226"],
    ],
    streets: ["MG Road", "Station Road", "Gandhi Road", "Nehru Nagar", "Park Street", "Link Road", "Main Road", "Ring Road", "Church Street", "Anna Salai", "Brigade Road", "Linking Road"],
  },
  "de-DE": {
    tag: "de-DE",
    country: "DE",
    countryName: "Deutschland",
    first: ["Lukas", "Leon", "Finn", "Paul", "Jonas", "Felix", "Maximilian", "Tobias", "Jan", "Moritz", "Emma", "Mia", "Hannah", "Sophia", "Lena", "Lea", "Marie", "Anna", "Laura", "Julia"],
    last: ["Müller", "Schmidt", "Schneider", "Fischer", "Weber", "Meyer", "Wagner", "Becker", "Schulz", "Hoffmann", "Koch", "Richter", "Wolf", "Schröder", "Neumann", "Schwarz", "Zimmermann", "Braun", "Krüger", "Hartmann"],
    cities: [
      ["Berlin", "Berlin", "10115"], ["Hamburg", "Hamburg", "20095"], ["München", "Bayern", "80331"], ["Nürnberg", "Bayern", "90402"], ["Köln", "Nordrhein-Westfalen", "50667"],
      ["Düsseldorf", "Nordrhein-Westfalen", "40210"], ["Frankfurt am Main", "Hessen", "60311"], ["Stuttgart", "Baden-Württemberg", "70173"], ["Leipzig", "Sachsen", "04109"],
      ["Dresden", "Sachsen", "01067"], ["Hannover", "Niedersachsen", "30159"], ["Bremen", "Bremen", "28195"],
    ],
    streets: ["Hauptstraße", "Bahnhofstraße", "Gartenstraße", "Schulstraße", "Dorfstraße", "Bergstraße", "Lindenstraße", "Kirchstraße", "Waldstraße", "Goethestraße", "Schillerstraße", "Ringstraße"],
  },
};

/** Every tag `--locale` accepts. en-US is the default international mix. */
export const LOCALE_TAGS = ["en-US", "en-GB", "en-LK", "si-LK", "ta-LK", "en-IN", "de-DE"] as const;
