import type { AppSettings } from '../domain/types';
import { BASE_NOW_ISO } from '../data/seed';

export const DEFAULT_SETTINGS: AppSettings = {
  // Primary / Main Model Configuration
  primaryModel: 'gemini-2.5-pro-bank-gw',
  primaryTemperature: 0.1,
  primaryTimeoutMs: 8000,
  primaryMaxTokens: 2048,

  // Fallback Model Configuration (independent)
  fallbackModel: 'gemini-2.5-flash-bank-gw',
  fallbackTemperature: 0.2,
  fallbackTimeoutMs: 5000,
  fallbackMaxTokens: 1024,
  autoFallbackOnError: true,

  // Critic Agent Configuration
  criticEnabled: true,
  criticModel: 'gemini-2.5-pro-critic-gw',
  criticFallbackModel: 'deterministic-rule-critic-v1',
  criticMinGroundednessScore: 0.8,
  simulateCriticFallback: false,

  // Legacy/Shared & Policy
  timeoutMs: 8000,
  retryCount: 1,
  temperature: 0.1,
  dailyBudgetCapInr: 25000,
  pciRedactionStrictness: 'STRICT',
  simulatedNowIso: BASE_NOW_ISO,
  freeformCustomerChatDisabled: true,
  simulatePrimaryFailure: false,
};
