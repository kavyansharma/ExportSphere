export type NavPage =
  | 'dashboard'
  | 'products'
  | 'rfqs'
  | 'discovery'
  | 'research'
  | 'trade'
  | 'leads'
  | 'classification'
  | 'verification'
  | 'outreach'
  | 'campaigns'
  | 'profile'
  | 'settings';

export type BuyerNavPage = 'dashboard' | 'marketplace' | 'rfqs' | 'profile';

export type UserRole = 'EXPORTER' | 'BUYER';

export const BUYER_TYPES = [
  'Retailer',
  'Wholesaler',
  'Importer',
  'Distributor',
  'B2B Company',
  'Individual Buyer',
] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  email_verified?: boolean;
  email_verified_at?: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface ExporterProfile {
  id: number;
  user_id: number;
  company_name: string;
  country: string;
  state: string;
  city: string;
  phone: string;
  website: string;
  iec_code: string;
  gst_number: string;
  product_categories: string;
  export_bio: string;
  created_at: string;
  updated_at: string;
}

export interface BuyerProfile {
  id: number;
  user_id: number;
  company_name: string;
  buyer_type: BuyerType;
  country: string;
  state: string;
  city: string;
  phone: string;
  website: string;
  interested_categories: string;
  sourcing_notes: string;
  created_at: string;
  updated_at: string;
}

export interface AuthResponse {
  user: AuthUser;
  profile: ExporterProfile | BuyerProfile | null;
  verification?: { emailSent: boolean; message: string };
  integrations?: IntegrationStatus;
}

export interface BuyerDashboardData {
  user: AuthUser;
  profile: BuyerProfile;
  summary: {
    profileCompletion: number;
    interestedCategoriesCount: number;
    interestedCategories: string[];
    activeInquiries: number;
    savedSuppliers: number;
    openRfqs: number;
    marketplaceStatus: string;
  };
  roadmap: Array<{
    id: string;
    title: string;
    status: 'active' | 'upcoming';
    description: string;
  }>;
}

export type EmailVerificationStatus = 'Verified' | 'Invalid' | 'Pending' | 'Unknown';

export type AiClassification =
  | 'Importer'
  | 'Wholesaler'
  | 'Distributor'
  | 'Retailer'
  | 'Manufacturer'
  | 'Individual Consumer'
  | 'Supplier'
  | 'Irrelevant Prospect'
  | 'B2B Company'
  | 'Individual Buyer'
  | 'Unclassified';

export type OutreachStatus =
  | 'New'
  | 'Under Review'
  | 'Qualified'
  | 'Drafted'
  | 'Contacted'
  | 'Follow-up Pending'
  | 'Responded'
  | 'Replied'
  | 'Interested'
  | 'Negotiation'
  | 'Converted'
  | 'Not Interested'
  | 'Bounced';

export const EMAIL_VERIFICATION_STATUSES: EmailVerificationStatus[] = [
  'Verified',
  'Invalid',
  'Pending',
  'Unknown',
];

export const AI_CLASSIFICATIONS: AiClassification[] = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'Individual Consumer',
  'Supplier',
  'Irrelevant Prospect',
  'B2B Company',
  'Individual Buyer',
  'Unclassified',
];

export const ASSIGNABLE_CLASSIFICATIONS: Exclude<AiClassification, 'Unclassified'>[] = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'Individual Consumer',
  'Supplier',
  'Irrelevant Prospect',
];

export const OUTREACH_STATUSES: OutreachStatus[] = [
  'New',
  'Under Review',
  'Qualified',
  'Drafted',
  'Contacted',
  'Follow-up Pending',
  'Responded',
  'Replied',
  'Interested',
  'Negotiation',
  'Converted',
  'Not Interested',
  'Bounced',
];

export const PRODUCT_CATEGORIES = [
  'Singing Bowls',
  'Handmade Home Decor',
  'Decorative Lamps',
  'Handicrafts',
  'Brass & Metal Art',
  'Textiles & Throws',
];

export const LEAD_SOURCES = [
  'Trade Directory',
  'LinkedIn Research',
  'Import/Export Manifest',
  'Trade Show',
  'Company Website',
  'Buyer Discovery Catalog',
  'Google Places Discovery',
  'Manual Entry',
  'Referral',
];

