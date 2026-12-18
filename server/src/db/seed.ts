import fs from 'node:fs';
import path from 'node:path';
import { UPLOADS_DIR } from '../config.js';
import type { DbClient } from './index.js';

function daysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString();
}

function buildMinimalSamplePdf(): Buffer {
  const lines = [
    'ExportBuyer AI - Sample Export Presentation',
    'Company: Jaipur Heritage Craft Exports (Sample)',
    'Products: Singing Bowls, Handmade Home Decor, Decorative Lamps, Handicrafts',
    'Origin: Jaipur & Moradabad, India',
    'MOQ: Flexible wholesale & private-label programs for US buyers',
    'Note: Replace this placeholder PDF in Settings -> Export Presentation PDF.',
  ];

  const textOps = lines
    .map((line, i) => {
      const safe = line.replace(/[()\\]/g, (m) => `\\${m}`);
      const size = i === 0 ? 18 : 11;
      const y = 740 - i * 28;
      return `BT /F1 ${size} Tf 50 ${y} Td (${safe}) Tj ET`;
    })
    .join('\n');

  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(textOps, 'utf8')} >> stream\n${textOps}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj + '\n';
  }
  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

// NOTE: All sample records below are 100% synthetic demonstration data.
// Domains use RFC 2606 reserved `.example` TLD and NANP fictional `555-01xx` phone numbers.
const SAMPLE_LEADS = [
  {
    buyer_name: 'Hannah Miller',
    company_name: 'Lone Star Sound & Wellness',
    designation: 'Head of Merchandising',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://lonestarsound.example',
    email: 'hannah.miller@lonestarsound.example',
    phone: '+1-713-555-0142',
    product_interest: 'Singing Bowls',
    lead_source: 'Trade Directory',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Retailer',
    ai_confidence: 0.92,
    ai_reasoning: 'Multi-location wellness boutique sourcing Himalayan-style singing bowls.',
    outreach_status: 'Interested',
    notes: 'Requested wholesale catalog and 7-metal bowl pricing FOB Mumbai.',
    days: 28,
  },
  {
    buyer_name: 'Carlos Ramirez',
    company_name: 'Bayou Home & Living Supply',
    designation: 'Director of Sourcing',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://bayouhomeliving.example',
    email: 'cramirez@bayouhomeliving.example',
    phone: '+1-713-555-0188',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Importer',
    ai_confidence: 0.95,
    ai_reasoning: 'Direct container importer distributing artisan home accents across Gulf Coast.',
    outreach_status: 'Replied',
    notes: 'Looking for autumn/winter collection; open to 20ft FCL.',
    days: 25,
  },
  {
    buyer_name: 'Rachel Nguyen',
    company_name: 'Heights Artisan Lighting Co.',
    designation: 'Purchasing Manager',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://heightslighting.example',
    email: 'rachel@heightslighting.example',
    phone: '+1-281-555-0124',
    product_interest: 'Decorative Lamps',
    lead_source: 'LinkedIn Research',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'B2B Company',
    ai_confidence: 0.89,
    ai_reasoning: 'Commercial lighting supplier serving hospitality designers in Houston.',
    outreach_status: 'Follow-up Pending',
    notes: 'Needs UL-listed wiring options for Moroccan/brass pendant lamps.',
    days: 19,
  },
  {
    buyer_name: 'David Brooks',
    company_name: 'Hill Country Craft Wholesale',
    designation: 'VP of Wholesale',
    country: 'United States',
    state: 'Texas',
    city: 'Austin',
    website: 'https://hillcountrycraft.example',
    email: 'dbrooks@hillcountrycraft.example',
    phone: '+1-512-555-0167',
    product_interest: 'Handicrafts',
    lead_source: 'Trade Show',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Wholesaler',
    ai_confidence: 0.94,
    ai_reasoning: 'Wholesale distributor exhibiting at Dallas Market Center.',
    outreach_status: 'Contacted',
    notes: 'Met reference at regional gift fair directory; send wooden decor deck.',
    days: 22,
  },
  {
    buyer_name: 'Samantha Patel',
    company_name: 'Metroplex Decor Distributors',
    designation: 'Senior Category Buyer',
    country: 'United States',
    state: 'Texas',
    city: 'Dallas',
    website: 'https://metroplexdecor.example',
    email: 'spatel@metroplexdecor.example',
    phone: '+1-214-555-0193',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Trade Show',
    email_verification_status: 'Pending',
    email_verification_reason: 'Awaiting email verification check',
    ai_classification: 'Distributor',
    ai_confidence: 0.91,
    ai_reasoning: 'Regional distributor supplying 140+ independent home boutiques.',
    outreach_status: 'New',
    notes: 'Strong fit for brass candle holders and carved trays.',
    days: 14,
  },
  {
    buyer_name: 'Olivia Bennett',
    company_name: 'Pacific Resonance Imports',
    designation: 'Founder & Chief Buyer',
    country: 'United States',
    state: 'California',
    city: 'Los Angeles',
    website: 'https://pacificresonance.example',
    email: 'olivia@pacificresonance.example',
    phone: '+1-310-555-0115',
    product_interest: 'Singing Bowls',
    lead_source: 'Import/Export Manifest',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Importer',
    ai_confidence: 0.96,
    ai_reasoning: 'Specialized importer of meditation, yoga, and sound healing instruments.',
    outreach_status: 'Interested',
    notes: 'Asked about custom engraved studio logos and cushion sets.',
    days: 26,
  },
  {
    buyer_name: 'Ethan Kim',
    company_name: 'Golden Gate Accent Gallery',
    designation: 'Merchandise Director',
    country: 'United States',
    state: 'California',
    city: 'San Francisco',
    website: 'https://goldengateaccents.example',
    email: 'ethan.kim@goldengateaccents.example',
    phone: '+1-415-555-0171',
    product_interest: 'Decorative Lamps',
    lead_source: 'LinkedIn Research',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Retailer',
    ai_confidence: 0.88,
    ai_reasoning: 'Curated home lighting and decor showroom chain (4 locations).',
    outreach_status: 'Contacted',
    notes: 'Initial intro email logged; follow up in 5 business days.',
    days: 16,
  },
  {
    buyer_name: 'Maya Robinson',
    company_name: 'SoCal Coastal Living LLC',
    designation: 'Sourcing Specialist',
    country: 'United States',
    state: 'California',
    city: 'San Diego',
    website: 'https://socalcoastalliving.example',
    email: 'maya@socalcoastalliving.example',
    phone: '+1-619-555-0154',
    product_interest: 'Textiles & Throws',
    lead_source: 'Company Website',
    email_verification_status: 'Unknown',
    email_verification_reason: 'Sample catch-all domain status (synthetic .example)',
    ai_classification: 'B2B Company',
    ai_confidence: 0.82,
    ai_reasoning: 'Hospitality staging company ordering hand-loomed throws and decor.',
    outreach_status: 'New',
    notes: 'Cross-sell decorative lamps alongside block-print textiles.',
    days: 9,
  },
  {
    buyer_name: 'Daniel Foster',
    company_name: 'Hudson Valley Global Goods',
    designation: 'Import Operations Lead',
    country: 'United States',
    state: 'New York',
    city: 'New York',
    website: 'https://hudsonglobalgoods.example',
    email: 'dfoster@hudsonglobalgoods.example',
    phone: '+1-212-555-0136',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Distributor',
    ai_confidence: 0.93,
    ai_reasoning: 'Northeast wholesale distributor for fair-trade artisan goods.',
    outreach_status: 'Interested',
    notes: 'Requested SEDEX/craftsmanship info and MOQ sheet.',
    days: 24,
  },
  {
    buyer_name: 'Sophia Morales',
    company_name: 'Brooklyn Mindful Studio',
    designation: 'Owner',
    country: 'United States',
    state: 'New York',
    city: 'Brooklyn',
    website: 'https://bkmindfulstudio.example',
    email: 'sophia@bkmindfulstudio.example',
    phone: '+1-718-555-0109',
    product_interest: 'Singing Bowls',
    lead_source: 'Company Website',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Individual Buyer',
    ai_confidence: 0.79,
    ai_reasoning: 'Independent sound-bath studio owner purchasing small retail lots.',
    outreach_status: 'Follow-up Pending',
    notes: 'Interested in 15-piece hand-hammered starter set.',
    days: 12,
  },
  {
    buyer_name: 'Liam OConnor',
    company_name: 'Front Range Wellness Wholesale',
    designation: 'Procurement Lead',
    country: 'United States',
    state: 'Colorado',
    city: 'Denver',
    website: 'https://frontrangewellness.example',
    email: 'liam@frontrangewellness.example',
    phone: '+1-303-555-0181',
    product_interest: 'Singing Bowls',
    lead_source: 'Trade Directory',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Wholesaler',
    ai_confidence: 0.95,
    ai_reasoning: 'Supplies yoga studios and spas across Colorado, Utah, and New Mexico.',
    outreach_status: 'Replied',
    notes: 'Comparing Indian vs Nepalese bronze bowls; send audio samples link.',
    days: 21,
  },
  {
    buyer_name: 'Chloe Turner',
    company_name: 'Boulder Earth & Brass',
    designation: 'Buyer',
    country: 'United States',
    state: 'Colorado',
    city: 'Boulder',
    website: 'https://boulderearthbrass.example',
    email: 'chloe@boulderearthbrass.example',
    phone: '+1-303-555-0147',
    product_interest: 'Brass & Metal Art',
    lead_source: 'LinkedIn Research',
    email_verification_status: 'Pending',
    email_verification_reason: 'Awaiting email verification check',
    ai_classification: 'Unclassified',
    ai_confidence: null,
    ai_reasoning: '',
    outreach_status: 'New',
    notes: 'Boutique featuring handmade brass planters and bells.',
    days: 6,
  },
  {
    buyer_name: 'Noah Clark',
    company_name: 'Emerald City Trade House',
    designation: 'Global Sourcing Manager',
    country: 'United States',
    state: 'Washington',
    city: 'Seattle',
    website: 'https://emeraldcitytrade.example',
    email: 'nclark@emeraldcitytrade.example',
    phone: '+1-206-555-0162',
    product_interest: 'Handicrafts',
    lead_source: 'Import/Export Manifest',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Importer',
    ai_confidence: 0.91,
    ai_reasoning: 'Pacific Northwest importer focusing on sustainable artisan handicrafts.',
    outreach_status: 'Follow-up Pending',
    notes: 'Waiting on updated FSC packaging details.',
    days: 17,
  },
  {
    buyer_name: 'Isabella Rossi',
    company_name: 'Biscayne Hospitality Design',
    designation: 'FF&E Procurement Director',
    country: 'United States',
    state: 'Florida',
    city: 'Miami',
    website: 'https://biscaynehospitality.example',
    email: 'irossi@biscaynehospitality.example',
    phone: '+1-305-555-0129',
    product_interest: 'Decorative Lamps',
    lead_source: 'LinkedIn Research',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'B2B Company',
    ai_confidence: 0.9,
    ai_reasoning: 'Interior design firm sourcing custom decorative lighting for boutique hotels.',
    outreach_status: 'Interested',
    notes: 'High-value project in Q2; wants antique brass finish swatches.',
    days: 15,
  },
  {
    buyer_name: 'Benjamin Hayes',
    company_name: 'Lakefront Gift & Decor Mart',
    designation: 'Merchandising VP',
    country: 'United States',
    state: 'Illinois',
    city: 'Chicago',
    website: 'https://lakefrontgiftmart.example',
    email: 'old-buyer@lakefrontgiftmart.example',
    phone: '+1-312-555-0175',
    product_interest: 'Handicrafts',
    lead_source: 'Trade Directory',
    email_verification_status: 'Invalid',
    email_verification_reason: 'Sample bounced/invalid mailbox indicator (synthetic .example)',
    ai_classification: 'Wholesaler',
    ai_confidence: 0.87,
    ai_reasoning: 'Midwest wholesale showroom for seasonal gifts and artisan decor.',
    outreach_status: 'Bounced',
    notes: 'Previous address bounced; locate updated procurement contact.',
    days: 20,
  },
  {
    buyer_name: 'Grace Mitchell',
    company_name: 'Sonoran Lanterns & Craft',
    designation: 'Product Buyer',
    country: 'United States',
    state: 'Arizona',
    city: 'Scottsdale',
    website: 'https://sonoranlanterns.example',
    email: 'grace@sonoranlanterns.example',
    phone: '+1-480-555-0133',
    product_interest: 'Decorative Lamps',
    lead_source: 'Trade Show',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Retailer',
    ai_confidence: 0.85,
    ai_reasoning: 'Southwest-inspired decor and pierced-metal lantern retailer.',
    outreach_status: 'Drafted',
    notes: 'Draft prepared for brass lantern collection.',
    days: 8,
  },
  {
    buyer_name: 'Lucas Reed',
    company_name: 'Willamette Fair Craft Co-op',
    designation: 'Purchasing Coordinator',
    country: 'United States',
    state: 'Oregon',
    city: 'Portland',
    website: 'https://willamettecraft.example',
    email: 'lucas@willamettecraft.example',
    phone: '+1-503-555-0158',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Referral',
    email_verification_status: 'Pending',
    email_verification_reason: 'Awaiting email verification check',
    ai_classification: 'Unclassified',
    ai_confidence: null,
    ai_reasoning: '',
    outreach_status: 'New',
    notes: 'Prioritizes fair-trade certified artisan workshops.',
    days: 4,
  },
  {
    buyer_name: 'Amelia Wright',
    company_name: 'Peachtree Home Collective',
    designation: 'Category Manager',
    country: 'United States',
    state: 'Georgia',
    city: 'Atlanta',
    website: 'https://peachtreehome.example',
    email: 'amelia@peachtreehome.example',
    phone: '+1-404-555-0190',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Trade Show',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Distributor',
    ai_confidence: 0.89,
    ai_reasoning: 'Atlanta Market exhibitor supplying Southeast specialty stores.',
    outreach_status: 'Contacted',
    notes: 'Sent overview of ceramic and brass home accents.',
    days: 11,
  },
  {
    buyer_name: 'Oliver Grant',
    company_name: 'Thames Artisan Imports Ltd',
    designation: 'Buying Director',
    country: 'United Kingdom',
    state: 'England',
    city: 'London',
    website: 'https://thamesartisan.example',
    email: 'ogrant@thamesartisan.example',
    phone: '+44-20-7946-0142',
    product_interest: 'Handicrafts',
    lead_source: 'Trade Directory',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Importer',
    ai_confidence: 0.92,
    ai_reasoning: 'UK importer supplying museum shops and heritage home stores.',
    outreach_status: 'Replied',
    notes: 'Interested in brass figurines and carved wooden boxes.',
    days: 23,
  },
  {
    buyer_name: 'Charlotte Tremblay',
    company_name: 'Maple & Lotus Wellness',
    designation: 'Supply Chain Manager',
    country: 'Canada',
    state: 'Ontario',
    city: 'Toronto',
    website: 'https://maplelotus.example',
    email: 'ctremblay@maplelotus.example',
    phone: '+1-416-555-0122',
    product_interest: 'Singing Bowls',
    lead_source: 'LinkedIn Research',
    email_verification_status: 'Verified',
    email_verification_reason: 'Sample demo status (synthetic .example domain)',
    ai_classification: 'Distributor',
    ai_confidence: 0.9,
    ai_reasoning: 'Canadian wellness distributor carrying mindfulness products.',
    outreach_status: 'Follow-up Pending',
    notes: 'Asked about landed pricing estimates to Port of Montreal.',
    days: 13,
  },
  {
    buyer_name: 'Lukas Weber',
    company_name: 'Rheinland Wohnkultur GmbH',
    designation: 'Einkaufsleiter',
    country: 'Germany',
    state: 'North Rhine-Westphalia',
    city: 'Cologne',
    website: 'https://rheinlandwohn.example',
    email: 'l.weber@rheinlandwohn.example',
    phone: '+49-221-555-0174',
    product_interest: 'Decorative Lamps',
    lead_source: 'Trade Show',
    email_verification_status: 'Unknown',
    email_verification_reason: 'Sample unverified catch-all indicator (synthetic .example)',
    ai_classification: 'Wholesaler',
    ai_confidence: 0.88,
    ai_reasoning: 'European interior wholesaler sourcing brass and glass lighting.',
    outreach_status: 'New',
    notes: 'Requires CE-compliant electrical fittings for EU orders.',
    days: 10,
  },
  {
    buyer_name: 'Jack Wilson',
    company_name: 'Harbourside Decor Group',
    designation: 'Head Buyer',
    country: 'Australia',
    state: 'New South Wales',
    city: 'Sydney',
    website: 'https://harboursidedecor.example',
    email: 'jwilson@harboursidedecor.example',
    phone: '+61-2-5550-0183',
    product_interest: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    email_verification_status: 'Pending',
    email_verification_reason: 'Awaiting email verification check',
    ai_classification: 'Unclassified',
    ai_confidence: null,
    ai_reasoning: '',
    outreach_status: 'New',
    notes: 'Imports coastal and boho handmade home accessories.',
    days: 5,
  },
];

