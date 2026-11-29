// Seeds the shop profile and site settings. Sample radiators and reviews are only added with --samples (for local testing).
// Never Ends Enterprise sells car engine radiators only.
//   npm run seed                      → shop profile and settings only (real data, safe for the live database)
//   npm run seed -- --samples         → also add sample radiators and reviews if there are no products yet (local testing only)
//   npm run seed -- --samples --force → wipe products/reviews/leads and add the samples again (local testing only)
import sharp from 'sharp';
import { query, transaction } from './db.js';
import { slugify } from './utils.js';

const force = process.argv.includes('--force');
const withSamples = process.argv.includes('--samples');
const thisYear = new Date().getFullYear();
const years = Array.from({ length: thisYear - 2000 + 1 }, (_, i) => 2000 + i);

// Radiator categories, by vehicle type (stored in the part_categories setting; owner-editable).
export const RADIATOR_CATEGORIES = ['Saloon / Sedan', 'SUV & 4x4', 'Pickup', 'Van & Bus', 'Truck'];

const MODELS = {
  Toyota: ['Corolla', 'Camry', 'RAV4', 'Land Cruiser', 'Land Cruiser Prado', 'Hilux', 'Highlander', 'Yaris', 'Vitz', 'Matrix', 'Avensis', 'Fortuner', 'Hiace', 'Venza'],
  Honda: ['Civic', 'Accord', 'CR-V', 'Fit', 'Pilot', 'HR-V', 'Odyssey'],
  Nissan: ['Almera', 'Sentra', 'Altima', 'X-Trail', 'Pathfinder', 'Navara', 'Patrol', 'Rogue', 'Murano', 'Urvan'],
  Hyundai: ['Elantra', 'Accent', 'Sonata', 'Tucson', 'Santa Fe', 'i10', 'Creta', 'H100'],
  Kia: ['Rio', 'Picanto', 'Cerato', 'Sportage', 'Sorento', 'Optima', 'Morning', 'K2700'],
  Ford: ['Focus', 'Fiesta', 'Ranger', 'Explorer', 'Escape', 'Edge', 'EcoSport', 'Transit', 'F-150', 'Expedition', 'Fusion'],
  BMW: ['3 Series', '5 Series', 'X3', 'X5', 'X6', '1 Series'],
  'Mercedes-Benz': ['C-Class', 'E-Class', 'GLE', 'ML-Class', 'GLK', 'Sprinter', 'S-Class', 'Actros'],
  Lexus: ['RX 350', 'ES 350', 'GX 460', 'LX 570', 'IS 250', 'NX 200t'],
  Mitsubishi: ['Pajero', 'L200', 'Outlander', 'Lancer', 'ASX', 'Canter'],
  Suzuki: ['Swift', 'Alto', 'Vitara', 'Grand Vitara', 'Jimny', 'Dzire'],
  Volkswagen: ['Golf', 'Passat', 'Jetta', 'Polo', 'Tiguan', 'Touareg'],
  'Land Rover': ['Range Rover', 'Range Rover Sport', 'Discovery', 'Defender', 'Evoque'],
  Audi: ['A4', 'A6', 'Q5', 'Q7', 'A3'],
  Chevrolet: ['Cruze', 'Spark', 'Captiva', 'Malibu', 'Trax', 'Aveo', 'Silverado', 'Tahoe', 'Equinox', 'Traverse', 'Impala'],
  Jeep: ['Wrangler', 'Grand Cherokee', 'Cherokee', 'Compass', 'Liberty', 'Patriot', 'Renegade'],
  Dodge: ['Charger', 'Challenger', 'Durango', 'Journey', 'Caliber', 'Grand Caravan', 'Ram 1500'],
  RAM: ['1500', '2500', '3500', 'ProMaster'],
  GMC: ['Sierra', 'Yukon', 'Acadia', 'Terrain', 'Envoy', 'Savana'],
  Chrysler: ['300', '200', 'Pacifica', 'Town & Country', 'Sebring', 'PT Cruiser'],
  Peugeot: ['206', '207', '301', '307', '308', '406', '407', '508', '3008', '5008', 'Partner', 'Boxer'],
  Renault: ['Logan', 'Sandero', 'Duster', 'Clio', 'Megane', 'Koleos', 'Kangoo', 'Master'],
  Opel: ['Astra', 'Corsa', 'Vectra', 'Insignia', 'Zafira', 'Meriva', 'Mokka'],
  Fiat: ['Punto', 'Palio', 'Siena', 'Doblo', 'Ducato', 'Uno', '500', 'Linea'],
  Infiniti: ['G35', 'G37', 'Q50', 'M35', 'FX35', 'QX56', 'QX60', 'QX80'],
  Acura: ['MDX', 'RDX', 'TL', 'TSX', 'ILX', 'RL', 'ZDX'],
  Mazda: ['Mazda3', 'Mazda6', 'Demio', 'CX-5', 'CX-7', 'CX-9', 'Tribute', 'BT-50'],
  Isuzu: ['D-Max', 'MU-X', 'Trooper', 'Rodeo', 'NPR', 'NQR'],
  Subaru: ['Forester', 'Outback', 'Impreza', 'Legacy', 'XV', 'Tribeca'],
  Cadillac: ['Escalade', 'CTS', 'SRX', 'XT5', 'ATS', 'DTS'],
  Lincoln: ['Navigator', 'Aviator', 'MKX', 'MKZ', 'Nautilus', 'Town Car'],
};
const VEHICLE_TAXONOMY = Object.fromEntries(Object.entries(MODELS).map(([make, models]) => [make, { models, years }]));