export interface Lead {
  id: number;
  buyer_name: string;
  company_name: string;
  designation: string;
  country: string;
  state: string;
  city: string;
  website: string;
  email: string;
  phone: string;
  product_interest: string;
  lead_source: string;
  email_verification_status: EmailVerificationStatus;
  email_verification_reason: string;
  email_verified_at: string | null;
  ai_classification: AiClassification;
  ai_confidence: number | null;
  ai_reasoning: string;
  ai_next_action?: string;
  ai_provider: string;
  ai_classified_at: string | null;
  outreach_status: OutreachStatus;
  follow_up_date?: string | null;
  source_url?: string;
  product_id?: number | null;
  buyer_type?: string;
  notes: string;
  is_sample: number;
  provenance?: ProvenanceTier | string;
  external_source?: string;
  external_id?: string;
  hs_code?: string;
  industry?: string;
  relevance_score?: number | null;
  relevance_explanation?: string;
  created_at: string;
  updated_at: string;
}

export interface LeadActivity {
  id: number;
  type: string;
  summary: string;
  created_at: string;
}

export interface LeadDetail extends Lead {
  emails: OutreachEmail[];
  campaigns: Array<{
    id: number;
    name: string;
    status: string;
    recipient_status: string;
  }>;
  activities?: LeadActivity[];
}

export interface DiscoveryBuyer {
  id: number;
  buyer_name: string;
  company_name: string;
  designation: string;
  country: string;
  state: string;
  city: string;
  website: string;
  email: string;
  phone: string;
  product_category: string;
  lead_source: string;
  buyer_type_hint: string;
  company_size: string;
  description: string;
  is_sample: number;
  in_leads: boolean;
  lead_id: number | null;
}

export interface Campaign {
  id: number;
  name: string;
  description: string;
  product_focus: string;
  target_region: string;
  status: 'Draft' | 'Active' | 'Paused' | 'Completed';
  subject_template: string;
  body_template: string;
  attach_pdf: number;
  is_sample: number;
  created_at: string;
  updated_at: string;
  stats?: {
    recipients: number;
    sent: number;
    replied: number;
    drafts: number;
    bounced: number;
    interested: number;
  };
}

export interface CampaignRecipient {
  recipient_row_id: number;
  campaign_status: string;
  added_at: string;
  lead_id: number;
  buyer_name: string;
  company_name: string;
  email: string;
  city: string;
  state: string;
  country: string;
  product_interest: string;
  email_verification_status: EmailVerificationStatus;
  ai_classification: AiClassification;
  outreach_status: OutreachStatus;
  is_sample: number;
}

export interface CampaignDetail extends Campaign {
  recipients: CampaignRecipient[];
  emails: OutreachEmail[];
}

export interface OutreachEmail {
  id: number;
  campaign_id: number | null;
  campaign_name?: string | null;
  lead_id: number;
  recipient_name: string;
  recipient_email: string;
  company_name: string;
  subject: string;
  body: string;
  attachment_name: string | null;
  status: 'draft' | 'queued' | 'sent' | 'replied' | 'bounced' | 'failed';
  provider: string;
  provider_message_id: string | null;
  error_message: string;
  sent_at: string | null;
  replied_at: string | null;
  follow_up_at?: string | null;
  approved_at?: string | null;
  product_id?: number | null;
  is_sample: number;
  created_at: string;
  updated_at: string;
}