const SAMPLE_DISCOVERY = [
  // Some overlap with leads (detected automatically via email match) + many fresh discoverable buyers
  {
    buyer_name: 'Hannah Miller',
    company_name: 'Lone Star Sound & Wellness',
    designation: 'Head of Merchandising',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://lonestarsound.example',
    email: 'hannah.miller@lonestarsound.example',
    phone: '+1-713-555-0142',
    product_category: 'Singing Bowls',
    lead_source: 'Trade Directory',
    buyer_type_hint: 'Retailer',
    company_size: '15–40 employees',
    description: 'Houston wellness retailer curating sound-healing bowls, chimes, and meditation accessories.',
  },
  {
    buyer_name: 'Victoria Alvarez',
    company_name: 'Galleria Sanctuary Goods',
    designation: 'Retail Buyer',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://galleriasanctuary.example',
    email: 'valvarez@galleriasanctuary.example',
    phone: '+1-713-555-0199',
    product_category: 'Singing Bowls',
    lead_source: 'LinkedIn Research',
    buyer_type_hint: 'Retailer',
    company_size: '10–25 employees',
    description: 'Upscale wellness & gift boutique in Houston seeking hand-hammered Tibetan-style singing bowls.',
  },
  {
    buyer_name: 'Marcus Jenkins',
    company_name: 'Gulf Coast Brass & Accent Imports',
    designation: 'VP of Global Sourcing',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://gulfcoastbrass.example',
    email: 'mjenkins@gulfcoastbrass.example',
    phone: '+1-832-555-0118',
    product_category: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    buyer_type_hint: 'Importer',
    company_size: '50–120 employees',
    description: 'Container-volume importer operating near Port of Houston supplying regional furniture stores.',
  },
  {
    buyer_name: 'Natalie Gomez',
    company_name: 'Montrose Artisan Interiors',
    designation: 'Principal Buyer',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://montroseartisan.example',
    email: 'natalie@montroseartisan.example',
    phone: '+1-713-555-0151',
    product_category: 'Decorative Lamps',
    lead_source: 'Company Website',
    buyer_type_hint: 'B2B Company',
    company_size: '12–30 employees',
    description: 'Design studio and showroom sourcing statement pendant lamps and handcrafted brass sconces.',
  },
  {
    buyer_name: 'Caleb Dawson',
    company_name: 'Alamo Heritage Gifts',
    designation: 'Wholesale Manager',
    country: 'United States',
    state: 'Texas',
    city: 'San Antonio',
    website: 'https://alamoheritagegifts.example',
    email: 'cdawson@alamoheritagegifts.example',
    phone: '+1-210-555-0164',
    product_category: 'Handicrafts',
    lead_source: 'Trade Show',
    buyer_type_hint: 'Wholesaler',
    company_size: '25–60 employees',
    description: 'Texas handicraft distributor supplying resort gift shops and cultural boutiques.',
  },
  {
    buyer_name: 'Priya Desai',
    company_name: 'Barton Springs Yoga Supply',
    designation: 'Purchasing Lead',
    country: 'United States',
    state: 'Texas',
    city: 'Austin',
    website: 'https://bartonspringsyoga.example',
    email: 'pdesai@bartonspringsyoga.example',
    phone: '+1-512-555-0138',
    product_category: 'Singing Bowls',
    lead_source: 'Trade Directory',
    buyer_type_hint: 'Distributor',
    company_size: '20–50 employees',
    description: 'Regional yoga studio supplier ordering bronze singing bowls, tingsha cymbals, and mats.',
  },
  {
    buyer_name: 'Trevor Hoffman',
    company_name: 'Deep Ellum Lighting Collective',
    designation: 'Category Buyer',
    country: 'United States',
    state: 'Texas',
    city: 'Dallas',
    website: 'https://deepellumlighting.example',
    email: 'thoffman@deepellumlighting.example',
    phone: '+1-214-555-0177',
    product_category: 'Decorative Lamps',
    lead_source: 'LinkedIn Research',
    buyer_type_hint: 'Retailer',
    company_size: '15–35 employees',
    description: 'Specialty lighting store sourcing handcrafted metal table lamps and pierced lanterns.',
  },
  {
    buyer_name: 'Elena Navarro',
    company_name: 'Silver Lake Home Studio',
    designation: 'Head of Buying',
    country: 'United States',
    state: 'California',
    city: 'Los Angeles',
    website: 'https://silverlakehome.example',
    email: 'elena@silverlakehome.example',
    phone: '+1-323-555-0144',
    product_category: 'Handmade Home Decor',
    lead_source: 'Trade Show',
    buyer_type_hint: 'Retailer',
    company_size: '10–25 employees',
    description: 'Contemporary artisan home decor retailer looking for wooden bowls, trays, and ceramics.',
  },
  {
    buyer_name: 'Jordan Price',
    company_name: 'Sedona Harmonic Traders',
    designation: 'Owner & Importer',
    country: 'United States',
    state: 'Arizona',
    city: 'Sedona',
    website: 'https://sedonaharmonic.example',
    email: 'jordan@sedonaharmonic.example',
    phone: '+1-928-555-0126',
    product_category: 'Singing Bowls',
    lead_source: 'Import/Export Manifest',
    buyer_type_hint: 'Importer',
    company_size: '5–15 employees',
    description: 'Boutique wellness importer focused on seven-metal chakra singing bowl sets.',
  },
  {
    buyer_name: 'Claire Sullivan',
    company_name: 'SoHo Global Crafts',
    designation: 'Merchandising Manager',
    country: 'United States',
    state: 'New York',
    city: 'New York',
    website: 'https://sohoglobalcrafts.example',
    email: 'csullivan@sohoglobalcrafts.example',
    phone: '+1-212-555-0185',
    product_category: 'Handicrafts',
    lead_source: 'Trade Directory',
    buyer_type_hint: 'B2B Company',
    company_size: '30–75 employees',
    description: 'Corporate gifting and boutique handicraft partner sourcing Indian artisan collections.',
  },
  {
    buyer_name: 'Ryan Gallagher',
    company_name: 'Mile High Home Wholesale',
    designation: 'Import Director',
    country: 'United States',
    state: 'Colorado',
    city: 'Denver',
    website: 'https://milehighhome.example',
    email: 'rgallagher@milehighhome.example',
    phone: '+1-303-555-0160',
    product_category: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    buyer_type_hint: 'Wholesaler',
    company_size: '40–90 employees',
    description: 'Mountain-region wholesaler distributing rustic wood, metal, and textile home decor.',
  },
  {
    buyer_name: 'Aisha Mohammed',
    company_name: 'Wynwood Artisan Lighting',
    designation: 'Sourcing Director',
    country: 'United States',
    state: 'Florida',
    city: 'Miami',
    website: 'https://wynwoodlighting.example',
    email: 'aisha@wynwoodlighting.example',
    phone: '+1-305-555-0192',
    product_category: 'Decorative Lamps',
    lead_source: 'Trade Show',
    buyer_type_hint: 'Distributor',
    company_size: '25–60 employees',
    description: 'Lighting distributor serving South Florida and Caribbean hospitality developments.',
  },
  {
    buyer_name: 'Hannah Lindqvist',
    company_name: 'Nordic Calm Imports',
    designation: 'Senior Buyer',
    country: 'United States',
    state: 'Minnesota',
    city: 'Minneapolis',
    website: 'https://nordiccalm.example',
    email: 'hlindqvist@nordiccalm.example',
    phone: '+1-612-555-0149',
    product_category: 'Singing Bowls',
    lead_source: 'LinkedIn Research',
    buyer_type_hint: 'Wholesaler',
    company_size: '15–40 employees',
    description: 'Midwest spa and mindfulness wholesaler seeking minimalist matte-finish singing bowls.',
  },
  {
    buyer_name: 'Aaron Goldberg',
    company_name: 'Beacon Hill Brass & Decor',
    designation: 'Purchasing VP',
    country: 'United States',
    state: 'Massachusetts',
    city: 'Boston',
    website: 'https://beaconhillbrass.example',
    email: 'agoldberg@beaconhillbrass.example',
    phone: '+1-617-555-0112',
    product_category: 'Brass & Metal Art',
    lead_source: 'Trade Directory',
    buyer_type_hint: 'Importer',
    company_size: '20–50 employees',
    description: 'New England importer of traditional cast brass home hardware and decorative planters.',
  },
  {
    buyer_name: 'Zoe Campbell',
    company_name: 'Cascadia Textile & Craft',
    designation: 'Procurement Specialist',
    country: 'United States',
    state: 'Washington',
    city: 'Seattle',
    website: 'https://cascadiatextile.example',
    email: 'zoe@cascadiatextile.example',
    phone: '+1-206-555-0178',
    product_category: 'Textiles & Throws',
    lead_source: 'Company Website',
    buyer_type_hint: 'Retailer',
    company_size: '10–25 employees',
    description: 'Eco-conscious retailer sourcing hand-block-printed throws, cushions, and wall hangings.',
  },
  {
    buyer_name: 'Carlos Ramirez',
    company_name: 'Bayou Home & Living Supply',
    designation: 'Director of Sourcing',
    country: 'United States',
    state: 'Texas',
    city: 'Houston',
    website: 'https://bayouhomeliving.example',
    email: 'cramirez@bayouhomeliving.example',
    phone: '+1-713-555-0188',
    product_category: 'Handmade Home Decor',
    lead_source: 'Import/Export Manifest',
    buyer_type_hint: 'Importer',
    company_size: '60–150 employees',
    description: 'Direct container importer distributing artisan home accents across the Gulf Coast.',
  },
  {
    buyer_name: 'Sophie Laurent',
    company_name: 'Atelier Lumiere UK',
    designation: 'Product Sourcing Lead',
    country: 'United Kingdom',
    state: 'England',
    city: 'Manchester',
    website: 'https://atelierlumiereuk.example',
    email: 'slaurent@atelierlumiereuk.example',
    phone: '+44-161-496-0155',
    product_category: 'Decorative Lamps',
    lead_source: 'Trade Show',
    buyer_type_hint: 'Distributor',
    company_size: '25–60 employees',
    description: 'UK interior lighting distributor exploring Moradabad brass lamp partnerships.',
  },
  {
    buyer_name: 'Matteo Conti',
    company_name: 'Pacific Loom & Craft Canada',
    designation: 'Buying Manager',
    country: 'Canada',
    state: 'British Columbia',
    city: 'Vancouver',
    website: 'https://pacificloomca.example',
    email: 'mconti@pacificloomca.example',
    phone: '+1-604-555-0169',
    product_category: 'Handicrafts',
    lead_source: 'Import/Export Manifest',
    buyer_type_hint: 'Importer',
    company_size: '30–80 employees',
    description: 'West Coast Canadian importer specializing in handcrafted home goods and wellness decor.',
  },
];