const SETTINGS = {
  announcement: { enabled: true, text: 'Overheating? Send us your car brand, model and year on WhatsApp for a quick radiator quote.', link: '/shop' },
  part_categories: RADIATOR_CATEGORIES,
  accessory_categories: [],
  vehicle_taxonomy: VEHICLE_TAXONOMY,
  reviews_need_approval: false,
  why_us: [
    { icon: 'radiator', title: 'Radiators only', text: 'We specialise in engine radiators, so we know which one fits your car.' },
    { icon: 'scale', title: 'Fair prices', text: 'Clear prices in cedis for new, home-used and refurbished radiators.' },
    { icon: 'headset', title: 'Expert advice', text: 'Tell us your car brand, model, year and gearbox and we will match the right radiator.' },
    { icon: 'truck', title: 'Pick up or delivery', text: 'Pick up from our shop in Abossey Okai, Accra, or ask us to arrange delivery to you.' },
  ],
  faq: [
    { q: 'How do I know which radiator fits my car?', a: 'Use the Brand > Model > Year search. If you are unsure, send us your car brand, model, year, engine size and gearbox (automatic or manual) on WhatsApp — a photo of your old radiator or its part number helps too.' },
    { q: 'Does it matter if my car is automatic or manual?', a: 'Yes. Many automatic cars use a radiator with built-in transmission cooler pipes, so the automatic and manual versions are often different. Tell us which one you have.' },
    { q: 'What is the difference between new, home-used and refurbished?', a: 'New radiators are unused. Home-used radiators come from used vehicles and are checked before sale. Refurbished radiators have been repaired and pressure-tested. Each product page shows its condition.' },
    { q: 'How do I order a radiator?', a: 'Tap "Chat on WhatsApp" on any radiator. Your message includes the product link, so we can confirm the price and availability quickly. You can also call us, or visit the shop.' },
    { q: 'Do you deliver, or do I have to pick it up?', a: 'Both. You can pick up from our shop in Abossey Okai, or we can arrange delivery to you. Message us on WhatsApp with your location and we will confirm the delivery cost and timing.' },
    { q: 'Where is the shop?', a: 'We are in Abossey Okai, Accra. See the Contact page for the map, directions and opening hours.' },
  ],
};

