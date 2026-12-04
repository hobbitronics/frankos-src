// Harness configuration. Edit this file to match your setup.
// This is read only by harness/capture.js — the engine never reads it.
//
// chromeProfileDir below is a real folder path on your computer, which
// often contains your system username. Rather than put that in this file
// (which is committed to git), it's saved instead to config.local.js in
// FrankOS's own user-data directory (see lib/app-paths.js) -- normally
// via the harness window's setup screen, not by hand. That file is
// gitignored and never leaves your machine. Anything set there overrides
// the defaults below.

const config = {
  // Folder that holds the operator's real Chrome profile data.
  // Required — this is not auto-detected, so it always opens the right
  // person's Chrome even if the harness runs under a different account.
  //   Mac:     ~/Library/Application Support/Google/Chrome
  //   Windows: %LOCALAPPDATA%\Google\Chrome\User Data
  //   Linux:   ~/.config/google-chrome
  // Set via the harness window's setup screen, not by hand — see the note above.
  chromeProfileDir: 'REPLACE_ME',

  // Which profile inside that folder to open, e.g. "Default" or "Profile 1".
  // If you're not sure, open chrome://version in your real Chrome and check
  // the "Profile Path" line — the last folder name in that path goes here.
  chromeProfileDirectoryName: 'Default',

  // Settings for the first 5 product links: a flight, two hotel searches
  // (Booking.com and Orbitz, same dates), a rental car, and a JetBlue
  // search (fixed WAS→LGA route, same rolling dates) — all for the same
  // made-up trip. capture.js builds these URLs fresh on every run using
  // dates ~daysOut days from today, so the trip is always rolling
  // forward — nothing to fill in here unless you want a different route,
  // city, or trip length.
  travel: {
    originAirport: 'MSP',
    destinationAirport: 'LAX',
    // Free-text city name for Booking.com's destination search box.
    destinationCity: 'Los Angeles, CA',
    // Same city, formatted for Kayak's URL path — this needs Kayak's own
    // internal location ID at the end (the "c16078" part). Without it,
    // "Los-Angeles,CA" alone silently resolved to the wrong city entirely.
    destinationCitySlug: 'Los-Angeles,California,United-States-c16078',
    daysOut: 45,
    tripLengthNights: 5,
  },

  // Fixed product page URLs to check prices on, in addition to the 3
  // travel links above. Replace any REPLACE_ME_n entry below with a real
  // product URL before running.
  productUrls: [
    'https://www.petsmart.com/search?q=dog%20food&format=new&st=assisted&sa=popular%20searches&sterm=&sat=', // PetSmart — dog food search, replacing Chewy (kept coming back blank, likely a bot-detection block page)
    'https://www.amazon.com/dp/B07D9C8NP2', // Amazon — Anker iPhone charger cable, mid-price, rotating 3rd-party sellers
    'https://www.homedepot.com/p/Frigidaire-24-in-Front-Control-Built-In-Tall-Tub-Dishwasher-in-Stainless-Steel-with-4-cycles-and-DishSense-Sensor-Technology-FDPC4314AS/326273819', // Home Depot — dishwasher, store-localized pricing
    'https://www.target.com/p/bounty-select-a-size-paper-towels/-/A-54406334', // Target — household staple
    'https://www.bestbuy.com/product/samsung-55-class-m70h-series-mini-led-4k-uhd-samsungvision-ai-smart-tizen-tv-2026/JJGRF3QGP2/sku/6671590', // Best Buy — TV
    'https://www.walmart.com/ip/Metamucil-4-in-1-Psyllium-Fiber-Powder-Sugar-Free-Orange-130-tsp/19316421004?classType=VARIANT&athbdg=L1600', // Walmart — household staple (verified working), store/zip-localized pricing like Home Depot and Target
    'https://www.walgreens.com/store/c/pepto-bismol-liquid,-fast-5-symptom-stomach-relief-original/ID=prod2661-product', // Walgreens — direct product page (verified working), avoids the search-results filter-UI problem
    'https://www.cvs.com/shop/preparation-h-hemorrhoid-ointment-prodid-1040179', // CVS — direct product page (verified working), same reasoning as Walgreens
    'https://www.instacart.com/products/40501807-frosted-mini-wheats-breakfast-cereal-kids-cereal-family-breakfast-original-16-oz?retailerSlug=ralphs', // Instacart — direct product page, grocery delivery markup/pricing variation is its own documented story
    'https://www.instacart.com/products/20630136-great-value-2-reduced-fat-milk-1-gal?retailerSlug=walmart', // Instacart — direct product page, milk via Walmart
    'https://www.amazon.com/Graco-4Ever-Featuring-TrueShield-Technology/dp/B07C336BBT', // Amazon — Graco 4Ever DLX car seat, baby gear
    'https://www.amazon.com/Vortex-Optics-Diamondback-HD-Binoculars/dp/B0BQRDGFHG', // Amazon — Vortex Diamondback HD binoculars, outdoor gear
    'https://www.amazon.com/Imodium-Diarrhea-Caplets-Loperamide-Hydrochloride/dp/B0862QGPF1', // Amazon — Imodium A-D caplets
    'https://www.homedepot.com/b/Tools-Power-Tools-Drills-Power-Drills/N-5yc1vZc7jj', // Home Depot — cordless power drills category, documented case of device-based price variation
    'https://www.doordash.com/store/panera-bread-los-angeles-35797399/', // DoorDash — Panera Bread, Los Angeles, CA
    'https://www.doordash.com/store/panera-bread-new-york-24597208/', // DoorDash — Panera Bread, New York, NY, same chain/menu as the LA store above
    'https://www.staples.com/swingline-desktop-stapler-20-sheet-capacity-black-40501/product_103846', // Staples — Swingline desktop stapler
    'https://www.princetonreview.com/product/details?id=SAT-1500-TUTORING-COMP-DIGITAL-LOL&z=10011', // Princeton Review — SAT 1500 tutoring package
    'https://www.princetonreview.com/product/details?id=SAT-TUTORING-COMP-DIGITAL-LOL&z=10011', // Princeton Review — SAT tutoring package, different tier/SKU than the one above
    'https://www.kroger.com/p/kroger-grade-a-large-white-eggs/0001111060903', // Kroger — Grade A large white eggs
    'https://www.wayfair.com/home/pdp/bare-home-white-throw-pillow-inserts-twxl1904.html?piid=111177190&auctionId=79ec1a61-0894-4da1-b3b6-0a5bca1fbfb5&trackingId={%22adType%22:%22WSP%22,%22auctionId%22:%2279ec1a61-0894-4da1-b3b6-0a5bca1fbfb5%22}&adTypeId=1', // Wayfair — Bare Home throw pillow inserts
    'https://www.wayfair.com/bed-bath/pdp/sleep-by-wayfair-101214-firm-hybrid-mattress-sleep-by-wayfair-wfsl1039.html?piid=20292872%2C123514114&auctionId=5b2fd223-0de5-49c4-b817-8c0224ead22d&trackingId={%22adType%22:%22WSP%22,%22auctionId%22:%225b2fd223-0de5-49c4-b817-8c0224ead22d%22}&adTypeId=1', // Wayfair — Sleep by Wayfair hybrid mattress
    'https://www.birchlane.com/furniture/pdp/birch-lane-atlantic-mango-nightstand-b001286024.html?piid=55193544', // Birch Lane (Wayfair family) — Atlantic mango nightstand
    'https://www.sephora.com/product/sephora-colorful-blush-P433005?skuId=2496065&icid2=products%20grid:p433005:product', // Sephora — Sephora Collection Colorful Blush
    'https://www.ulta.com/p/pdrn-pink-collagen-volume-multi-balm-pimprod2059072?sku=2659497', // Ulta — PDRN pink collagen volume multi-balm
    'https://www.electrolux.com/en/p/floor-care/vacuums/upright-vacuums/EHVS55P5AD', // Electrolux — upright vacuum
    'https://www.electrolux.com/en/p/kitchen/dishwashers/EDSH4944CS', // Electrolux — dishwasher
    'https://www.cultbeauty.com/p/then-i-met-you-living-cleansing-balm-90g/13313764/', // Cult Beauty — Then I Met You Living Cleansing Balm
    'https://oldnavy.gap.com/browse/product.do?pid=646528002&vid=1&pcid=1031103&cid=1031103&nav=meganav%3AMen%3AMen%27s+Clothing%3AActivewear&tid=onps024300#pdp-page-content', // Old Navy — men's activewear
    'https://oldnavy.gap.com/browse/product.do?pid=583079192&vid=1&pcid=1185233&cid=1185233&nav=meganav%3AWomen%3A%3A&tid=onps024300#pdp-page-content', // Old Navy — women's
  ],
};

// Load config.local.js from FrankOS's own user-data directory, if it
// exists, and let it override anything above. It's fine if the file
// doesn't exist yet — that's the normal case before first-run setup.
const { userDataPath } = require('../lib/app-paths');
let localConfig = {};
try {
  localConfig = require(userDataPath('harness', 'config.local.js'));
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
}

module.exports = { ...config, ...localConfig };
