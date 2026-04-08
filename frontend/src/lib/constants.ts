import type { RiskCategory, AlertLevel } from "./types";

export const RISK_CATEGORY_LABELS: Record<RiskCategory, string> = {
  credit: "Credit Risk",
  fraud: "Fraud Risk",
  market: "Market Risk",
  operational: "Operational Risk",
  model: "Model Risk",
  regulatory: "Regulatory Risk",
  climate: "Climate Risk",
  cyber: "Cyber Risk",
};

export const RISK_CATEGORY_COLORS: Record<RiskCategory, string> = {
  credit: "#ef4444",
  fraud: "#f97316",
  market: "#8b5cf6",
  operational: "#eab308",
  model: "#06b6d4",
  regulatory: "#3b82f6",
  climate: "#22c55e",
  cyber: "#ec4899",
};

export const ALERT_LEVEL_COLORS: Record<AlertLevel, string> = {
  info: "#3b82f6",
  warning: "#eab308",
  critical: "#ef4444",
};

export const SEVERITY_LABELS: Record<string, string> = {
  low: "Low (1-3)",
  medium: "Medium (4-6)",
  high: "High (7-10)",
};

export const SUBCATEGORY_LABELS: Record<string, string> = {
  consumer_stress: "Consumer Stress",
  corporate_defaults: "Corporate Defaults",
  npl_increase: "NPL / Loan Loss Increase",
  concentration_risk: "Portfolio Concentration",
  credit_deterioration: "Credit Deterioration",
  card_fraud: "Card Fraud",
  identity_fraud: "Identity Fraud",
  money_laundering: "Money Laundering / AML",
  insider_fraud: "Insider Fraud",
  cyber_fraud: "Cyber-Enabled Fraud",
  sanctions_evasion: "Sanctions Evasion",
  market_manipulation: "Market Manipulation",
  interest_rate_risk: "Interest Rate Risk",
  fx_risk: "FX / Currency Risk",
  commodity_risk: "Commodity Risk",
  geopolitical_risk: "Geopolitical Risk",
  us_tariff: "US Tariff / Trade War",
  macroeconomic_development: "Macroeconomic Development",
  increased_competition: "Increased Competition",
  third_party_resilience: "Third Party Resilience",
  business_interruption: "Business Interruption",
  skill_shortage: "Skill Shortage",
  process_failure: "Process / Control Failure",
  data_quality: "Data Quality",
  system_outage: "System Outage",
  model_drift: "Model Drift / Degradation",
  model_validation: "Model Validation",
  ai_risk: "AI Risk",
  limit_breach: "Risk Limit Breach",
  new_regulation: "New Regulation",
  enforcement_action: "Regulatory Enforcement",
  compliance_failure: "Compliance Failure",
  esg_risk: "ESG Risk",
  physical_climate_risk: "Physical Climate Risk",
  transition_risk: "Climate Transition Risk",
  data_breach: "Data Breach",
  ransomware: "Ransomware",
  supply_chain_attack: "Supply Chain Cyber Attack",
  ddos: "DDoS / Service Disruption",
};

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