const SHOP = {
  name: 'Never Ends Enterprise',
  tagline: 'Car engine radiators in Abossey Okai',
  about: 'Never Ends Enterprise specialises in car engine radiators for the cars Ghana drives most — Toyota, Honda, Nissan, Hyundai, Kia and more — in new, home-used and refurbished condition.',
  phone: '+233548340794',
  whatsapp_phone: '+233277821203',
  email: null,
  address: 'Abossey Okai, Accra, Ghana',
  latitude: 5.5537, // approximate centre of Abossey Okai: the owner sets the exact pin with "Use my location" in the dashboard
  longitude: -0.2290,
  location_data: {
    source: 'preset', accuracy_meters: null, formatted_address: 'Abossey Okai, Accra, Ghana',
    stall_number: null, landmarks: null, captured_at: new Date().toISOString(),
  },
  opening_hours: {
    mon: { open: '07:30', close: '18:00' }, tue: { open: '07:30', close: '18:00' }, wed: { open: '07:30', close: '18:00' },
    thu: { open: '07:30', close: '18:00' }, fri: { open: '07:30', close: '18:00' }, sat: { open: '08:00', close: '16:00' }, sun: null,
  },
  social_links: {},
};

// [name, brand, category, part_number, condition, price, stock, featured, fitment, description, look, status?]
// look: aluminium core colour + tank colour for the generated placeholder photo.
const AL = 'aluminium';
const CU = 'copper';
const PRODUCTS = [
  ['Toyota Corolla Radiator (Automatic)', 'Denso', 'Saloon / Sedan', '16400-0T040', 'New', 1450, 'In Stock', true,
    [['Toyota', 'Corolla', '2014-2019']], 'Direct-fit aluminium core with plastic tanks and built-in automatic transmission cooler. For 1.8L engines.', AL],
  ['Toyota Camry Radiator 2.5L (Automatic)', 'Koyo', 'Saloon / Sedan', 'PL012345', 'New', 1650, 'In Stock', false,
    [['Toyota', 'Camry', '2012-2017']], 'OEM-style replacement radiator for the 2.5L four-cylinder Camry, automatic gearbox.', AL],
  ['Toyota RAV4 Radiator', 'Denso', 'SUV & 4x4', '16400-36160', 'New', 1850, 'In Stock', true,
    [['Toyota', 'RAV4', '2013-2018']], 'Full replacement radiator for the 2.5L RAV4. Comes with drain plug fitted.', AL],
  ['Toyota Land Cruiser Prado Radiator (Diesel)', 'Koyo', 'SUV & 4x4', 'PL010895', 'New', 2900, 'In Stock', false,
    [['Toyota', 'Land Cruiser Prado', '2010-2020']], 'Heavy-duty two-row core for the 3.0L D-4D Prado. Built for hot climates and rough roads.', AL],
  ['Toyota Hilux Radiator (Diesel, Manual)', 'Denso', 'Pickup', '16400-0L360', 'New', 2400, 'In Stock', true,
    [['Toyota', 'Hilux', '2016-2024']], 'Thick-core radiator for the 2.4L and 2.8L diesel Hilux with manual gearbox.', CU],
  ['Honda Civic Radiator', 'Koyo', 'Saloon / Sedan', '19010-RNA-A51', 'Used', 750, 'In Stock', false,
    [['Honda', 'Civic', '2006-2011']], 'Tested home-used radiator. Pressure-checked with no leaks before sale.', AL],
  ['Honda Accord Radiator 2.4L', 'Denso', 'Saloon / Sedan', '19010-R40-A01', 'Refurbished', 950, 'In Stock', false,
    [['Honda', 'Accord', '2008-2012']], 'Refurbished and pressure-tested. New tank gaskets fitted.', AL],
  ['Honda CR-V Radiator', 'Koyo', 'SUV & 4x4', '19010-R5A-A51', 'New', 1700, 'In Stock', false,
    [['Honda', 'CR-V', '2012-2016']], 'Direct-fit replacement for the 2.4L CR-V, automatic and manual.', AL],
  ['Nissan Almera Radiator', 'Nissens', 'Saloon / Sedan', '21410-3AW0A', 'New', 1100, 'In Stock', false,
    [['Nissan', 'Almera', '2012-2019'], ['Nissan', 'Sentra', '2013-2019']], 'Lightweight aluminium radiator for the 1.5L and 1.6L engines.', AL],
  ['Nissan Navara D40 Radiator', 'Nissens', 'Pickup', '21410-EB300', 'New', 2200, 'In Stock', false,
    [['Nissan', 'Navara', '2005-2015']], 'Two-row core for the 2.5L dCi Navara. Strong cooling for heavy loads.', CU],
  ['Hyundai Elantra Radiator', 'Koyo', 'Saloon / Sedan', '25310-3X000', 'New', 1250, 'In Stock', false,
    [['Hyundai', 'Elantra', '2011-2016']], 'Replacement radiator for the 1.8L Elantra with automatic gearbox.', AL],
  ['Hyundai Tucson / Kia Sportage Radiator', 'Nissens', 'SUV & 4x4', '25310-2S500', 'New', 1600, 'In Stock', false,
    [['Hyundai', 'Tucson', '2010-2015'], ['Kia', 'Sportage', '2010-2015']], 'Fits both the Tucson and the Sportage 2.0L of these years.', AL],
  ['Kia Rio / Hyundai Accent Radiator', 'Koyo', 'Saloon / Sedan', '25310-1R050', 'Used', 650, 'In Stock', false,
    [['Kia', 'Rio', '2012-2017'], ['Hyundai', 'Accent', '2012-2017']], 'Home-used radiator, cleaned and pressure-checked.', AL],
  ['Mercedes-Benz C-Class W204 Radiator', 'Behr', 'Saloon / Sedan', 'A2045003503', 'New', 2600, 'In Stock', false,
    [['Mercedes-Benz', 'C-Class', '2008-2014']], 'Premium replacement radiator for the W204 C-Class petrol models.', AL],
  ['Toyota Hiace Radiator', 'Denso', 'Van & Bus', '16400-30090', 'New', 2300, 'In Stock', false,
    [['Toyota', 'Hiace', '2005-2018']], 'Thick-core radiator for the 2.5L and 3.0L diesel Hiace — made for trotro duty.', CU],
  ['Mitsubishi Canter Truck Radiator', 'Koyo', 'Truck', 'ME417580', 'New', 4800, 'Out of Stock', false,
    [['Mitsubishi', 'Canter', '2005-2016']], 'Large copper-brass core for the Canter / Fuso light truck.', CU],
  ['Lexus RX 350 Radiator', 'Denso', 'SUV & 4x4', '16041-31470', 'Used', 1300, 'In Stock', false,
    [['Lexus', 'RX 350', '2010-2015']], 'Home-used V6 radiator, pressure-checked with no leaks.', AL],
  ['Ford Ranger Radiator (Diesel)', 'Nissens', 'Pickup', 'AB39-8005-CD', 'New', 2350, 'In Stock', false,
    [['Ford', 'Ranger', '2012-2022']], 'For the 2.2L and 3.2L TDCi Ranger.', AL, 'Hidden'],
];

