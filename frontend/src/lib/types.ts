export type RiskCategory =
  | "credit"
  | "fraud"
  | "market"
  | "operational"
  | "model"
  | "regulatory"
  | "climate"
  | "cyber";

export type AlertLevel = "info" | "warning" | "critical";

export type AlertStatus =
  | "new"
  | "acknowledged"
  | "investigating"
  | "resolved"
  | "escalated";

export interface RawSignal {
  id: string;
  source: string;
  source_url: string | null;
  title: string;
  content: string;
  published_at: string | null;
  is_processed: boolean;
  created_at: string;
}

export interface SourceSignal {
  id?: string;
  source: string;
  source_url: string | null;
  title: string;
  published_at: string | null;
  created_at?: string;
}

export interface RiskItem {
  id: string;
  raw_signal_id: string;
  category: RiskCategory;
  subcategory: string | null;
  tags_json: string[] | null;
  severity: number;
  confidence: number;
  title: string;
  summary: string;
  entities_json: Array<{ name: string; type: string; relevance: number }> | null;
  regions_json: string[] | null;
  sentiment: number | null;
  alert_level: AlertLevel | null;
  agent_used: string;
  source_signal?: SourceSignal | null;
  domain_scores_json?: Record<string, number> | null;
  domain_impacts_json?: Record<string, DomainImpact[]> | null;
  published_at?: string | null;
  created_at: string;
  // Phase 1 transparent severity rubric — see backend/services/severity_rubric.py.
  // `severity_breakdown` may be null on legacy rows that pre-date Phase 1.
  severity_status?: "auto" | "pending_review" | "analyst_approved" | "analyst_adjusted";
  severity_breakdown?: SeverityBreakdown | null;
}

export interface SeverityComponent {
  score: number;
  weight: number;
  source: "lookup" | "formula" | "rule" | "llm" | "override";
  rationale: string;
}

export interface SeverityBreakdown {
  components: Record<string, SeverityComponent>;
  freshness_adj: number;
  base_score: number;
  final_score: number;
  band: "Informational" | "Low" | "Medium" | "High" | "Critical";
  vertical?: string | null;
  computed_at: string;
  rubric_version: string;
}

export interface SeverityAuditEntry {
  id: string;
  analyst_id: string;
  analyst_name: string | null;
  component: string;
  old_value: string | null;
  new_value: string;
  reason: string;
  created_at: string;
}

export interface RiskSubcategory {
  slug: string;
  label: string;
  description: string | null;
  primary_categories: string[] | string;
  color: string | null;
  count: number;
  avg_severity: number;
}

export interface ThemeDataPoint {
  subcategory: string;
  category: string;
  count: number;
  avg_severity: number;
  max_severity: number;
}

export interface Alert {
  id: string;
  risk_item_id: string;
  level: AlertLevel;
  status: AlertStatus;
  title: string;
  description: string;
  acknowledged_by: string | null;
  created_at: string;
  risk_item?: RiskItem;
}

export interface DashboardSummary {
  total_risks: number;
  critical_risks: number;
  new_today: number;
  pending_alerts: number;
}

export interface RadarDataPoint {
  category: RiskCategory;
  count: number;
  avg_severity: number;
}

export interface HeatmapDataPoint {
  category: RiskCategory;
  severity_bucket: "low" | "medium" | "high";
  count: number;
}

export interface TrendDataPoint {
  date: string;
  category: RiskCategory;
  count: number;
  avg_severity: number;
}

export interface DailyDigest {
  id: string;
  digest_date: string;
  summary: string;
  top_risks_json: RiskItem[];
  category_breakdown_json: Record<string, { count: number; avg_severity: number }>;
  new_signals_count: number;
  critical_alerts_count: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources_json: Array<{ title: string; url?: string; score?: number }> | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  title: string | null;
  created_at: string;
  messages?: CopilotMessage[];
}

// Domain types
export interface DomainInfo {
  slug: string;
  name: string;
  description?: string;
  variable_count: number;
  variables: DomainVariable[];
}

export interface DomainVariable {
  slug: string;
  name: string;
  description?: string;
  category?: string;
  is_seed?: boolean;
}

export interface DomainImpact {
  variable: string;
  direction: string;  // "increase" | "decrease" | "stress" | "volatile"
  magnitude: string;  // "high" | "medium" | "low"
  reasoning: string;
}

