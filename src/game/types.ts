export type ToolId = 'water' | 'foam' | 'turbo' | 'polish';

export type SurfaceType = 'metal' | 'ceramic' | 'stone' | 'wood' | 'glass' | 'rubber';

export type UpgradeId =
  | 'nozzleWidth'
  | 'pumpPressure'
  | 'foamPotency'
  | 'turboUnlock'
  | 'polisherUnlock'
  | 'contractBonus';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  icon: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  isToolUnlock?: ToolId;
}

export interface RelicDef {
  id: string;
  index: number;
  name: string;
  tier: 1 | 2 | 3;
  tierLabel: string;
  subtitle: string;
  flavor: string;
  basePayout: number;
  rushTimeSec: number;
  mudIntensity: number;
  rustIntensity: number;
  rustType: 'rust' | 'moss' | 'verdigris' | 'tar';
  recommendedToolHint?: string;
}

export interface RelicRecord {
  completed: boolean;
  stars: number;
  bestTimeSec: number;
  rushCleared: boolean;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  rewardCoins: number;
  target: number;
  metric: 'contracts' | 'parts' | 'upgrades' | 'rush' | 'combo3' | 'coins' | 'tools' | 'relicsUnique';
}

export interface AchievementState {
  unlocked: boolean;
  claimed: boolean;
}

export interface SaveState {
  version: number;
  coins: number;
  totalEarned: number;
  contractsCompleted: number;
  partsCleanedTotal: number;
  rushClearedTotal: number;
  combo3Count: number;
  currentRelicIndex: number;
  adsRemoved: boolean;
  appOnboardingDone: boolean;
  onboardingDone: boolean;
  unlockedTools: Record<ToolId, boolean>;
  upgrades: Record<UpgradeId, number>;
  records: Record<string, RelicRecord>;
  achievements: Record<string, AchievementState>;
  dailyRewards: {
    lastClaimDate: string | null; // YYYY-MM-DD local date
    streakDay: number;            // 0..6 (next day index to claim)
  };
  lastActiveTimestamp: number;
  settings: {
    volume: number;
    muted: boolean;
    theme: 'light' | 'dusk';
    quality: 'high' | 'balanced';
  };
}