const SAMPLE_USERS = [
  ['kwame.sample@example.com', 'Kwame A.'], ['ama.sample@example.com', 'Ama O.'],
  ['kofi.sample@example.com', 'Kofi M.'], ['esi.sample@example.com', 'Esi B.'],
];
const SAMPLE_REVIEWS = [
  // [productIndex, userIndex, rating, title, body, verified]
  [0, 0, 5, 'No more overheating', 'Fitted it to my Corolla and the temperature gauge stays in the middle even in Circle traffic.', true],
  [0, 1, 4, 'Good radiator', 'Exact fit. They checked my gearbox type on WhatsApp before I came, so I got the right one.', false],
  [2, 2, 5, 'Perfect fit for RAV4', 'Genuine quality and the price was fair. Easy to find the shop with the map.', true],
  [4, 3, 5, 'Strong cooling', 'My Hilux carries heavy loads and it no longer overheats on long trips.', false],
  [5, 0, 4, 'Used but good', 'Home-used radiator for my Civic, no leaks after three months.', true],
  [14, 1, 5, 'Trotro is running well', 'Bought this for our Hiace. Thick core, cools much better than the old one.', false],
  [2, 3, 4, 'Quick service', 'Sent the model and year on WhatsApp and they had it ready when I arrived.', false],
];