// Risk Detail types
export interface RiskTimeline {
  event: string;
  date: string;
  detail?: string;
  type: "signal" | "risk" | "alert" | "status";
}

export interface CorrelatedRisk {
  id: string;
  title: string;
  severity: number;
  category: string;
}

export interface RiskDetail extends RiskItem {
  correlated_risks: CorrelatedRisk[];
  timeline: RiskTimeline[];
  alerts: Array<{
    id: string;
    level: string;
    status: string;
    title: string;
    acknowledged_by: string | null;
  }>;
  processing_metadata?: {
    impact_assessment?: string;
    recommended_actions?: string[];
    [key: string]: unknown;
  } | null;
  domain_scores?: Record<string, number> | null;
  domain_impacts?: Record<string, DomainImpact[]> | null;
}

// Pipeline Job types
export type JobType = "ingest_signals" | "process_pipeline" | "generate_digest";

export type JobStatus = "pending" | "running" | "completed" | "failed" | "cancelled";

export interface PipelineJob {
  id: string;
  job_type: JobType;
  status: JobStatus;
  progress: number;
  trigger: "manual" | "scheduled";
  status_message: string | null;
  params_json: Record<string, unknown> | null;
  result_json: Record<string, unknown> | null;
  error_message: string | null;
  celery_task_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PipelineJobList {
  jobs: PipelineJob[];
  total: number;
  page: number;
  page_size: number;
}

export interface PipelineHealth {
  total_jobs_24h: number;
  completed: number;
  failed: number;
  running: number;
  avg_duration_seconds: number | null;
}

// Data Source types
export interface DataSource {
  id: string;
  name: string;
  source_type: string;
  url: string | null;
  is_active: boolean;
  fetch_interval_minutes: number;
  last_fetched_at: string | null;
  config_json: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface DataSourceList {
  sources: DataSource[];
  total: number;
}

export interface DataSourceCreate {
  name: string;
  source_type: string;
  url: string | null;
  is_active?: boolean;
  fetch_interval_minutes?: number;
  config_json?: Record<string, unknown> | null;
}

export interface DataSourceUpdate {
  name?: string;
  source_type?: string;
  url?: string | null;
  is_active?: boolean;
  fetch_interval_minutes?: number;
  config_json?: Record<string, unknown> | null;
}

// Knowledge Graph types
export type GraphNodeLabel = "Risk" | "Entity" | "Region" | "Signal";

export interface GraphNode {
  id: string;
  _labels: string[];
  title?: string;
  name?: string;
  category?: string;
  severity?: number;
  sentiment?: number;
  alert_level?: string;
  type?: string;
  risk_count?: number;
  detected_at?: string;
  summary?: string;
  source?: string;
  published_at?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: string;
  properties?: Record<string, unknown>;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  center_node?: string | null;
}

export interface GraphStats {
  nodes: Record<string, number>;
  relationships: Record<string, number>;
  total_nodes: number;
  total_relationships: number;
}

export interface GraphSearchResult {
  id: string;
  label: GraphNodeLabel;
  display_name: string;
  category?: string | null;
  severity?: number | null;
  type?: string | null;
  risk_count?: number | null;
}

// Notification types
export type NotificationType = "critical_risk" | "pipeline_failure" | "digest_ready" | "system_alert";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  is_read: boolean;
  link: string | null;
  reference_id: string | null;
  created_at: string;
}

// Settings types
export interface ProcessingConfig {
  batch_size: number;
  alert_severity_threshold: number;
}

export interface ScheduleConfig {
  rss_interval: number;
  newsapi_interval: number;
  processing_interval: number;
  digest_hour: number;
  rss_enabled: boolean;
  newsapi_enabled: boolean;
  processing_enabled: boolean;
  digest_enabled: boolean;
}

export interface SystemHealth {
  services: Record<string, string>;
  queue_depth: number;
  processing_backlog: number;
  total_signals: number;
  total_risks: number;
  total_alerts: number;
  running_jobs: number;
}

export interface ProcessingStats {
  total_signals: number;
  unprocessed_signals: number;
  processed_signals: number;
  total_risks: number;
  total_alerts: number;
  processing_percentage: number;
}