const DEFAULT_SETTINGS: Record<string, string> = {
  company_name: 'Jaipur Heritage Craft Exports (Sample)',
  company_contact_name: 'Aarav Sharma',
  company_email: 'exports@jaipurheritagecraft.example',
  company_phone: '+91-141-555-0100',
  company_website: 'https://jaipurheritagecraft.example',
  company_address: 'RIICO Industrial Area, Sitapura, Jaipur, Rajasthan 302022, India',
  company_iec_code: 'IEC-SAMPLE-000000',
  company_signature:
    'Warm regards,\nAarav Sharma | Export Sales Director\nJaipur Heritage Craft Exports (Sample)\nJaipur, India | Handcrafted Singing Bowls, Home Decor & Lamps',
  gemini_model: 'gemini-2.5-flash',
  gemini_temperature: '0.2',
  presentation_pdf_filename: 'sample-export-presentation.pdf',
  presentation_pdf_original_name: 'Jaipur-Heritage-Export-Presentation-Sample.pdf',
  presentation_pdf_size: '0',
  presentation_pdf_uploaded_at: new Date().toISOString(),
};

export async function ensureSamplePdf(): Promise<{ size: number; filename: string }> {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const filename = 'sample-export-presentation.pdf';
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    const buf = buildMinimalSamplePdf();
    fs.writeFileSync(fullPath, buf);
  }
  const stat = fs.statSync(fullPath);
  return { size: stat.size, filename };
}

