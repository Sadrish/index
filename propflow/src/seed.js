// Seeds a demo workspace so the app is usable immediately after first boot.
const db = require('./db');
const { hashPassword } = require('./auth');

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, company, role, plan)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const userId = insertUser
    .run('Demo Agent', 'demo@propflow.io', hashPassword('demo1234'), 'PropFlow Realty', 'agency', 'pro')
    .lastInsertRowid;
  const ownerId = insertUser
    .run('Olivia Owner', 'owner@propflow.io', hashPassword('demo1234'), '', 'owner', 'starter')
    .lastInsertRowid;
  insertUser.run('Ben Buyer', 'buyer@propflow.io', hashPassword('demo1234'), '', 'buyer', 'free');

  const insertProp = db.prepare(`
    INSERT INTO properties (user_id, title, address, city, state, zip, price, beds, baths,
      sqft, type, status, description, features, image_url, open_house)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertProp.run(userId, 'Stunning Modern Farmhouse', '412 Willow Creek Lane', 'Austin', 'TX', '78704',
    875000, 4, 3, 2850, 'House', 'For Sale',
    'Beautifully updated modern farmhouse on a quiet tree-lined street. Open-concept living with vaulted ceilings, a chef\'s kitchen with quartz waterfall island, and a covered back patio perfect for entertaining. Minutes from South Congress.',
    'Chef\'s kitchen, Vaulted ceilings, Covered patio, 2-car garage, Smart home',
    'https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=1200&q=80', '');

  insertProp.run(userId, 'Downtown Luxury Penthouse', '1800 Skyline Ave #PH2', 'Austin', 'TX', '78701',
    2450000, 3, 3.5, 3200, 'Condo', 'For Sale',
    'Rare full-floor penthouse with panoramic skyline and lake views. Floor-to-ceiling glass, private elevator entry, Italian cabinetry, and a 600 sqft terrace. Building amenities include concierge, infinity pool, and wine cellar.',
    'Private elevator, 600 sqft terrace, Concierge, Infinity pool, Wine cellar',
    'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=1200&q=80', '');

  insertProp.run(userId, 'Charming Craftsman Bungalow', '95 Maple Street', 'Round Rock', 'TX', '78664',
    459000, 3, 2, 1680, 'House', 'Open House',
    'Lovingly maintained craftsman bungalow with original hardwood floors, a wraparound front porch, and a fully fenced backyard with mature oaks. Updated HVAC and roof (2024). Walkable to downtown shops and cafes.',
    'Hardwood floors, Wraparound porch, Fenced yard, New roof 2024',
    'https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=1200&q=80',
    'Sat June 14, 1-4 PM');

  insertProp.run(userId, 'Lakefront Retreat', '7 Clearwater Cove', 'Lakeway', 'TX', '78734',
    1325000, 5, 4, 3900, 'House', 'Sold',
    'Spectacular lakefront home with private dock and 120 feet of shoreline. Two-story great room with stone fireplace, game room, and a resort-style pool overlooking the water. Sold over asking in 6 days!',
    'Private dock, 120ft shoreline, Pool, Game room, 3-car garage',
    'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?w=1200&q=80', '');

  insertProp.run(ownerId, 'Sunny Family Home (For Sale By Owner)', '230 Bluebonnet Drive', 'Austin', 'TX', '78745',
    529000, 3, 2, 1850, 'House', 'For Sale',
    'For sale by owner! Bright single-story home with an updated kitchen, large backyard with covered deck, and a converted garage office. Quiet cul-de-sac near parks and top-rated schools.',
    'Updated kitchen, Covered deck, Home office, Cul-de-sac',
    'https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=1200&q=80', '');

  const insertAcct = db.prepare(`
    INSERT INTO social_accounts (user_id, platform, handle, status, mode) VALUES (?, ?, ?, 'connected', 'demo')
  `);
  insertAcct.run(userId, 'facebook', 'PropFlowRealty');
  insertAcct.run(userId, 'instagram', 'propflow.realty');
  insertAcct.run(userId, 'twitter', 'propflowrealty');

  console.log('[seed] demo accounts created (password demo1234):');
  console.log('  agency: demo@propflow.io | owner: owner@propflow.io | buyer: buyer@propflow.io');
}

module.exports = { seedIfEmpty };
