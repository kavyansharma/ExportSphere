export const EMAIL_VERIFICATION_STATUSES = ['Verified', 'Invalid', 'Pending', 'Unknown'] as const;
export type EmailVerificationStatus = (typeof EMAIL_VERIFICATION_STATUSES)[number];

export const AI_CLASSIFICATIONS = [
  'Importer',
  'Wholesaler',
  'Distributor',
  'Retailer',
  'Manufacturer',
  'Individual Consumer',
  'Supplier',
  'Irrelevant Prospect',
  // Legacy values preserved for backward compatibility with existing database records
  'B2B Company',
  'Individual Buyer',
  'Unclassified',
] as const;
export type AiClassification = (typeof AI_CLASSIFICATIONS)[number];

export const OUTREACH_STATUSES = [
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
] as const;
export type OutreachStatus = (typeof OUTREACH_STATUSES)[number];

export const PRODUCT_CATEGORIES = [
  'Singing Bowls',
  'Handmade Home Decor',
  'Decorative Lamps',
  'Handicrafts',
  'Brass & Metal Art',
  'Textiles & Throws',
] as const;

export const LEAD_SOURCES = [
  'Trade Directory',
  'LinkedIn Research',
  'Import/Export Manifest',
  'Trade Show',
  'Company Website',
  'Buyer Discovery Catalog',
  'Manual Entry',
  'Referral',
] as const;

export interface LeadRow {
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
  provenance?: string;
  external_source?: string;
  external_id?: string;
  hs_code?: string;
  industry?: string;
  relevance_score?: number | null;
  relevance_explanation?: string;
  created_at: string;
  updated_at: string;
}

export interface DiscoveryRow {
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
}

export interface CampaignRow {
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
}

export interface OutreachEmailRow {
  id: number;
  campaign_id: number | null;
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

export interface ManualResearchRow {
  id: number;
  owner_id: number;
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

export interface LeadActivityRow {
  id: number;
  lead_id: number;
  owner_id: number;
  type: string;
  summary: string;
  created_at: string;
}

export interface EmailTemplateRow {
  id: number;
  owner_id: number;
  product_id: number | null;
  name: string;
  subject: string;
  body: string;
  attach_product_pdf: number;
  created_at: string;
  updated_at: string;
}

export interface SuppressedEmailRow {
  id: number;
  owner_id: number;
  email: string;
  reason: string;
  created_at: string;
}

export interface SettingsRow {
  key: string;
  value: string;
  updated_at: string;
}

export const USER_ROLES = ['EXPORTER', 'BUYER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const BUYER_TYPES = [
  'Retailer',
  'Wholesaler',
  'Importer',
  'Distributor',
  'B2B Company',
  'Individual Buyer',
] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  role: UserRole;
  is_active: number;
  email_verified?: number;
  email_verified_at?: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  email_verified: boolean;
  email_verified_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

export interface SessionRow {
  id: number;
  user_id: number;
  token_hash: string;
  expires_at: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
}

export interface ExporterProfileRow {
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

export interface BuyerProfileRow {
  id: number;
  user_id: number;
  company_name: string;
  buyer_type: string;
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

export interface ProductRow {
  id: number;
  exporter_id: number;
  name: string;
  category: string;
  hs_code?: string;
  description: string;
  price: number;
  currency: string;
  price_range?: string;
  payment_terms?: string;
  moq: number;
  moq_unit: string;
  production_capacity: string;
  capacity_unit?: string;
  lead_time?: string;
  country_of_origin: string;
  availability: string;
  status: ProductStatus;
  catalogue_filename: string;
  catalogue_original_name: string;
  catalogue_size: number;
  created_at: string;
  updated_at: string;
}

export interface ProductImageRow {
  id: number;
  product_id: number;
  filename: string;
  original_name: string;
  mime_type: string;
  size: number;
  sort_order: number;
  created_at: string;
}

export interface RfqRow {
  id: number;
  product_id: number;
  buyer_id: number;
  exporter_id: number;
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
  responded_at: string | null;
  created_at: string;
  updated_at: string;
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

export interface DiscoverySearchRow {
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
  status: string;
  error_message: string;
  created_at: string;
}

export interface DiscoveryResultRow {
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

export interface NotificationRow {
  id: number;
  user_id: number;
  type: string;
  title: string;
  message: string;
  link_path: string;
  entity_type: string;
  entity_id: number | null;
  is_read: number;
  read_at: string | null;
  created_at: string;
}