// Placeholder product photo: a front-on radiator in the product's core colour.
function radiatorSvg(look, variant) {
  const core = look === CU ? ['#E8A96B', '#B87333', '#7A4A1E'] : ['#EEF1EF', '#C3CAC6', '#868F8A'];
  const tank = look === CU ? '#3A2A1A' : '#16191A';
  const bgs = [['#F4F6F4', '#E4E9E5'], ['#F6F5F2', '#E7E4DD'], ['#F2F5F7', '#E1E7EB']];
  const [b1, b2] = bgs[variant % bgs.length];
  const tilt = variant % 2 ? -5 : 4;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <defs>
    <radialGradient id="bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></radialGradient>
    <pattern id="f" width="8" height="46" patternUnits="userSpaceOnUse">
      <rect width="8" height="46" fill="${core[1]}"/><rect width="3" height="46" fill="${core[0]}"/>
      <rect x="6" width="1.4" height="46" fill="${core[2]}"/><rect width="8" height="10" fill="${core[2]}"/>
    </pattern>
    <linearGradient id="sh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient>
    <linearGradient id="t" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${tank}"/><stop offset=".4" stop-color="#3A403C"/><stop offset="1" stop-color="${tank}"/></linearGradient>
    <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="1200" height="1200" fill="url(#bg)"/>
  <ellipse cx="600" cy="960" rx="380" ry="40" fill="#000" opacity=".18" filter="url(#b)"/>
  <g transform="rotate(${tilt} 600 600)">
    <path d="M268 352 L308 322 H968 L968 852 L928 882 Z" fill="#59615C"/>
    <rect x="300" y="350" width="600" height="500" fill="url(#f)"/>
    <rect x="300" y="350" width="600" height="500" fill="url(#sh)"/>
    <rect x="280" y="330" width="640" height="26" rx="6" fill="#B9C1BC"/>
    <rect x="280" y="844" width="640" height="26" rx="6" fill="#8E9792"/>
    <rect x="222" y="310" width="90" height="580" rx="26" fill="url(#t)"/>
    <rect x="888" y="310" width="90" height="580" rx="26" fill="url(#t)"/>
    <rect x="910" y="262" width="46" height="56" rx="8" fill="#9AA29D"/>
    <ellipse cx="933" cy="258" rx="50" ry="22" fill="#0A7D3B"/>
    <rect x="150" y="360" width="90" height="48" rx="24" fill="#111"/>
    <rect x="960" y="800" width="90" height="48" rx="24" fill="#111"/>
  </g>
</svg>`;
}

async function imageDataUrl(look, variant) {
  const buf = await sharp(Buffer.from(radiatorSvg(look, variant))).resize(900, 900).flatten({ background: '#ffffff' }).jpeg({ quality: 74, mozjpeg: true }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

try {
  // Shop profile (only fills it the first time, so real details are never overwritten)
  await query(
    `INSERT INTO shop_profile (id, name, tagline, about, phone, whatsapp_phone, email, address, latitude, longitude, location_data, opening_hours, social_links)
     VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, $12::jsonb)
     ON CONFLICT (id) DO NOTHING`,
    [SHOP.name, SHOP.tagline, SHOP.about, SHOP.phone, SHOP.whatsapp_phone, SHOP.email, SHOP.address, SHOP.latitude, SHOP.longitude,
      JSON.stringify(SHOP.location_data), JSON.stringify(SHOP.opening_hours), JSON.stringify(SHOP.social_links)],
  );

  // Settings (insert missing keys only)
  for (const [key, value] of Object.entries(SETTINGS)) {
    await query(`INSERT INTO site_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING`, [key, JSON.stringify(value)]);
  }

  // Vehicle makes/models: add any makes and models missing from an existing list (never removes the owner's edits).
  const [{ value: taxonomy }] = await query(`SELECT value FROM site_settings WHERE key = 'vehicle_taxonomy'`);
  let added = 0;
  for (const [make, data] of Object.entries(VEHICLE_TAXONOMY)) {
    const existingKey = Object.keys(taxonomy).find((k) => k.toLowerCase() === make.toLowerCase());
    if (!existingKey) { taxonomy[make] = data; added += data.models.length; continue; }
    const have = new Set(taxonomy[existingKey].models.map((m) => m.toLowerCase()));
    for (const model of data.models) if (!have.has(model.toLowerCase())) { taxonomy[existingKey].models.push(model); added++; }
  }
  if (added) {
    await query(`UPDATE site_settings SET value = $1::jsonb, updated_at = NOW() WHERE key = 'vehicle_taxonomy'`, [JSON.stringify(taxonomy)]);
    console.log(`Added ${added} missing vehicle models to the make/model list (${Object.keys(taxonomy).length} makes in total).`);
  }
  console.log('Shop profile and settings ready.');
  if (!withSamples) {
    console.log('No sample radiators or reviews added. Add real products from the dashboard.');
    process.exit(0);
  }

  const [{ n }] = await query(`SELECT COUNT(*)::int AS n FROM products`);
  if (n > 0 && !force) {
    console.log(`There are already ${n} products. Skipping sample products (use npm run seed -- --samples --force to replace them).`);
    process.exit(0);
  }
  if (force) {
    await query(`DELETE FROM lead_tracking`);
    await query(`DELETE FROM product_reviews`);
    await query(`DELETE FROM products`);
    await query(`DELETE FROM users WHERE email LIKE '%.sample@example.com'`);
    // Start sample product ids from 1 again so links like /product/1-… stay predictable.
    await query(`SELECT setval(pg_get_serial_sequence('products', 'id'), 1, false)`);
    await query(`SELECT setval(pg_get_serial_sequence('product_reviews', 'id'), COALESCE((SELECT MAX(id) FROM product_reviews), 0) + 1, false)`);
  }

  const ids = [];
  for (let i = 0; i < PRODUCTS.length; i++) {
    const [name, brand, category, partNo, condition, price, stock, featured, fit, description, look, status = 'Live'] = PRODUCTS[i];
    const images = [await imageDataUrl(look, i)];
    if (i % 4 === 0) images.push(await imageDataUrl(look, i + 1));
    const created = new Date(Date.now() - (PRODUCTS.length - i) * 36 * 3600 * 1000).toISOString();
    const results = await transaction([
      [`INSERT INTO products (slug, main_type, name, brand, category, part_number, condition, price, stock, status, featured, images,
          description, views, created_at, updated_at)
        VALUES ($1, 'parts', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14) RETURNING id`,
       [slugify(name), name, brand, category, partNo, condition, price, stock, status, featured, images, description,
         Math.floor(20 + ((i * 37) % 180)), created]],
      ...fit.map(([make, model, yrs]) => [
        `INSERT INTO product_compatibility (product_id, make, model, years) VALUES (currval(pg_get_serial_sequence('products', 'id')), $1, $2, $3)`,
        [make, model, yrs],
      ]),
    ]);
    ids.push(results[0][0].id);
  }
  console.log(`Created ${ids.length} sample radiators.`);

  const userIds = [];
  for (const [email, name] of SAMPLE_USERS) {
    const [u] = await query(
      `INSERT INTO users (email, display_name, full_name, role) VALUES ($1, $2, $2, 'customer')
       ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name RETURNING id`, [email, name],
    );
    userIds.push(u.id);
  }
  for (const [pi, ui, rating, title, body, verified] of SAMPLE_REVIEWS) {
    const daysAgo = 2 + pi + ui;
    await query(
      `INSERT INTO product_reviews (product_id, user_id, rating, title, body, verified_buyer, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW() - ($7 || ' days')::interval, NOW() - ($7 || ' days')::interval) ON CONFLICT DO NOTHING`,
      [ids[pi], userIds[ui], rating, title, body, verified, String(daysAgo)],
    );
  }
  await query(`UPDATE products p SET
      avg_rating = COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'Published'), 0),
      review_count = (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'Published')`);
  console.log(`Created ${SAMPLE_REVIEWS.length} sample reviews.`);
  console.log('Next: create the owner account with  npm run set-pin -- <owner phone number>');
  process.exit(0);
} catch (err) {
  console.error('Seed failed:', err);
  process.exit(1);
}