export interface ManualResearchRecord {
  id: number;
  company_name: string;
  country: string;
  city: string;
  website: string;
  business_category: string;
  public_business_email: string;
  public_business_phone: string;
  source_platform: string;
  original_source_url: string;
  research_notes: string;
  saved_lead_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface EmailTemplate {
  id: number;
  product_id: number | null;
  product_name?: string | null;
  name: string;
  subject: string;
  body: string;
  attach_product_pdf: number;
  created_at: string;
  updated_at: string;
}

export interface SuppressedEmail {
  id: number;
  email: string;
  reason: string;
  created_at: string;
}

export interface DashboardData {
  kpis: {
    totalBuyers: number;
    verifiedEmails: number;
    verifiedEmailsReal: number;
    verifiedEmailsSample: number;
    b2bCompanies: number;
    qualifiedB2bBuyers?: number;
    emailsSent: number;
    emailsSentSample: number;
    emailsSentReal: number;
    interestedBuyers: number;
    buyerResponses?: number;
    pendingFollowups: number;
    followupsDue?: number;
    activeCampaigns?: number;
    rfqsReceived?: number;
    rfqsPending?: number;
    emailsReplied: number;
    emailsDraft: number;
    sampleBuyers: number;
    realBuyers: number;
  };
  charts: {
    byCountry: Array<{ name: string; value: number }>;
    byCategory: Array<{ name: string; value: number }>;
    bySource: Array<{ name: string; value: number }>;
    byVerification: Array<{ name: string; value: number }>;
    byClassification: Array<{ name: string; value: number }>;
    leadAcquisition?: Array<{ period: string; leads: number }>;
    outreachPerformance: Array<{ period: string; sent: number; replied: number; bounced: number }>;
  };
  recentLeads: Array<Pick<Lead, 'id' | 'buyer_name' | 'company_name' | 'city' | 'state' | 'country' | 'product_interest' | 'email_verification_status' | 'ai_classification' | 'outreach_status' | 'is_sample' | 'created_at'>>;
  recentOutreach: Array<Pick<OutreachEmail, 'id' | 'recipient_name' | 'company_name' | 'subject' | 'status' | 'is_sample' | 'sent_at' | 'created_at'>>;
  upcomingFollowups?: Array<{
    id: number;
    buyer_name: string;
    company_name: string;
    country: string;
    outreach_status: string;
    follow_up_date: string | null;
    product_interest: string;
  }>;
  integrations?: Record<
    string,
    { label: string; configured: boolean; previewAvailable?: boolean }
  >;
}

export interface AppSettings {
  company: {
    name: string;
    contactName: string;
    email: string;
    phone: string;
    website: string;
    address: string;
    iecCode: string;
    signature: string;
  };
  gemini: {
    configured: boolean;
    model: string;
    temperature: number;
    envVar: string;
  };
  gmail: {
    configured: boolean;
    senderEmail: string | null;
    missing: string[];
    envVars: string[];
  };
  providers?: ExternalProviderStatus;
  database: {
    dialect: 'sqlite' | 'postgres';
    label: string;
    location: string;
    counts: {
      leads: number;
      sampleLeads: number;
      realLeads: number;
      discoveryCatalog: number;
      campaigns: number;
      outreachEmails: number;
    };
  };
  presentationPdf: {
    filename: string;
    originalName: string;
    size: number;
    uploadedAt: string | null;
    url: string;
  } | null;
}

export interface IntegrationStatus {
  geminiConfigured: boolean;
  gmailConfigured: boolean;
}

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const PRODUCT_AVAILABILITIES = [
  'In Stock',
  'Made to Order',
  'Limited Stock',
  'Out of Stock',
] as const;
export type ProductAvailability = (typeof PRODUCT_AVAILABILITIES)[number];

export const PRODUCT_STATUSES = ['draft', 'published', 'archived'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const RFQ_STATUSES = ['Pending', 'Responded', 'Quoted', 'Closed', 'Declined'] as const;
export type RfqStatus = (typeof RFQ_STATUSES)[number];

export interface ProductImage {
  id: number;
  original_name: string;
  mime_type: string;
  size?: number;
  url: string;
}

export interface ExporterProduct {
  id: number;
  exporter_id: number;
  name: string;
  category: string;
  hs_code?: string;
  description: string;
  price: number;
  currency: Currency;
  price_range?: string;
  payment_terms?: string;
  moq: number;
  moq_unit: string;
  production_capacity: string;
  capacity_unit?: string;
  lead_time?: string;
  country_of_origin: string;
  availability: ProductAvailability;
  status: ProductStatus;
  catalogue_original_name: string;
  catalogue_size: number;
  catalogue_url: string | null;
  images: ProductImage[];
  inquiry_count?: number;
  created_at: string;
  updated_at: string;
}

export interface PublicExporterProfile {
  id: number;
  company_name: string;
  country: string;
  state: string;
  city: string;
  website: string;
  iec_code: string;
  product_categories: string;
  export_bio: string;
}

export interface MarketplaceProduct extends Omit<ExporterProduct, 'inquiry_count'> {
  is_favourite: boolean;
  exporter: PublicExporterProfile;
}

export interface BuyerRfq {
  id: number;
  product_id: number;
  product_name: string;
  product_category: string;
  product_price: number;
  product_currency: string;
  exporter_id: number;
  exporter_company_name: string;
  exporter_country: string;
  quantity: number;
  quantity_unit: string;
  destination_country: string;
  preferred_currency: string;
  message: string;
  expected_delivery_timeline: string;
  status: RfqStatus;
  exporter_response: string;
  quoted_unit_price: number | null;
  quoted_currency: string;
  quoted_price_unit?: string;
  quoted_moq?: string;
  estimated_delivery?: string;
  additional_terms?: string;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RfqEvent {
  id: number;
  actor_role: 'BUYER' | 'EXPORTER' | string;
  event_type: string;
  status: RfqStatus | string;
  summary: string;
  response_body: string;
  quoted_unit_price: number | null;
  quoted_currency: string;
  quoted_price_unit: string;
  created_at: string;
}

export interface ExporterRfq {
  id: number;
  product_id: number;
  product_name: string;
  product_category: string;
  product_price: number;
  product_currency: string;
  product_moq?: number;
  product_moq_unit?: string;
  product_hs_code?: string;
  buyer_id: number;
  buyer_name: string;
  buyer_email: string;
  buyer_company_name: string;
  buyer_type: string;
  buyer_country: string;
  buyer_state: string;
  buyer_city: string;
  buyer_phone?: string;
  buyer_website?: string;
  quantity: number;
  quantity_unit: string;
  destination_country: string;
  preferred_currency: string;
  message: string;
  expected_delivery_timeline: string;
  status: RfqStatus;
  exporter_response: string;
  quoted_unit_price: number | null;
  quoted_currency: string;
  quoted_price_unit?: string;
  quoted_moq?: string;
  estimated_delivery?: string;
  additional_terms?: string;
  exporter_read_at?: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
  events?: RfqEvent[];
}

export type ProvenanceTier =
  | 'verified_official'
  | 'mx_verified'
  | 'verified_contact'
  | 'google_places_ref'
  | 'unverified_external'
  | 'ai_recommendation'
  | 'rule_preview'
  | 'sample_demo'
  | 'manual';

export interface ExternalProviderInfo {
  configured: boolean;
  label: string;
  envVar: string;
  capability: string;
  previewAvailable?: boolean;
}

export interface ExternalProviderStatus {
  google_places: ExternalProviderInfo;
  hunter: ExternalProviderInfo;
  un_comtrade: ExternalProviderInfo;
  us_census: ExternalProviderInfo;
  gemini: ExternalProviderInfo;
}

export interface DiscoverySearch {
  id: number;
  owner_id: number;
  query_product: string;
  hs_code: string;
  country: string;
  state: string;
  city: string;
  industry: string;
  provider: string;
  result_count: number;
  active_result_count?: number;
  is_expired?: boolean;
  status: string;
  error_message: string;
  created_at: string;
}

export interface DiscoveryResult {
  id: number;
  search_id: number;
  owner_id: number;
  provider: string;
  external_id: string;
  company_name: string;
  industry: string;
  country: string;
  state: string;
  city: string;
  address: string;
  website: string;
  phone: string;
  email: string;
  email_provenance: string;
  source_url: string;
  business_status: string;
  provenance: ProvenanceTier;
  ai_score: number | null;
  ai_explanation: string;
  ai_provider: string;
  matched_product_id: number | null;
  saved_lead_id: number | null;
  expires_at: string | null;
  created_at: string;
}

export interface HsReferenceItem {
  code: string;
  description: string;
}

export interface HsCodeSuggestion {
  hsCode: string;
  description: string;
  rationale: string;
  provenance: 'ai_recommendation';
}

export interface TradeCountryRow {
  reporterCode: string;
  countryName: string;
  importValueUsd: number;
  sharePct: number;
  indiaExportUsd: number | null;
  indiaSharePct: number | null;
  netWeightKg: number | null;
}

export interface TradeDemandResponse {
  provider: 'un_comtrade';
  mode: 'subscription' | 'preview';
  provenance: 'verified_official';
  hsCode: string;
  year: string;
  partner: 'world' | 'india';
  flow?: 'M' | 'X';
  totalReportedUsd: number;
  countries: TradeCountryRow[];
  cached: boolean;
  fetchedAt: string;
  sourceLabel: string;
  sourceUrl: string;
  notice: string;
}

export interface UsCensusMonthlyRow {
  month: string;
  generalImportUsd: number;
  consumptionImportUsd: number;
}

export interface UsCensusResponse {
  provider: 'us_census';
  provenance: 'verified_official';
  hsCode: string;
  year: string;
  rows: UsCensusMonthlyRow[];
  cached: boolean;
  fetchedAt: string;
  sourceLabel: string;
  sourceUrl: string;
}

export interface AppNotification {
  id: number;
  user_id: number;
  type: string;
  title: string;
  message: string;
  link_path: string;
  entity_type: string;
  entity_id: number | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}
