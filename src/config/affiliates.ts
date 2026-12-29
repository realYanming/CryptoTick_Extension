import type { ExchangeId } from '../types/cryptotick';

export type AffiliateExchangeId = ExchangeId | 'bybit' | 'bitget';

export interface AffiliateConfig {
  id: AffiliateExchangeId;
  name: string;
  shortName: string;
  enabled: boolean;
  referralCode: string;
  referralUrl: string;
  benefitEn: string;
  benefitZh: string;
  disclosureTag: string;
}

/**
 * Centralized Exchange Affiliate Configuration (CWS-compliant, user-click only).
 * Replace referralCode / referralUrl or flip `enabled: true` for Bybit/Bitget
 * to automatically surface them in the Settings page affiliate card.
 *
 * IMPORTANT CWS COMPLIANCE RULE:
 * Links here MUST ONLY be opened via explicit user clicks (e.g., "Trade on X ↗"
 * or Settings card). Never inject cookies, rewrite browser URLs, or open links
 * automatically in the background.
 */
export const AFFILIATE_EXCHANGES: Record<AffiliateExchangeId, AffiliateConfig> = {
  binance: {
    id: 'binance',
    name: 'Binance',
    shortName: 'BN',
    enabled: true,
    referralCode: 'GRO_28502_GSHM2',
    referralUrl:
      'https://www.bsmkweb.net/referral/earn-together/refer2earn-usdc/claim?hl=zh-CN&ref=GRO_28502_GSHM2&utm_source=referral_entrance',
    benefitEn: 'Official referral invite · Spot & Futures fee perks',
    benefitZh: '官方返佣邀请 · 注册享交易手续费优惠与活动奖励',
    disclosureTag: 'Affiliate',
  },
  okx: {
    id: 'okx',
    name: 'OKX',
    shortName: 'OKX',
    enabled: true,
    referralCode: '52T4YAPV',
    referralUrl: 'https://www.mitkzrhvxpw.net/join/52T4YAPV',
    benefitEn: 'Official referral invite · Trading fee rebate perks',
    benefitZh: '官方返佣邀请 · 注册享手续费返现与新人福利',
    disclosureTag: 'Affiliate',
  },
  bybit: {
    id: 'bybit',
    name: 'Bybit',
    shortName: 'BYB',
    enabled: true,
    referralCode: '9YVKZAK',
    referralUrl:
      'https://www.bybitglobal.com/invite?ref=9YVKZAK&medium=referral&utm_campaign=evergreen',
    benefitEn: 'Official referral invite · Spot & Derivatives perks',
    benefitZh: '官方返佣邀请 · 注册享现货与合约交易优惠',
    disclosureTag: 'Affiliate',
  },
  bitget: {
    id: 'bitget',
    name: 'Bitget',
    shortName: 'BGB',
    enabled: false,
    referralCode: '',
    referralUrl: '',
    benefitEn: 'Official referral invite · Trading perks',
    benefitZh: '官方返佣邀请 · 注册享交易优惠',
    disclosureTag: 'Affiliate',
  },
};

export function getAffiliateForExchange(exchange: ExchangeId): AffiliateConfig | null {
  const cfg = AFFILIATE_EXCHANGES[exchange];
  if (!cfg || !cfg.enabled || !cfg.referralUrl) return null;
  return cfg;
}

export function getEnabledAffiliates(): AffiliateConfig[] {
  return Object.values(AFFILIATE_EXCHANGES).filter(
    (item) => item.enabled && Boolean(item.referralUrl),
  );
}