export async function seedDatabase(db: DbClient): Promise<void> {
  const existingDiscovery = await db.get<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM discovery_catalog'
  );
  await ensureSamplePdf();

  // Only ensure the shared synthetic buyer discovery catalog is populated when empty.
  // Never seed fake marketplace products, fake RFQs, or unowned exporter CRM leads.
  if (!existingDiscovery || Number(existingDiscovery.cnt) === 0) {
    for (const item of SAMPLE_DISCOVERY) {
      await db.run(
        `INSERT INTO discovery_catalog (
          buyer_name, company_name, designation, country, state, city, website,
          email, phone, product_category, lead_source, buyer_type_hint,
          company_size, description, is_sample
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT(email) DO NOTHING`,
        [
          item.buyer_name,
          item.company_name,
          item.designation,
          item.country,
          item.state,
          item.city,
          item.website,
          item.email,
          item.phone,
          item.product_category,
          item.lead_source,
          item.buyer_type_hint,
          item.company_size,
          item.description,
        ]
      );
    }
  }
}

export async function seedSampleDataForOwner(db: DbClient, ownerId: number): Promise<void> {
  const pdfInfo = await ensureSamplePdf();
  const now = new Date().toISOString();

  const entries = {
    ...DEFAULT_SETTINGS,
    presentation_pdf_size: String(pdfInfo.size),
    presentation_pdf_uploaded_at: now,
  };
  for (const [key, value] of Object.entries(entries)) {
    await db.run(
      `INSERT INTO exporter_settings (owner_id, key, value, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(owner_id, key) DO NOTHING`,
      [ownerId, key, value, now]
    );
  }

  const emailToLeadId = new Map<string, number>();

  for (const lead of SAMPLE_LEADS) {
    const createdAt = daysAgo(lead.days);
    const verifiedAt =
      lead.email_verification_status !== 'Pending' ? daysAgo(Math.max(1, lead.days - 1)) : null;
    const classifiedAt =
      lead.ai_classification !== 'Unclassified' ? daysAgo(Math.max(1, lead.days - 1)) : null;

    await db.run(
      `INSERT INTO leads (
        owner_id, buyer_name, company_name, designation, country, state, city, website, email, phone,
        product_interest, lead_source, email_verification_status, email_verification_reason,
        email_verified_at, ai_classification, ai_confidence, ai_reasoning, ai_provider,
        ai_classified_at, outreach_status, notes, is_sample, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT DO NOTHING`,
      [
        ownerId,
        lead.buyer_name,
        lead.company_name,
        lead.designation,
        lead.country,
        lead.state,
        lead.city,
        lead.website,
        lead.email,
        lead.phone,
        lead.product_interest,
        lead.lead_source,
        lead.email_verification_status,
        lead.email_verification_reason,
        verifiedAt,
        lead.ai_classification,
        lead.ai_confidence,
        lead.ai_reasoning,
        lead.ai_classification !== 'Unclassified' ? 'sample-seed' : '',
        classifiedAt,
        lead.outreach_status,
        lead.notes,
        createdAt,
        createdAt,
      ]
    );

    const row = await db.get<{ id: number }>(
      'SELECT id FROM leads WHERE owner_id = ? AND email = ?',
      [ownerId, lead.email]
    );
    if (row) emailToLeadId.set(lead.email, Number(row.id));
  }

  const c1 = await db.run(
    `INSERT INTO campaigns (
      owner_id, name, description, product_focus, target_region, status,
      subject_template, body_template, attach_pdf, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [
      ownerId,
      'US Wellness & Singing Bowls Q1',
      'Targeted outreach to US yoga retailers, wellness wholesalers, and sound-healing importers.',
      'Singing Bowls',
      'United States (TX, CA, CO, NY)',
      'Active',
      'Handcrafted Indian Singing Bowls for {{company_name}}',
      'Hi {{buyer_name}},\n\nWe are a direct Indian manufacturer exporting hand-hammered 7-metal singing bowls and meditation accessories. I have attached our latest wholesale catalog PDF for {{company_name}}.\n\nWould you be open to reviewing sample pricing for your upcoming season?',
      daysAgo(24),
      daysAgo(2),
    ]
  );

  const c2 = await db.run(
    `INSERT INTO campaigns (
      owner_id, name, description, product_focus, target_region, status,
      subject_template, body_template, attach_pdf, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [
      ownerId,
      'Texas Home Decor & Lighting Drive',
      'Focused B2B campaign reaching Houston, Austin, and Dallas importers and lighting showrooms.',
      'Handmade Home Decor',
      'Texas, United States',
      'Active',
      'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for {{company_name}}',
      'Hello {{buyer_name}},\n\nI noticed {{company_name}} in {{city}} curates distinctive home decor and lighting. We partner with US importers and distributors on handmade brass lamps, carved wooden decor, and private-label collections.\n\nPlease find our company presentation attached.',
      daysAgo(20),
      daysAgo(1),
    ]
  );

  const c3 = await db.run(
    `INSERT INTO campaigns (
      owner_id, name, description, product_focus, target_region, status,
      subject_template, body_template, attach_pdf, is_sample, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
    [
      ownerId,
      'Hospitality Decorative Lamps',
      'Outreach to boutique hotel FF&E teams and specialty lighting distributors.',
      'Decorative Lamps',
      'United States & Europe',
      'Draft',
      'Custom Handcrafted Brass Lamps for {{company_name}}',
      'Hi {{buyer_name}},\n\nWe craft custom antique brass and pierced-metal lamps with UL/CE-ready wiring options for hospitality projects.',
      daysAgo(8),
      daysAgo(3),
    ]
  );

  const c1Id = c1.lastInsertRowid;
  const c2Id = c2.lastInsertRowid;
  const c3Id = c3.lastInsertRowid;

  const addRecipients = async (campaignId: number | null, items: Array<[string, string]>) => {
    if (!campaignId) return;
    for (const [email, status] of items) {
      const lid = emailToLeadId.get(email);
      if (!lid) continue;
      await db.run(
        `INSERT INTO campaign_recipients (owner_id, campaign_id, lead_id, status, added_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(campaign_id, lead_id) DO NOTHING`,
        [ownerId, campaignId, lid, status, daysAgo(15)]
      );
    }
  };

    await addRecipients(c1Id, [
      ['hannah.miller@lonestarsound.example', 'Interested'],
      ['olivia@pacificresonance.example', 'Interested'],
      ['liam@frontrangewellness.example', 'Replied'],
      ['sophia@bkmindfulstudio.example', 'Sent'],
      ['ctremblay@maplelotus.example', 'Sent'],
    ]);

    await addRecipients(c2Id, [
      ['cramirez@bayouhomeliving.example', 'Replied'],
      ['rachel@heightslighting.example', 'Sent'],
      ['dbrooks@hillcountrycraft.example', 'Sent'],
      ['spatel@metroplexdecor.example', 'Pending'],
      ['dfoster@hudsonglobalgoods.example', 'Interested'],
      ['amelia@peachtreehome.example', 'Sent'],
    ]);

    await addRecipients(c3Id, [
      ['irossi@biscaynehospitality.example', 'Interested'],
      ['grace@sonoranlanterns.example', 'Draft'],
      ['ethan.kim@goldengateaccents.example', 'Sent'],
      ['l.weber@rheinlandwohn.example', 'Pending'],
    ]);

    // Seed sample outreach history (clearly flagged is_sample = 1)
    const sampleEmails: Array<{
      campaignId: number | null;
      email: string;
      status: 'draft' | 'sent' | 'replied' | 'bounced';
      subject: string;
      body: string;
      sentDaysAgo: number | null;
      repliedDaysAgo?: number | null;
      error?: string;
    }> = [
      {
        campaignId: c1Id,
        email: 'hannah.miller@lonestarsound.example',
        status: 'replied',
        subject: 'Handcrafted Indian Singing Bowls for Lone Star Sound & Wellness',
        body: 'Hi Hannah,\n\nWe are a direct Indian manufacturer exporting hand-hammered 7-metal singing bowls. Please find our wholesale catalog attached.',
        sentDaysAgo: 21,
        repliedDaysAgo: 18,
      },
      {
        campaignId: c1Id,
        email: 'olivia@pacificresonance.example',
        status: 'replied',
        subject: 'Handcrafted Indian Singing Bowls for Pacific Resonance Imports',
        body: 'Hi Olivia,\n\nSharing our latest hand-hammered bronze singing bowl catalog with private-label options.',
        sentDaysAgo: 19,
        repliedDaysAgo: 16,
      },
      {
        campaignId: c1Id,
        email: 'liam@frontrangewellness.example',
        status: 'replied',
        subject: 'Handcrafted Indian Singing Bowls for Front Range Wellness Wholesale',
        body: 'Hi Liam,\n\nIntroducing our wellness collection crafted in India for North American wholesalers.',
        sentDaysAgo: 17,
        repliedDaysAgo: 14,
      },
      {
        campaignId: c1Id,
        email: 'sophia@bkmindfulstudio.example',
        status: 'sent',
        subject: 'Handcrafted Indian Singing Bowls for Brooklyn Mindful Studio',
        body: 'Hi Sophia,\n\nSharing our studio starter sets and cushion accessories for sound-bath practitioners.',
        sentDaysAgo: 10,
      },
      {
        campaignId: c1Id,
        email: 'ctremblay@maplelotus.example',
        status: 'sent',
        subject: 'Handcrafted Indian Singing Bowls for Maple & Lotus Wellness',
        body: 'Hi Charlotte,\n\nWe export singing bowls and meditation accessories across North America.',
        sentDaysAgo: 9,
      },
      {
        campaignId: c2Id,
        email: 'cramirez@bayouhomeliving.example',
        status: 'replied',
        subject: 'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for Bayou Home & Living Supply',
        body: 'Hello Carlos,\n\nWe partner with Houston-area importers on handmade brass and wooden home accents.',
        sentDaysAgo: 18,
        repliedDaysAgo: 15,
      },
      {
        campaignId: c2Id,
        email: 'rachel@heightslighting.example',
        status: 'sent',
        subject: 'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for Heights Artisan Lighting Co.',
        body: 'Hello Rachel,\n\nSharing our UL-ready handcrafted pendant lamp catalog for your Houston projects.',
        sentDaysAgo: 14,
      },
      {
        campaignId: c2Id,
        email: 'dbrooks@hillcountrycraft.example',
        status: 'sent',
        subject: 'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for Hill Country Craft Wholesale',
        body: 'Hello David,\n\nAttached is our seasonal handicraft export catalog tailored for Texas wholesalers.',
        sentDaysAgo: 12,
      },
      {
        campaignId: c2Id,
        email: 'dfoster@hudsonglobalgoods.example',
        status: 'replied',
        subject: 'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for Hudson Valley Global Goods',
        body: 'Hello Daniel,\n\nIntroducing our fair-trade artisan home decor line from Jaipur & Moradabad.',
        sentDaysAgo: 16,
        repliedDaysAgo: 11,
      },
      {
        campaignId: c2Id,
        email: 'amelia@peachtreehome.example',
        status: 'sent',
        subject: 'Artisan Home Decor & Brass Lamps – Wholesale Inquiry for Peachtree Home Collective',
        body: 'Hello Amelia,\n\nSharing our handmade ceramic and brass home accent catalog.',
        sentDaysAgo: 6,
      },
      {
        campaignId: c3Id,
        email: 'irossi@biscaynehospitality.example',
        status: 'replied',
        subject: 'Custom Handcrafted Brass Lamps for Biscayne Hospitality Design',
        body: 'Hi Isabella,\n\nWe manufacture custom antique brass lamps for boutique hotels and resorts.',
        sentDaysAgo: 11,
        repliedDaysAgo: 7,
      },
      {
        campaignId: c3Id,
        email: 'ethan.kim@goldengateaccents.example',
        status: 'sent',
        subject: 'Custom Handcrafted Brass Lamps for Golden Gate Accent Gallery',
        body: 'Hi Ethan,\n\nPlease find our decorative lamp presentation PDF attached for review.',
        sentDaysAgo: 8,
      },
      {
        campaignId: c3Id,
        email: 'grace@sonoranlanterns.example',
        status: 'draft',
        subject: 'Custom Handcrafted Brass Lamps for Sonoran Lanterns & Craft',
        body: 'Hi Grace,\n\nDraft note: attach updated pierced-metal lantern spec sheet before sending.',
        sentDaysAgo: null,
      },
      {
        campaignId: null,
        email: 'nclark@emeraldcitytrade.example',
        status: 'sent',
        subject: 'Sustainable Indian Handicrafts for Emerald City Trade House',
        body: 'Hi Noah,\n\nFollowing up with our FSC-packaged handicraft export overview.',
        sentDaysAgo: 5,
      },
      {
        campaignId: null,
        email: 'ogrant@thamesartisan.example',
        status: 'replied',
        subject: 'Indian Heritage Handicrafts for Thames Artisan Imports Ltd',
        body: 'Hi Oliver,\n\nSharing our brass figurines and carved wooden box catalog for UK buyers.',
        sentDaysAgo: 15,
        repliedDaysAgo: 12,
      },
      {
        campaignId: null,
        email: 'old-buyer@lakefrontgiftmart.example',
        status: 'bounced',
        subject: 'Handicraft Export Catalog for Lakefront Gift & Decor Mart',
        body: 'Hi Benjamin,\n\nSharing our seasonal gift and handicraft export catalog.',
        sentDaysAgo: 13,
        error: 'Sample delivery bounce indicator (synthetic .example record)',
      },
    ];

    for (const em of sampleEmails) {
      const lead = SAMPLE_LEADS.find((l) => l.email === em.email);
      const leadId = emailToLeadId.get(em.email);
      if (!lead || !leadId) continue;
      const sentAt = em.sentDaysAgo !== null ? daysAgo(em.sentDaysAgo) : null;
      const repliedAt = em.repliedDaysAgo ? daysAgo(em.repliedDaysAgo) : null;
      const createdAt = sentAt || daysAgo(3);

      await db.run(
        `INSERT INTO outreach_emails (
          owner_id, campaign_id, lead_id, recipient_name, recipient_email, company_name,
          subject, body, attachment_name, status, provider, provider_message_id,
          error_message, sent_at, replied_at, is_sample, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          ownerId,
          em.campaignId,
          leadId,
          lead.buyer_name,
          lead.email,
          lead.company_name,
          em.subject,
          em.body,
          'Jaipur-Heritage-Export-Presentation-Sample.pdf',
          em.status,
          'sample-seed',
          em.status === 'draft' ? null : `sample-msg-${ownerId}-${leadId}`,
          em.error || '',
          sentAt,
          repliedAt,
          createdAt,
          repliedAt || createdAt,
        ]
      );
  }
}

export async function resetSampleData(db: DbClient, ownerId: number): Promise<void> {
  await clearSampleData(db, ownerId);
  await seedSampleDataForOwner(db, ownerId);
}

export async function clearSampleData(db: DbClient, ownerId: number): Promise<void> {
  await db.run('DELETE FROM outreach_emails WHERE owner_id = ? AND is_sample = 1', [ownerId]);
  await db.run('DELETE FROM campaigns WHERE owner_id = ? AND is_sample = 1', [ownerId]);
  await db.run('DELETE FROM leads WHERE owner_id = ? AND is_sample = 1', [ownerId]);
}
